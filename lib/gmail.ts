// WHAT: Talks to the Gmail API to read the user's profile, inbox emails, full email HTML, and attachments.
// WHEN: Runs on the server whenever Gmail is the active mailbox and a page or API route needs email data.
// USES: Gmail REST API (gmail.googleapis.com), Google OAuth token endpoint (oauth2.googleapis.com), and Next.js cookies/cache.
// USED BY: lib/mail.ts
import { accessToken } from "@/lib/mailbox";

type Header = { name: string; value: string };
type Part = {
    partId?: string; mimeType: string; filename?: string; headers?: Header[]; parts?: Part[];
    body?: { data?: string; attachmentId?: string; size?: number };
};
type Message = { id: string; threadId?: string; internalDate: string; payload: Part };

async function gmail(path: string) {
    const token = await accessToken("gmail");
    if (!token) return null;
    const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me" + path, {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
    });
    if (res.status === 401) return null;
    if (!res.ok) throw new Error(`Gmail ${res.status}: ${await res.text()}`);
    return res.json();
}
// Finds a named email header (like "from" or "subject") ignoring upper/lower case
const headerOf = (p: Part, n: string) => p.headers?.find((h) => h.name.toLowerCase() === n)?.value ?? "";
const headersOf = (p: Part, n: string) =>
    (p.headers ?? []).filter((h) => h.name.toLowerCase() === n).map((h) => h.value).join(", ");
// Turns Gmail's nested tree of email parts (body, attachments, images) into one flat list
const flatten = (p: Part): Part[] => [p, ...(p.parts ?? []).flatMap(flatten)];

// Converts a raw Gmail message into the simple email summary shape our pages expect
function toEmail(m: Message) {
    const from = headerOf(m.payload, "from");
    const date = new Date(Number(m.internalDate));
    return {
        id: m.id,
        from,
        sender: from.replace(/<.*>/, "").replace(/"/g, "").trim() || from,
        subject: headerOf(m.payload, "subject") || "(no subject)",
        date,
        time: date.toLocaleString("en-IN", {
            day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata",
        }),
        status: "Processed",
    };
}

// Gets the raw bytes of an email part, decoding Gmail's base64url text format
async function partData(messageId: string, p: Part) {
    // base64url is a text-safe way to encode binary files and HTML inside JSON
    if (p.body?.data) return Buffer.from(p.body.data, "base64url");
    if (!p.body?.attachmentId) return Buffer.alloc(0);
    const a = await gmail(`/messages/${messageId}/attachments/${p.body.attachmentId}`);
    return Buffer.from(a?.data ?? "", "base64url");
}

// Fetches one full Gmail message (including body and attachment details) by its ID
const getMessage = (id: string): Promise<Message | null> =>
    gmail(`/messages/${encodeURIComponent(id)}?format=full`);

// Returns the signed-in Gmail user's email address
export const getProfile = (): Promise<{ emailAddress: string } | null> => gmail("/profile");

// Fetches the 20 most recent emails from the Gmail inbox (headers only for speed)
export async function listEmails() {
    const list = await gmail("/messages?labelIds=INBOX&maxResults=20");
    if (!list) return null;
    const ids: { id: string }[] = list.messages ?? [];
    return Promise.all(ids.map(async ({ id }) =>
        toEmail(await gmail(`/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`))));
}

// Fetches one full email, builds safe HTML (with inline images embedded), and lists downloadable attachments
export async function getEmail(id: string) {
    const m = await getMessage(id);
    if (!m) return null;
    const parts = flatten(m.payload);
    // Finds the first part with the requested format (like text/html or text/plain) and decodes it as text
    const text = async (type: string) => {
        const p = parts.find((x) => x.mimeType === type && !x.filename);
        return p ? (await partData(m.id, p)).toString("utf8") : "";
    };

    let html = await text("text/html");
    if (!html) {
        // Escape & and < in plain-text emails so the browser never mistakes text for HTML tags
        const plain = (await text("text/plain")).replace(/&/g, "&amp;").replace(/</g, "&lt;");
        html = `<div style="white-space:pre-wrap">${plain}</div>`;
    }

    // pictures placed inside the email (logos, signatures)
    const inline = new Set<Part>();
    for (const p of parts) {
        const cid = headerOf(p, "content-id").replace(/[<>]/g, "");
        if (!cid || !p.mimeType.startsWith("image/") || !html.includes(`cid:${cid}`)) continue;
        // Replace "cid:..." links with inline base64 data URIs so the images render without extra requests
        const data = (await partData(m.id, p)).toString("base64");
        html = html.replaceAll(`cid:${cid}`, `data:${p.mimeType};base64,${data}`);
        inline.add(p);
    }

    return {
        ...toEmail(m),
        to: headersOf(m.payload, "to"),
        cc: headersOf(m.payload, "cc"),
        threadId: m.threadId ?? null,
        html,
        attachments: parts
            .filter((p) => p.filename && !inline.has(p))
            .map((p) => ({ partId: p.partId!, name: p.filename!, type: p.mimeType, size: p.body?.size ?? 0 })),
    };
}

// Downloads one specific attachment from a Gmail message using its message ID and part ID
export async function getAttachment(messageId: string, partId: string) {
    const m = await getMessage(messageId);
    const p = m && flatten(m.payload).find((x) => x.partId === partId && x.filename);
    if (!m || !p) return null;
    return { name: p.filename!, type: p.mimeType, data: await partData(m.id, p) };
}
// IDs of inbox emails since a time (first run: just the latest 20)
// Gmail tabs we never read
const SKIP = "-category:promotions -category:social";

// IDs of inbox emails since a time (first run: just the latest 20), without ads and social mail
export async function listIds(since: Date | null) {
    const q = since ? `${SKIP} after:${Math.floor(since.getTime() / 1000)}` : SKIP;
    const base = `/messages?labelIds=INBOX&maxResults=${since ? 100 : 20}&q=${encodeURIComponent(q)}`;
    const ids: string[] = [];
    let page = "";
    do {
        const list = await gmail(base + page);
        if (!list) return null;
        for (const m of list.messages ?? []) ids.push(m.id);
        page = since && list.nextPageToken ? `&pageToken=${list.nextPageToken}` : "";
    } while (page);
    return ids;
}

// Gmail sending comes later (it needs its own permission)
export async function sendReply(_messageId: string, _to: string, _subject: string, _text: string, _html?: string, _cc?: string): Promise<void> {
    throw new Error("Sending from Gmail is not set up yet");
}