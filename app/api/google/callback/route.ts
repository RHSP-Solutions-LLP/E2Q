// Google sends the user here after they allow access
import { NextRequest, NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { canManageMailbox } from "@/lib/permissions";
import { saveMailbox } from "@/lib/mailbox";

export async function GET(req: NextRequest) {
    const user = await getUser();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!canManageMailbox(user.role)) return Response.json({ error: "Forbidden" }, { status: 403 });
    const q = req.nextUrl.searchParams;
    const fail = NextResponse.redirect(new URL("/settings/email?error=google", req.url));
    const state = q.get("state");
    if (!q.get("code") || !state || state !== req.cookies.get("g_state")?.value) return fail;

    const tokens = await (await fetch("https://oauth2.googleapis.com/token", {
        method: "POST", cache: "no-store",
        body: new URLSearchParams({
            client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!,
            redirect_uri: process.env.GOOGLE_REDIRECT_URI!, grant_type: "authorization_code", code: q.get("code")!,
        }),
    })).json();
    if (!tokens.refresh_token) return fail;

    const me = await (await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile",
        { headers: { Authorization: `Bearer ${tokens.access_token}` }, cache: "no-store" })).json();
    if (!me.emailAddress) return fail;
    await saveMailbox("gmail", me.emailAddress, tokens.refresh_token, user);

    const res = NextResponse.redirect(new URL("/dashboard", req.url));
    res.cookies.delete("g_state");
    return res;
}