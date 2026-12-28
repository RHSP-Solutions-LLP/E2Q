"use server";
// What the buttons on the enquiry page do
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getClarification, saveDraft, sendDraft, writeDraft } from "@/lib/clarify";

const ORG = 1; // until we add login

export async function chooseProduct(form: FormData) {
    await db.query(
        `update line_items set product_id=$3, confirmed_at=now(),
           missing_detail = case when quantity is null then 'Quantity not given' end
         where organization_id=$1 and id=$2
           and exists (select 1 from products where organization_id=$1 and id=$3 and is_active)`,
        [ORG, String(form.get("line")), String(form.get("product"))]);
    // an unsent draft may now ask something already answered, so throw it away
    await db.query(
        `delete from messages where organization_id=$1 and state='draft'
           and enquiry_id = (select enquiry_id from line_items where organization_id=$1 and id=$2)`,
        [ORG, String(form.get("line"))]);
    revalidatePath("/enquiries/[id]", "page");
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
    const id = String(form.get("enquiry"));
    await askTab(form, async () => {
        const m = await getClarification(id);
        // after the customer replies, the old email is history, so write a new one
        const { rows: [e] } = await db.query("select status from enquiries where organization_id=$1 and id=$2", [ORG, id]);
        if (!m || (m.state === "sent" && e.status === "needs_clarification")) await writeDraft(id);
    });
}

export async function rewrite(form: FormData) {
    await askTab(form, () => writeDraft(String(form.get("enquiry"))));
}

export async function save(form: FormData) {
    await askTab(form, () => saveDraft(String(form.get("draft")), String(form.get("body"))));
}

export async function send(form: FormData) {
    await askTab(form, () => sendDraft(String(form.get("draft")), String(form.get("body"))));
}