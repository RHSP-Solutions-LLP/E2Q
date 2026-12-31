// The tab links above every page inside /settings
import Link from "next/link";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
    const tab = "rounded-full border border-outline px-4 py-2 hover:bg-elevated";
    return (
        <>
            <nav className="mx-auto flex max-w-[1200px] gap-2 pt-8 text-sm">
                <Link href="/settings/email" className={tab}>Email connection</Link>
                <Link href="/settings/data" className={tab}>Data import</Link>
                <Link href="/settings/users" className={tab}>Users</Link>
            </nav>
            {children}
        </>
    );
}