// The top bar: the logo always shows; links, name and Sign out only after login
import Link from "next/link";
import { signOut } from "@/app/login/actions";
import { getUser } from "@/lib/auth";
import { canManageCustomers, canManageSettings } from "@/lib/permissions";

const roleName = { admin: "Admin", sales_engineer: "Sales Engineer", commercial_director: "Commercial Director" };

export default async function Header() {
    const user = await getUser();

    return (
        <header className="sticky top-4 z-10 mx-auto mt-4 flex min-h-[68px] max-w-[1360px] items-center justify-between rounded-full bg-white px-6 py-3 shadow-soft">
            <div className="flex items-center gap-2 text-lg font-semibold">
                <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#E8492B]">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
                        <circle cx="11" cy="11" r="7" />
                        <path d="M20 20l-4-4" />
                    </svg>
                </span>
                E2Q
            </div>

            {user && (
                <>
                    <nav className="flex gap-1 rounded-full bg-[#F6F6F4] p-1 text-sm">
                        <Link href="/dashboard" className="rounded-full px-4 py-2 hover:bg-white">Dashboard</Link>
                        <Link href="/rulebook" className="rounded-full px-4 py-2 hover:bg-white">Rulebook</Link>
                        {canManageSettings(user.role) && (
                            <Link href="/settings/email" className="rounded-full px-4 py-2 hover:bg-white">Settings</Link>
                        )}
                        {canManageCustomers(user.role) && (
                            <Link href="/customers" className="rounded-full px-4 py-2 hover:bg-white">Customers</Link>
                        )}
                    </nav>

                    <div className="flex items-center gap-4 text-sm">
                        <div className="text-right">
                            <p className="font-medium">{user.full_name}</p>
                            <p className="text-[#66665F]">{roleName[user.role]}</p>
                        </div>
                        <form action={signOut}>
                            <button className="rounded-full border border-outline px-4 py-2 text-xs font-medium">Sign out</button>
                        </form>
                    </div>
                </>
            )}
        </header>
    );
}