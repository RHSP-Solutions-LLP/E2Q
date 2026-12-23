// WHAT: Adds the "Email connection" and "Data import" tab links above all pages inside /settings.
// WHEN: Runs automatically whenever the user visits /settings/email or /settings/data.
// USES: next/link for switching between settings pages without a full page reload.
// USED BY: Next.js automatically for pages inside app/settings/.

import Link from "next/link";

// Wraps the active settings page with the shared settings tab bar
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
    const tab = "rounded-full border border-outline px-4 py-2 hover:bg-elevated";
    return (
        <>
            <nav className="mx-auto flex max-w-[1200px] gap-2 pt-8 text-sm">
                <Link href="/settings/email" className={tab}>Email connection</Link>
                <Link href="/settings/data" className={tab}>Data import</Link>
            </nav>
            {children}
        </>
    );
}