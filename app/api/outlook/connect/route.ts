// WHAT: Starts the Microsoft Outlook sign-in flow by redirecting the user to Microsoft's login screen.
// WHEN: Runs when the user clicks "Connect with Outlook" on /settings/email (GET /api/outlook/connect).
// USES: lib/outlook.ts (SCOPES) and Microsoft's OAuth sign-in page (login.microsoftonline.com).
// USED BY: app/settings/email/page.tsx

import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { canManageMailbox } from "@/lib/permissions";
import { SCOPES } from "@/lib/outlook";

// Creates a random security value, saves it in a temporary cookie, and sends the browser to Microsoft login
export async function GET() {
    const user = await getUser();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!canManageMailbox(user.role)) return Response.json({ error: "Forbidden" }, { status: 403 });
    // Random ID saved for 10 minutes so the callback can confirm the login really started here (CSRF protection)
    const state = crypto.randomUUID();
    const res = NextResponse.redirect("https://login.microsoftonline.com/common/oauth2/v2.0/authorize?" + new URLSearchParams({
        client_id: process.env.MS_CLIENT_ID!,
        redirect_uri: process.env.MS_REDIRECT_URI!,
        // Ask Microsoft for a one-time code that our server can swap for tokens
        response_type: "code",
        scope: SCOPES,
        // Always let the user pick which Microsoft account to connect
        prompt: "select_account",
        state,
    }));
    // maxAge is in seconds (600 = 10 minutes); httpOnly hides the cookie from browser JavaScript
    res.cookies.set("ms_state", state, { httpOnly: true, sameSite: "lax", maxAge: 600 });
    return res;
}