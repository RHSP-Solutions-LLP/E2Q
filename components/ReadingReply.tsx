// Shown instead of the enquiry while the AI reads a new reply
import Link from "next/link";
import AutoRefresh from "@/components/AutoRefresh";

export default function ReadingReply() {
    return (
        <main className="mx-auto max-w-[1360px] py-8">
            <Link href="/dashboard" className="text-sm text-muted">← Dashboard</Link>
            <div className="mt-4 rounded-3xl bg-white p-16 text-center shadow-soft">
                <p className="font-semibold">Processing the customer&apos;s reply</p>
                <p className="mt-1 text-sm text-muted">This page opens by itself when it is done.</p>
            </div>
            <AutoRefresh seconds={5} />
        </main>
    );
}