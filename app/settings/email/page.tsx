// WHAT: Shows whether a sales mailbox is connected and provides buttons to connect Google, connect Outlook, or disconnect.
// WHEN: Runs when the user visits /settings/email (including after disconnecting or when an OAuth error occurs).
// USES: lib/mail.ts (getProfile), /api/google/connect, /api/outlook/connect, and /api/disconnect.
// USED BY: components/Header.tsx, app/settings/layout.tsx, app/api/disconnect/route.ts, and OAuth callbacks.

import { mail } from "@/lib/mail";

// Checks the active mailbox profile and shows either the connected email with Disconnect or the connect buttons
export default async function EmailSettings({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
    const { error } = await searchParams;
    const profile = await (await mail()).getProfile();
    const button = "inline-block rounded-full bg-accent px-6 py-3 text-sm font-medium text-white";

    return (
        <main className="mx-auto max-w-[1200px] py-8">
            <h1 className="mb-6 text-2xl font-semibold">Email connection</h1>
            <div className="max-w-xl rounded-3xl bg-white p-10 text-center shadow-soft">
                {error && <p className="mb-4 text-sm text-accent">Could not connect: {error}</p>}
                <h2 className="text-xl font-semibold">{profile ? profile.emailAddress : "Connect your sales mailbox"}</h2>
                <p className="mb-6 mt-2 text-sm text-muted">
                    {profile ? "Connected" : "All emails in this mailbox are treated as business enquiries."}
                </p>
                {profile ? (
                    <form action="/api/disconnect" method="post"><button className={button}>Disconnect</button></form>
                ) : (
                    <div className="flex justify-center gap-3">
                        <a href="/api/google/connect" className={button}>Connect with Google</a>
                        <a href="/api/outlook/connect" className={button}>Connect with Outlook</a>
                    </div>
                )}
            </div>
        </main>
    );
}