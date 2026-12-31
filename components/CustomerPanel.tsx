// The panel that slides over the right side to add or edit one customer
import Link from "next/link";
import Submit from "@/components/Submit";
import { saveCustomer } from "@/app/customers/actions";
import type { getCustomer } from "@/lib/customers";

const input = "mt-1 w-full rounded-lg border border-ink/20 bg-white px-3 py-2 outline-none focus:border-accent";

export default function CustomerPanel({ customer, error }:
    { customer: Awaited<ReturnType<typeof getCustomer>>; error?: string }) {
    const field = (label: string, name: string, value?: string | null, required = false) => (
        <label className="block text-xs text-muted">
            {label}
            <input name={name} defaultValue={value ?? ""} required={required} className={`${input} text-sm text-ink`} />
        </label>
    );
    // the saved contacts, then one empty row for a new one
    const contacts = [...(customer?.contacts ?? []), { id: "", name: "", email: "", phone: "" }];

    return (
        <>
            <Link href="/customers" aria-label="Close" className="fixed inset-0 z-20 bg-ink/20" />
            <aside className="fixed inset-y-0 right-0 z-30 w-full max-w-md overflow-y-auto bg-white p-6 text-sm shadow-soft">
                <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold">{customer ? "Edit customer" : "Add customer"}</h2>
                    <Link href="/customers" className="text-muted">✕</Link>
                </div>
                {error && <p className="mt-3 text-accent">{error}</p>}

                <form action={saveCustomer} className="mt-4 space-y-3">
                    <input type="hidden" name="id" value={customer?.id ?? ""} />
                    {field("Company", "name", customer?.name, true)}
                    <div className="grid grid-cols-2 gap-3">
                        {field("Account number", "account_number", customer?.account_number)}
                        {field("Industry", "industry", customer?.industry)}
                    </div>
                    {field("Address", "address", customer?.address)}
                    {field("Price book", "price_book", customer?.price_book)}

                    <h3 className="pt-3 font-semibold">Contacts</h3>
                    {contacts.map((c) => (
                        <div key={c.id || "new"} className="space-y-2 rounded-xl border border-outline p-3">
                            <input type="hidden" name="contact_id" value={c.id} />
                            <p className="text-xs font-medium text-muted">{c.id ? "Contact" : "New contact (optional)"}</p>
                            <input name="contact_name" defaultValue={c.name} placeholder="Name" className={input} />
                            <input name="email" type="email" defaultValue={c.email} placeholder="Email" className={input} />
                            <input name="phone" defaultValue={c.phone ?? ""} placeholder="Phone" className={input} />
                            {c.id && (
                                <label className="flex items-center gap-2 text-xs text-muted">
                                    <input type="checkbox" name="remove" value={c.id} /> Remove this contact
                                </label>
                            )}
                        </div>
                    ))}

                    <Submit className="w-full rounded-full bg-ink px-4 py-3 font-medium text-white">Save</Submit>
                </form>
            </aside>
        </>
    );
}