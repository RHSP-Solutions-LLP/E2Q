// WHAT: Shows whether a sales mailbox is connected and lets Admins connect/replace/disconnect it.
// WHEN: Runs when an Admin or Commercial Director visits /settings/email.
// USES: lib/mail.ts, lib/mailbox.ts (getMailboxAudit), components/ConfirmButton.tsx, and mailbox API routes.

import { redirect } from "next/navigation";
import ConfirmButton from "@/components/ConfirmButton";
import { requireUser } from "@/lib/auth";
import { mail } from "@/lib/mail";
import { getMailboxAudit } from "@/lib/mailbox";
import { canManageMailbox, canManageSettings } from "@/lib/permissions";

const providerLabel = { gmail: "Google", microsoft_365: "Outlook" };

export default async function EmailSettings({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
    const user = await requireUser();
    if (!canManageSettings(user.role)) redirect("/dashboard");
    const isAdmin = canManageMailbox(user.role);
    const { error } = await searchParams;
    const profile = await (await mail()).getProfile();
    const audit = await getMailboxAudit();
    const button = "inline-block rounded-full bg-accent px-6 py-3 text-sm font-medium text-white";
    const outline = "inline-block rounded-full border border-outline bg-white px-5 py-2.5 text-sm font-medium hover:bg-elevated";

    return (
        <main className="mx-auto max-w-[1200px] py-8">
            <h1 className="mb-6 text-2xl font-semibold">Email connection</h1>
            <div className="max-w-xl rounded-3xl bg-white p-10 text-center shadow-soft">
                {error && <p className="mb-4 text-sm text-accent">Could not connect: {error}</p>}
                <h2 className="text-xl font-semibold">{profile ? profile.emailAddress : "Connect your sales mailbox"}</h2>
                <p className="mb-6 mt-2 text-sm text-muted">
                    {profile ? "Connected" : "All emails in this mailbox are treated as business enquiries."}
                </p>

                {!isAdmin ? (
                    <p className="text-sm text-muted">Only an Admin can connect or disconnect the mailbox.</p>
                ) : profile ? (
                    <div className="space-y-4">
                        <form action="/api/disconnect" method="post">
                            <ConfirmButton message={`Disconnect ${profile.emailAddress}? Syncing will stop until a mailbox is connected again.`}
                                className={button}>
                                Disconnect
                            </ConfirmButton>
                        </form>
                        <div className="flex flex-wrap justify-center gap-3 border-t border-outline pt-4">
                            <form action="/api/google/connect" method="get">
                                <ConfirmButton message={`A mailbox (${profile.emailAddress}) is already connected. Replace it with Google?`}
                                    className={outline}>
                                    Switch to Google
                                </ConfirmButton>
                            </form>
                            <form action="/api/outlook/connect" method="get">
                                <ConfirmButton message={`A mailbox (${profile.emailAddress}) is already connected. Replace it with Outlook?`}
                                    className={outline}>
                                    Switch to Outlook
                                </ConfirmButton>
                            </form>
                        </div>
                    </div>
                ) : (
                    <div className="flex justify-center gap-3">
                        <a href="/api/google/connect" className={button}>Connect with Google</a>
                        <a href="/api/outlook/connect" className={button}>Connect with Outlook</a>
                    </div>
                )}
            </div>

            {audit.length > 0 && (
                <section className="mt-6 max-w-xl rounded-3xl bg-white p-6 text-sm shadow-soft">
                    <h2 className="font-semibold">Connection history</h2>
                    <ul className="mt-3 space-y-2">
                        {audit.map((a) => (
                            <li key={a.id} className="border-t border-outline pt-2 first:border-t-0 first:pt-0">
                                <b>{a.user_name}</b> {a.action} <span className="font-medium">{a.email_address}</span>{" "}
                                <span className="text-muted">({providerLabel[a.provider]})</span>
                                <span className="block text-xs text-muted">
                                    {a.created_at.toLocaleString("en-IN", {
                                        day: "numeric", month: "short", year: "numeric",
                                        hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata",
                                    })}
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </main>
    );
}
