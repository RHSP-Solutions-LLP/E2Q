// Downloads all customers as Excel, with the same columns the upload reads
import * as XLSX from "xlsx";
import { getUser } from "@/lib/auth";
import { canManageCustomers } from "@/lib/permissions";
import { db } from "@/lib/db";

const ORG = 1; // until we add login
const COLUMNS = ["Account number", "Company", "Contact name", "Email", "Phone", "Address", "Industry", "Price book"];

export async function GET() {
    const user = await getUser();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!canManageCustomers(user.role)) return Response.json({ error: "Forbidden" }, { status: 403 });
    // one row per contact; a company with no contact still gets one row
    const { rows } = await db.query(
        `select c.account_number as "Account number", c.name as "Company", p.name as "Contact name",
                p.email as "Email", p.phone as "Phone", c.address as "Address", c.industry as "Industry",
                c.price_book as "Price book"
         from customers c
         left join contacts p on p.organization_id = c.organization_id and p.customer_id = c.id
         where c.organization_id=$1 order by c.name, p.id`, [ORG]);

    const sheet = XLSX.utils.json_to_sheet(rows, { header: COLUMNS });
    sheet["!cols"] = COLUMNS.map(() => ({ wch: 22 })); // column width
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Customers");
    const file = XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;

    return new Response(new Uint8Array(file), {
        headers: {
            "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": 'attachment; filename="customers.xlsx"',
        },
    });
}