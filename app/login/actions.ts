"use server";

import { redirect } from "next/navigation";
import { endSession, startSession, testLoginOn } from "@/lib/auth";
import { db } from "@/lib/db";
import { checkLogin } from "@/lib/password";

export async function signIn(_error: string, form: FormData) {
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const { id, error } = await checkLogin(email, String(form.get("password") ?? ""));
    if (!id) return error;
    await startSession(id);
    redirect("/dashboard");
}

// one click, no password. Only works on this computer with test login on
export async function testLogin(form: FormData) {
    if (!testLoginOn()) redirect("/login");
    const { rows: [user] } = await db.query(
        "select id from users where email=$1 and email like '%@test.local' and status='active'",
        [String(form.get("email"))]);
    if (!user) redirect("/login");
    await startSession(user.id);
    redirect("/dashboard");
}

export async function signOut() {
    await endSession();
    redirect("/login");
}