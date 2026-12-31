// A fold-out list of who changed what, newest first
import { getActivity } from "@/lib/log";

export default async function History({ enquiry }: { enquiry: string }) {
    const rows = await getActivity(enquiry);
    return (
        <details className="rounded-2xl border border-outline bg-white px-4 py-3 text-sm">
            <summary className="cursor-pointer font-medium">History ({rows.length})</summary>
            <ul className="mt-2 space-y-2">
                {rows.map((r) => (
                    <li key={r.id}>
                        <b>{r.user_name}</b> · {r.action}{r.detail && `: ${r.detail}`}
                        <span className="block text-xs text-muted">
                            {r.created_at.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}
                        </span>
                    </li>
                ))}
            </ul>
        </details>
    );
}