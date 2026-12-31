// Forgets the mailbox and its token
import { NextRequest, NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { canManageMailbox } from "@/lib/permissions";
import { removeMailbox } from "@/lib/mailbox";

export async function POST(req: NextRequest) {
    const user = await getUser();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!canManageMailbox(user.role)) return Response.json({ error: "Forbidden" }, { status: 403 });
    await removeMailbox(user);
    return NextResponse.redirect(new URL("/settings/email", req.url), 303);
}