// Step 1: send the browser to Microsoft or Google
import { NextRequest, NextResponse } from "next/server";
import { authorizeUrl, isProvider, redirectUri } from "@/lib/oauth";

export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
    const { provider } = await params;
    if (!isProvider(provider)) return new NextResponse("Not found", { status: 404 });

    // a random value we check on the way back, so nobody else can start this login for you
    const state = crypto.randomUUID();
    const res = NextResponse.redirect(authorizeUrl(provider, redirectUri(provider, req.nextUrl.origin), state));
    res.cookies.set("login_state", state, {
        httpOnly: true, sameSite: "lax", path: "/", maxAge: 600, secure: process.env.NODE_ENV === "production",
    });
    return res;
}
