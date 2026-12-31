// Reads customers for the Customers screen
import { db } from "@/lib/db";

const ORG = 1; // until we add login

export type Customer = {
    id: string; name: string; account_number: string | null; industry: string | null; address: string | null;
    price_book: string | null; source: "import" | "enquiry"; is_active: boolean; emails: string | null;
};
export type Contact = { id: string; name: string; email: string; phone: string | null };

export async function listCustomers(q = "") {
    const { rows } = await db.query(
        `select c.id, c.name, c.account_number, c.industry, c.address, c.price_book, c.source, c.is_active,
                string_agg(p.email, ', ' order by p.id) as emails
         from customers c
         left join contacts p on p.organization_id = c.organization_id and p.customer_id = c.id
         where c.organization_id=$1
         group by c.id
         having c.name ilike $2 or c.account_number ilike $2 or string_agg(p.email, ' ') ilike $2
         order by c.is_active desc, (c.source = 'enquiry') desc, c.name`, [ORG, `%${q}%`]);
    return rows as Customer[];
}

// One customer with its contacts, for the side panel
export async function getCustomer(id: string) {
    if (!/^\d+$/.test(id)) return null;
    const { rows: [customer] } = await db.query(
        "select * from customers where organization_id=$1 and id=$2", [ORG, id]);
    if (!customer) return null;
    const { rows: contacts } = await db.query(
        "select id, name, email, phone from contacts where organization_id=$1 and customer_id=$2 order by id", [ORG, id]);
    return { ...(customer as Customer), contacts: contacts as Contact[] };
}