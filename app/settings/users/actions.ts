"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import * as users from "@/lib/users";

const PAGE = "/settings/users";

// every action checks this itself: hiding a button does not stop a request
async function admin() {
    const me = await requireUser();
    if (me.role !== "admin") redirect("/dashboard");
    return me;
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

// you cannot change your own role or switch yourself off, so an admin always remains
async function someoneElse(form: FormData) {
    const me = await admin();
    const id = text(form, "id");
    if (!/^\d+$/.test(id) || id === String(me.id)) redirect(PAGE);
    return { org: me.organization_id, id };
}

export async function add(form: FormData) {
    const me = await admin();
    const error = await users.addUser(me.organization_id, text(form, "name"),
        text(form, "email").toLowerCase(), text(form, "role"), String(form.get("password") ?? ""));
    if (error) redirect(`${PAGE}?add=1&error=${encodeURIComponent(error)}`);
    redirect(PAGE);
}

export async function changeRole(form: FormData) {
    const { org, id } = await someoneElse(form);
    await users.setRole(org, id, text(form, "role"));
    revalidatePath(PAGE);
}

export async function resetPassword(form: FormData) {
    const { org, id } = await someoneElse(form);
    const error = await users.setPassword(org, id, String(form.get("password") ?? ""));
    if (error) redirect(`${PAGE}?reset=${id}&error=${encodeURIComponent(error)}`);
    redirect(PAGE);
}

export async function toggle(form: FormData) {
    const { org, id } = await someoneElse(form);
    await users.setActive(org, id, text(form, "active") === "true");
    revalidatePath(PAGE);
}