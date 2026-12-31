// Checks whether an enquiry's quotation has already been sent (final and read-only)
import { db } from "@/lib/db";

const ORG = 1; // until we add login

export async function isSent(enquiryId: string) {
    if (!/^\d+$/.test(enquiryId)) return false;
    const { rows: [e] } = await db.query(
        "select status from enquiries where organization_id=$1 and id=$2", [ORG, enquiryId]);
    return e?.status === "sent";
}
