// WHAT: Triggers a mailbox sync that copies new emails into the PostgreSQL database.
// WHEN: Runs when someone visits or requests GET /api/sync.
// USES: lib/sync.ts (syncEmails).
// USED BY: components/RefreshButton.tsx (calls GET /api/sync when clicked).

import { getUser, isCron } from "@/lib/auth";
import { syncEmails } from "@/lib/sync";

// Runs the email sync and returns how many emails were saved/skipped, or HTTP 401 if not connected
export async function GET(req: Request) {
    if (!isCron(req) && !(await getUser()))
        return Response.json({ error: "Unauthorized" }, { status: 401 });
    const result = await syncEmails();
    return result ? Response.json(result) : Response.json({ error: "Mailbox not connected" }, { status: 401 });
}