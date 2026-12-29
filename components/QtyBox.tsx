"use client";
// The quantity box. Tick (save) and cross (undo) appear only after the number is changed.
import { useState } from "react";

export default function QtyBox({ line, saved, unit, action }:
    { line: string; saved: string; unit: string; action: (form: FormData) => Promise<void> }) {
    const [value, setValue] = useState(saved);
    const changed = value !== saved;
    const valid = Number(value) > 0;

    return (
        <form action={action} className="mt-1 flex items-center gap-2">
            <input type="hidden" name="line" value={line} />
            <input name="quantity" inputMode="decimal" value={value} placeholder="?" aria-label={`Quantity in ${unit}`}
                onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))}
                onKeyDown={(e) => { if (e.key === "Escape") setValue(saved); }}
                className="w-20 rounded-lg border border-ink/30 bg-white px-2 py-1.5 text-center font-semibold text-ink outline-none focus:border-accent" />
            <span className="text-muted">{unit}</span>
            {changed && (
                <>
                    <button disabled={!valid} aria-label="Save quantity" title="Save"
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-green-600 text-white disabled:opacity-40">✓</button>
                    <button type="button" onClick={() => setValue(saved)} aria-label="Undo change" title="Undo"
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-outline text-muted">✕</button>
                </>
            )}
        </form>
    );
}