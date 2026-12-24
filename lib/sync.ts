// WHAT: Fetches recent emails from the connected mailbox and saves any new ones into PostgreSQL.
// WHEN: Runs when GET /api/sync calls syncEmails().
// USES: lib/db.ts, lib/mail.ts, and the enquiries, messages, and attachments tables (plus next_enquiry_reference) in PostgreSQL.
// USED BY: app/api/sync/route.ts
// Saves new emails into the database, starting from the last bookmark
import { db } from "@/lib/db";
import { mail } from "@/lib/mail";
import { saveFile } from "@/lib/storage";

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
        "select sync_cursor from mailboxes where organization_id=$1 and status='connected'", [ORG]);
    if (!box) return null;

    const started = Date.now();
    const provider = await mail();
    const since = box.sync_cursor ? new Date(Number(box.sync_cursor) - OVERLAP) : null;
    const ids = await provider.listIds(since);
    if (!ids) return null;
    let saved = 0;

    for (const id of ids.reverse()) { // oldest first
        const seen = await db.query(
            "select 1 from messages where organization_id=$1 and provider_message_id=$2", [ORG, id]);
        if (seen.rowCount) continue;
        const e = await provider.getEmail(id);
        if (!e) throw new Error("Could not read an email, will retry");

        const client = await db.connect();
        try {
            await client.query("begin"); // all rows are saved, or none
            const fromEmail = e.from.match(/<(.*)>/)?.[1] ?? e.from;
            // a reply carries our tag, like [INQ-2026-0058], and must come from the same person
            const tag = e.subject.match(/\[(INQ-\d{4}-\d+)\]/)?.[1];
            const { rows: [original] } = await client.query(
                `select q.id from enquiries q where q.organization_id=$1 and q.reference=$2
                   and exists (select 1 from messages m where m.enquiry_id=q.id and m.direction='incoming'
                               and lower(m.from_email)=lower($3))`, [ORG, tag ?? "", fromEmail]);
            const enquiry = original ?? (await client.query(
                `insert into enquiries (organization_id, reference, subject)
                 values ($1, next_enquiry_reference($1), $2) returning id`, [ORG, e.subject])).rows[0];
            if (original) await client.query("update enquiries set has_new_reply=true where id=$1", [original.id]);

            const { rows: [message] } = await client.query(
                `insert into messages (organization_id, enquiry_id, direction, state, from_name,
                   from_email, to_email, subject, body, provider_message_id, sent_at)
                 values ($1,$2,'incoming','received',$3,$4,$5,$6,$7,$8,$9) returning id`,
                [ORG, enquiry.id, e.sender, fromEmail,
                    e.to, e.subject, e.html, id, e.date]);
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
            await client.query("rollback");
            throw err;
        } finally {
            client.release();
        }
    }

    // move the bookmark only after everything above was saved
    await db.query("update mailboxes set sync_cursor=$2, last_checked_at=now() where organization_id=$1",
        [ORG, String(started)]);
    return { saved, skipped: ids.length - saved };
}