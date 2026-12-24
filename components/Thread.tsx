// Shows the conversation like Gmail: older emails folded, the latest one open
import { getThread } from "@/lib/thread";

// rules around the first email's HTML: no scripts or unsafe content
const frame = (html: string) => `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline' https:; font-src https: data:">
<meta name="referrer" content="no-referrer"><base target="_blank">
<style>body{font-family:Arial,sans-serif;font-size:14px;margin:0;overflow-wrap:anywhere}img{max-width:100%}</style>
${html}`;

export default async function Thread({ id }: { id: string }) {
    const messages = await getThread(id);
    return (
        <div className="mt-4 space-y-3">
            {messages.map((m, i) => (
                <details key={m.id} open={i === messages.length - 1}
                    className={`rounded-2xl border border-outline p-4 ${m.ours ? "bg-elevated" : ""}`}>
                    <summary className="cursor-pointer text-sm">
                        <b>{m.name}</b> <span className="text-muted">to {m.to} · {m.time}</span>
                    </summary>
                    {m.html
                        ? <iframe title="Email" srcDoc={frame(m.html)} sandbox="allow-popups allow-popups-to-escape-sandbox"
                            className="mt-3 h-[40vh] w-full bg-white" />
                        : <p className="mt-3 whitespace-pre-wrap break-words text-sm">{m.text}</p>}
                    {m.providerId && m.files.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                            {m.files.map((f) => (
                                <a key={f.part} target="_blank"
                                    href={`/api/google/attachment?message=${encodeURIComponent(m.providerId!)}&part=${encodeURIComponent(f.part)}`}
                                    className="rounded-[10px] border border-outline px-3 py-2 text-xs">{f.name}</a>
                            ))}
                        </div>
                    )}
                </details>
            ))}
        </div>
    );
}
