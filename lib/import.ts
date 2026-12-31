// Copies an Excel file into the database, one row at a time
import * as XLSX from "xlsx";
import type { PoolClient } from "pg";
import { db } from "@/lib/db";
import { saveFile } from "@/lib/storage";
import { FREE } from "@/lib/customer";

const ORG = 1;  // until we add login
const USER = 1; // the admin, until we add login

export type Kind = "products" | "pricing" | "customers";
type Row = Record<string, unknown>;

const REQUIRED = {
    products: ["SKU", "Name", "Type"],
    pricing: ["SKU", "List price"],
    customers: ["Account number", "Company", "Contact name", "Email"],
};

const text = (row: Row, column: string) => String(row[column] ?? "").trim();

function need(row: Row, column: string) {
    const value = text(row, column);
    if (!value) throw new Error(`${column} is missing`);
    return value;
}

// Excel stores a date as a number; typed text may be 2027-01-15 or 15-01-2027
function toDate(value: unknown) {
    if (value === "" || value == null) return null;
    if (typeof value === "number") {
        const d = XLSX.SSF.parse_date_code(value);
        return `${d.y}-${d.m}-${d.d}`;
    }
    const s = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/); // day first
    if (!m) throw new Error(`Date not understood: ${s}`);
    return `${m[3]}-${m[2]}-${m[1]}`;
}

async function product(client: PoolClient, row: Row, importId: string) {
    const sku = need(row, "SKU");
    if (!/^\d{8,10}$/.test(sku)) throw new Error("SKU must be 8 to 10 digits");
    const type = need(row, "Type").toLowerCase();
    if (type !== "manufactured" && type !== "traded") throw new Error("Type must be Manufactured or Traded");
    const lead = text(row, "Lead time days");

    await client.query(
        `insert into products (organization_id, import_id, sku, name, category, item_type, unit, specs, lead_time_days)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         on conflict (organization_id, sku) do update set import_id=excluded.import_id, name=excluded.name,
           category=excluded.category, item_type=excluded.item_type, unit=excluded.unit, specs=excluded.specs,
           lead_time_days=excluded.lead_time_days, embedding=null`,
        [ORG, importId, sku, need(row, "Name"), text(row, "Category") || null, type, text(row, "Unit") || "pcs",
            JSON.stringify({ text: text(row, "Specifications") }), lead ? Number(lead) : null]);
}

async function price(client: PoolClient, row: Row, importId: string) {
    const sku = need(row, "SKU");
    const amount = Number(need(row, "List price").replace(/[₹,\s]/g, ""));
    if (!Number.isFinite(amount) || amount < 0) throw new Error("List price is not a number");
    const book = text(row, "Price book") || "Standard";
    const from = toDate(row["Valid from"]);

    const { rows: [p] } = await client.query(
        "select id from products where organization_id=$1 and sku=$2", [ORG, sku]);
    if (!p) throw new Error("No product with this SKU. Upload products first");

    // no date given: change the current price instead of adding another one
    if (!from) {
        const changed = await client.query(
            `update product_prices set list_price=$3, import_id=$4 where id =
               (select id from product_prices where product_id=$1 and price_book=$2 order by valid_from desc limit 1)`,
            [p.id, book, amount, importId]);
        if (changed.rowCount) return;
    }
    await client.query(
        `insert into product_prices (organization_id, import_id, product_id, price_book, list_price, valid_from)
         values ($1,$2,$3,$4,$5,coalesce($6, current_date))
         on conflict (product_id, price_book, valid_from) do update
           set list_price=excluded.list_price, import_id=excluded.import_id`,
        [ORG, importId, p.id, book, amount, from]);
}
async function customer(client: PoolClient, row: Row, importId: string) {
    const company = need(row, "Company");
    const account = text(row, "Account number") || null;
    let email = text(row, "Email").toLowerCase();
    let name = text(row, "Contact name");
    if (email || name) { // a contact needs both
        email = need(row, "Email").toLowerCase();
        name = need(row, "Contact name");
        if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error("Email is not valid");
    }
    const domain = email.split("@")[1];
    const find = async (sql: string, value: string) =>
        (await client.query(sql, [ORG, value])).rows[0] as { id: string } | undefined;

    // 1. same account number
    let c = account ? await find("select id from customers where organization_id=$1 and account_number=$2", account) : undefined;
    // if the row has an account number, only a company without one can be the same
    const free = account ? "and c.account_number is null" : "";
    // 2. the company this person is saved under
    if (!c && email) c = await find(
        `select c.id from contacts p join customers c on c.id = p.customer_id
         where p.organization_id=$1 and lower(p.email)=$2 ${free}`, email);
    // 3. same company name
    if (!c) c = await find(
        `select c.id from customers c where c.organization_id=$1 and lower(c.name)=lower($2) ${free} order by c.id limit 1`, company);

    const values = [company, account, text(row, "Address") || null, text(row, "Industry") || null,
        text(row, "Price book") || null, !domain || FREE.includes(domain) ? null : domain, importId];
    if (c) {
        // a blank account number never erases the one we have
        await client.query(
            `update customers set name=$3, account_number=coalesce($4, account_number), address=$5, industry=$6,
               price_book=$7, email_domain=coalesce($8, email_domain), import_id=$9, updated_at=now()
             where organization_id=$1 and id=$2`, [ORG, c.id, ...values]);
    } else {
        c = await client.query(
            `insert into customers (organization_id, name, account_number, address, industry, price_book,
               email_domain, import_id, source) values ($1,$2,$3,$4,$5,$6,$7,$8,'import') returning id`,
            [ORG, ...values]).then((r) => r.rows[0] as { id: string });
    }
    if (email) await client.query(
        `insert into contacts (organization_id, customer_id, name, email, phone) values ($1,$2,$3,$4,$5)
         on conflict (organization_id, lower(email)) do update
           set customer_id=excluded.customer_id, name=excluded.name, phone=excluded.phone`,
        [ORG, c!.id, name, email, text(row, "Phone") || null]);
}

const SAVE = { products: product, pricing: price, customers: customer };
// what makes two rows of one file "the same"
const KEY = {
    products: (r: Row) => text(r, "SKU"),
    pricing: (r: Row) => text(r, "SKU") && `${text(r, "SKU")}|${text(r, "Price book") || "Standard"}|${text(r, "Valid from")}`,
    customers: (r: Row) => text(r, "Email").toLowerCase(),
};

export async function importFile(kind: Kind, fileName: string, data: Buffer) {
    if (!/\.(xlsx|csv)$/i.test(fileName)) throw new Error("Only .xlsx and .csv files are accepted");
    const book = XLSX.read(data, /\.csv$/i.test(fileName) ? { raw: true } : {});
    const rows = XLSX.utils.sheet_to_json<Row>(book.Sheets[book.SheetNames[0]], { defval: "" });
    if (!rows.length) throw new Error("The file has no rows");
    const missing = REQUIRED[kind].filter((column) => !(column in rows[0]));
    if (missing.length) throw new Error(`Missing columns: ${missing.join(", ")}`);

    const key = await saveFile(data);
    const client = await db.connect();
    const skipped: { row: number; identifier: string; reason: string }[] = [];
    try {
        await client.query("begin");
        const { rows: [log] } = await client.query(
            `insert into imports (organization_id, kind, file_name, storage_key, imported_by)
             values ($1,$2,$3,$4,$5) returning id`, [ORG, kind, fileName, key, USER]);

        const seen = new Set<string>();
        for (const row of rows) {
            const line = (row as { __rowNum__: number }).__rowNum__ + 1; // the row number seen in Excel
            const identifier = KEY[kind](row);
            await client.query("savepoint one_row"); // a bad row is undone alone
            try {
                if (identifier && seen.has(identifier)) throw new Error("Repeated in this file");
                await SAVE[kind](client, row, log.id);
                seen.add(identifier);
            } catch (err) {
                await client.query("rollback to savepoint one_row");
                const reason = (err as Error).message;
                skipped.push({ row: line, identifier, reason });
                await client.query(
                    `insert into import_skipped_rows (organization_id, import_id, row_number, identifier, reason)
                     values ($1,$2,$3,$4,$5)`, [ORG, log.id, line, identifier || null, reason]);
            }
        }
        const imported = rows.length - skipped.length;
        await client.query("update imports set imported_count=$2, skipped_count=$3 where id=$1",
            [log.id, imported, skipped.length]);
        await client.query("commit");
        return { imported, skipped };
    } catch (err) {
        await client.query("rollback");
        throw err;
    } finally {
        client.release();
    }
}