// Step 2: they come back. Let them in only if an admin added that email
import { NextRequest, NextResponse } from "next/server";
import { startSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { isProvider, redirectUri, signedInEmail } from "@/lib/oauth";

export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
    const { provider } = await params;
    if (!isProvider(provider)) return new NextResponse("Not found", { status: 404 });

    const base = process.env.APP_URL || req.nextUrl.origin;
    const go = (path: string) => {
        const res = NextResponse.redirect(new URL(path, base));
        res.cookies.delete("login_state");
        return res;
    };

    const code = req.nextUrl.searchParams.get("code");
    const state = req.nextUrl.searchParams.get("state");
    if (!code || !state || state !== req.cookies.get("login_state")?.value) return go("/login?error=failed");

    const email = await signedInEmail(provider, code, redirectUri(provider, req.nextUrl.origin));
    if (!email) return go("/login?error=failed");

    const { rows: [user] } = await db.query(
        "update users set status='active' where lower(email)=$1 and status<>'deactivated' returning id", [email]);
    if (!user) return go("/login?error=noaccess");

    await startSession(user.id);
    return go("/dashboard");
}
