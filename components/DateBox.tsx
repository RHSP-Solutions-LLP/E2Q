"use client";
// The "valid till" date, saved when you click away
export default function DateBox({ enquiry, saved, min, action }:
    { enquiry: string; saved: string; min: string; action: (form: FormData) => Promise<void> }) {
    return (
        <form action={action} className="flex items-center gap-2">
            <input type="hidden" name="enquiry" value={enquiry} />
            <span>Valid till</span>
            <input type="date" name="valid" defaultValue={saved} min={min} aria-label="Valid till"
                onBlur={(e) => { if (e.target.value && e.target.value !== saved) e.currentTarget.form?.requestSubmit(); }}
                className="rounded-lg border border-ink/30 bg-white px-2 py-1.5 text-ink outline-none focus:border-accent" />
        </form>
    );
}