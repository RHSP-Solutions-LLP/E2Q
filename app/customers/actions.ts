"use server";
// What the buttons on the Customers screen do
import type { PoolClient } from "pg";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canManageCustomers } from "@/lib/permissions";
import { db } from "@/lib/db";
import { FREE } from "@/lib/customer";

const ORG = 1; // until we add login

// all steps are saved, or none
async function inTransaction(steps: (client: PoolClient) => Promise<void>) {
    const client = await db.connect();
    try {
        await client.query("begin");
        await steps(client);
        await client.query("commit");
    } catch (err) {
        await client.query("rollback");
        throw err;
    } finally {
        client.release();
    }
}

// Saves the side panel, for both a new and an existing customer
export async function saveCustomer(form: FormData) {
    const user = await requireUser();
    if (!canManageCustomers(user.role)) redirect("/dashboard");
    const id = String(form.get("id") ?? "");
    const value = (field: string) => String(form.get(field) ?? "").trim() || null;
    const list = (field: string) => form.getAll(field).map((v) => String(v).trim());
    const [ids, names, emails, phones, remove] =
        [list("contact_id"), list("contact_name"), list("email"), list("phone"), list("remove")];
    let error = "";

    try {
        await inTransaction(async (client) => {
            const name = value("name");
            if (!name) throw new Error("Company name is required");
            const values = [name, value("account_number"), value("industry"), value("address"), value("price_book")];
            let customerId = id;
            if (id) await client.query(
                `update customers set name=$3, account_number=$4, industry=$5, address=$6, price_book=$7,
                   updated_at=now() where organization_id=$1 and id=$2`, [ORG, id, ...values]);
            else ({ rows: [{ id: customerId }] } = await client.query(
                `insert into customers (organization_id, name, account_number, industry, address, price_book, source)
                 values ($1,$2,$3,$4,$5,$6,'import') returning id`, [ORG, ...values]));

            for (const [i, contactId] of ids.entries()) {
                if (contactId && remove.includes(contactId)) {
                    await client.query("update enquiries set contact_id=null where organization_id=$1 and contact_id=$2",
                        [ORG, contactId]);
                    await client.query("delete from contacts where organization_id=$1 and id=$2 and customer_id=$3",
                        [ORG, contactId, customerId]);
                    continue;
                }
                if (!contactId && !names[i] && !emails[i] && !phones[i]) continue; // the empty "new contact" row
                if (!names[i] || !emails[i]) throw new Error("Each contact needs a name and an email");
                const contact = [ORG, customerId, names[i], emails[i].toLowerCase(), phones[i] || null];
                if (contactId) await client.query(
                    `update contacts set name=$3, email=$4, phone=$5
                     where organization_id=$1 and customer_id=$2 and id=$6`, [...contact, contactId]);
                else await client.query(
                    "insert into contacts (organization_id, customer_id, name, email, phone) values ($1,$2,$3,$4,$5)", contact);
            }

            // the company's email domain, so a new colleague is recognised (Gmail etc. do not count)
            await client.query(
                `update customers set email_domain = (select split_part(lower(email), '@', 2) from contacts
                   where customer_id=$2 and split_part(lower(email), '@', 2) <> all($3) order by id limit 1)
                 where organization_id=$1 and id=$2`, [ORG, customerId, FREE]);
        });
    } catch (err) {
        console.error(err);
        const e = err as { code?: string; message: string };
        error = e.code === "23505" ? "That email or account number is already used" : e.message;
    }

    if (error) redirect(`/customers?${id ? `edit=${id}` : "add=1"}&error=${encodeURIComponent(error)}`);
    revalidatePath("/customers");
    redirect("/customers");
}

// Deactivate or activate: nothing is removed
export async function setActive(form: FormData) {
    const user = await requireUser();
    if (!canManageCustomers(user.role)) redirect("/dashboard");
    await db.query("update customers set is_active=$3, updated_at=now() where organization_id=$1 and id=$2",
        [ORG, String(form.get("id")), form.get("active") === "true"]);
    revalidatePath("/customers");
}

// Delete forever. Old enquiries and emails stay, but no longer point to a customer.
export async function deleteCustomer(form: FormData) {
    const user = await requireUser();
    if (!canManageCustomers(user.role)) redirect("/dashboard");
    const id = String(form.get("id"));
    await inTransaction(async (client) => {
        const run = (sql: string) => client.query(sql, [ORG, id]);
        await run(`update enquiries set contact_id=null where organization_id=$1
                   and contact_id in (select id from contacts where customer_id=$2)`);
        await run("update enquiries set customer_id=null where organization_id=$1 and customer_id=$2");
        await run(`delete from match_candidates where organization_id=$1
                   and rule_id in (select id from rules where customer_id=$2)`);
        await run("delete from rules where organization_id=$1 and customer_id=$2");
        await run("delete from contacts where organization_id=$1 and customer_id=$2");
        await run("delete from customers where organization_id=$1 and id=$2");
    });
    revalidatePath("/customers");
}