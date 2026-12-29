//he page reads the database only when it loads. Auto-sync can save new mail, but your open browser tab doesn't know. So we tell the page to reload it
"use client"; // runs in the browser
import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Re-reads the page's data every few seconds, without reloading the page
export default function AutoRefresh({ seconds = 15 }: { seconds?: number }) {
    const router = useRouter();
    useEffect(() => {
        const timer = setInterval(() => router.refresh(), seconds * 1000);
        return () => clearInterval(timer); // stop when you leave the page
    }, [router, seconds]);
    return null; // shows nothing
}