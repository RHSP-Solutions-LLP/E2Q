// Microsoft sends the user here after they allow access
import { NextRequest, NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { canManageMailbox } from "@/lib/permissions";
import { saveMailbox } from "@/lib/mailbox";
import { tokenRequest } from "@/lib/outlook";

export async function GET(req: NextRequest) {
    const user = await getUser();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!canManageMailbox(user.role)) return Response.json({ error: "Forbidden" }, { status: 403 });
    const q = req.nextUrl.searchParams;
    const fail = NextResponse.redirect(new URL("/settings/email?error=outlook", req.url));
    const state = q.get("state");
    if (!q.get("code") || !state || state !== req.cookies.get("ms_state")?.value) return fail;

    const tokens = await tokenRequest({
        grant_type: "authorization_code", code: q.get("code")!, redirect_uri: process.env.MS_REDIRECT_URI!,
    });
    if (!tokens.refresh_token) return fail;

    const me = await (await fetch("https://graph.microsoft.com/v1.0/me",
        { headers: { Authorization: `Bearer ${tokens.access_token}` }, cache: "no-store" })).json();
    const email = me.mail ?? me.userPrincipalName;
    if (!email) return fail;
    await saveMailbox("microsoft_365", email, tokens.refresh_token, user);

    const res = NextResponse.redirect(new URL("/dashboard", req.url));
    res.cookies.delete("ms_state");
    return res;
}