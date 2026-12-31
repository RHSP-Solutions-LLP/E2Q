"use server";
// What the buttons on the enquiry page do
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getClarification, saveDraft, sendDraft, writeDraft } from "@/lib/clarify";
import { settle } from "@/lib/extract";
import { isLocked } from "@/lib/lock";
import { logActivity } from "@/lib/log";

const ORG = 1; // until we add login

// The item as it is now, for the log
async function lineNow(line: string) {
    const { rows: [l] } = await db.query(
        `select l.enquiry_id, l.customer_text, l.quantity::float8 as quantity, p.name as product
         from line_items l left join products p on p.id = l.product_id
         where l.organization_id=$1 and l.id=$2`, [ORG, line]);
    return l as { enquiry_id: string; customer_text: string; quantity: number | null; product: string | null };
}

// After you change an item: drop the old draft, update the status, redraw the page
async function itemChanged(line: string) {
    await db.query(
        `delete from messages where organization_id=$1 and state='draft'
           and enquiry_id = (select enquiry_id from line_items where organization_id=$1 and id=$2)`, [ORG, line]);
    await settle();
    revalidatePath("/enquiries/[id]", "page");
}

async function draftEnquiry(draftId: string) {
    if (!/^\d+$/.test(draftId)) return undefined;
    const { rows: [d] } = await db.query(
        "select enquiry_id from messages where organization_id=$1 and id=$2", [ORG, draftId]);
    return d?.enquiry_id as string | undefined;
}

export async function chooseProduct(form: FormData) {
    await requireUser();
    const line = String(form.get("line"));
    const before = await lineNow(line);
    if (before && await isLocked(before.enquiry_id)) redirect(`/quotes/${before.enquiry_id}`);
    await db.query(
        `update line_items set product_id=$3, confirmed_at=now()
         where organization_id=$1 and id=$2
           and exists (select 1 from products where organization_id=$1 and id=$3 and is_active)`,
        [ORG, line, String(form.get("product"))]);
    const after = await lineNow(line);
    await logActivity(after.enquiry_id, "chose a product",
        `"${after.customer_text}": ${before.product ?? "none"} to ${after.product ?? "none"}`);
    await itemChanged(line);
}

export async function setQuantity(form: FormData) {
    await requireUser();
    const line = String(form.get("line"));
    const before = await lineNow(line);
    if (before && await isLocked(before.enquiry_id)) redirect(`/quotes/${before.enquiry_id}`);
    const quantity = Number(form.get("quantity"));
    if (!(quantity > 0 && quantity < 1e9)) return; // the browser blocks this too
    // an item with a product has nothing left to ask; without one, its product question stays
    await db.query(
        `update line_items set quantity=$3,
           missing_detail = case when product_id is null
             then nullif(regexp_replace(missing_detail, 'Quantity not given( \\| )?', ''), '') end
         where organization_id=$1 and id=$2`, [ORG, line, quantity]);
    await logActivity(before.enquiry_id, "changed quantity",
        `${before.product ?? before.customer_text}: ${before.quantity ?? "none"} to ${quantity}`);
    await itemChanged(line);
}
// Runs a step, then shows the Ask customer tab (with the error, if it failed)
async function askTab(form: FormData, step: () => Promise<void>) {
    let error = "";
    try { await step(); } catch (err) { console.error(err); error = String(err).slice(0, 200); }
    redirect(`/enquiries/${encodeURIComponent(String(form.get("email")))}?tab=ask` +
        (error ? `&error=${encodeURIComponent(error)}` : ""));
}

// Opening the tab writes the first draft
export async function openAsk(form: FormData) {
    await requireUser();
    const id = String(form.get("enquiry"));
    if (await isLocked(id)) redirect(`/quotes/${id}`);
    await askTab(form, async () => {
        const m = await getClarification(id);
        // after the customer replies, the old email is history, so write a new one
        const { rows: [e] } = await db.query("select status from enquiries where organization_id=$1 and id=$2", [ORG, id]);
        if (!m || (m.state === "sent" && e.status === "needs_clarification")) await writeDraft(id);
    });
}

export async function rewrite(form: FormData) {
    await requireUser();
    const id = String(form.get("enquiry"));
    if (await isLocked(id)) redirect(`/quotes/${id}`);
    await askTab(form, () => writeDraft(id));
}

export async function save(form: FormData) {
    await requireUser();
    const draft = String(form.get("draft"));
    const enquiry = await draftEnquiry(draft) ?? String(form.get("enquiry") ?? "");
    if (await isLocked(enquiry)) redirect(`/quotes/${enquiry}`);
    const cc = form.has("cc") ? String(form.get("cc")) : undefined;
    await askTab(form, () => saveDraft(draft, String(form.get("body")), cc));
}

export async function send(form: FormData) {
    await requireUser();
    const draft = String(form.get("draft"));
    const enquiry = await draftEnquiry(draft) ?? String(form.get("enquiry") ?? "");
    if (await isLocked(enquiry)) redirect(`/quotes/${enquiry}`);
    const cc = form.has("cc") ? String(form.get("cc")) : undefined;
    await askTab(form, () => sendDraft(draft, String(form.get("body")), cc));
}