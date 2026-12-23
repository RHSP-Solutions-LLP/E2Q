// Forgets the mailbox and its token
import { NextRequest, NextResponse } from "next/server";
import { removeMailbox } from "@/lib/mailbox";

export async function POST(req: NextRequest) {
    await removeMailbox();
    return NextResponse.redirect(new URL("/settings/email", req.url), 303);
}