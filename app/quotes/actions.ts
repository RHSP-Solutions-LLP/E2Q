"use server";
// What the buttons on the quotation screen do
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canApproveQuote } from "@/lib/permissions";
import { db } from "@/lib/db";
import { isLocked } from "@/lib/lock";
import { logActivity } from "@/lib/log";
import { getDraft, saveQuote } from "@/lib/quote";
import { sendQuote } from "@/lib/send-quote";

const ORG = 1; // until we add login

// Saves whatever the form changed, on top of what was saved before, and logs the change
async function persist(form: FormData) {
    const enquiry = String(form.get("enquiry"));
    const draft = await getDraft(enquiry);
    const discounts = { ...draft?.discounts };
    const line = form.get("line") ? String(form.get("line")) : null;
    if (line) discounts[line] = Number(form.get("discount"));
    const gst = form.get("gst");
    const message = form.get("message") === null ? null : String(form.get("message")).replace(/\r\n/g, "\n");
    const cc = form.has("cc") ? String(form.get("cc")) : undefined;

    const q = await saveQuote(enquiry, discounts, message ?? draft?.message ?? null,
        gst === null ? draft?.gst : Number(gst), cc);

    const valid = String(form.get("valid") ?? "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(valid)) {
        await db.query("update quotes set valid_until=$2 where id=$1 and $2::date >= current_date", [q.id, valid]);
        await logActivity(enquiry, "changed valid till", valid);
    }
    const item = q.lines.find((l) => l.line_item_id === line);
    if (item) await logActivity(enquiry, "changed discount", `${item.name}: ${draft?.discounts[line!] ?? 0}% to ${item.discount_percent}%`);
    if (gst !== null) await logActivity(enquiry, "changed GST", `${draft?.gst ?? "default"}% to ${q.gstRate}%`);
    if (message !== null && draft?.message && message !== draft.message) await logActivity(enquiry, "edited the email message");
    return { enquiry, id: q.id, approval: q.approval };
}

// The dashboard status follows the approval, then the screen is redrawn
async function finish(enquiry: string, approval: string) {
    await db.query(
        `update enquiries set status = case
             when $3 = 'pending' then 'pending_approval'::enquiry_status
             when $3 = 'approved' then 'director_approved'::enquiry_status
             when status in ('pending_approval', 'director_approved') then 'stp_ready'::enquiry_status
             else status end
         where organization_id=$1 and id=$2`, [ORG, enquiry, approval]);
    revalidatePath("/quotes/[id]", "page");
}

// used by the discount, GST and date boxes, and the Save button
export async function saveDraft(form: FormData) {
    await requireUser();
    const enquiry = String(form.get("enquiry"));
    if (await isLocked(enquiry)) redirect(`/quotes/${enquiry}`);
    const { approval } = await persist(form);
    await finish(enquiry, approval);
}

export async function sendForApproval(form: FormData) {
    await requireUser();
    const enquiry = String(form.get("enquiry"));
    if (await isLocked(enquiry)) redirect(`/quotes/${enquiry}`);
    let { id, approval } = await persist(form);
    if (approval === "needed") {
        await db.query("update quotes set approval_status='pending' where id=$1", [id]);
        await logActivity(enquiry, "sent for Director approval");
        approval = "pending";
    }
    await finish(enquiry, approval);
}

// Stands in for the Director until we add login
export async function approve(form: FormData) {
    const user = await requireUser();
    const enquiry = String(form.get("enquiry"));
    if (!canApproveQuote(user.role)) redirect(`/quotes/${enquiry}`);
    if (await isLocked(enquiry)) redirect(`/quotes/${enquiry}`);
    let { id, approval } = await persist(form);
    if (approval === "pending") {
        await db.query("update quotes set approval_status='approved' where id=$1", [id]);
        await logActivity(enquiry, "approved as Director");
        approval = "approved";
    }
    await finish(enquiry, approval);
}

export async function send(form: FormData) {
    await requireUser();
    const enquiry = String(form.get("enquiry"));
    if (await isLocked(enquiry)) redirect(`/quotes/${enquiry}`);
    const cc = form.has("cc") ? String(form.get("cc")) : undefined;
    const { id, approval } = await persist(form);
    if (approval === "needed" || approval === "pending") return finish(enquiry, approval);
    let error = "";
    try {
        await sendQuote(id, cc);
        await logActivity(enquiry, "sent the quotation");
    } catch (err) {
        console.error(err);
        error = String(err).slice(0, 200);
        await logActivity(enquiry, "sending failed", error);
    }
    revalidatePath("/quotes/[id]", "page");
    redirect(`/quotes/${enquiry}` + (error ? `?error=${encodeURIComponent(error)}` : ""));
}

// Back to the line items, to change a product or quantity
export async function needClarification(form: FormData) {
    await requireUser();
    const enquiry = String(form.get("enquiry"));
    if (await isLocked(enquiry)) redirect(`/quotes/${enquiry}`);
    await logActivity(enquiry, "clicked Need clarification");
    redirect(`/enquiries/${encodeURIComponent(String(form.get("email")))}`);
}