// WHAT: Renders the sticky top navigation bar with the E2Q logo, page links, and current user badge.
// WHEN: Displayed at the top of every page in the app.
// USES: next/link for fast navigation between Dashboard, Rulebook, and Settings.
// USED BY: app/layout.tsx

import Link from "next/link";

// Draws the floating pill-shaped header shown across the whole application
export default function Header() {
    return (
        <header className="sticky top-4 z-10 mx-auto mt-4 flex max-w-[1360px] items-center justify-between rounded-full bg-white px-6 py-3 shadow-soft">
            <div className="flex items-center gap-2 text-lg font-semibold">
                <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#E8492B]">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
                        <circle cx="11" cy="11" r="7" />
                        <path d="M20 20l-4-4" />
                    </svg>
                </span>
                E2Q
            </div>

            <nav className="flex gap-1 rounded-full bg-[#F6F6F4] p-1 text-sm">
                <Link href="/dashboard" className="rounded-full px-4 py-2 hover:bg-white">Dashboard</Link>
                <Link href="/rulebook" className="rounded-full px-4 py-2 hover:bg-white">Rulebook</Link>
                <Link href="/settings/email" className="rounded-full px-4 py-2 hover:bg-white">Settings</Link>
                <Link href="/customers" className="rounded-full px-4 py-2 hover:bg-white">Customers</Link>
            </nav>

            <div className="text-right text-sm">
                <p className="font-medium">Krish</p>
                <p className="text-[#66665F]">Admin</p>
            </div>
        </header>
    );
}