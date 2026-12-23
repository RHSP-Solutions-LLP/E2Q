// WHAT: Shows the Rulebook page with a toggleable form for adding pricing and mapping rules (UI only, does not save yet).
// WHEN: Runs when the user visits /rulebook via the top navigation bar.
// USES: React's useState hook (lets the browser remember whether the form is open and which rule type is picked).
// USED BY: components/Header.tsx

"use client";
import { useState } from "react";

const input = "w-full rounded-[10px] border border-outline px-4 py-2.5 text-sm outline-accent";
const button = "rounded-full bg-accent px-6 py-3 text-sm font-medium text-white";

// Renders the Rulebook screen and switches the form fields based on the chosen rule type
export default function Rulebook() {
    const [open, setOpen] = useState(false);
    const [type, setType] = useState("business_rule");

    return (
        <main className="mx-auto max-w-[1200px] py-8">
            <div className="mb-6 flex items-center justify-between">
                <h1 className="text-2xl font-semibold">Rulebook</h1>
                <button className={button} onClick={() => setOpen(!open)}>{open ? "Close" : "Add rule"}</button>
            </div>

            {open && (
                // preventDefault stops the page from reloading; currently this just closes the form without saving
                <form onSubmit={(e) => { e.preventDefault(); setOpen(false); }}
                    className="mb-6 grid grid-cols-2 gap-4 rounded-3xl bg-white p-6 shadow-soft">
                    <select className={input} value={type} onChange={(e) => setType(e.target.value)}>
                        <option value="business_rule">Business rule</option>
                        <option value="product_mapping">Product mapping</option>
                        <option value="general_discount">General discount</option>
                        <option value="customer_discount">Customer discount</option>
                    </select>
                    <input className={input} placeholder="Rule title" required />

                    {type === "business_rule" && <input className={input} placeholder="Limit name, e.g. traded_share" />}
                    {type === "business_rule" && <input className={input} type="number" placeholder="Value" />}
                    {type === "product_mapping" && <input className={input} placeholder="Customer's phrase" />}
                    {type === "product_mapping" && <input className={input} placeholder="Product SKU" />}
                    {type === "customer_discount" && <input className={input} placeholder="Customer" />}
                    {type.endsWith("discount") && <input className={input} type="number" min={0} max={100} placeholder="Discount %" />}

                    <label className="text-xs text-muted">Valid from<input type="date" className={input} /></label>
                    <label className="text-xs text-muted">Valid until<input type="date" className={input} /></label>
                    <div><button type="submit" className={button}>Save rule</button></div>
                </form>
            )}

            <div className="rounded-3xl bg-white p-16 text-center text-sm text-muted shadow-soft">No rules yet.</div>
        </main>
    );
}