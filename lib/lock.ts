// Checks whether an enquiry's quotation has already been sent (final and read-only)
import { db } from "@/lib/db";

const ORG = 1; // until we add login

export async function isSent(enquiryId: string) {
    if (!/^\d+$/.test(enquiryId)) return false;
    const { rows: [e] } = await db.query(
        "select status from enquiries where organization_id=$1 and id=$2", [ORG, enquiryId]);
    return e?.status === "sent";
}
// A customer reply has arrived that the AI has not read yet
export async function isReading(enquiryId: string) {
    if (!/^\d+$/.test(enquiryId)) return false;
    const { rowCount } = await db.query(
        `select 1 from messages r join enquiries e on e.id = r.enquiry_id
         where r.organization_id=$1 and r.enquiry_id=$2 and e.status <> 'sent'
           and r.direction='incoming' and r.ai_read_at is null and r.ai_attempts < 3
           and exists (select 1 from messages p where p.enquiry_id=r.enquiry_id
                       and p.direction='incoming' and p.id < r.id)`, [ORG, enquiryId]);
    return !!rowCount;
}

// no changes allowed while this is true
export const isLocked = async (enquiryId: string) => await isSent(enquiryId) || await isReading(enquiryId);