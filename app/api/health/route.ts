// WHAT: Checks that the app can talk to the PostgreSQL database by returning organization names as JSON.
// WHEN: Runs when someone visits or requests GET /api/health.
// USES: lib/db.ts and the organizations table in PostgreSQL (db/01-schema.sql).
// USED BY: Nothing in the app UI yet (called directly to test the database connection).

import { db } from "@/lib/db";

// Queries all organization names from the database and returns them as JSON (structured data text)
export async function GET() {
    const { rows } = await db.query("select name from organizations");
    return Response.json(rows);
}