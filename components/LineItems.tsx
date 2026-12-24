// The right side of the enquiry page: each item and its product
import { chooseProduct } from "@/app/enquiries/[id]/actions";
import { findProducts, type getEnquiry, type Product } from "@/lib/enquiry";

type Data = NonNullable<Awaited<ReturnType<typeof getEnquiry>>>;

// One product with its price and a Choose button
function Option({ line, p }: { line: string; p: Product }) {
    return (
        <form action={chooseProduct} className="flex items-center justify-between gap-3 rounded-xl border border-outline p-3">
            <input type="hidden" name="line" value={line} />
            <input type="hidden" name="product" value={p.id} />
            <div className="min-w-0">
                <p className="font-medium">{p.name}</p>
                <p className="text-xs text-muted">
                    {p.sku} · {p.price ? `₹${Number(p.price).toLocaleString("en-IN")}` : "No price"}
                    {p.confidence && ` · AI ${Number(p.confidence)}%`}
                </p>
            </div>
            <button className="shrink-0 rounded-full bg-ink px-4 py-2 text-xs font-medium text-white">Choose</button>
        </form>
    );
}

export default async function LineItems({ data, search }: { data: Data; search: { line?: string; q?: string } }) {
    const { enquiry, lines, notes } = data;
    const results = search.line && search.q?.trim() ? await findProducts(search.q.trim()) : null;
    const left = lines.filter((l) => !l.product_id).length;

    return (
        <section className="min-w-0 self-start rounded-3xl bg-white p-6 text-sm shadow-soft">
            <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Line items</h2>
                <span className="rounded-full bg-elevated px-3 py-1 text-xs font-medium capitalize">
                    {enquiry.status.replaceAll("_", " ")}
                </span>
            </div>
            {lines.length > 0 && <p className="mt-1 text-muted">{left ? `${left} of ${lines.length} need a product` : "Every item has a product"}</p>}
            {!lines.length && <p className="mt-1 text-muted">{enquiry.status === "processing"
                ? "The AI has not read this email yet. Refresh in a minute." : "No products asked for."}</p>}

            {lines.map((l) => {
                const searching = search.line === l.id;
                const list = (
                    <div className="mt-2 space-y-2">
                        {l.options.map((p: Product) => <Option key={p.id} line={l.id} p={p} />)}
                        {!l.options.length && <p className="text-muted">
                            {l.match_confidence === null ? "Matching has not run yet." : "No matching product found."}</p>}
                        {/* search the whole catalogue */}
                        <form className="flex gap-2">
                            <input type="hidden" name="line" value={l.id} />
                            <input name="q" defaultValue={searching ? search.q : ""} placeholder="Search by name or SKU"
                                className="min-w-0 flex-1 rounded-full border border-outline px-4 py-2" />
                            <button className="rounded-full border border-outline px-4 py-2 text-xs font-medium">Search</button>
                        </form>
                        {searching && results?.map((p) => <Option key={p.id} line={l.id} p={p} />)}
                        {searching && results?.length === 0 && <p className="text-muted">Nothing found.</p>}
                    </div>
                );

                return (
                    <div key={l.id} className="mt-4 border-t border-outline pt-4">
                        <div className="flex justify-between gap-3">
                            <p className="font-medium">{l.position}. {l.customer_text}</p>
                            <p className="shrink-0 text-muted">{l.quantity ? `${Number(l.quantity)} ${l.unit}` : "Qty ?"}</p>
                        </div>
                        {l.missing_detail && !l.confirmed_at && <p className="mt-1 text-xs text-accent">{l.missing_detail}</p>}

                        {l.product ? (
                            <div className="mt-2 rounded-xl bg-elevated p-3">
                                <p className="font-medium">✓ {l.product.name}</p>
                                <p className="text-xs text-muted">
                                    {l.product.sku} · {l.product.price ? `₹${Number(l.product.price).toLocaleString("en-IN")}` : "No price"} ·{" "}
                                    {l.confirmed_at ? "Chosen by you" : `Matched by AI, ${Number(l.match_confidence)}%`}
                                </p>
                                <details className="mt-1" open={searching}>
                                    <summary className="cursor-pointer text-xs underline">Change</summary>
                                    {list}
                                </details>
                            </div>
                        ) : list}
                    </div>
                );
            })}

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