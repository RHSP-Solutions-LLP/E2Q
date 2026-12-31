// Turns a saved quote into an email and sends it as a reply to the enquiry
import { db } from "@/lib/db";
import { cleanEmails, getReplyAllCc } from "@/lib/clarify";
import { mail } from "@/lib/mail";
import { getMailbox } from "@/lib/mailbox";
import { quoteHtml, splitSignOff } from "@/lib/quote-html";

const ORG = 1; // until we add login

const inr = (n: unknown) => `₹${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function sendQuote(quoteId: string, ccOverride?: string) {
    // mark it sent first, so a double click cannot send it twice
    const { rows: [q] } = await db.query(
        `update quotes set sent_at=now() where organization_id=$1 and id=$2 and sent_at is null
           and approval_status in ('not_needed', 'approved') returning *`, [ORG, quoteId]);
    if (!q) return;

    try {
        const { rows: lines } = await db.query("select * from quote_lines where quote_id=$1 order by id", [quoteId]);
        const { rows: [m] } = await db.query(
            `select m.provider_message_id as id, m.from_name, m.from_email, m.to_email, m.subject,
                e.reference, o.name as org_name, c.name as customer_name, p.name as contact_name
             from messages m
             join enquiries e on e.id = m.enquiry_id
             join organizations o on o.id = e.organization_id
             left join customers c on c.id = e.customer_id
             left join contacts p on p.id = e.contact_id
             where m.organization_id=$1 and m.enquiry_id=$2 and m.direction='incoming' order by m.id limit 1`,
            [ORG, q.enquiry_id]);

        const message = q.message ?? `Dear ${m.from_name || "Sir/Madam"},\n\nThank you for your enquiry. Please find our quotation below.\n\nRegards`;
        const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", {
            day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata",
        });
        const validTill = fmtDate(q.valid_until ?? new Date(q.sent_at.getTime() + q.valid_days * 86_400_000));
        const totals: [string, unknown][] = [["Subtotal", q.subtotal], [`GST ${Number(q.gst_rate)}%`, q.gst_amount], ["Grand total", q.grand_total]];

        const html = quoteHtml({
            orgName: m.org_name,
            reference: m.reference,
            version: Number(q.version),
            date: fmtDate(q.sent_at),
            validTill,
            customer: { company: m.customer_name, contact: m.contact_name ?? m.from_name, email: m.from_email },
            message,
            lines: lines.map((l) => ({
                name: l.name,
                sku: l.sku,
                quantity: Number(l.quantity),
                unit: l.unit ?? "",
                listPrice: Number(l.list_price),
                discountPercent: Number(l.discount_percent),
                lineTotal: Number(l.line_total),
            })),
            subtotal: Number(q.subtotal),
            gstRate: Number(q.gst_rate),
            gstAmount: Number(q.gst_amount),
            grandTotal: Number(q.grand_total),
        });

        // the same thing as plain text, for our own conversation view
        const [intro, sign] = splitSignOff(message);
        const text = [intro, "", `Quotation ${m.reference}`,
            ...lines.map((l) => `${l.name}: ${Number(l.quantity)} x ${inr(l.list_price)}, ${Number(l.discount_percent)}% off = ${inr(l.line_total)}`),
            ...totals.map(([label, value]) => `${label}: ${inr(value)}`), `Valid till ${validTill}.`,
            ...(sign ? ["", sign] : [])].join("\n");
        const subject = `Re: ${m.subject} [${m.reference}]`;

        // use explicit override or saved quotes.cc_email ("" = cleared); reply-all only if never saved (null)
        const cc = ccOverride !== undefined
            ? cleanEmails(ccOverride)
            : (q.cc_email !== null ? cleanEmails(q.cc_email) : await getReplyAllCc(q.enquiry_id, m.from_email));
        const fromEmail = (await getMailbox())?.email_address;
        if (!fromEmail) throw new Error("No mailbox is connected");
        const provider = await mail();
        await provider.sendReply(m.id, m.from_email, subject, text, html, cc || undefined);

        await db.query(
            `insert into messages (organization_id, enquiry_id, direction, state, from_email, to_email, cc_email, subject, body, sent_at)
             values ($1,$2,'outgoing','sent',$3,$4,$5,$6,$7,now())`, [ORG, q.enquiry_id, fromEmail, m.from_email, cc || null, subject, text]);
        await db.query("update enquiries set status='sent' where organization_id=$1 and id=$2", [ORG, q.enquiry_id]);
    } catch (err) {
        await db.query("update quotes set sent_at=null where id=$1", [quoteId]); // it did not go
        throw err;
    }
}