// WHAT: Fetches recent emails from the connected mailbox and saves any new ones into PostgreSQL.
// WHEN: Runs when GET /api/sync calls syncEmails().
// USES: lib/db.ts, lib/mail.ts, and the enquiries, messages, and attachments tables (plus next_enquiry_reference) in PostgreSQL.
// USED BY: app/api/sync/route.ts
// Saves new emails into the database, starting from the last bookmark
import { db } from "@/lib/db";
import { FREE } from "@/lib/customer";
import { mail } from "@/lib/mail";
import { saveFile } from "@/lib/storage";

const parseEmails = (value?: string | null) =>
    [...(value ?? "").matchAll(/[^\s<>,;"']+@[^\s<>,;"']+/g)].map((m) => m[0].toLowerCase());

const ORG = 1; // until we add login
const OVERLAP = 5 * 60_000; // re-check the last 5 minutes, so nothing slips through

let running: ReturnType<typeof run> | null = null;

// Refresh and auto sync can fire together, so they share one run
export function syncEmails() {
    running ??= run().finally(() => { running = null; });
    return running;
}

async function run() {
    const { rows: [box] } = await db.query(
        "select sync_cursor, email_address from mailboxes where organization_id=$1 and status='connected'", [ORG]);
    if (!box) return null;
    const ourDomain = (box.email_address as string).trim().toLowerCase().split("@")[1] ?? "";

    const started = Date.now();
    const provider = await mail();
    const since = box.sync_cursor ? new Date(Number(box.sync_cursor) - OVERLAP) : null;
    const ids = await provider.listIds(since);
    if (!ids) return null;
    let saved = 0, failed = 0;

    for (const id of ids.reverse()) { // oldest first
        let client;
        try {
            const seen = await db.query(
                "select 1 from messages where organization_id=$1 and provider_message_id=$2", [ORG, id]);
            if (seen.rowCount) continue;
            const e = await provider.getEmail(id);
            if (!e) throw new Error("Could not read an email, will retry");

            client = await db.connect();
            await client.query("begin"); // all rows are saved, or none
            const fromEmail = (e.from.match(/<(.*)>/)?.[1] ?? e.from).trim().toLowerCase();
            // match by [INQ-2026-0058] tag first, then by email thread_id
            const tag = e.subject.match(/\[(INQ-\d{4}-\d+)\]/)?.[1];
            let candidate: { id: string; customer_id: string | null } | undefined;
            if (tag) {
                ({ rows: [candidate] } = await client.query<{ id: string; customer_id: string | null }>(
                    "select id, customer_id from enquiries where organization_id=$1 and reference=$2 limit 1", [ORG, tag]));
            }
            if (!candidate && e.threadId) {
                ({ rows: [candidate] } = await client.query<{ id: string; customer_id: string | null }>(
                    `select q.id, q.customer_id from enquiries q
                     join messages m on m.enquiry_id = q.id
                     where q.organization_id=$1 and m.thread_id=$2
                     order by q.id limit 1`, [ORG, e.threadId]));
            }

            let original: { id: string; customer_id: string | null } | undefined;
            let relatedId: string | null = null;
            if (candidate) {
                const { rows: msgs } = await client.query(
                    `select direction, from_email, to_email, cc_email from messages
                     where organization_id=$1 and enquiry_id=$2 order by sent_at, id`, [ORG, candidate.id]);
                const origSender = (msgs.find((m) => m.direction === "incoming")?.from_email ?? "").trim().toLowerCase();
                const isOrig = !!origSender && origSender === fromEmail;
                const inToOrCc = msgs.some((m) =>
                    parseEmails(m.to_email).includes(fromEmail) || parseEmails(m.cc_email).includes(fromEmail));
                const origDomain = origSender.split("@")[1] ?? "";
                const senderDomain = fromEmail.split("@")[1] ?? "";
                const sameCompanyDomain = !!senderDomain && senderDomain === origDomain && !FREE.includes(senderDomain);

                if (isOrig || inToOrCc || sameCompanyDomain) {
                    original = candidate;
                    // add a new colleague on the same company domain to that enquiry's customer
                    if (!isOrig && sameCompanyDomain && candidate.customer_id) {
                        await client.query(
                            `insert into contacts (organization_id, customer_id, name, email)
                             values ($1,$2,$3,$4) on conflict do nothing`,
                            [ORG, candidate.customer_id, e.sender || fromEmail, fromEmail]);
                    }
                } else {
                    relatedId = candidate.id;
                }
            }

            const enquiry = original ?? (await client.query(
                `insert into enquiries (organization_id, reference, subject, related_enquiry_id)
                 values ($1, next_enquiry_reference($1), $2, $3) returning id`, [ORG, e.subject, relatedId])).rows[0];
            if (original) await client.query("update enquiries set has_new_reply=true where id=$1", [original.id]);

            // replies from our own company domain (when not a free provider) are saved without AI processing
            const isInternalReply = !!original && !!ourDomain
                && (fromEmail.split("@")[1] ?? "") === ourDomain && !FREE.includes(ourDomain);
            const { rows: [message] } = await client.query(
                `insert into messages (organization_id, enquiry_id, direction, state, from_name,
                   from_email, to_email, cc_email, subject, body, provider_message_id, thread_id, sent_at, ai_read_at)
                 values ($1,$2,'incoming','received',$3,$4,$5,$6,$7,$8,$9,$10,$11,
                   case when $12::boolean then now() end) returning id`,
                [ORG, enquiry.id, e.sender, fromEmail,
                    e.to, e.cc || null, e.subject, e.html, id, e.threadId, e.date, isInternalReply]);
            for (const a of e.attachments) {
                const file = await provider.getAttachment(id, a.partId);
                const key = file ? await saveFile(file.data) : a.partId; // some items have no file
                await client.query(
                    `insert into attachments (organization_id, message_id, file_name, file_type, size_bytes, storage_key)
                     values ($1,$2,$3,$4,$5,$6)`, [ORG, message.id, a.name, a.type, a.size, key]);
            }
            await client.query("commit");
            saved++;
        } catch (err) {
            await client?.query("rollback").catch(() => {});
            failed++;
            console.error(`Sync email ${id}:`, err);
        } finally {
            client?.release();
        }
    }

    // move the bookmark only after every email was saved without errors
    if (failed === 0)
        await db.query("update mailboxes set sync_cursor=$2, last_checked_at=now() where organization_id=$1",
            [ORG, String(started)]);
    return { saved, skipped: ids.length - saved - failed, failed };
}