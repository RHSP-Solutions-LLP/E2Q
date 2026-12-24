"use client";
// The (i) button and the "Extracted details" side panel
import { useRef } from "react";

export type Row = { field: string; value: string; source: string; quoted: string | null; confidence: number | null };

export default function InfoDrawer({ rows }: { rows: Row[] }) {
    const panel = useRef<HTMLDialogElement>(null);
    return (
        <>
            <button onClick={() => panel.current?.showModal()} aria-label="Extracted details"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-outline font-serif italic">i</button>
            {/* Esc closes it by itself; a click on the dark area closes it too */}
            <dialog ref={panel} onClick={(e) => e.target === panel.current && panel.current.close()}
                className="m-0 ml-auto h-dvh max-h-none w-[480px] max-w-full bg-white text-sm text-ink backdrop:bg-black/30">
                <div className="min-h-full p-6">
                    <div className="flex items-center justify-between">
                        <h2 className="text-base font-semibold">Extracted details</h2>
                        <button onClick={() => panel.current?.close()} aria-label="Close" className="px-2 text-lg">✕</button>
                    </div>
                    {rows.map((r, index) => (
                        <div key={index} className="mt-3 border-t border-outline pt-3">
                            <div className="flex justify-between gap-3">
                                <p className="text-xs text-muted">{r.field}</p>
                                <p className="text-xs text-muted">{r.source}{r.confidence !== null && ` · ${r.confidence}%`}</p>
                            </div>
                            <p className="break-words font-medium">{r.value}</p>
                            {r.quoted && <p className="mt-1 break-words text-xs text-muted">“{r.quoted}”</p>}
                        </div>
                    ))}
                </div>
            </dialog>
        </>
    );
}