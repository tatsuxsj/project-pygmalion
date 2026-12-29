import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

declare global {
  // eslint-disable-next-line no-var
  var __pygDb: Promise<Db> | undefined;
}

async function create(): Promise<Db> {
  let db: Db;
  if (process.env.DATABASE_URL) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool, { schema }) as unknown as Db;
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const path = await import("node:path");
    const fs = await import("node:fs");
    const dir = path.resolve(process.cwd(), process.env.PGLITE_DIR ?? "./.data/pglite");
    fs.mkdirSync(dir, { recursive: true });
    const client = new PGlite(dir);
    await client.waitReady;
    db = drizzle(client, { schema }) as unknown as Db;
  }
  for (const stmt of schema.ENSURE_SQL.split(";").map((s) => s.trim()).filter(Boolean)) {
    await db.execute(sql.raw(stmt));
  }
  return db;
}

/** Process-wide singleton so dev-server reloads do not open a second embedded database. */
export function getDb(): Promise<Db> {
  if (!globalThis.__pygDb) globalThis.__pygDb = create().catch((e) => { globalThis.__pygDb = undefined; throw e; });
  return globalThis.__pygDb;
}
