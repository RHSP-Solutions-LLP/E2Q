// Settings > Users: who can sign in, and what they can do
import Link from "next/link";
import { redirect } from "next/navigation";
import RoleSelect from "@/components/RoleSelect";
import Submit from "@/components/Submit";
import { requireUser } from "@/lib/auth";
import { listUsers, ROLES } from "@/lib/users";
import { add, changeRole, resetPassword, toggle } from "./actions";

const box = "w-full rounded-full border border-outline px-4 py-3 text-sm outline-none focus:border-accent";
const badge = { active: "bg-[#DCFCE7] text-[#166534]", invited: "bg-[#FEF3C7] text-[#92400E]", deactivated: "bg-elevated text-muted" };

export default async function Users({ searchParams }: {
    searchParams: Promise<{ add?: string; reset?: string; error?: string }>;
}) {
    const me = await requireUser();
    if (me.role === "sales_engineer") redirect("/dashboard");
    const canEdit = me.role === "admin";
    const { add: adding, reset, error } = await searchParams;
    const users = await listUsers(me.organization_id);
    const resetting = canEdit ? users.find((u) => String(u.id) === reset) : undefined;
    const cols = "grid grid-cols-[1.5fr_2fr_13rem_7rem_13rem] items-center gap-4 px-4";

    return (
        <main className="mx-auto max-w-[1200px] py-8">
            <div className="flex items-center justify-between">
                <h1 className="text-xl font-semibold">Users</h1>
                {canEdit && (
                    <Link href="/settings/users?add=1" className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-white">
                        + Add user
                    </Link>
                )}
            </div>

            <section className="mt-4 rounded-3xl bg-white p-6 text-sm shadow-soft">
                <div className={`${cols} pb-3 text-xs font-medium text-muted`}>
                    <span>Name</span><span>Email</span><span>Role</span><span>Status</span><span />
                </div>
                {users.map((u) => {
                    const test = u.email.endsWith("@test.local");
                    const editable = canEdit && !test && String(u.id) !== String(me.id);
                    return (
                        <div key={u.id} className={`${cols} border-t border-outline py-3`}>
                            <p className="min-w-0 break-words font-medium">{u.full_name}</p>
                            <p className="min-w-0 break-all">{u.email}</p>
                            {editable ? (
                                <form action={changeRole}>
                                    <input type="hidden" name="id" value={u.id} />
                                    <RoleSelect value={u.role} roles={ROLES} />
                                </form>
                            ) : (
                                <p>{ROLES.find(([role]) => role === u.role)?.[1]}</p>
                            )}
                            <p><span className={`rounded-full px-3 py-1 text-xs capitalize ${badge[u.status]}`}>{u.status}</span></p>
                            <div className="flex justify-end gap-3 text-xs">
                                {editable ? (
                                    <>
                                        <Link href={`/settings/users?reset=${u.id}`} className="underline">Set password</Link>
                                        <form action={toggle}>
                                            <input type="hidden" name="id" value={u.id} />
                                            <input type="hidden" name="active" value={String(u.status === "deactivated")} />
                                            <button className="underline">{u.status === "deactivated" ? "Activate" : "Deactivate"}</button>
                                        </form>
                                    </>
                                ) : (
                                    <span className="text-muted">{test ? "Test user" : String(u.id) === String(me.id) ? "You" : ""}</span>
                                )}
                            </div>
                        </div>
                    );
                })}
            </section>

            {canEdit && (adding || resetting) && (
                <aside className="fixed inset-y-0 right-0 z-20 w-96 overflow-y-auto bg-white p-6 shadow-2xl">
                    <div className="flex items-center justify-between">
                        <h2 className="text-base font-semibold">{resetting ? "Set password" : "Add user"}</h2>
                        <Link href="/settings/users" className="text-sm text-muted underline">Close</Link>
                    </div>
                    {error && <p className="mt-3 text-sm text-accent">{error}</p>}

                    <form key={resetting?.id ?? "new"} action={resetting ? resetPassword : add} className="mt-4 space-y-3">
                        {resetting ? (
                            <>
                                <input type="hidden" name="id" value={resetting.id} />
                                <p className="text-sm">{resetting.full_name} ({resetting.email})</p>
                            </>
                        ) : (
                            <>
                                <input name="name" required placeholder="Full name" aria-label="Full name" className={box} />
                                <input name="email" type="email" required placeholder="Work email" aria-label="Work email" className={box} />
                                <select name="role" defaultValue="sales_engineer" aria-label="Role" className={box}>
                                    {ROLES.map(([role, label]) => <option key={role} value={role}>{label}</option>)}
                                </select>
                            </>
                        )}
                        <input name="password" type="password" required minLength={8} autoComplete="new-password"
                            placeholder="Temporary password (8+ characters)" aria-label="Temporary password" className={box} />
                        <Submit className="w-full rounded-full bg-ink px-5 py-3 text-sm font-medium text-white">
                            {resetting ? "Save password" : "Add user"}
                        </Submit>
                    </form>
                </aside>
            )}
        </main>
    );
}