// Reads what the AI saved for one email
import { db } from "@/lib/db";

const ORG = 1; // until we add login

export async function getExtracted(providerMessageId: string) {
    const { rows: [e] } = await db.query(
        `select e.id, e.reference, e.status, e.type, e.intent, c.name as customer,
                p.name as contact, p.email, p.phone
         from messages m
         join enquiries e on e.id = m.enquiry_id
         left join customers c on c.id = e.customer_id
         left join contacts p on p.id = e.contact_id
         where m.organization_id=$1 and m.provider_message_id=$2`, [ORG, decodeURIComponent(providerMessageId)]);
    if (!e) return null;

    const { rows: items } = await db.query(
        `select l.id, l.position, l.customer_text, l.quantity, l.unit, l.missing_detail, f.quoted_text
         from line_items l
         left join extracted_fields f on f.line_item_id = l.id and f.field = 'item'
         where l.organization_id=$1 and l.enquiry_id=$2 order by l.position`, [ORG, e.id]);
    const { rows: fields } = await db.query(
        "select field, value from extracted_fields where organization_id=$1 and enquiry_id=$2 order by id", [ORG, e.id]);

    const all = (name: string) => fields.filter((f) => f.field === name).map((f) => f.value as string);
    return {
        enquiry: e,
        items,
        notes: [...all("note"), ...all("unread_file").map((n) => `Could not read the file ${n}. Please open it yourself.`)],
        delivery: {
            "Delivery date": all("delivery_date")[0],
            "Delivery address": all("delivery_address")[0],
            "Payment terms": all("payment_terms")[0],
        },
    };
}