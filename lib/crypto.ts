// Locks and unlocks tokens with TOKEN_KEY
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const key = () => Buffer.from(process.env.TOKEN_KEY!, "base64");

export function encrypt(text: string) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key(), iv);
    const data = Buffer.concat([c.update(text, "utf8"), c.final()]);
    return [iv, c.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

export function decrypt(locked: string) {
    const [iv, tag, data] = locked.split(".").map((s) => Buffer.from(s, "base64"));
    const d = createDecipheriv("aes-256-gcm", key(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString("utf8");
}