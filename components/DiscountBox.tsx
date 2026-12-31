"use client";
// A small number box (discount or GST) that saves itself when you press Enter or click away
import { useState } from "react";

export default function DiscountBox({ enquiry, line, name = "discount", saved, action }:
    { enquiry: string; line?: string; name?: "discount" | "gst"; saved: number; action: (form: FormData) => Promise<void> }) {
    const start = saved ? String(saved) : "";
    const [value, setValue] = useState(start);

    return (
        <form action={action}>
            <input type="hidden" name="enquiry" value={enquiry} />
            {line && <input type="hidden" name="line" value={line} />}
            <input name={name} inputMode="decimal" value={value} placeholder="0" aria-label={name === "gst" ? "GST percent" : "Discount percent"}
                onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))}
                onBlur={(e) => { if (value !== start) e.currentTarget.form?.requestSubmit(); }}
                className="w-16 rounded-lg border border-ink/30 bg-white px-2 py-1.5 text-center outline-none focus:border-accent" />
        </form>
    );
}