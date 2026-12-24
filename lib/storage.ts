//File 1, of extraction of email to store attachments
// Keeps our own copy of every attachment on disk
import { randomUUID } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import { join } from "path";
import { db } from "@/lib/db";

const ORG = 1; // until we add login

export async function saveFile(data: Buffer) {
    const key = `storage/${randomUUID()}`; // our own name, never the sender's
    await mkdir(join(process.cwd(), "storage"), { recursive: true });
    await writeFile(join(process.cwd(), key), data);
    return key;
}

export const readSaved = (key: string) => readFile(join(process.cwd(), key));

export async function savedFile(key: string) {
    // only read files that are listed in our database
    const { rows: [a] } = await db.query(
        "select file_name, file_type from attachments where organization_id=$1 and storage_key=$2", [ORG, key]);
    if (!a) return null;
    return { name: a.file_name as string, type: a.file_type as string, data: await readSaved(key) };
}