// Sends the user to Google to allow access
//NextResponse.redirect(url) tells the browser to go to Google's sign-in page.
//res.cookies.set(...) leaves a small note, a cookie, in the browser.
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { canManageMailbox } from "@/lib/permissions";

export async function GET() {
    const user = await getUser();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!canManageMailbox(user.role)) return Response.json({ error: "Forbidden" }, { status: 403 });
    const state = crypto.randomUUID();
    const url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        redirect_uri: process.env.GOOGLE_REDIRECT_URI!,
        response_type: "code",
        scope: "https://www.googleapis.com/auth/gmail.readonly",
        access_type: "offline", // give a refresh token
        prompt: "consent",      // give it every time, not just the first
        state,
    });
    const res = NextResponse.redirect(url);
    res.cookies.set("g_state", state, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
    return res;
}