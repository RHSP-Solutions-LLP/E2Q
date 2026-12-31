// Settings > Data import
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canManageSettings } from "@/lib/permissions";
import { db } from "@/lib/db";
import UploadCard from "./UploadCard";

export const dynamic = "force-dynamic"; // always read fresh from the database

const ORG = 1; // until we add login
const CARDS = [
    { kind: "products", title: "1. Products", columns: "SKU, Name, Category, Type, Unit, Specifications, Lead time days" },
    { kind: "pricing", title: "2. Prices", columns: "SKU, Price book, List price, Valid from" },
    { kind: "customers", title: "3. Customers", columns: "Account number, Company, Contact name, Email, Phone, Address, Industry, Price book" },
];

export default async function DataImport() {
    const user = await requireUser();
    if (!canManageSettings(user.role)) redirect("/dashboard");
    // the newest upload of each kind
    const { rows } = await db.query(
        `select distinct on (kind) kind, file_name, imported_count, created_at
         from imports where organization_id=$1 order by kind, created_at desc`, [ORG]);

    const last = (kind: string) => {
        const r = rows.find((row) => row.kind === kind);
        if (!r) return "Nothing uploaded yet";
        const when = (r.created_at as Date).toLocaleString("en-IN",
            { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
        return `Last: ${r.file_name}, ${r.imported_count} rows, ${when}`;
    };

    return (
        <main className="mx-auto max-w-[1360px] py-8">
            <h1 className="text-xl font-semibold">Data import</h1>
            <p className="mt-1 text-sm text-muted">Upload in order: products, then prices, then customers.</p>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                {CARDS.map((c) => <UploadCard key={c.kind} {...c} last={last(c.kind)} />)}
            </div>
        </main>
    );
}