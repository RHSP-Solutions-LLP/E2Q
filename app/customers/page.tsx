// The Customers screen: search, add, edit, deactivate and delete
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canManageCustomers } from "@/lib/permissions";
import ConfirmButton from "@/components/ConfirmButton";
import CustomerPanel from "@/components/CustomerPanel";
import { getCustomer, listCustomers } from "@/lib/customers";
import { deleteCustomer, setActive } from "./actions";

export const dynamic = "force-dynamic"; // always read fresh data

export default async function Customers({ searchParams }: {
    searchParams: Promise<{ q?: string; add?: string; edit?: string; error?: string }>;
}) {
    const user = await requireUser();
    if (!canManageCustomers(user.role)) redirect("/dashboard");
    const { q, add, edit, error } = await searchParams;
    const customers = await listCustomers(q?.trim());
    const editing = edit ? await getCustomer(edit) : null;
    const cols = "grid grid-cols-[2fr_3fr_1.2fr_1.2fr_13rem] items-center gap-4 px-4";

    return (
        <main className="mx-auto max-w-[1360px] py-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-semibold">Customers</h1>
                <div className="flex gap-2 text-sm">
                    <form>
                        <input name="q" defaultValue={q} placeholder="Search company or email"
                            className="w-72 rounded-full border border-outline bg-white px-4 py-2" />
                    </form>
                    <a href="/api/customers/export" className="rounded-full border border-outline bg-white px-4 py-2 font-medium">
                        Download Excel
                    </a>
                    <Link href="/customers?add=1" className="rounded-full bg-ink px-4 py-2 font-medium text-white">+ Add</Link>
                </div>
            </div>

            <section className="mt-4 rounded-3xl bg-white p-6 text-sm shadow-soft">
                <div className={`${cols} pb-3 text-xs font-medium text-muted`}>
                    <span>Company</span><span>Contacts</span><span>Industry</span><span>Source</span><span />
                </div>
                {customers.map((c) => (
                    <div key={c.id} className={`${cols} border-t border-outline py-3`}>
                        <div className={`min-w-0 ${c.is_active ? "" : "opacity-50"}`}>
                            <p className="font-medium">{c.name}</p>
                            <p className="text-xs text-muted">{c.account_number ?? "No account number"}</p>
                        </div>
                        <p className={`min-w-0 break-words ${c.is_active ? "" : "opacity-50"}`}>{c.emails ?? "No contacts"}</p>
                        <p>{c.industry ?? "—"}</p>
                        <p>
                            {!c.is_active ? <span className="rounded-full bg-elevated px-3 py-1 text-xs text-muted">Inactive</span>
                                : c.source === "import" ? "Added by us"
                                    : <span className="rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-medium text-[#92400E]">New from email</span>}
                        </p>
                        <div className="flex justify-end gap-3 text-xs">
                            <Link href={`/customers?edit=${c.id}`} className="underline">Edit</Link>
                            <form action={setActive}>
                                <input type="hidden" name="id" value={c.id} />
                                <input type="hidden" name="active" value={String(!c.is_active)} />
                                <button className="underline">{c.is_active ? "Deactivate" : "Activate"}</button>
                            </form>
                            <form action={deleteCustomer}>
                                <input type="hidden" name="id" value={c.id} />
                                <ConfirmButton className="text-red-600 underline"
                                    message={`Delete ${c.name} and its contacts forever? This cannot be undone.`}>
                                    Delete
                                </ConfirmButton>
                            </form>
                        </div>
                    </div>
                ))}
                {!customers.length && <p className="border-t border-outline pt-3 text-muted">No customers found.</p>}
            </section>

            {(add || editing) && <CustomerPanel key={editing?.id ?? "new"} customer={editing} error={error} />}
        </main>
    );
}