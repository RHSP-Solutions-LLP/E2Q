// WHAT: Starts the Google sign-in flow by redirecting the user to Google's permission screen.
// WHEN: Runs when the user clicks "Connect with Google" on /settings/email (GET /api/google/connect).
// USES: Google's OAuth sign-in page (accounts.google.com/o/oauth2/v2/auth) and Next.js response helpers.
// USED BY: app/settings/email/page.tsx

import { NextResponse } from "next/server";

// Creates a random security value, saves it in a temporary cookie, and sends the browser to Google login
export async function GET() {
    // Random ID saved for 10 minutes so the callback can confirm the login really started here (CSRF protection)
    const state = crypto.randomUUID();
    const res = NextResponse.redirect("https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        redirect_uri: process.env.GOOGLE_REDIRECT_URI!,
        // Ask Google for a one-time code that our server can swap for a token
        response_type: "code",
        // Scope defines the exact permission requested: read-only access to Gmail messages
        scope: "https://www.googleapis.com/auth/gmail.readonly",
        state,
    }));
    // maxAge is in seconds (600 = 10 minutes); httpOnly prevents browser JavaScript from reading the cookie
    res.cookies.set("g_state", state, { httpOnly: true, sameSite: "lax", maxAge: 600 });
    return res;
}