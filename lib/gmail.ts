// WHAT: Talks to the Gmail API to read the user's profile, inbox emails, full email HTML, and attachments.
// WHEN: Runs on the server whenever Gmail is the active mailbox and a page or API route needs email data.
// USES: Gmail REST API (gmail.googleapis.com), Google OAuth token endpoint (oauth2.googleapis.com), and Next.js cookies/cache.
// USED BY: lib/mail.ts

import { cache } from "react";
import { cookies } from "next/headers";

type Header = { name: string; value: string };
type Part = {
    partId?: string; mimeType: string; filename?: string; headers?: Header[]; parts?: Part[];
    body?: { data?: string; attachmentId?: string; size?: number };
};
type Message = { id: string; internalDate: string; payload: Part };

// Reads the Gmail access token cookie, or tries to refresh it once per page load using g_refresh
const getToken = cache(async () => {
    const jar = await cookies();
    const current = jar.get("g_token")?.value;
    if (current) return current;
    const refresh_token = jar.get("g_refresh")?.value;
    if (!refresh_token) return null;
    // cache: "no-store" ensures we always ask Google for a fresh token instead of reusing an old HTTP response
    const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST", cache: "no-store",
        body: new URLSearchParams({
            client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!,
            grant_type: "refresh_token", refresh_token,
        }),
    });
    return ((await res.json()).access_token as string) ?? null;
});

// Sends an authenticated GET request to a Gmail API endpoint and returns the JSON body (or null if signed out)
async function gmail(path: string) {
    const token = await getToken();
    if (!token) return null;
    const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me" + path, {
        // Bearer token tells Google which signed-in user is making this request
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
    });
    // HTTP 401 means the token is missing, expired, or rejected
    if (res.status === 401) return null;
    if (!res.ok) throw new Error(`Gmail ${res.status}: ${await res.text()}`);
    return res.json();
}

// Finds a named email header (like "from" or "subject") ignoring upper/lower case
const headerOf = (p: Part, n: string) => p.headers?.find((h) => h.name.toLowerCase() === n)?.value ?? "";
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
        to: headerOf(m.payload, "to"),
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