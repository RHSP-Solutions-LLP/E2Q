// WHAT: The dashboard: count cards, filters and the list of saved emails.
// WHEN: Runs when you visit /dashboard.
// USES: lib/emails.ts (reads Postgres), components/RefreshButton.tsx, next/link.
// USED BY: Next.js. Other pages link here.

// WHAT: Shows the main dashboard with enquiry count cards, filter controls, and a list of recent emails.
// WHEN: Runs when the user visits /dashboard (or is redirected there after connecting a mailbox).
// USES: lib/emails.ts (listSaved), components/RefreshButton.tsx, and next/link (currently still calls mail() without importing it).
// USED BY: components/Header.tsx, app/enquiries/[id]/page.tsx, and the Google/Outlook OAuth callbacks.

import Link from "next/link";
import { listSaved } from "@/lib/emails";
import RefreshButton from "@/components/RefreshButton";

export const dynamic = "force-dynamic"; // always read fresh data


// All possible workflow stages shown as filter pills (currently visual only)
const statuses = ["Processing", "Processed", "STP Ready", "Needs clarification", "Awaiting reply",
    "Pending approval", "Director approved", "Director rejected", "Sent", "Failed"];

// Colour of each status label
const pill: Record<string, string> = {
    Processing: "bg-[#FDECE8] text-[#9A2410]", Processed: "bg-[#EEF1F4] text-[#334155]",
    "STP Ready": "bg-[#DCFCE7] text-[#166534]", "Needs clarification": "bg-[#FEF3C7] text-[#92400E]",
    "Awaiting reply": "bg-[#E0F2FE] text-[#075985]", "Pending approval": "bg-[#EDE9FE] text-[#5B21B6]",
    "Director approved": "bg-[#CCFBF1] text-[#115E59]", "Director rejected": "bg-[#FEE2E2] text-[#991B1B]",
    Sent: "bg-[#E5E7EB] text-[#374151]", Failed: "border border-[#DC2626] text-[#B91C1C]",
};

const cols = "grid grid-cols-[130px_180px_minmax(0,1fr)_160px_110px_180px_70px] items-center gap-3 px-6";
const card = "rounded-3xl bg-white shadow-soft";

// Reads saved emails from the database and draws the page
// Fetches recent emails from the connected inbox and renders the dashboard table
export default async function Dashboard() {
    const emails = await listSaved();
    // Counts emails with a given status
    // Helper that counts how many fetched emails currently have a given status
    const count = (s: string) => emails.filter((e) => e.status === s).length;
    const stats = [
        ["Total enquiries", emails.length],
        ["Processing", count("Processing")],
        ["STP Ready", count("STP Ready")],
        ["Pending approval", count("Pending approval")],
    ];

    return (
        <main className="mx-auto max-w-[1360px] py-8">
            <div className="mb-6 flex items-end justify-between">
                <div>
                    <p className="text-sm text-muted">Command centre</p>
                    <h1 className="text-4xl font-semibold tracking-tight">Dashboard</h1>
                </div>
                <RefreshButton />
            </div>

            <div className="mb-6 grid grid-cols-4 gap-4">
                {stats.map(([label, value]) => (
                    <div key={label} className={`${card} p-6`}>
                        <p className="text-sm text-muted">{label}</p>
                        <p className="mt-3 text-4xl font-semibold">{value}</p>
                    </div>
                ))}
            </div>

            <div className={`${card} mb-4 p-4`}>
                <div className="flex gap-3">
                    <input type="search" placeholder="Search sender, company, subject, or reference ID..."
                        className="flex-1 rounded-[10px] border border-outline bg-elevated px-4 py-2.5 text-sm outline-accent" />
                    <select className="rounded-[10px] border border-outline px-3 text-sm">
                        <option>Tag: All</option><option>Catalog</option><option>Firm</option><option>Budgetary</option><option>General</option>
                    </select>
                    <select className="rounded-[10px] border border-outline px-3 text-sm">
                        <option>Today</option><option>Last 7 days</option><option>Last 30 days</option>
                    </select>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 text-xs">
                    <button className="rounded-full bg-ink px-3 py-1.5 text-white">All {emails.length}</button>
                    {statuses.map((s) => (
                        <button key={s} className="rounded-full border border-outline px-3 py-1.5">{s} {count(s)}</button>
                    ))}
                </div>
            </div>

            <div className={`${card} overflow-x-auto`}>
                <div className="min-w-[1100px]">
                    <div className={`${cols} h-12 border-b border-outline text-xs text-muted`}>
                        <span>ID</span><span>Sender</span><span>Subject</span><span>Type</span>
                        <span>Time</span><span>Status</span><span>Priority</span>
                    </div>

                    {emails.length === 0 && (
                        <div className="p-16 text-center">
                            <p className="font-semibold">Waiting for enquiries</p>
                            <p className="mt-1 text-sm text-muted">Click Refresh to fetch your emails.</p>
                        </div>
                    )}

                    {emails.map((e) => (
                        <Link key={e.id} href={`/enquiries/${e.id}`}
                            className={`${cols} h-[72px] border-b border-outline text-sm hover:bg-elevated`}>
                            <span>{e.reference}</span>
                            <span className="truncate">{e.sender}</span>
                            <span className="line-clamp-2">
                                {e.newReply && <b className="mr-2 rounded-full bg-accent px-2 py-0.5 text-xs text-white">New reply</b>}
                                {e.subject}
                            </span>
                            <span>—</span>
                            <span>{e.time}</span>
                            <span className={`w-fit rounded-full px-3 py-1 text-xs ${pill[e.status]}`}>{e.status}</span>
                            <span>—</span>
                        </Link>
                    ))}
                </div>
            </div>
        </main>
    );
}