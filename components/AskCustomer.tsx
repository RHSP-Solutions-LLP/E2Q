// The "Ask customer" tab: the drafted email, which you can edit and send
import Link from "next/link";
import Recipients from "@/components/Recipients";
import Submit from "@/components/Submit";
import { openAsk, rewrite, save, send } from "@/app/enquiries/[id]/actions";
import { getClarification } from "@/lib/clarify";

type Ids = { enquiry: string; email: string };

const Hidden = ({ enquiry, email }: Ids) => (
    <>
        <input type="hidden" name="enquiry" value={enquiry} />
        <input type="hidden" name="email" value={email} />
    </>
);

export function Tabs({ enquiry, email, asking }: Ids & { asking: boolean }) {
    const tab = "rounded-full px-4 py-2";
    return (
        <div className="flex w-fit gap-1 rounded-full bg-elevated p-1 text-sm">
            <Link href={`/enquiries/${encodeURIComponent(email)}`} className={`${tab} ${asking ? "" : "bg-white font-medium"}`}>
                Line items
            </Link>
            <form action={openAsk}>
                <Hidden enquiry={enquiry} email={email} />
                <Submit className={`${tab} ${asking ? "bg-white font-medium" : ""}`}>Ask customer</Submit>
            </form>
        </div>
    );
}

export default async function AskCustomer({ enquiry, email, error }: Ids & { error?: string }) {
    const m = await getClarification(enquiry);
    const outline = "rounded-full border border-outline px-4 py-2 text-xs font-medium";

    return (
        <section className="rounded-3xl bg-white p-6 text-sm shadow-soft">
            {error && <p className="mb-3 text-xs text-accent">{error}</p>}
            {!m && <p className="text-muted">No draft yet. Click &quot;Ask customer&quot; to write one.</p>}

            {m && <p className="font-medium">{m.subject}</p>}

            {m?.state === "sent" && (
                <>
                    <Recipients to={m.to_email} cc={m.cc_email ?? ""} readOnly />
                    <p className="mt-3 whitespace-pre-wrap rounded-xl bg-elevated p-4">{m.body}</p>
                    <p className="mt-2 text-xs text-muted">
                        Sent {m.sent_at?.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}
                    </p>
                </>
            )}

            {m?.state === "draft" && (
                // the key makes the box show the new text after "Write again"
                <form key={m.id} className="mt-3 space-y-3">
                    <Hidden enquiry={enquiry} email={email} />
                    <input type="hidden" name="draft" value={m.id} />
                    <Recipients to={m.to_email} cc={m.cc_email ?? ""} />
                    <textarea name="body" required defaultValue={m.body} rows={16}
                        className="w-full rounded-xl border border-outline p-4" />
                    <div className="flex flex-wrap items-center gap-2">
                        <Submit formAction={send} className="rounded-full bg-ink px-5 py-2 text-xs font-medium text-white">Send</Submit>
                        <Submit formAction={save} className={outline}>Save</Submit>
                        <Submit formAction={rewrite} className={outline}>Write again</Submit>
                    </div>
                </form>
            )}
        </section>
    );
}