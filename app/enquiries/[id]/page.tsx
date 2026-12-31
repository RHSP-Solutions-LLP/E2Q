// WHAT: Displays one saved email in a safe frame, with its attachments and the line items.
// WHEN: Runs when you click an email on /dashboard (/enquiries/<email-id>).
// USES: lib/emails.ts and lib/enquiry.ts (read Postgres), app/api/google/attachment/route.ts (downloads), next/navigation.
// USED BY: Next.js. The dashboard links here.
import AskCustomer, { Tabs } from "@/components/AskCustomer";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getSaved } from "@/lib/emails";
import { getEnquiry } from "@/lib/enquiry";
import { db } from "@/lib/db";
import { isReading } from "@/lib/lock";
import LineItems from "@/components/LineItems";
import InfoDrawer, { type Row } from "@/components/InfoDrawer";
import ReadingReply from "@/components/ReadingReply";
import Thread from "@/components/Thread";

// Loads one email by the id in the URL, or shows the 404 page
export default async function Enquiry({ params, searchParams }: {
    params: Promise<{ id: string }>; searchParams: Promise<{ line?: string; q?: string; tab?: string; error?: string }>;
}) {
    await requireUser();
    const { id } = await params;
    const email = await getSaved(id);
    const data = await getEnquiry(id);
    if (!email || !data) notFound();
    if (await isReading(data.enquiry.id)) return <ReadingReply />;
    if (data.enquiry.status === "sent") redirect(`/quotes/${data.enquiry.id}`);
    await db.query("update enquiries set has_new_reply=false where organization_id=1 and id=$1", [data.enquiry.id]);


    const query = await searchParams;
    const asking = query.tab === "ask";

    // rows for the (i) panel
    const e = data.enquiry;
    const row = (field: string, value: unknown, source = "Email", quoted: string | null = null, confidence: number | null = null): Row[] =>
        value ? [{ field, value: String(value), source, quoted, confidence }] : [];
    const labels: Record<string, string> = {
        item: "Item", delivery_date: "Delivery date", delivery_address: "Delivery address", payment_terms: "Payment terms",
    };
    const details: Row[] = [
        ...row("Type", [e.type, e.intent].filter(Boolean).join(", "), "AI"),
        ...row("Priority", e.priority, "System"),
        ...row("Customer", e.customer), ...row("Contact", e.contact), ...row("Email", e.email), ...row("Phone", e.phone),
        ...data.fields.flatMap((f) => row(labels[f.field] ?? f.field, f.value, f.file_name ?? "Email",
            f.quoted_text, f.confidence === null ? null : Number(f.confidence))),
    ];

    return (
        <main className="mx-auto max-w-[1360px] py-8">
            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <Link href="/dashboard" className="text-sm text-muted">← Dashboard</Link>
                    <span className="font-semibold">{e.reference}</span>
                </div>
                <InfoDrawer rows={details} />
            </div>
            {e.customer && (
                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm shadow-soft">
                    <b>{e.customer}</b>
                    <span className="text-muted">· {e.contact} · {e.email}</span>
                    {e.customer_source === "enquiry" && (
                        <span className="rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-medium text-[#92400E]">New from email</span>
                    )}
                </div>
            )}
            {e.related_ref && e.related_email_id && (
                <div className="mt-3 rounded-2xl bg-[#FEF3C7] px-5 py-2.5 text-sm text-[#92400E]">
                    May belong to{" "}
                    <Link href={e.related_status === "sent" ? `/quotes/${e.related_id}` : `/enquiries/${encodeURIComponent(e.related_email_id)}`}
                        className="font-semibold underline">
                        {e.related_ref}
                    </Link>
                </div>
            )}
            <div className="mt-4 grid grid-cols-[2.2fr_2.8fr] gap-4">
                <section className="sticky top-24 max-h-[calc(100vh-7rem)] min-w-0 self-start overflow-y-auto rounded-3xl bg-white p-6 shadow-soft">
                    <h1 className="text-xl font-semibold">{email.subject}</h1>
                    <Thread id={email.id} />
                </section>
                <div className="min-w-0 self-start space-y-3">
                    <Tabs enquiry={e.id} email={email.id} asking={asking} />
                    {asking
                        ? <AskCustomer enquiry={e.id} email={email.id} error={query.error} />
                        : <LineItems data={data} search={query} />}
                </div>
            </div>
        </main>
    );
}