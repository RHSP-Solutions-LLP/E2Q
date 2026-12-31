// Who is logged in. The cookie holds "userId.expiry.signature".
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db";

const COOKIE = "e2q_session", HOURS = 12;

export type Role = "admin" | "sales_engineer" | "commercial_director";
export type User = { id: string; organization_id: string; full_name: string; email: string; role: Role };

export const testLoginOn = () =>
    process.env.ENABLE_TEST_LOGIN === "true" && process.env.NODE_ENV !== "production";

// only someone who knows SESSION_SECRET can make this signature
function sign(value: string) {
    const secret = process.env.SESSION_SECRET;
    if (!secret || secret.length < 32) throw new Error("SESSION_SECRET is missing in .env.local");
    return createHmac("sha256", secret).update(value).digest("hex");
}

export async function startSession(userId: string) {
    const value = `${userId}.${Date.now() + HOURS * 3600_000}`;
    (await cookies()).set(COOKIE, `${value}.${sign(value)}`, {
        httpOnly: true, sameSite: "lax", path: "/", maxAge: HOURS * 3600,
        secure: process.env.NODE_ENV === "production",
    });
    await db.query("update users set last_login_at=now() where id=$1", [userId]);
}

export async function endSession() {
    (await cookies()).delete(COOKIE);
}

// The logged-in user, or null. cache() means one database read per page load
export const getUser = cache(async (): Promise<User | null> => {
    const [id, expires, signature] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
    if (!signature) return null;
    const expected = Buffer.from(sign(`${id}.${expires}`));
    const given = Buffer.from(signature);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    if (Number(expires) < Date.now()) return null;
    // read every time, so a deactivated user loses access at once
    const { rows: [user] } = await db.query(
        "select id, organization_id, full_name, email, role from users where id=$1 and status='active'", [id]);
    return user ?? null;
});

export async function requireUser() {
    const user = await getUser();
    if (!user) redirect("/login");
    return user;
}

// True only when CRON_SECRET is set and matches "Authorization: Bearer <CRON_SECRET>"
export function isCron(req: Request) {
    const secret = process.env.CRON_SECRET;
    if (!secret) return false;
    const given = Buffer.from(req.headers.get("authorization") ?? "");
    const expected = Buffer.from(`Bearer ${secret}`);
    return given.length === expected.length && timingSafeEqual(given, expected);
}