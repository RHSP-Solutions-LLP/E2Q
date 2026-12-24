// The clarification email: write it, save it, send it
import { db } from "@/lib/db";
import { writeClarification } from "@/lib/ai";
import { mail } from "@/lib/mail";

const ORG = 1; // until we add login

// the newest email we wrote for this enquiry (draft or sent)
export async function getClarification(enquiryId: string) {
    const { rows: [m] } = await db.query(
        `select id, state, to_email, subject, body, sent_at from messages
         where organization_id=$1 and enquiry_id=$2 and direction='outgoing' order by id desc limit 1`, [ORG, enquiryId]);
    return m as { id: string; state: "draft" | "sent"; to_email: string; subject: string; body: string; sent_at: Date | null } | undefined;
}

export async function writeDraft(enquiryId: string) {
    const { rows: [m] } = await db.query(
        `select m.from_name, m.from_email, m.to_email, m.subject, e.reference
         from messages m join enquiries e on e.id = m.enquiry_id
         where m.organization_id=$1 and m.enquiry_id=$2 and m.direction='incoming' order by m.sent_at limit 1`, [ORG, enquiryId]);

    // only items that still need something from the customer
    const { rows: items } = await db.query(
        `select l.customer_text as item,
                l.quantity is null as quantity_missing,
                case when l.product_id is null then l.missing_detail end as our_question,
                l.product_id is null and l.match_confidence = 0 as not_available,
                case when l.product_id is null then
                  (select json_agg(p.name) from match_candidates c join products p on p.id = c.product_id
                   where c.line_item_id = l.id) end as options
         from line_items l
         where l.organization_id=$1 and l.enquiry_id=$2 and (l.product_id is null or l.quantity is null)
         order by l.position`, [ORG, enquiryId]);
    if (!items.length) throw new Error("Nothing to ask: every item has a product and a quantity.");

    const body = await writeClarification({ name: m.from_name, items });
    const subject = `Re: ${m.subject} [${m.reference}]`;
    await db.query("delete from messages where organization_id=$1 and enquiry_id=$2 and state='draft'", [ORG, enquiryId]);
    await db.query(
        `insert into messages (organization_id, enquiry_id, direction, state, from_email, to_email, subject, body)
         values ($1,$2,'outgoing','draft',$3,$4,$5,$6)`, [ORG, enquiryId, m.to_email, m.from_email, subject, body]);
}

export async function saveDraft(draftId: string, body: string) {
    await db.query("update messages set body=$3 where organization_id=$1 and id=$2 and state='draft'", [ORG, draftId, body]);
}

export async function sendDraft(draftId: string, body: string) {
    // mark it sent first, so a double click cannot send it twice
    const { rows: [d] } = await db.query(
        `update messages set state='sent', sent_at=now(), body=$3
         where organization_id=$1 and id=$2 and state='draft' returning enquiry_id, to_email, subject`, [ORG, draftId, body]);
    if (!d) return;
    try {
        const { rows: [original] } = await db.query(
            `select provider_message_id as id from messages
             where organization_id=$1 and enquiry_id=$2 and direction='incoming' order by sent_at limit 1`, [ORG, d.enquiry_id]);
        const provider = await mail();
        await provider.sendReply(original.id, d.to_email, d.subject, body);
    } catch (err) {
        // it did not go, so it is a draft again
        await db.query("update messages set state='draft', sent_at=null where id=$1", [draftId]);
        throw err;
    }
    await db.query("update enquiries set status='awaiting_reply' where organization_id=$1 and id=$2", [ORG, d.enquiry_id]);
}