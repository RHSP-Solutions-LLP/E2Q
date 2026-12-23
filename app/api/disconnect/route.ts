// WHAT: Disconnects the linked email account by deleting all login cookies.
// WHEN: Runs when the user clicks "Disconnect" on /settings/email (sends a POST request to /api/disconnect).
// USES: Next.js request/response helpers (next/server).
// USED BY: app/settings/email/page.tsx

import { NextRequest, NextResponse } from "next/server";

// Clears the Gmail and Outlook cookies and sends the user back to the email settings page
export async function POST(req: NextRequest) {
    // 303 redirect tells the browser to switch from POST to GET for the next page
    const res = NextResponse.redirect(new URL("/settings/email", req.url), 303);
    // Cookies are small pieces of data saved in the browser; deleting them logs the mailbox out
    for (const name of ["g_token", "g_refresh", "ms_refresh"]) res.cookies.delete(name);
    return res;
}