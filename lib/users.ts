// Database work for the Users screen
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/password";

export type Status = "invited" | "active" | "deactivated";
export const ROLES = [
    ["admin", "Admin"],
    ["sales_engineer", "Sales Engineer"],
    ["commercial_director", "Commercial Director"],
];
const isRole = (role: string) => ROLES.some(([value]) => value === role);

// test users are fixed, so nobody can edit them
const REAL = "email not like '%@test.local'";

export async function listUsers(org: string) {
    const { rows } = await db.query(
        `select id, full_name, email, role, status from users where organization_id=$1 order by full_name`, [org]);
    return rows as { id: string; full_name: string; email: string; role: string; status: Status }[];
}

// each function returns an error message, or "" when it worked
export async function addUser(org: string, name: string, email: string, role: string, password: string) {
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a name and a valid email.";
    if (email.endsWith("@test.local")) return "@test.local is kept for test users.";
    if (!isRole(role)) return "Choose a role.";
    if (password.length < 8) return "Password needs at least 8 characters.";
    try {
        await db.query(
            "insert into users (organization_id, full_name, email, role, password_hash) values ($1,$2,$3,$4,$5)",
            [org, name, email, role, hashPassword(password)]);
    } catch (e) {
        if ((e as { code?: string }).code === "23505") return "That email is already added.";
        throw e;
    }
    return "";
}

export async function setRole(org: string, id: string, role: string) {
    if (!isRole(role)) return;
    await db.query(`update users set role=$3 where organization_id=$1 and id=$2 and ${REAL}`, [org, id, role]);
}

export async function setPassword(org: string, id: string, password: string) {
    if (password.length < 8) return "Password needs at least 8 characters.";
    await db.query(`update users set password_hash=$3 where organization_id=$1 and id=$2 and ${REAL}`,
        [org, id, hashPassword(password)]);
    return "";
}

// someone switched back on is "invited" until they sign in again
export async function setActive(org: string, id: string, active: boolean) {
    await db.query(`update users set status=$3 where organization_id=$1 and id=$2 and ${REAL}`,
        [org, id, active ? "invited" : "deactivated"]);
}