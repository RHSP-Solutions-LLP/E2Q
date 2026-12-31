// The whole conversation of one enquiry, oldest first
import { db } from "@/lib/db";
import { htmlToText } from "@/lib/files";

const ORG = 1; // until we add login

// replies carry the older emails inside them, so keep only what was newly written
const newPart = (html: string) =>
    html.split(/<div[^>]+(?:class="[^"]*gmail_quote|id="(?:x_)?(?:appendonsend|divRplyFwdMsg|mail-editor-reference))|<blockquote/i)[0];
// picks the email addresses out of "a@x.com, Name <b@y.com>"
const addresses = (list: string | null) => list?.match(/[^\s<>,;"']+@[^\s<>,;"']+/g) ?? [];
export async function getThread(providerMessageId: string) {
    const { rows } = await db.query(
        `select m.id, m.provider_message_id, m.direction, m.from_name, m.from_email, m.to_email, m.cc_email, m.body, m.sent_at         from messages m
         where m.organization_id=$1 and m.state <> 'draft' and m.enquiry_id =
               (select enquiry_id from messages where organization_id=$1 and provider_message_id=$2)
         order by m.sent_at, m.id`, [ORG, decodeURIComponent(providerMessageId)]);
    const { rows: files } = await db.query(
        `select message_id, storage_key, file_name from attachments
         where organization_id=$1 and message_id = any($2::bigint[]) order by id`, [ORG, rows.map((r) => r.id)]);

    return rows.map((r, i) => {
        const ours = r.direction === "outgoing";
        const first = i === 0;
        return {
            id: String(r.id),
            providerId: r.provider_message_id as string | null,
            first,
            ours,
            name: ours ? "Us" : ((r.from_name || r.from_email) as string),
            from: addresses(r.from_email),
            to: addresses(r.to_email),
            cc: addresses(r.cc_email), time: (r.sent_at as Date).toLocaleString("en-IN", {
                day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata",
            }),
            // the first email keeps its layout (HTML); ours is already plain text
            html: first && !ours ? (r.body as string) : null,
            text: ours ? (r.body as string) : htmlToText(newPart(r.body)).replace(/&#39;/g, "'").replace(/&quot;/g, '"'),
            files: files.filter((f) => String(f.message_id) === String(r.id))
                .map((f) => ({ part: f.storage_key as string, name: f.file_name as string })),
        };
    });
}
