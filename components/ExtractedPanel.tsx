// The right side of the enquiry page: what the AI found
import { getExtracted } from "@/lib/extracted";

export default async function ExtractedPanel({ messageId }: { messageId: string }) {
    const data = await getExtracted(messageId);
    const box = "min-w-0 self-start rounded-3xl bg-white p-6 text-sm shadow-soft";
    if (!data) return <section className={box}>Nothing found for this email.</section>;

    const { enquiry: e, items, notes, delivery } = data;
    if (e.status === "processing") return <section className={box}>The AI has not read this email yet. Refresh in a minute.</section>;

    const details = { Customer: e.customer, Contact: e.contact, Email: e.email, Phone: e.phone, ...delivery };

    return (
        <section className={box}>
            <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">{e.reference}</h2>
                <span className="rounded-full bg-elevated px-3 py-1 text-xs font-medium capitalize">
                    {e.status.replaceAll("_", " ")}
                </span>
            </div>
            <p className="mt-1 capitalize text-muted">{e.type} {e.intent && `· ${e.intent}`}</p>

            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-outline pt-4">
                {Object.entries(details).filter(([, v]) => v).map(([label, value]) => (
                    <div key={label} className="contents">
                        <dt className="text-muted">{label}</dt>
                        <dd className="break-words">{String(value)}</dd>
                    </div>
                ))}
            </dl>

            {items.length > 0 && (
                <table className="mt-4 w-full border-t border-outline text-left">
                    <thead className="text-xs text-muted">
                        <tr><th className="py-2 pr-2">#</th><th className="py-2">Item</th><th className="py-2 text-right">Qty</th></tr>
                    </thead>
                    <tbody>
                        {items.map((i) => (
                            <tr key={i.id} className="border-t border-outline align-top">
                                <td className="py-2 pr-2 text-muted">{i.position}</td>
                                {/* hover shows the customer's exact words */}
                                <td className="py-2" title={i.quoted_text ?? ""}>
                                    {i.customer_text}
                                    {i.missing_detail && <span className="mt-1 block text-xs text-accent">{i.missing_detail}</span>}
                                </td>
                                <td className="whitespace-nowrap py-2 pl-2 text-right">
                                    {i.quantity ? `${Number(i.quantity)} ${i.unit}` : "—"}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}

            {notes.length > 0 && (
                <div className="mt-4 rounded-2xl bg-elevated p-4">
                    <p className="font-semibold">Please check</p>
                    <ul className="mt-2 list-disc pl-4">
                        {notes.map((n, index) => <li key={index}>{n}</li>)}
                    </ul>
                </div>
            )}
        </section>
    );
}