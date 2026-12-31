// Everything the enquiry screen needs from the database
import { db } from "@/lib/db";

const ORG = 1; // until we add login

// today's Standard price of a product
const PRICE = `(select list_price from product_prices pp where pp.product_id = p.id and pp.price_book = 'Standard'
    and pp.valid_from <= current_date and (pp.valid_until is null or pp.valid_until >= current_date)
    order by pp.valid_from desc limit 1) as price`;

export type Product = { id: string; sku: string; name: string; price: string | null; confidence?: string };

export async function getEnquiry(providerMessageId: string) {
    const { rows: [e] } = await db.query(
        `select e.id, e.reference, e.status, e.type, e.intent, e.priority, c.name as customer, c.source as customer_source,
                p.name as contact, p.email, p.phone,
                rel.id as related_id, rel.reference as related_ref, rel.status as related_status,
                (select rm.provider_message_id from messages rm
                  where rm.enquiry_id = rel.id and rm.direction = 'incoming' order by rm.id limit 1) as related_email_id
         from messages m
         join enquiries e on e.id = m.enquiry_id
         left join customers c on c.id = e.customer_id
         left join contacts p on p.id = e.contact_id
         left join enquiries rel on rel.id = e.related_enquiry_id and rel.organization_id = e.organization_id
         where m.organization_id=$1 and m.provider_message_id=$2`, [ORG, decodeURIComponent(providerMessageId)]);
    if (!e) return null;

    const { rows: lines } = await db.query(
        `select id, position, customer_text, quantity, unit, missing_detail, product_id,
                match_confidence, confirmed_at
         from line_items where organization_id=$1 and enquiry_id=$2 order by position`, [ORG, e.id]);
    // the options the AI saved, plus the product already picked
    const { rows: options } = await db.query(
        `select c.line_item_id, p.id, p.sku, p.name, c.confidence, ${PRICE}
         from match_candidates c
         join products p on p.id = c.product_id
         join line_items l on l.id = c.line_item_id
         where l.organization_id=$1 and l.enquiry_id=$2 order by c.confidence desc`, [ORG, e.id]);
    const { rows: picked } = await db.query(
        `select l.id as line_item_id, p.id, p.sku, p.name, ${PRICE}
         from line_items l join products p on p.id = l.product_id
         where l.organization_id=$1 and l.enquiry_id=$2`, [ORG, e.id]);

    // each value the AI read, and where it found it
    const { rows: fields } = await db.query(
        `select f.field, f.value, f.quoted_text, f.confidence, a.file_name
         from extracted_fields f left join attachments a on a.id = f.attachment_id
         where f.organization_id=$1 and f.enquiry_id=$2 order by f.id`, [ORG, e.id]);

    return {
        enquiry: e,
        lines: lines.map((l) => ({
            ...l,
            options: options.filter((o) => o.line_item_id === l.id) as Product[],
            product: picked.find((p) => p.line_item_id === l.id) as Product | undefined,
        })),
        notes: fields.filter((f) => f.field === "note" || f.field === "unread_file")
            .map((f) => f.field === "note" ? f.value as string : `Could not read the file ${f.value}. Please open it yourself.`),
        fields: fields.filter((f) => f.field !== "note" && f.field !== "unread_file"),
    };
}

// For "search another product"
export async function findProducts(q: string) {
    const { rows } = await db.query(
        `select p.id, p.sku, p.name, ${PRICE} from products p
         where p.organization_id=$1 and p.is_active and (p.name ilike $2 or p.sku ilike $2)
         order by p.name limit 8`, [ORG, `%${q}%`]);
    return rows as Product[];
}