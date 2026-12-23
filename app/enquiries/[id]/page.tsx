// WHAT: Displays one saved email in a safe frame, with its attachments and space for the quote.
// WHEN: Runs when you click an email on /dashboard (/enquiries/<email-id>).
// USES: lib/emails.ts (reads Postgres), app/api/google/attachment/route.ts (downloads), next/navigation.
// USED BY: Next.js. The dashboard links here.

import Link from "next/link";
import { notFound } from "next/navigation";
import { getSaved } from "@/lib/emails";

// Loads one email by the id in the URL, or shows the 404 page
export default async function Enquiry({ params }: { params: Promise<{ id: string }> }) {
    const email = await getSaved((await params).id);
    if (!email) notFound();

    // Security rules around the email HTML: no scripts or unsafe content
    const doc = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline' https:; font-src https: data:">
<meta name="referrer" content="no-referrer"><base target="_blank">
<style>body{font-family:Arial,sans-serif;font-size:14px;margin:0;overflow-wrap:anywhere}img{max-width:100%}</style>
${email.html}`;

    return (
        <main className="mx-auto max-w-[1360px] py-8">
            <Link href="/dashboard" className="text-sm text-muted">← Dashboard</Link>
            <div className="mt-4 grid grid-cols-[3fr_2fr] gap-4">
                <section className="min-w-0 rounded-3xl bg-white p-8 shadow-soft">
                    <h1 className="text-xl font-semibold">{email.subject}</h1>
                    <div className="mt-4 flex items-center gap-3 border-b border-outline pb-4">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-elevated font-semibold">
                            {email.sender.charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0 text-sm">
                            <p className="truncate font-medium">{email.from}</p>
                            <p className="truncate text-muted">to {email.to} · {email.time}</p>
                        </div>
                    </div>

                    {/* sandbox stops the email from running code or breaking our page */}
                    <iframe title="Email" srcDoc={doc} sandbox="allow-popups allow-popups-to-escape-sandbox"
                        className="mt-4 h-[70vh] w-full" />

                    {email.attachments.length > 0 && (
                        <div className="mt-4 border-t border-outline pt-4">
                            <p className="mb-2 text-sm font-semibold">Attachments ({email.attachments.length})</p>
                            <div className="flex flex-wrap gap-2">
                                {email.attachments.map((a) => (
                                    <a key={a.partId} target="_blank"
                                        href={`/api/google/attachment?message=${encodeURIComponent(email.id)}&part=${encodeURIComponent(a.partId)}`}
                                        className="rounded-[10px] border border-outline px-4 py-3 text-xs hover:bg-elevated">
                                        <span className="block font-medium">{a.name}</span>
                                        <span className="text-muted">{Math.max(1, Math.round(a.size / 1024))} KB</span>
                                    </a>
                                ))}
                            </div>
                        </div>
                    )}
                </section>

                <section className="flex items-center justify-center rounded-3xl bg-elevated text-sm text-muted">
                    Quote will appear here
                </section>
            </div>
        </main>
    );
}