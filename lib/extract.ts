// Takes new enquiries, sends email + files to the AI, saves what it found
import { matchEnquiry } from "@/lib/match";
import { db } from "@/lib/db";
import { extract, isBusy } from "@/lib/ai";
import { embedProducts } from "@/lib/embed";
import { findOrAddContact } from "@/lib/customer";
import { htmlToText, readAttachment, type Part } from "@/lib/files";
import { readSaved } from "@/lib/storage";
import { readReplies } from "@/lib/reply";

const ORG = 1; // until we add login
const PRIORITY = { firm: 80, budgetary: 50, general: 30 };

let running: ReturnType<typeof run> | null = null;

export function processEnquiries() {
    running ??= run().finally(() => { running = null; });
    return running;
}

async function run() {
    const { rows } = await db.query(
        "select id from enquiries where organization_id=$1 and status='processing' order by id limit 15", [ORG]);
    // embed any new/changed products once up front before workers start matching
    if (rows.length) await embedProducts().catch((err) => console.error("Embed:", err));

    let done = 0, failed = 0, busy = false;
    const queue = [...rows];
    const worker = async () => {
        while (!busy) {
            const row = queue.shift();
            if (!row) return;
            const { id } = row;
            try {
                await processOne(id);
                done++;
                // match right away; only log errors so the next run can retry
                await matchEnquiry(id).catch((err) => console.error(`Matching ${id}:`, err));
            } catch (err) {
                if (isBusy(err)) { // Gemini is busy; don't count as failed, stop taking new ids
                    busy = true;
                    console.warn(`Enquiry ${id}: Gemini busy, stopping this run`);
                    return;
                }
                failed++;
                console.error(`Enquiry ${id}:`, err);
                // try again next time; give up after 3 tries
                await db.query(
                    `update enquiries set attempts = attempts + 1,
                       status = case when attempts >= 2 then 'failed'::enquiry_status else status end,
                       failure_reason = $2 where id=$1`, [id, String(err).slice(0, 500)]);
            }
        }
    };
    await Promise.all([worker(), worker(), worker()]);
    // find products for items not tried yet (if it fails, the next run tries again)
    await readReplies();
    const { rows: waiting } = await db.query(
        `select distinct enquiry_id as id from line_items
         where organization_id=$1 and product_id is null and match_confidence is null
         order by id desc limit 5`, [ORG]);
    for (const w of waiting)
        await matchEnquiry(w.id).catch((err) => console.error(`Matching ${w.id}:`, err));

    await settle();
    return { done, failed };
}
// Moves each enquiry to its real status once products have been searched
export async function settle() {
    // nothing left to ask: ready to quote
    await db.query(
        `update enquiries e set status='stp_ready'
         where e.organization_id=$1 and e.status in ('processed', 'needs_clarification', 'awaiting_reply')
           and exists (select 1 from line_items l where l.enquiry_id=e.id)
           and not exists (select 1 from line_items l where l.enquiry_id=e.id
                 and (l.product_id is null or l.quantity is null
                      or (l.missing_detail is not null and l.confirmed_at is null)))`, [ORG]);
    // something is missing: ask. Items still waiting for a product search are left alone
    await db.query(
        `update enquiries e set status='needs_clarification'
         where e.organization_id=$1 and e.status='processed' and e.type='catalog'
           and (not exists (select 1 from line_items l where l.enquiry_id=e.id)
                or exists (select 1 from line_items l where l.enquiry_id=e.id
                     and (l.quantity is null
                          or (l.product_id is null and l.match_confidence is not null)
                          or (l.missing_detail is not null and l.confirmed_at is null))))`, [ORG]);
}
async function processOne(id: string) {
    const { rows: [m] } = await db.query(
        `select id, subject, body, from_name, from_email, sent_at from messages
         where organization_id=$1 and enquiry_id=$2 and direction='incoming' order by sent_at limit 1`, [ORG, id]);
    const { rows: files } = await db.query(
        "select id, file_name, storage_key from attachments where organization_id=$1 and message_id=$2", [ORG, m.id]);

    const received = new Date(m.sent_at).toLocaleDateString("en-GB",
        { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
    const parts: Part[] = [{
        text: `From: ${m.from_name} <${m.from_email}>\nReceived: ${received}\nSubject: ${m.subject}\n\n${htmlToText(m.body)}`,
    }];
    const unread: typeof files = [];
    for (const f of files) {
        const read = f.storage_key.startsWith("storage/")
            ? await readAttachment(f.file_name, await readSaved(f.storage_key)).catch(() => null)
            : null;
        if (read) parts.push(...read);
        else unread.push(f);
    }

    const result = await extract(parts);
    const intent = result.type === "catalog" ? result.intent ?? "budgetary" : null;
    const needsHelp = unread.length > 0 || (result.type === "catalog" && (!result.items.length || result.notes.length > 0 ||
        result.items.some((i) => i.missing_detail || !i.quantity || i.confidence < 70)));

    const client = await db.connect();
    try {
        await client.query("begin");
        const proof = (field: string, value: string, attachment: string | null,
            line: string | null, quoted: string | null, confidence: number | null) => client.query(
                `insert into extracted_fields (organization_id, enquiry_id, field, value, message_id,
               attachment_id, line_item_id, quoted_text, confidence) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
                [ORG, id, field, value, attachment ? null : m.id, attachment, line, quoted, confidence]);

        let position = 0;
        for (const i of result.items) {
            const quantity = i.quantity && i.quantity > 0 ? i.quantity : null;
            const { rows: [line] } = await client.query(
                `insert into line_items (organization_id, enquiry_id, position, customer_text, quantity, unit, missing_detail)
                 values ($1,$2,$3,$4,$5,$6,$7) returning id`,
                [ORG, id, ++position, i.description, quantity, i.unit ?? "pcs",
                    i.missing_detail ?? (quantity ? null : "Quantity not given")]);
            const file = files.find((f) => f.file_name === i.source);
            await proof("item", `${i.description} x ${quantity ?? "?"}`, file?.id ?? null, line.id,
                i.quoted_text, Math.min(100, Math.max(0, i.confidence)));
        }
        for (const f of unread) await proof("unread_file", f.file_name, f.id, null, null, null);
        for (const note of result.notes) await proof("note", note, null, null, null, null);

        // delivery date, address and terms are only recorded; nothing is decided from them
        const d = result.details;
        for (const field of ["delivery_date", "delivery_address", "payment_terms"] as const) {
            const value = d[field];
            if (value) await proof(field, value, null, null, null, null);
        }

        // only real enquiries create customers, not newsletters and other mail
        if (result.type === "catalog") {
            // serialize customer lookups so parallel emails from the same company don't create duplicates
            await client.query("select pg_advisory_xact_lock($1)", [ORG]);
            const who = await findOrAddContact(client, ORG, {
                email: m.from_email, name: d.contact_person ?? m.from_name,
                company: d.company, phone: d.phone, address: d.delivery_address,
            });
            await client.query("update enquiries set customer_id=$2, contact_id=$3 where id=$1",
                [id, who.customerId, who.contactId]);
        }

        await client.query(
            `update enquiries set type=$2, intent=$3, priority=$4, status=$5, failure_reason=null where id=$1`,
            [id, result.type, intent, PRIORITY[intent ?? "general"], needsHelp ? "needs_clarification" : "processed"]);
        await client.query("commit");
    } catch (err) {
        await client.query("rollback");
        throw err;
    } finally {
        client.release();
    }
}