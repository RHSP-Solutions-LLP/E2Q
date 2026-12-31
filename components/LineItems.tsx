// The right side of the enquiry page: one card per item, with quantity, price and total
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { chooseProduct } from "@/app/enquiries/[id]/actions";
import QtyBox from "@/components/QtyBox";
import { db } from "@/lib/db";
import { findProducts, type getEnquiry, type Product } from "@/lib/enquiry";
import { isSent } from "@/lib/lock";
import Link from "next/link";
type Data = NonNullable<Awaited<ReturnType<typeof getEnquiry>>>;
type Line = Data["lines"][number];

const ORG = 1; // until we add login

const money = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const rupees = (price: string | null | undefined) => price ? money(Number(price)) : "No price";
// quantity x price, or 0 while either is missing
const total = (l: Line) => Number(l.quantity ?? 0) * Number(l.product?.price ?? 0);

// Saves the quantity typed in a row
async function saveQuantity(form: FormData) {
    "use server";
    const line = String(form.get("line"));
    const { rows: [item] } = await db.query(
        "select enquiry_id from line_items where organization_id=$1 and id=$2", [ORG, line]);
    if (item && await isSent(item.enquiry_id)) redirect(`/quotes/${item.enquiry_id}`);
    const quantity = Number(form.get("quantity"));
    if (!(quantity > 0 && quantity < 1e9)) return;
    await db.query(
        `update line_items set quantity=$3,
           missing_detail = case when product_id is null
             then nullif(regexp_replace(missing_detail, 'Quantity not given( \\| )?', ''), '') end
         where organization_id=$1 and id=$2`, [ORG, line, quantity]);
    // an unsent draft may still ask for the quantity, so throw it away
    await db.query(
        `delete from messages where organization_id=$1 and state='draft'
           and enquiry_id = (select enquiry_id from line_items where organization_id=$1 and id=$2)`, [ORG, line]);
    revalidatePath("/enquiries/[id]", "page");
}

const SHAPES = {
    info: { color: "text-green-600", label: "Match details", path: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.25 8.5h2.5V17h-2.5zM12 6.2a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z" },
    warning: { color: "text-amber-500", label: "Something is missing", path: "M10.3 3.4 1.8 18.2A2 2 0 0 0 3.5 21h17a2 2 0 0 0 1.7-2.8L13.7 3.4a2 2 0 0 0-3.4 0zM10.8 9h2.4v5.5h-2.4zM12 15.8a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8z" },
    stop: { color: "text-red-600", label: "No product found", path: "M7.9 2h8.2L22 7.9v8.2L16.1 22H7.9L2 16.1V7.9zm.9 5.2L7.2 8.8l3.2 3.2-3.2 3.2 1.6 1.6 3.2-3.2 3.2 3.2 1.6-1.6-3.2-3.2 3.2-3.2-1.6-1.6-3.2 3.2z" },
};

// An icon. Click it to read the message.
function Icon({ kind, children }: { kind: keyof typeof SHAPES; children: React.ReactNode }) {
    const { color, label, path } = SHAPES[kind];
    return (
        <details name="info" className="relative">
            <summary title={label} aria-label={label}
                className={`cursor-pointer list-none [&::-webkit-details-marker]:hidden ${color}`}>
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" fillRule="evenodd" clipRule="evenodd"><path d={path} /></svg>
            </summary>
            <div className="absolute right-0 z-10 mt-1 w-64 rounded-xl border border-outline bg-white p-3 text-xs shadow-soft">
                {children}
            </div>
        </details>
    );
}

// One product with its price and a Choose button
function Option({ line, p }: { line: string; p: Product }) {
    return (
        <form action={chooseProduct} className="flex items-center justify-between gap-3 rounded-xl border border-outline p-3">
            <input type="hidden" name="line" value={line} />
            <input type="hidden" name="product" value={p.id} />
            <div className="min-w-0">
                <p className="font-medium">{p.name}</p>
                <p className="text-xs text-muted">
                    {p.sku} · {rupees(p.price)}{p.confidence && ` · AI ${Number(p.confidence)}%`}
                </p>
            </div>
            <button className="shrink-0 rounded-full bg-ink px-4 py-2 text-xs font-medium text-white">Choose</button>
        </form>
    );
}

async function Row({ l, search }: { l: Line; search: { line?: string; q?: string } }) {
    const searching = search.line === l.id;
    const results = searching && search.q?.trim() ? await findProducts(search.q.trim()) : null;

    const tried = l.match_confidence !== null;
    const notFound = !l.product && tried && !l.options.length;
    const warnings = [
        !l.quantity && "Quantity not given",
        !l.confirmed_at && l.missing_detail !== "Quantity not given" && l.missing_detail,
        !l.product && l.options.length > 0 && "Please choose a product",
    ].filter(Boolean);

    return (
        <div className="rounded-2xl border border-outline p-4">
            <div className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-elevated text-xs font-semibold">{l.position}</span>
                <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold">{l.product?.name ?? l.customer_text}</p>
                    <p className="mt-0.5 text-xs text-muted">
                        {l.product ? `SKU No. ${l.product.sku}` : tried ? "SKU No. not chosen" : "Matching has not run yet"}
                    </p>
                </div>
                <div className="flex shrink-0 gap-2">
                    {notFound && <Icon kind="stop">No matching product found. Search below.</Icon>}
                    {warnings.length > 0 && (
                        <Icon kind="warning">{warnings.map((w) => <p key={String(w)}>{w}</p>)}</Icon>
                    )}
                    {l.product && (
                        <Icon kind="info">
                            <p>{l.confirmed_at ? "Chosen by you" : `Confidence: ${Number(l.match_confidence)}%`}</p>
                            <p className="mt-1">Customer wrote: “{l.customer_text}”</p>
                        </Icon>
                    )}
                </div>
            </div>
            <div className="ml-9 mt-3 grid grid-cols-3 gap-4 rounded-xl bg-elevated px-4 py-3">
                <div>
                    <p className="text-xs text-muted">Quantity</p>
                    <QtyBox key={String(l.quantity)} line={l.id} unit={l.unit} action={saveQuantity}
                        saved={l.quantity ? String(Number(l.quantity)) : ""} />
                </div>
                <div>
                    <p className="text-xs text-muted">Unit price</p>
                    <p className="mt-1 flex h-9 items-center">{l.product ? rupees(l.product.price) : "—"}</p>
                </div>
                <div className="text-right">
                    <p className="text-xs text-muted">Total</p>
                    <p className="mt-1 flex h-9 items-center justify-end text-base font-semibold">{total(l) ? money(total(l)) : "—"}</p>
                </div>
            </div>

            <details className="mt-3 pl-9" open={searching || (!l.product && tried)}>
                <summary className="cursor-pointer text-xs underline">{l.product ? "Change product" : "Choose product"}</summary>
                <div className="mt-2 space-y-2">
                    {l.options.map((p: Product) => <Option key={p.id} line={l.id} p={p} />)}
                    {/* search the whole catalogue */}
                    <form className="flex gap-2">
                        <input type="hidden" name="line" value={l.id} />
                        <input name="q" defaultValue={searching ? search.q : ""} placeholder="Search by name or SKU"
                            className="min-w-0 flex-1 rounded-full border border-outline px-4 py-2" />
                        <button className="rounded-full border border-outline px-4 py-2 text-xs font-medium">Search</button>
                    </form>
                    {results?.map((p) => <Option key={p.id} line={l.id} p={p} />)}
                    {results?.length === 0 && <p className="text-muted">Nothing found.</p>}
                </div>
            </details>
        </div>
    );
}

export default function LineItems({ data, search }: { data: Data; search: { line?: string; q?: string } }) {
    const { enquiry, lines, notes } = data;
    const ready = lines.length > 0 && lines.every((l) => l.product_id && l.quantity);

    return (
        <section className="min-w-0 self-start rounded-3xl bg-white p-6 text-sm shadow-soft">
            <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Line items</h2>
                <span className="rounded-full bg-elevated px-3 py-1 text-xs font-medium capitalize">
                    {enquiry.status.replaceAll("_", " ")}
                </span>
            </div>

            {!lines.length ? (
                <p className="mt-1 text-muted">{enquiry.status === "processing"
                    ? "The AI has not read this email yet. Refresh in a minute." : "No products asked for."}</p>
            ) : (
                <>
                    <div className="mt-4 space-y-4">
                        {lines.map((l) => <Row key={l.id} l={l} search={search} />)}
                    </div>

                    <div className="mt-5 flex items-center justify-between rounded-2xl bg-elevated px-4 py-3">
                        <span className="text-muted">Subtotal{ready ? "" : " so far"} (before discount and GST)</span>
                        <span className="text-lg font-semibold">{money(lines.reduce((sum, l) => sum + total(l), 0))}</span>
                    </div>

                    {ready ? (
                        <Link href={`/quotes/${enquiry.id}`}
                            className="mt-3 block rounded-full bg-ink px-4 py-3 text-center text-sm font-medium text-white">
                            Proceed to quotation
                        </Link>
                    ) : (
                        <button disabled className="mt-3 w-full rounded-full bg-elevated px-4 py-3 text-sm font-medium text-muted">
                            Proceed to quotation
                        </button>
                    )}
                </>
            )}

            {notes.length > 0 && (
                <div className="mt-4 rounded-2xl bg-elevated p-4">
                    <p className="font-semibold">Please check</p>
                    <ul className="mt-2 list-disc pl-4">
                        {notes.map((n, index) => <li key={index}>{n}</li>)}
                    </ul>
                </div>
            )}
        </section>
    );
}