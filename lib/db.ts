// WHAT: Creates and shares one reusable connection pool to the PostgreSQL database.
// WHEN: Runs whenever a server file imports { db } to run a SQL query.
// USES: pg (PostgreSQL client library) and the DATABASE_URL environment variable.
// USED BY: app/api/health/route.ts, lib/sync.ts, lib/emails.ts

import { Pool } from "pg";

// A pool keeps database connections open so we don't have to reconnect on every single query
const store = globalThis as unknown as { pool?: Pool };
export const db = store.pool ?? new Pool({ connectionString: process.env.DATABASE_URL });
store.pool = db; // reuse one pool when the dev server reloads