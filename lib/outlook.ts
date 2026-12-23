// WHAT: Talks to Microsoft Outlook (via Microsoft Graph API) to handle tokens, read emails, and download attachments.
// WHEN: Runs during Outlook sign-in/callback and whenever Outlook is the active mailbox.
// USES: Microsoft OAuth endpoint (login.microsoftonline.com), Microsoft Graph API (graph.microsoft.com), and Next.js cookies/cache.
// USED BY: lib/mail.ts, app/api/outlook/connect/route.ts, app/api/outlook/callback/route.ts

import { cache } from "react";
import { cookies } from "next/headers";

const AUTH = "https://login.microsoftonline.com/common/oauth2/v2.0";
// Permissions requested from Microsoft: offline_access gives a refresh token, User.Read and Mail.Read allow reading profile and emails
export const SCOPES = "offline_access User.Read Mail.Read";

// Sends a POST request to Microsoft's token endpoint to trade a code or refresh token for new tokens
export const tokenRequest = async (params: Record<string, string>) =>
    (await fetch(`${AUTH}/token`, {
        method: "POST", cache: "no-store",
        body: new URLSearchParams({
            client_id: process.env.MS_CLIENT_ID!, client_secret: process.env.MS_CLIENT_SECRET!, scope: SCOPES, ...params,
        }),
    })).json();

// Uses the saved ms_refresh cookie to fetch a fresh access token (cached once per page render)
const getToken = cache(async () => {
    const refresh_token = (await cookies()).get("ms_refresh")?.value;
    if (!refresh_token) return null;
    return ((await tokenRequest({ grant_type: "refresh_token", refresh_token })).access_token as string) ?? null;
});

// Sends an authenticated GET request to Microsoft Graph API and returns the JSON response (or null if signed out)
async function graph(path: string) {
    const token = await getToken();
    if (!token) return null;
    const res = await fetch("https://graph.microsoft.com/v1.0/me" + path, {
        // Bearer token tells Microsoft which signed-in user is making this request
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
    });
    // HTTP 401 means the token is missing, expired, or rejected
    if (res.status === 401) return null;
    if (!res.ok) throw new Error(`Outlook ${res.status}: ${await res.text()}`);
    return res.json();
}

type Person = { emailAddress: { name: string; address: string } };
type Msg = {
    id: string; subject: string; receivedDateTime: string; from?: Person; toRecipients?: Person[];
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
    const m: Msg | null = await graph(messagePath(id) + "?$select=id,subject,from,toRecipients,receivedDateTime,body,hasAttachments");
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
        to: (m.toRecipients ?? []).map((p) => p.emailAddress.address).join(", "),
        html,
        attachments: rest.map((f) => ({ partId: f.id, name: f.name, type: f.contentType, size: f.size })),
    };
}

// Downloads one specific Outlook attachment and converts its base64 text into raw file bytes
export async function getAttachment(messageId: string, fileId: string) {
    const f: File | null = await graph(`${messagePath(messageId)}/attachments/${encodeURIComponent(fileId)}`);
    return f?.contentBytes ? { name: f.name, type: f.contentType, data: Buffer.from(f.contentBytes, "base64") } : null;
}