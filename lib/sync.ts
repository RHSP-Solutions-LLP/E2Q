// WHAT: Fetches recent emails from the connected mailbox and saves any new ones into PostgreSQL.
// WHEN: Runs when GET /api/sync calls syncEmails().
// USES: lib/db.ts, lib/mail.ts, and the enquiries, messages, and attachments tables (plus next_enquiry_reference) in PostgreSQL.
// USED BY: app/api/sync/route.ts

import { db } from "@/lib/db";
import { mail } from "@/lib/mail";

const ORG = 1; // until we add login

// Loops through the latest inbox emails, skips ones already saved, and inserts each new email in one database transaction
export async function syncEmails() {
    const provider = await mail();
    const list = await provider.listEmails();
    if (!list) return null;
    let saved = 0;

    for (const { id } of list) {
        // $1 and $2 are placeholders filled by [ORG, id] to safely pass values into SQL (prevents SQL injection)
        const seen = await db.query(
            "select 1 from messages where organization_id=$1 and provider_message_id=$2", [ORG, id]);
        if (seen.rowCount) continue;
        const e = await provider.getEmail(id);
        if (!e) continue;

        // Borrow one dedicated database connection so all inserts below run together inside one transaction
        const client = await db.connect();
        try {
            // A transaction groups multiple SQL writes so they either all succeed (commit) or all undo (rollback)
            await client.query("begin"); // all rows are saved, or none
            // returning id sends back the new row's ID right away so the next insert can link to it
            const { rows: [enquiry] } = await client.query(
                `insert into enquiries (organization_id, reference, subject)
                 values ($1, next_enquiry_reference($1), $2) returning id`, [ORG, e.subject]);
            const { rows: [message] } = await client.query(
                `insert into messages (organization_id, enquiry_id, direction, state, from_name,
                   from_email, to_email, subject, body, provider_message_id, sent_at)
                 values ($1,$2,'incoming','received',$3,$4,$5,$6,$7,$8,$9) returning id`,
                [ORG, enquiry.id, e.sender, e.from.match(/<(.*)>/)?.[1] ?? e.from,
                    e.to, e.subject, e.html, id, e.date]);
            for (const a of e.attachments)
                await client.query(
                    `insert into attachments (organization_id, message_id, file_name, file_type, size_bytes, storage_key)
                     values ($1,$2,$3,$4,$5,$6)`, [ORG, message.id, a.name, a.type, a.size, a.partId]);
            // Permanently save everything written since "begin"
            await client.query("commit");
            saved++;
        } catch (err) {
            // Undo everything written since "begin" if any step failed
            await client.query("rollback");
            throw err;
        } finally {
            // Always give the borrowed connection back to the pool so the app doesn't run out of connections
            client.release();
        }
    }
    return { saved, skipped: list.length - saved };
}