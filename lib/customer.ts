// Finds who sent the enquiry, or adds them if they are new
import type { PoolClient } from "pg";

// addresses anyone can create, so the domain says nothing about the company
export const FREE = ["gmail.com", "yahoo.com", "yahoo.co.in", "outlook.com", "hotmail.com", "live.com", "rediffmail.com", "icloud.com"];

type Sender = { email: string; name: string | null; company: string | null; phone: string | null; address: string | null };

export async function findOrAddContact(client: PoolClient, org: number, s: Sender) {
    // 1. Do we already know this person?
    const { rows: [known] } = await client.query(
        "select id, customer_id from contacts where organization_id=$1 and lower(email)=lower($2)", [org, s.email]);
    if (known) return { contactId: known.id as string, customerId: known.customer_id as string };

    // 2. Do we know their company from the email domain?
    const domain = s.email.split("@")[1]?.toLowerCase() ?? "";
    const own = domain && !FREE.includes(domain) ? domain : null;
    let { rows: [customer] } = await client.query(
        "select id from customers where organization_id=$1 and email_domain=$2 limit 1", [org, own]);

    // 3. New company
    if (!customer) {
        ({ rows: [customer] } = await client.query(
            `insert into customers (organization_id, name, address, email_domain, source)
             values ($1,$2,$3,$4,'enquiry') returning id`,
            [org, s.company ?? s.name ?? s.email, s.address, own]));
    }

    // 4. New person at that company
    const { rows: [contact] } = await client.query(
        `insert into contacts (organization_id, customer_id, name, email, phone)
         values ($1,$2,$3,$4,$5) returning id`,
        [org, customer.id, s.name ?? s.email, s.email, s.phone]);
    return { contactId: contact.id as string, customerId: customer.id as string };
}