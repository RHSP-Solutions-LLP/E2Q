// The To and Cc lines shown above an email before or after it is sent
export default function Recipients({ to, cc, form, readOnly }:
    { to: string; cc: string; form?: string; readOnly?: boolean }) {
    const list = cc.split(",").map((s) => s.trim()).filter(Boolean);
    return (
        <div className="mt-2 space-y-2 text-sm">
            <div className="flex gap-3">
                <span className="w-8 shrink-0 text-muted">To</span>
                <span className="min-w-0 break-all">{to}</span>
            </div>
            <div className="flex items-start gap-3">
                <span className="w-8 shrink-0 pt-0.5 text-muted">Cc</span>
                {list.length > 0 ? (
                    <div className="flex min-w-0 flex-wrap gap-1.5">
                        {list.map((addr) => (
                            <span key={addr}
                                className="break-all rounded-full border border-outline bg-elevated px-2.5 py-0.5 text-xs text-muted">
                                {addr}
                            </span>
                        ))}
                    </div>
                ) : (
                    <span className="pt-0.5 text-muted">None</span>
                )}
                {!readOnly && <input type="hidden" name="cc" form={form} value={cc} />}
            </div>
        </div>
    );
}