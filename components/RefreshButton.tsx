// WHAT: Renders a "Refresh" button that calls /api/sync to save new emails and then reloads the dashboard data.
// WHEN: Runs when the user clicks the "Refresh" button (once placed on the dashboard page).
// USES: app/api/sync/route.ts, React's useState hook, and Next.js's useRouter hook.
// USED BY: app/dashboard/page.tsx (imported, not rendered yet)

"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

// Shows a button that triggers an email sync and refreshes the current page's server data
export default function RefreshButton() {
    const router = useRouter();
    const [busy, setBusy] = useState(false);

    // Calls the /api/sync endpoint, shows an alert if it fails, or tells Next.js to re-fetch page data
    async function refresh() {
        setBusy(true);
        const res = await fetch("/api/sync");
        setBusy(false);
        if (!res.ok) return alert("Could not sync. Check your mailbox connection in Settings.");
        router.refresh();
    }

    return (
        <button onClick= { refresh } disabled = { busy }
    className = "rounded-full bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50" >
        { busy? "Syncing...": "Refresh" }
        </button>
    );
}