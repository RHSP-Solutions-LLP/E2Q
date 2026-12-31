// Saves the connected mailbox and gets short-lived access tokens for it
import { db } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";

const ORG = 1, REF = "mailbox-1"; // until we add multi-org
type Provider = "gmail" | "microsoft_365";
type Actor = { id: string; full_name: string };

const saveToken = (token: string) => db.query(
    `insert into secrets (name, value) values ($1,$2)
     on conflict (name) do update set value = excluded.value`, [REF, encrypt(token)]);

export async function saveMailbox(provider: Provider, email: string, refreshToken: string, user: Actor) {
    await saveToken(refreshToken);
    await db.query(
        `insert into mailboxes (organization_id, email_address, provider, token_ref, connected_by)
         values ($1,$2,$3,$4,$5)
         on conflict (organization_id) do update set email_address = excluded.email_address,
           provider = excluded.provider, token_ref = excluded.token_ref,
           connected_by = excluded.connected_by, status = 'connected', connected_at = now(),
           sync_cursor = case when mailboxes.email_address = excluded.email_address
             then mailboxes.sync_cursor end`, [ORG, email, provider, REF, user.id]);
    await db.query(
        `insert into mailbox_audit (organization_id, user_id, user_name, action, provider, email_address)
         values ($1,$2,$3,'connected',$4,$5)`, [ORG, user.id, user.full_name, provider, email]);
}

export async function getMailbox() {
    const { rows } = await db.query(
        `select m.provider, m.email_address, m.connected_at, s.value from mailboxes m
         join secrets s on s.name = m.token_ref
         where m.organization_id = $1 and m.status = 'connected'`, [ORG]);
    return rows[0] as { provider: Provider; email_address: string; connected_at: Date; value: string } | undefined;
}

export async function removeMailbox(user: Actor) {
    const { rows: [removed] } = await db.query(
        "update mailboxes set status = 'disconnected' where organization_id = $1 and status = 'connected' returning provider, email_address",
        [ORG]);
    await db.query("delete from secrets where name = $1", [REF]);
    if (removed) {
        await db.query(
            `insert into mailbox_audit (organization_id, user_id, user_name, action, provider, email_address)
             values ($1,$2,$3,'disconnected',$4,$5)`, [ORG, user.id, user.full_name, removed.provider, removed.email_address]);
    }
}

export async function getMailboxAudit() {
    const { rows } = await db.query(
        `select id, user_name, action, provider, email_address, created_at
         from mailbox_audit where organization_id = $1 order by id desc limit 20`, [ORG]);
    return rows as {
        id: string; user_name: string; action: "connected" | "disconnected";
        provider: Provider; email_address: string; created_at: Date;
    }[];
}

async function refresh(provider: Provider, stored: string) {
    const google = provider === "gmail";
    const res = await fetch(google ? "https://oauth2.googleapis.com/token"
        : "https://login.microsoftonline.com/common/oauth2/v2.0/token", {
        method: "POST", cache: "no-store",
        body: new URLSearchParams({
            client_id: (google ? process.env.GOOGLE_CLIENT_ID : process.env.MS_CLIENT_ID)!,
            client_secret: (google ? process.env.GOOGLE_CLIENT_SECRET : process.env.MS_CLIENT_SECRET)!,
            grant_type: "refresh_token", refresh_token: decrypt(stored),
        }),
    });
    const data = await res.json();
    if (data.refresh_token) await saveToken(data.refresh_token); // Microsoft sends a new one
    return (data.access_token as string) ?? null;
}

let saved: { key: string; until: number; token: Promise<string | null> } | null = null;

export async function accessToken(provider: Provider) {
    const box = await getMailbox();
    if (box?.provider !== provider) return null;
    const key = `${box.email_address}|${box.connected_at.getTime()}`;
    if (saved?.key !== key || Date.now() > saved.until)
        saved = { key, until: Date.now() + 50 * 60_000, token: refresh(provider, box.value).catch(() => null) };
    const token = await saved.token;
    if (!token) saved = null;
    return token;
}