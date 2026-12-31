// WHAT: Talks to Microsoft Outlook (via Microsoft Graph API) to handle tokens, read emails, and download attachments.
// WHEN: Runs during Outlook sign-in/callback and whenever Outlook is the active mailbox.
// USES: Microsoft OAuth endpoint (login.microsoftonline.com), Microsoft Graph API (graph.microsoft.com), and Next.js cookies/cache.
// USED BY: lib/mail.ts, app/api/outlook/connect/route.ts, app/api/outlook/callback/route.ts

import { accessToken } from "@/lib/mailbox";

const AUTH = "https://login.microsoftonline.com/common/oauth2/v2.0";
export const SCOPES = "offline_access User.Read Mail.Read Mail.Send";

export const tokenRequest = async (params: Record<string, string>) =>
    (await fetch(`${AUTH}/token`, {
        method: "POST", cache: "no-store",
        body: new URLSearchParams({
            client_id: process.env.MS_CLIENT_ID!, client_secret: process.env.MS_CLIENT_SECRET!, scope: SCOPES, ...params,
        }),
    })).json();

async function graph(path: string) {
    const token = await accessToken("microsoft_365");
    if (!token) return null;
    const res = await fetch("https://graph.microsoft.com/v1.0/me" + path, {
        headers: { Authorization: `Bearer ${token}`, Prefer: 'IdType="ImmutableId"' }, cache: "no-store",
    });
    if (res.status === 401) return null;
    if (!res.ok) throw new Error(`Outlook ${res.status}: ${await res.text()}`);
    return res.json();
}

type Person = { emailAddress: { name: string; address: string } };
type Msg = {
    id: string; conversationId?: string; subject: string; receivedDateTime: string;
    from?: Person; toRecipients?: Person[]; ccRecipients?: Person[];
    body?: { contentType: string; content: string }; hasAttachments?: boolean;
};
type File = { id: string; name: string; contentType: string; size: number; contentId?: string; contentBytes?: string };

// Converts a raw Microsoft Graph message into the same email summary shape that lib/gmail.ts returns
const toEmail = (m: Msg) => {
    const { name = "", address = "" } = m.from?.emailAddress ?? {};
    const date = new Date(m.receivedDateTime);
    return {
        id: m.id,
        from: `${name} <${address}>`,
        sender: name || address,
        subject: m.subject || "(no subject)",
        date,
        time: date.toLocaleString("en-IN", {
            day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata",
        }),
        status: "Processed",
    };
};

// Decodes and re-encodes the message ID safely so special characters in Outlook IDs don't break the URL
const messagePath = (id: string) => `/messages/${encodeURIComponent(decodeURIComponent(id))}`;

// Returns the signed-in Outlook user's email address
export async function getProfile() {
    const me = await graph("");
    return me ? { emailAddress: (me.mail ?? me.userPrincipalName) as string } : null;
}

// Fetches the 20 newest emails from the Outlook inbox, newest first
export async function listEmails() {
    const list = await graph("/mailFolders/inbox/messages?$top=20&$select=id,subject,from,receivedDateTime&$orderby=receivedDateTime%20desc");
    return list ? (list.value as Msg[]).map(toEmail) : null;
}

// Fetches one full Outlook email, embeds inline images into the HTML, and returns downloadable attachments
export async function getEmail(id: string) {
    const m: Msg | null = await graph(messagePath(id) + "?$select=id,subject,from,toRecipients,ccRecipients,conversationId,receivedDateTime,body,hasAttachments");
    if (!m) return null;
    let html = m.body?.content ?? "";
    // Escape & and < in plain-text emails so the browser never mistakes text for HTML tags
    if (m.body?.contentType === "text")
        html = `<div style="white-space:pre-wrap">${html.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</div>`;

    const files: File[] = m.hasAttachments || html.includes("cid:")
        ? (await graph(messagePath(id) + "/attachments"))?.value ?? [] : [];
    // Inline images referenced by "cid:" are embedded as base64 data URIs and left out of the download list
    const rest = files.filter((f) => {
        if (!f.contentId || !html.includes(`cid:${f.contentId}`)) return true;
        html = html.replaceAll(`cid:${f.contentId}`, `data:${f.contentType};base64,${f.contentBytes}`);
        return false;
    });

    return {
        ...toEmail(m),
        to: (m.toRecipients ?? []).map((p) => p.emailAddress.address).filter(Boolean).join(", "),
        cc: (m.ccRecipients ?? []).map((p) => p.emailAddress.address).filter(Boolean).join(", "),
        threadId: m.conversationId ?? null,
        html,
        attachments: rest.map((f) => ({ partId: f.id, name: f.name, type: f.contentType, size: f.size })),
    };
}

// Downloads one specific Outlook attachment and converts its base64 text into raw file bytes
export async function getAttachment(messageId: string, fileId: string) {
    const f: File | null = await graph(`${messagePath(messageId)}/attachments/${encodeURIComponent(fileId)}`);
    return f?.contentBytes ? { name: f.name, type: f.contentType, data: Buffer.from(f.contentBytes, "base64") } : null;
}

// IDs of inbox emails since a time (first run: just the latest 20)
export async function listIds(since: Date | null) {
    let path = "/mailFolders/inbox/messages?$select=id&$orderby=receivedDateTime%20desc&" +
        (since ? `$top=100&$filter=receivedDateTime%20ge%20${since.toISOString()}` : "$top=20");
    const ids: string[] = [];
    while (path) {
        const list = await graph(path);
        if (!list) return null;
        for (const m of list.value) ids.push(m.id);
        path = since ? (list["@odata.nextLink"]?.split("/v1.0/me")[1] ?? "") : "";
    }
    return ids;
}

// Sends our answer as a reply to the customer's email
export async function sendReply(messageId: string, to: string, subject: string, text: string, fullHtml?: string, cc?: string) {
    const token = await accessToken("microsoft_365");
    if (!token) throw new Error("Outlook is not connected");
    const ccList = [...(cc ?? "").matchAll(/[^\s<>,;"']+@[^\s<>,;"']+/g)].map((m) => m[0]);
    const html = fullHtml ?? text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>"); const res = await fetch(`https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(messageId)}/reply`, {
        method: "POST", cache: "no-store",
        headers: { Authorization: `Bearer ${token}`, Prefer: 'IdType="ImmutableId"', "Content-Type": "application/json" },
        body: JSON.stringify({
            message: {
                subject,
                toRecipients: [{ emailAddress: { address: to } }], // exactly the address shown on screen
                ...(ccList.length ? { ccRecipients: ccList.map((address) => ({ emailAddress: { address } })) } : {}),
                body: { contentType: "HTML", content: html },
            },
        }),
    });
    if (!res.ok) throw new Error(`Outlook ${res.status}: ${await res.text()}`);
}