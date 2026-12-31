// The activity log: one row for every change a person or the system makes
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";

const ORG = 1; // until we add login

export async function logActivity(enquiryId: string, action: string, detail: string | null = null) {
    const user = await getUser().catch(() => null);
    const userName = user?.full_name ?? "System";
    await db.query(
        "insert into activity_log (organization_id, enquiry_id, user_name, action, detail) values ($1,$2,$3,$4,$5)",
        [ORG, enquiryId, userName, action, detail]);
}

export async function getActivity(enquiryId: string) {
    const { rows } = await db.query(
        `select id, user_name, action, detail, created_at from activity_log
         where organization_id=$1 and enquiry_id=$2 order by id desc limit 50`, [ORG, enquiryId]);
    return rows as { id: string; user_name: string; action: string; detail: string | null; created_at: Date }[];
}
