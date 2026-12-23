// WHAT: Finishes the Microsoft Outlook sign-in flow by trading Microsoft's code for a long-lived refresh token cookie.
// WHEN: Runs when Microsoft redirects the browser back to GET /api/outlook/callback after the user approves access.
// USES: lib/outlook.ts (tokenRequest) and Microsoft's OAuth token endpoint.
// USED BY: Microsoft OAuth redirect started by app/api/outlook/connect/route.ts

import { NextRequest, NextResponse } from "next/server";
import { tokenRequest } from "@/lib/outlook";

// Verifies Microsoft's response, saves the refresh token in a cookie, clears Google cookies, and redirects
export async function GET(req: NextRequest) {
    const go = (path: string) => NextResponse.redirect(new URL(path, req.url));
    const code = req.nextUrl.searchParams.get("code");
    const state = req.nextUrl.searchParams.get("state");
    // Checks the random "state" value against our cookie to block fake login redirects (CSRF protection)
    if (!code || !state || state !== req.cookies.get("ms_state")?.value) return go("/settings/email?error=cancelled");

    // Exchanges the temporary authorization code for a refresh token (long-lived key used to get new access tokens)
    const data = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: process.env.MS_REDIRECT_URI! });
    if (!data.refresh_token) return go("/settings/email?error=" + (data.error ?? "failed"));

    const res = go("/dashboard");
    // Save the refresh token for 90 days in an httpOnly cookie (hidden from browser JavaScript)
    res.cookies.set("ms_refresh", data.refresh_token, { httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 90 });
    // Clean up the temporary state cookie and any old Google login cookies
    for (const name of ["ms_state", "g_token", "g_refresh"]) res.cookies.delete(name);
    return res;
}