// WHAT: Picks whether the app should use the Outlook helper or the Gmail helper based on the browser's cookies.
// WHEN: Runs whenever a page, API route, or sync job calls mail() to talk to the connected inbox.
// USES: lib/gmail.ts, lib/outlook.ts, and Next.js cookies().
// USED BY: app/dashboard/page.tsx, app/enquiries/[id]/page.tsx, app/settings/email/page.tsx, app/api/google/attachment/route.ts, lib/sync.ts

import { cookies } from "next/headers";
import * as gmail from "./gmail";
import * as outlook from "./outlook";

// Returns the outlook module if the ms_refresh cookie exists, otherwise defaults to gmail
export async function mail(): Promise<typeof gmail> {
    return (await cookies()).has("ms_refresh") ? outlook : gmail;
}