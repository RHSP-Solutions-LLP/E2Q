"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Result = { error?: string; imported?: number; skipped?: { row: number; identifier: string; reason: string }[] };

// One box: choose a file, upload it, see what happened
export default function UploadCard({ kind, title, columns, last }:
    { kind: string; title: string; columns: string; last: string }) {
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<Result | null>(null);
    const router = useRouter();

    async function upload(input: HTMLInputElement) {
        const file = input.files?.[0];
        if (!file) return;
        setBusy(true);
        setResult(null);
        const form = new FormData();
        form.set("kind", kind);
        form.set("file", file);
        try {
            const res = await fetch("/api/import", { method: "POST", body: form });
            setResult(await res.json());
            router.refresh(); // update the "last upload" line
        } catch {
            setResult({ error: "Upload failed. Is the app running?" });
        }
        setBusy(false);
        input.value = ""; // lets you pick the same file again
    }

    return (
        <section className="rounded-3xl bg-white p-6 text-sm shadow-soft">
            <h2 className="text-base font-semibold">{title}</h2>
            <p className="mt-1 text-muted">Columns: {columns}</p>
            <p className="mt-3 text-muted">{last}</p>

            <label className="mt-4 inline-block cursor-pointer rounded-[10px] bg-accent px-4 py-2 font-medium text-white">
                {busy ? "Uploading..." : "Upload file"}
                <input type="file" accept=".xlsx,.csv" className="hidden" disabled={busy}
                    onChange={(e) => upload(e.target)} />
            </label>

            {result?.error && <p className="mt-3 text-accent">{result.error}</p>}
            {result?.skipped && (
                <div className="mt-3">
                    <p className="font-medium">{result.imported} imported, {result.skipped.length} skipped</p>
                    <ul className="mt-2 max-h-48 overflow-auto text-muted">
                        {result.skipped.map((s) => (
                            <li key={s.row}>Row {s.row}: {s.reason}</li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}