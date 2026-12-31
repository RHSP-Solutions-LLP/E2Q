// WHAT: The dashboard: count cards, filters and the list of saved emails.
// WHEN: Runs when you visit /dashboard.
// USES: lib/emails.ts (reads Postgres), components/RefreshButton.tsx, next/link.
// USED BY: Next.js. Other pages link here.

import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listSaved } from "@/lib/emails";
import RefreshButton from "@/components/RefreshButton";
import AutoRefresh from "@/components/AutoRefresh";

export const dynamic = "force-dynamic"; // always read fresh data

// All possible workflow stages shown as filter pills (currently visual only)
const statuses = ["Processing", "STP Ready", "Needs clarification", "Awaiting reply",
    "Pending approval", "Director approved", "Director rejected", "Email sent", "Failed", "No action"];

// Colour of each status label
const pill: Record<string, string> = {
    Processing: "bg-[#FDECE8] text-[#9A2410]", "No action": "bg-[#EEF1F4] text-[#334155]",
    "STP Ready": "bg-[#DCFCE7] text-[#166534]", "Needs clarification": "bg-[#FEF3C7] text-[#92400E]",
    "Awaiting reply": "bg-[#E0F2FE] text-[#075985]", "Pending approval": "bg-[#EDE9FE] text-[#5B21B6]",
    "Director approved": "bg-[#CCFBF1] text-[#115E59]", "Director rejected": "bg-[#FEE2E2] text-[#991B1B]",
    "Email sent": "bg-[#E5E7EB] text-[#374151]", Failed: "border border-[#DC2626] text-[#B91C1C]",
};

// Which rows each filter shows. An email the AI has not read yet has no tag, so it stays visible
const filters: Record<string, (tag: string) => boolean> = {
    Enquiries: (t) => t !== "General", // default: hides general mail
    Firm: (t) => t === "Firm",
    Budgetary: (t) => t === "Budgetary",
    General: (t) => t === "General",
    All: () => true,
};
const tagPill: Record<string, string> = {
    Firm: "bg-[#DCFCE7] text-[#166534]", Budgetary: "bg-[#E0F2FE] text-[#075985]",
    General: "bg-[#E5E7EB] text-[#374151]",
};

const quoteStatuses = new Set(["STP Ready", "Pending approval", "Director approved", "Email sent"]);
const cols = "grid grid-cols-[130px_180px_minmax(0,1fr)_160px_110px_180px_70px] items-center gap-3 px-6";
const card = "rounded-3xl bg-white shadow-soft";

// Reads saved emails from the database and draws the page
export default async function Dashboard({ searchParams }: {
    searchParams: Promise<{ tag?: string; status?: string; range?: string; q?: string }>;
}) {
    await requireUser();
    const { tag, status, range, q } = await searchParams;
    const selected = tag && Object.keys(filters).includes(tag) ? tag : "Enquiries";
    const selectedStatus = status && statuses.includes(status) ? status : "";
    const selectedRange = range && ["all", "today", "7d", "30d"].includes(range) ? range : "all";
    const search = (q ?? "").trim();
    const hasFilters = selected !== "Enquiries" || !!selectedStatus || selectedRange !== "all" || !!search;

    const href = (next: { tag?: string; status?: string; range?: string; q?: string }) => {
        const p = new URLSearchParams();
        const t = next.tag ?? selected;
        const s = next.status ?? selectedStatus;
        const r = next.range ?? selectedRange;
        const query = next.q ?? search;
        if (t !== "Enquiries") p.set("tag", t);
        if (s) p.set("status", s);
        if (r !== "all") p.set("range", r);
        if (query) p.set("q", query);
        const qs = p.toString();
        return qs ? `/dashboard?${qs}` : "/dashboard";
    };

    const dayIST = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const now = new Date();
    const todayIST = dayIST(now);
    const inRange = (d: Date) => {
        if (selectedRange === "today") return dayIST(d) === todayIST;
        if (selectedRange === "7d") return now.getTime() - d.getTime() <= 7 * 86_400_000;
        if (selectedRange === "30d") return now.getTime() - d.getTime() <= 30 * 86_400_000;
        return true;
    };

    const emails = (await listSaved(search)).filter((e) => filters[selected](e.tag) && inRange(e.at));
    // Counts emails with a given status (before applying the status pill filter)
    const count = (s: string) => emails.filter((e) => e.status === s).length;
    const shown = selectedStatus ? emails.filter((e) => e.status === selectedStatus) : emails;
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
                <AutoRefresh />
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
                <form key={`${selectedRange}:${search}`} action="/dashboard" method="get" className="flex gap-3">
                    {selected !== "Enquiries" && <input type="hidden" name="tag" value={selected} />}
                    {selectedStatus && <input type="hidden" name="status" value={selectedStatus} />}
                    <input type="search" name="q" defaultValue={search}
                        placeholder="Search by enquiry no. or customer name"
                        className="flex-1 rounded-[10px] border border-outline bg-elevated px-4 py-2.5 text-sm outline-accent" />
                    <select name="range" defaultValue={selectedRange}
                        className="rounded-[10px] border border-outline px-3 text-sm">
                        <option value="all">All time</option>
                        <option value="today">Today</option>
                        <option value="7d">Last 7 days</option>
                        <option value="30d">Last 30 days</option>
                    </select>
                    <button type="submit" className="rounded-[10px] bg-ink px-4 py-2.5 text-sm text-white">Search</button>
                    {hasFilters && (
                        <Link href="/dashboard" className="flex items-center rounded-[10px] border border-outline px-3 text-sm">
                            Clear
                        </Link>
                    )}
                </form>
                <div className="mt-4 flex gap-2 text-xs">
                    {Object.keys(filters).map((name) => (
                        <Link key={name} href={href({ tag: name })}
                            className={`rounded-full border px-3 py-1.5 ${name === selected ? "border-accent bg-accent text-white" : "border-outline"}`}>
                            {name}
                        </Link>
                    ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <Link href={href({ status: "" })}
                        className={`rounded-full px-3 py-1.5 ${!selectedStatus ? "bg-ink text-white" : "border border-outline"}`}>
                        All {emails.length}
                    </Link>
                    {statuses.map((s) => (
                        <Link key={s} href={href({ status: s })}
                            className={`rounded-full px-3 py-1.5 ${selectedStatus === s ? "bg-ink text-white" : "border border-outline"}`}>
                            {s} {count(s)}
                        </Link>
                    ))}
                </div>
            </div>

            <div className={`${card} overflow-x-auto`}>
                <div className="min-w-[1100px]">
                    <div className={`${cols} h-12 border-b border-outline text-xs text-muted`}>
                        <span>ID</span><span>Sender</span><span>Subject</span><span>Type</span>
                        <span>Time</span><span>Status</span><span>Priority</span>
                    </div>

                    {shown.length === 0 && (
                        <div className="p-16 text-center">
                            <p className="font-semibold">{hasFilters ? "No enquiries match these filters" : "Waiting for enquiries"}</p>
                            {!hasFilters && <p className="mt-1 text-sm text-muted">Click Refresh to fetch your emails.</p>}
                        </div>
                    )}

                    {shown.map((e) => {
                        const rowHref = quoteStatuses.has(e.status) ? `/quotes/${e.enquiryId}` : `/enquiries/${e.id}`;
                        const relatedHref = e.relatedId && e.relatedEmailId
                            ? (["stp_ready", "pending_approval", "director_approved", "sent"].includes(e.relatedStatus ?? "")
                                ? `/quotes/${e.relatedId}` : `/enquiries/${encodeURIComponent(e.relatedEmailId)}`)
                            : null;
                        return (
                            <div key={e.id}
                                className={`${cols} relative h-[72px] border-b border-outline text-sm ${e.reading ? "pointer-events-none opacity-60" : "hover:bg-elevated"}`}>
                                {!e.reading && <Link href={rowHref} aria-label={e.reference} className="absolute inset-0" />}
                                <span>{e.reference}</span>
                                <span className="min-w-0">
                                    <span className="block truncate">{e.sender}</span>
                                    {e.company && <span className="block truncate text-xs text-muted">{e.company}</span>}
                                </span>
                                <span className="min-w-0">
                                    <span className="line-clamp-2">
                                        {e.newReply && <b className="mr-2 rounded-full bg-accent px-2 py-0.5 text-xs text-white">New reply</b>}
                                        {e.subject}
                                    </span>
                                    {e.relatedRef && relatedHref && (e.reading ? (
                                        <span className="mt-0.5 block w-fit text-xs font-medium text-accent">
                                            May belong to {e.relatedRef}
                                        </span>
                                    ) : (
                                        <Link href={relatedHref} className="relative z-10 mt-0.5 block w-fit text-xs font-medium text-accent underline">
                                            May belong to {e.relatedRef}
                                        </Link>
                                    ))}
                                </span>
                                <span>
                                    {e.tag ? <span className={`w-fit rounded-full px-3 py-1 text-xs ${tagPill[e.tag]}`}>{e.tag}</span> : "—"}
                                </span>
                                <span>{e.time}</span>
                                <span className={`w-fit rounded-full px-3 py-1 text-xs ${pill[e.status]}`}>{e.status}</span>
                                <span>{e.priority || "—"}</span>
                            </div>
                        );
                    })}
                </div>
            </div>
        </main>
    );
}