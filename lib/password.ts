// Checks email + password. Only a scrambled form (hash) of a password is ever stored.
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { testLoginOn } from "@/lib/auth";
import { db } from "@/lib/db";

export function hashPassword(password: string) {
    const salt = randomBytes(16).toString("hex");
    return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

function matches(password: string, stored: string) {
    const [salt, hash] = stored.split(":");
    if (!hash) return false;
    const given = scryptSync(password, salt, 64), expected = Buffer.from(hash, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
}

// after 5 wrong tries an email is blocked for 15 minutes
const tries = new Map<string, { count: number; until: number }>();

export async function checkLogin(email: string, password: string): Promise<{ id?: string; error: string }> {
    const t = tries.get(email);
    if (t && t.until > Date.now() && t.count >= 5) return { error: "Too many tries. Wait 15 minutes." };

    const { rows: [user] } = await db.query(
        "select id, password_hash from users where lower(email)=$1 and status<>'deactivated'", [email]);

    // test users have no stored password: they use the one in .env.local, on this computer only
    const testPassword = process.env.TEST_LOGIN_PASSWORD;
    const ok = !!user && (email.endsWith("@test.local")
        ? testLoginOn() && !!testPassword && password === testPassword
        : !!user.password_hash && matches(password, user.password_hash));

    if (!ok) {
        const count = t && t.until > Date.now() ? t.count + 1 : 1;
        tries.set(email, { count, until: Date.now() + 15 * 60_000 });
        return { error: "Wrong email or password." }; // never say which one was wrong
    }
    tries.delete(email);
    await db.query("update users set status='active' where id=$1", [user.id]);
    return { id: user.id, error: "" };
}