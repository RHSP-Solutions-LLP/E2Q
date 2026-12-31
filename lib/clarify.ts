// The clarification email: write it, save it, send it
import { db } from "@/lib/db";
import { writeClarification } from "@/lib/ai";
import { mail } from "@/lib/mail";
import { getMailbox } from "@/lib/mailbox";

const ORG = 1; // until we add login

const parseEmails = (value?: string | null) =>
    [...(value ?? "").matchAll(/[^\s<>,;"']+@[^\s<>,;"']+/g)].map((m) => m[0].toLowerCase());

export const cleanEmails = (value?: string | null) =>
    [...new Set(parseEmails(value))].join(", ");

// Everyone from From/To/Cc on this enquiry except To and our own mailbox
export async function getReplyAllCc(enquiryId: string, toEmail: string) {
    const exclude = new Set(parseEmails(toEmail));
    const box = await getMailbox();
    if (box?.email_address) exclude.add(box.email_address.trim().toLowerCase());

    const { rows } = await db.query(
        `select from_email, to_email, cc_email from messages
         where organization_id=$1 and enquiry_id=$2`, [ORG, enquiryId]);
    const seen = new Set<string>();
    const cc: string[] = [];
    for (const r of rows) {
        for (const addr of [...parseEmails(r.from_email), ...parseEmails(r.to_email), ...parseEmails(r.cc_email)]) {
            if (exclude.has(addr) || seen.has(addr)) continue;
            seen.add(addr);
            cc.push(addr);
        }
    }
    return cc.join(", ");
}

// the newest email we wrote for this enquiry (draft or sent)
export async function getClarification(enquiryId: string) {
    const { rows: [m] } = await db.query(
        `select id, state, to_email, cc_email, subject, body, sent_at from messages
         where organization_id=$1 and enquiry_id=$2 and direction='outgoing' order by id desc limit 1`, [ORG, enquiryId]);
    return m as {
        id: string; state: "draft" | "sent"; to_email: string; cc_email: string | null;
        subject: string; body: string; sent_at: Date | null;
    } | undefined;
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
    const fromEmail = (await getMailbox())?.email_address;
    if (!fromEmail) throw new Error("No mailbox is connected");
    const cc = await getReplyAllCc(enquiryId, m.from_email);
    await db.query("delete from messages where organization_id=$1 and enquiry_id=$2 and state='draft'", [ORG, enquiryId]);
    await db.query(
        `insert into messages (organization_id, enquiry_id, direction, state, from_email, to_email, cc_email, subject, body)
         values ($1,$2,'outgoing','draft',$3,$4,$5,$6,$7)`, [ORG, enquiryId, fromEmail, m.from_email, cc || null, subject, body]);
}

export async function saveDraft(draftId: string, body: string, cc?: string) {
    await db.query(
        "update messages set body=$3, cc_email=coalesce($4, cc_email) where organization_id=$1 and id=$2 and state='draft'",
        [ORG, draftId, body, cc === undefined ? null : cleanEmails(cc)]);
}

export async function sendDraft(draftId: string, body: string, cc?: string) {
    // mark it sent first, so a double click cannot send it twice
    const { rows: [d] } = await db.query(
        `update messages set state='sent', sent_at=now(), body=$3,
           cc_email = case when $4::boolean then nullif($5, '') else cc_email end
         where organization_id=$1 and id=$2 and state='draft'
         returning enquiry_id, to_email, cc_email, subject`,
        [ORG, draftId, body, cc !== undefined, cleanEmails(cc)]);
    if (!d) return;
    try {
        const { rows: [original] } = await db.query(
            `select provider_message_id as id from messages
             where organization_id=$1 and enquiry_id=$2 and direction='incoming' order by sent_at limit 1`, [ORG, d.enquiry_id]);
        const provider = await mail();
        await provider.sendReply(original.id, d.to_email, d.subject, body, undefined, d.cc_email ?? undefined);
    } catch (err) {
        // it did not go, so it is a draft again
        await db.query("update messages set state='draft', sent_at=null where id=$1", [draftId]);
        throw err;
    }
    await db.query("update enquiries set status='awaiting_reply' where organization_id=$1 and id=$2", [ORG, d.enquiry_id]);
}