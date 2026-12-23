// WHAT: Shows three file picker cards for Products, Pricing, and Customers spreadsheets (UI only, does not upload yet).
// WHEN: Runs when the user visits /settings/data (clicks "Data import" in Settings).
// USES: React's useState hook (remembers the selected filename on each card).
// USED BY: app/settings/layout.tsx

"use client";
import { useState } from "react";

const uploads = [
    { name: "Products", hint: "SKU, name, type, unit" },
    { name: "Pricing", hint: "SKU, price book, list price" },
    { name: "Customers", hint: "Name, account number, contact email" },
];

// Renders the three upload cards and displays the name of each chosen .xlsx or .csv file
export default function DataImport() {
    const [files, setFiles] = useState<Record<string, string>>({});

    return (
        <main className="mx-auto max-w-[1200px] py-8">
            <h1 className="mb-6 text-2xl font-semibold">Data import</h1>
            <div className="grid grid-cols-3 gap-4">
                {uploads.map((u) => (
                    <div key={u.name} className="rounded-3xl bg-white p-6 shadow-soft">
                        <h2 className="font-semibold">{u.name}</h2>
                        <p className="mt-1 text-sm text-muted">{u.hint}</p>
                        <label className="mt-4 block cursor-pointer rounded-[14px] border border-dashed border-outline bg-elevated p-8 text-center text-sm hover:border-accent">
                            {files[u.name] ?? "Choose .xlsx or .csv"}
                            <input type="file" accept=".xlsx,.csv" className="hidden"
                                onChange={(e) => setFiles({ ...files, [u.name]: e.target.files?.[0]?.name ?? "" })} />
                        </label>
                    </div>
                ))}
            </div>
        </main>
    );
}