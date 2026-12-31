// WHAT: Reads the 50 newest incoming emails saved in PostgreSQL and formats them for the dashboard list.
// WHEN: Runs on the server when a page calls listSaved().
// USES: lib/db.ts and the messages and enquiries tables in PostgreSQL.
// USED BY: app/dashboard/page.tsx (imported, not called yet)

import { db } from "@/lib/db";

// Queries incoming emails joined with their enquiry reference and status, returning UI-ready objects
export async function listSaved(search = "") {
    const q = search.trim();
    const { rows } = await db.query(
        // join combines each email row (m) with its matching enquiry row (e) using enquiry_id
        `select * from (
            select m.provider_message_id as id, e.id as enquiry_id, e.reference, e.status, e.has_new_reply, e.type, e.intent, e.priority,
                m.from_name, m.from_email, m.subject, c.name as company,
                rel.id as related_id, rel.reference as related_ref, rel.status as related_status,
                (select rm.provider_message_id from messages rm
                  where rm.enquiry_id = rel.id and rm.direction = 'incoming' order by rm.id limit 1) as related_email_id,
                (e.status <> 'sent' and exists (
                    select 1 from messages r
                    where r.enquiry_id = e.id and r.direction = 'incoming'
                      and r.ai_read_at is null and r.ai_attempts < 3
                      and exists (select 1 from messages p where p.enquiry_id = r.enquiry_id
                                  and p.direction = 'incoming' and p.id < r.id)
                )) as reading,
                (select max(x.sent_at) from messages x
                  where x.enquiry_id = e.id and x.direction = 'incoming') as sent_at
            from messages m
            join enquiries e on e.id = m.enquiry_id
            left join customers c on c.id = e.customer_id and c.organization_id = e.organization_id
            left join enquiries rel on rel.id = e.related_enquiry_id and rel.organization_id = e.organization_id
            where m.organization_id = 1 and m.direction = 'incoming'
                       and not exists (select 1 from messages p   -- hide replies from the list
                              where p.enquiry_id = m.enquiry_id and p.direction = 'incoming' and p.id < m.id)
                       ${q ? "and (e.reference ilike $1 or c.name ilike $1 or m.from_name ilike $1 or m.from_email ilike $1)" : ""}
        ) t
        order by sent_at desc limit 500`, q ? [`%${q}%`] : []);

    return rows.map((r) => ({
        id: r.id as string,
        enquiryId: String(r.enquiry_id),
        reference: r.reference as string,
        from: r.from_email as string,
        sender: (r.from_name || r.from_email) as string,
        company: (r.company ?? null) as string | null,
        subject: r.subject as string,
        at: r.sent_at as Date,
        time: (r.sent_at as Date).toLocaleString("en-IN", {
            day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata",
        }),
        // Turns database values like "needs_clarification" into display text like "Needs clarification"
        reading: r.reading as boolean,
        status: (r.reading ? "Processing"
            : r.status === "stp_ready" ? "STP Ready"
            : r.status === "sent" ? "Email sent"
            : r.status === "processed" ? (r.type === "general" ? "No action" : "Processing")
            : r.status[0].toUpperCase() + r.status.slice(1).replaceAll("_", " ")) as string,
        newReply: r.has_new_reply as boolean,
        relatedId: r.related_id ? String(r.related_id) : null,
        relatedRef: (r.related_ref ?? null) as string | null,
        relatedStatus: (r.related_status ?? null) as string | null,
        relatedEmailId: (r.related_email_id ?? null) as string | null,
        tag: r.type === "general" ? "General" : r.intent === "firm" ? "Firm" : r.intent === "budgetary" ? "Budgetary" : "",
        priority: r.type ? (r.priority >= 80 ? "High" : r.priority >= 50 ? "Medium" : "Low") : "",
    }));
}

// One saved email with its attachments
export async function getSaved(id: string) {
    const { rows: [m] } = await db.query(
        `select id, from_name, from_email, to_email, subject, body, sent_at
         from messages where organization_id = 1 and provider_message_id = $1`, [decodeURIComponent(id)]);
    if (!m) return null;
    const files = await db.query(
        `select storage_key, file_name, size_bytes from attachments
         where organization_id = 1 and message_id = $1 order by id`, [m.id]);

    return {
        id: decodeURIComponent(id),
        sender: (m.from_name || m.from_email) as string,
        from: `${m.from_name} <${m.from_email}>`,
        to: m.to_email as string,
        subject: m.subject as string,
        html: m.body as string,
        time: (m.sent_at as Date).toLocaleString("en-IN", {
            day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata",
        }),
        attachments: files.rows.map((f) => ({
            partId: f.storage_key as string, name: f.file_name as string, size: Number(f.size_bytes),
        })),
    };
}