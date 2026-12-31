// Reads customers' replies and updates the items they answered
import { db } from "@/lib/db";
import { isBusy, readReply } from "@/lib/ai";
import { isSent } from "@/lib/lock";
import { htmlToText, readAttachment, type Part } from "@/lib/files";
import { readSaved } from "@/lib/storage";

const ORG = 1; // until we add login

export async function readReplies() {
    // a reply = an incoming email that is not the first one of its enquiry
    const { rows } = await db.query(
        `select m.id, m.enquiry_id, m.body from messages m
         where m.organization_id=$1 and m.direction='incoming' and m.ai_read_at is null and m.ai_attempts < 3
           and exists (select 1 from messages p where p.enquiry_id=m.enquiry_id and p.direction='incoming' and p.id < m.id)
         order by m.id limit 5`, [ORG]);
    for (const m of rows) {
        try {
            await readOne(m);
        } catch (err) {
            if (isBusy(err)) { // Gemini is busy; retry later without spending an attempt
                console.warn(`Reply ${m.id}: Gemini busy, will retry`);
                continue;
            }
            console.error(`Reply ${m.id}:`, err);
            const { rows: [r] } = await db.query(
                "update messages set ai_attempts = ai_attempts + 1 where id=$1 returning ai_attempts", [m.id]);
            if (r.ai_attempts === 3) await db.query( // give up, and ask a person
                `insert into extracted_fields (organization_id, enquiry_id, field, value, message_id)
                 values ($1,$2,'note','Could not read the customer reply. Please open it yourself.',$3)`,
                [ORG, m.enquiry_id, m.id]);
        }
    }
}

async function readOne(m: { id: string; enquiry_id: string; body: string }) {
    if (await isSent(m.enquiry_id)) {
        // quotation is final: flag the reply, skip AI and do not change items or status
        await db.query("update enquiries set has_new_reply=true where organization_id=$1 and id=$2", [ORG, m.enquiry_id]);
        await db.query("update messages set ai_read_at=now() where organization_id=$1 and id=$2", [ORG, m.id]);
        return;
    }
    const { rows: items } = await db.query(
        `select id, position, customer_text, quantity, missing_detail, product_id from line_items
         where organization_id=$1 and enquiry_id=$2 order by position`, [ORG, m.enquiry_id]);
    const { rows: [ours] } = await db.query(
        `select body from messages where organization_id=$1 and enquiry_id=$2 and direction='outgoing' and state='sent'
         order by sent_at desc limit 1`, [ORG, m.enquiry_id]);

    const parts: Part[] = [{
        text: `OUR EMAIL:\n${ours?.body ?? "(none)"}\n\nITEMS:\n${JSON.stringify(items.map((i) => ({
            line: i.position, text: i.customer_text, quantity: i.quantity, our_question: i.missing_detail,
        })))}\n\nCUSTOMER REPLY:\n${htmlToText(m.body)}`,
    }];
    const { rows: files } = await db.query(
        "select file_name, storage_key from attachments where organization_id=$1 and message_id=$2", [ORG, m.id]);
    const notes: string[] = [];
    for (const f of files) {
        const read = f.storage_key.startsWith("storage/")
            ? await readAttachment(f.file_name, await readSaved(f.storage_key)).catch(() => null)
            : null;
        if (read) parts.push(...read);
        else notes.push(`Could not read the file ${f.file_name} in their reply. Please open it yourself.`);
    }

    const result = await readReply(parts);
    notes.push(...result.notes);

    const client = await db.connect();
    try {
        await client.query("begin");
        for (const c of result.changes) {
            const line = items.find((i) => i.position === c.line);
            if (!line) continue;
            if (c.remove) {
                await client.query("delete from match_candidates where line_item_id=$1", [line.id]);
                await client.query(
                    `delete from quote_lines ql using quotes q
                     where ql.quote_id = q.id and ql.line_item_id = $1 and q.sent_at is null`, [line.id]);
                await client.query("update extracted_fields set line_item_id=null where line_item_id=$1", [line.id]);
                await client.query("delete from line_items where id=$1", [line.id]);
                notes.push(`Customer dropped "${line.customer_text}" (they wrote: "${c.quoted_text}")`);
                continue;
            }
            const text = c.description?.trim();
            const changed = !!text && text !== line.customer_text;
            const quantity = c.quantity && c.quantity > 0 ? c.quantity : null;
            if (!changed && !quantity) continue;

            if (quantity) await client.query(
                `update line_items set quantity=$2, missing_detail = case when product_id is null
                   then nullif(regexp_replace(missing_detail, 'Quantity not given( \\| )?', ''), '') end
                 where id=$1`, [line.id, quantity]);
            if (changed) { // new details, so match this item again
                await client.query("delete from match_candidates where line_item_id=$1", [line.id]);
                await client.query(
                    `update line_items set customer_text=$2, product_id=null, match_confidence=null, confirmed_at=null,
                       missing_detail = case when quantity is null then 'Quantity not given' end where id=$1`, [line.id, text]);
            }
            await client.query(
                `insert into extracted_fields (organization_id, enquiry_id, field, value, message_id, line_item_id, quoted_text)
                 values ($1,$2,'Reply',$3,$4,$5,$6)`,
                [ORG, m.enquiry_id, `${text ?? line.customer_text} x ${quantity ?? (line.quantity ? Number(line.quantity) : "?")}`,
                    m.id, line.id, c.quoted_text]);
        }
        for (const note of notes) await client.query(
            `insert into extracted_fields (organization_id, enquiry_id, field, value, message_id)
             values ($1,$2,'note',$3,$4)`, [ORG, m.enquiry_id, note, m.id]);

        // an unsent draft is out of date now
        await client.query("delete from messages where organization_id=$1 and enquiry_id=$2 and state='draft'", [ORG, m.enquiry_id]);
        await client.query("update messages set ai_read_at=now() where id=$1", [m.id]);
        await client.query(
            "update enquiries set status='needs_clarification', has_new_reply=true where id=$1", [m.enquiry_id]);
        await client.query("commit");
    } catch (err) {
        await client.query("rollback");
        throw err;
    } finally {
        client.release();
    }
}