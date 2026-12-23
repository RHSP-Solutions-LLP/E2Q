// WHAT: Finishes the Google sign-in flow by trading Google's one-time code for an access token cookie.
// WHEN: Runs when Google redirects the browser back to GET /api/google/callback after the user approves access.
// USES: Google's OAuth token endpoint (oauth2.googleapis.com/token) and Next.js request/response helpers.
// USED BY: Google OAuth redirect started by app/api/google/connect/route.ts

import { NextRequest, NextResponse } from "next/server";

// Verifies Google's login response, fetches a Gmail access token, saves it in a cookie, and redirects
export async function GET(req: NextRequest) {
    const go = (path: string) => NextResponse.redirect(new URL(path, req.url));
    const code = req.nextUrl.searchParams.get("code");
    const state = req.nextUrl.searchParams.get("state");
    // Checks that the random "state" value matches our cookie to block fake login redirects (CSRF protection)
    if (!code || !state || state !== req.cookies.get("g_state")?.value) return go("/settings/email?error=cancelled");

    // Exchanges the temporary one-time authorization code for an access token (short-lived digital pass)
    const data = await (await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        body: new URLSearchParams({
            code,
            client_id: process.env.GOOGLE_CLIENT_ID!,
            client_secret: process.env.GOOGLE_CLIENT_SECRET!,
            redirect_uri: process.env.GOOGLE_REDIRECT_URI!,
            grant_type: "authorization_code",
        }),
    })).json();
    if (!data.access_token) return go("/settings/email?error=" + (data.error ?? "failed"));

    const res = go("/dashboard");
    // httpOnly hides the cookie from browser JavaScript; sameSite:"lax" helps stop cross-site cookie attacks
    res.cookies.set("g_token", data.access_token, { httpOnly: true, sameSite: "lax", maxAge: data.expires_in });
    res.cookies.delete("g_state");
    // Clear any saved Outlook login so only one email provider is active at a time
    res.cookies.delete("ms_refresh");
    return res;
}