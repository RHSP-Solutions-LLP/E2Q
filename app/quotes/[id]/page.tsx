// The quotation screen: the customer's email on the left, our quotation email on the right
import Link from "next/link";
import { notFound } from "next/navigation";
import DateBox from "@/components/DateBox";
import DiscountBox from "@/components/DiscountBox";
import History from "@/components/History";
import ReadingReply from "@/components/ReadingReply";
import Recipients from "@/components/Recipients";
import Submit from "@/components/Submit";
import Thread from "@/components/Thread";
import { getReplyAllCc } from "@/lib/clarify";
import { requireUser } from "@/lib/auth";
import { canApproveQuote } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getSaved } from "@/lib/emails";
import { isReading } from "@/lib/lock";
import { approvalFor, calculate, getDraft } from "@/lib/quote";
import { quoteHtml } from "@/lib/quote-html";
import { approve, needClarification, saveDraft, send, sendForApproval } from "@/app/quotes/actions";
const ORG = 1; // until we add login

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cols = "grid grid-cols-[minmax(0,1fr)_4.5rem_6.5rem_4rem_7rem] items-center gap-3 px-3";

export default async function Quotation({ params, searchParams }:
    { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
    const user = await requireUser();
    const { id } = await params;
    const { error } = await searchParams;
    if (!/^\d+$/.test(id)) notFound();
    if (await isReading(id)) return <ReadingReply />;
    const { rows: [e] } = await db.query(
        `select e.reference, e.status, o.name as org_name, c.name as customer, p.name as contact,
                m.provider_message_id, m.from_name, m.from_email
         from enquiries e
         join organizations o on o.id = e.organization_id
         left join customers c on c.id = e.customer_id
         left join contacts p on p.id = e.contact_id
         join messages m on m.enquiry_id = e.id and m.direction = 'incoming'
         where e.organization_id=$1 and e.id=$2 order by m.id limit 1`, [ORG, id]);
    if (!e) notFound();
    const email = await getSaved(encodeURIComponent(e.provider_message_id));
    if (!email) notFound();

    // Final read-only view once the quotation email has been sent
    if (e.status === "sent") {
        await db.query("update enquiries set has_new_reply=false where organization_id=$1 and id=$2", [ORG, id]);
        const { rows: [sent] } = await db.query(
            `select * from quotes where organization_id=$1 and enquiry_id=$2 and sent_at is not null
             order by version desc limit 1`, [ORG, id]);
        const sentLines = sent
            ? (await db.query("select * from quote_lines where quote_id=$1 order by id", [sent.id])).rows
            : [];
        const { rows: [sentMsg] } = await db.query(
            `select to_email, cc_email from messages where organization_id=$1 and enquiry_id=$2
             and direction='outgoing' and state='sent' order by sent_at desc, id desc limit 1`, [ORG, id]);
        const sentOn = sent
            ? (sent.sent_at as Date).toLocaleString("en-IN", {
                day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata",
            })
            : null;
        const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", {
            day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata",
        });
        const sentMessage = sent?.message ??
            `Dear ${e.from_name || "Sir/Madam"},\n\nThank you for your enquiry. Please find our quotation below.\n\nRegards`;
        const billHtml = sent ? quoteHtml({
            orgName: e.org_name,
            reference: e.reference,
            version: Number(sent.version),
            date: fmtDate(sent.sent_at as Date),
            validTill: fmtDate(sent.valid_until ?? new Date((sent.sent_at as Date).getTime() + sent.valid_days * 86_400_000)),
            customer: { company: e.customer, contact: e.contact ?? e.from_name, email: e.from_email },
            message: sentMessage,
            lines: sentLines.map((l) => ({
                name: l.name,
                sku: l.sku,
                quantity: Number(l.quantity),
                unit: l.unit ?? "",
                listPrice: Number(l.list_price),
                discountPercent: Number(l.discount_percent),
                lineTotal: Number(l.line_total),
            })),
            subtotal: Number(sent.subtotal),
            gstRate: Number(sent.gst_rate),
            gstAmount: Number(sent.gst_amount),
            grandTotal: Number(sent.grand_total),
        }) : "";

        return (
            <main className="mx-auto max-w-[1360px] py-8">
                <div className="flex items-center gap-4">
                    <Link href="/dashboard" className="text-sm text-muted">← Dashboard</Link>
                    <span className="font-semibold">{e.reference}</span>
                    <span className="text-muted">{e.customer}</span>
                </div>

                <div className="mt-4 grid grid-cols-[2fr_3fr] gap-4">
                    <section className="sticky top-24 max-h-[calc(100vh-7rem)] min-w-0 self-start overflow-y-auto rounded-3xl bg-white p-6 shadow-soft">
                        <h1 className="text-xl font-semibold">{email.subject}</h1>
                        <Thread id={email.id} />
                    </section>

                    <section className="min-w-0 self-start rounded-3xl bg-white p-6 text-sm shadow-soft">
                        {!sent ? (
                            <p className="text-muted">Sent quotation not found.</p>
                        ) : (
                            <>
                                <div className="mb-3"><Recipients to={sentMsg?.to_email ?? email.from} cc={sentMsg?.cc_email ?? ""} readOnly /></div>
                                <p className="mb-4 text-xs font-medium text-muted">Sent on {sentOn}</p>
                                <div className="min-w-0 w-full" dangerouslySetInnerHTML={{ __html: billHtml }} />
                            </>
                        )}
                        <div className="mt-4"><History enquiry={id} /></div>
                    </section>
                </div>
            </main>
        );
    }

    const draft = await getDraft(id);
    const defaultCc = await getReplyAllCc(id, e.from_email);
    const q = await calculate(id, draft?.discounts, draft?.gst);
    const approval = approvalFor(draft, q);
    const blocked = q.problems.length > 0;
    const day = (d: Date) => d.toLocaleDateString("en-CA"); // 2027-01-29
    const validTill = day(draft?.valid_until ?? new Date(Date.now() + q.validDays * 86_400_000));
    const message = draft?.message ??
        `Dear ${e.contact ?? "Sir/Madam"},\n\nThank you for your enquiry. Please find our quotation below.\n\nRegards`;
    const canSend = !blocked && !draft?.sent_at && (approval === "not_needed" || approval === "approved");
    const button = "rounded-full px-5 py-2.5 text-sm font-medium";

    return (
        <main className="mx-auto max-w-[1360px] py-8">
            <div className="flex items-center gap-4">
                <Link href="/dashboard" className="text-sm text-muted">← Dashboard</Link>
                <span className="font-semibold">{e.reference}</span>
                <span className="text-muted">{e.customer}</span>
                <form action={needClarification} className="ml-auto">
                    <input type="hidden" name="enquiry" value={id} />
                    <input type="hidden" name="email" value={e.provider_message_id} />
                    <Submit className="rounded-full border border-ink/30 bg-white px-5 py-2.5 text-sm font-medium">Need clarification</Submit>
                </form>
            </div>

            <div className="mt-4 grid grid-cols-[2fr_3fr] gap-4">
                <section className="sticky top-24 max-h-[calc(100vh-7rem)] min-w-0 self-start overflow-y-auto rounded-3xl bg-white p-6 shadow-soft">
                    <h1 className="text-xl font-semibold">{email.subject}</h1>
                    <Thread id={email.id} />
                </section>

                <section className="min-w-0 self-start rounded-3xl bg-white p-6 text-sm shadow-soft">
                    <h2 className="text-base font-semibold">Quotation email</h2>
                    <Recipients to={email.from} cc={defaultCc} form="mail" />
                    {/* belongs to the form at the bottom, so every button saves it */}
                    <textarea form="mail" name="message" defaultValue={message} rows={6} aria-label="Message"
                        className="mt-3 w-full rounded-2xl border border-outline p-4 outline-none focus:border-accent" />

                    {blocked && (
                        <ul className="mt-3 list-disc rounded-2xl bg-elevated py-3 pl-8 text-accent">
                            {q.problems.map((p) => <li key={p}>{p}</li>)}
                        </ul>
                    )}

                    <div className="mt-4 overflow-hidden rounded-2xl border border-outline">
                        <div className={`${cols} py-2 text-xs font-medium text-muted`}>
                            <span>Item</span><span>Qty</span><span className="text-right">Unit price</span>
                            <span className="text-center">Disc %</span><span className="text-right">Total</span>
                        </div>
                        {q.lines.map((l) => (
                            <div key={l.line_item_id} className={`${cols} border-t border-outline py-3`}>
                                <div className="min-w-0">
                                    <p className="font-medium">
                                        {l.name}
                                        {l.item_type === "traded" && <span title="Traded item" className="ml-1.5 text-accent">◆</span>}
                                    </p>
                                    <p className="text-xs text-muted">SKU {l.sku}</p>
                                </div>
                                <span>{l.quantity} {l.unit}</span>
                                <span className="text-right">{inr(l.list_price)}</span>
                                <DiscountBox key={l.discount_percent} enquiry={id} line={l.line_item_id}
                                    saved={l.discount_percent} action={saveDraft} />
                                <span className="text-right font-semibold">{inr(l.line_total)}</span>
                            </div>
                        ))}
                        <div className="space-y-1 border-t border-outline bg-elevated px-3 py-3">
                            <p className="flex justify-between"><span>Subtotal</span><span>{inr(q.subtotal)}</span></p>
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <span>GST</span>
                                    <DiscountBox key={q.gstRate} enquiry={id} name="gst" saved={q.gstRate} action={saveDraft} />
                                    <span>%</span>
                                </div>
                                <span>{inr(q.gstAmount)}</span>
                            </div>
                            <p className="flex justify-between text-base font-semibold"><span>Grand total</span><span>{inr(q.grandTotal)}</span></p>
                        </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-xs text-muted">
                        <DateBox key={validTill} enquiry={id} saved={validTill} min={day(new Date())} action={saveDraft} />
                        <span><span className="text-accent">◆</span> Traded item · {q.tradedShare}% of subtotal</span>
                    </div>
                    {draft?.sent_at && (
                        <p className="mt-4 rounded-2xl bg-elevated px-4 py-3 font-medium">
                            Sent on {draft.sent_at.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}.
                            Press Save or change a number to make a new version.
                        </p>
                    )}
                    {error && <p className="mt-4 rounded-2xl bg-elevated px-4 py-3 text-accent">Not sent. {error}</p>}

                    {approval !== "not_needed" && (
                        <div className="mt-4 rounded-2xl bg-[#FEF3C7] px-4 py-3 text-[#92400E]">
                            <p className="font-semibold">
                                {approval === "needed" ? "Needs Director approval"
                                    : approval === "pending" ? "Waiting for Director approval" : "Approved by Director"}
                            </p>
                            {q.reasons.map((r) => <p key={r} className="text-xs">{r}</p>)}
                        </div>
                    )}

                    <form id="mail" action={saveDraft} className="mt-4 flex flex-wrap justify-end gap-2">
                        <input type="hidden" name="enquiry" value={id} />
                        {approval === "pending" && canApproveQuote(user.role) && (
                            <Submit formAction={approve} className={`${button} mr-auto border border-outline`}>
                                Approve as Director
                            </Submit>
                        )}
                        <button disabled={blocked} className={`${button} border border-outline disabled:opacity-40`}>Save</button>
                        <button formAction={sendForApproval} disabled={blocked || approval !== "needed"}
                            className={`${button} bg-ink text-white disabled:bg-elevated disabled:text-muted`}>
                            Send for approval
                        </button>
                        <button formAction={send} disabled={!canSend}
                            className={`${button} bg-accent text-white disabled:bg-elevated disabled:text-muted`}>
                            Send
                        </button>
                    </form>
                    <div className="mt-4"><History enquiry={id} /></div>
                </section>
            </div>
        </main>
    );
}