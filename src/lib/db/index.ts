import "server-only";
import path from "node:path";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
export { schema };

const MIGRATIONS = path.join(process.cwd(), "drizzle");

/** Embedded Postgres. An in-memory one when `dataDir` is omitted (tests). */
export async function createPgliteDb(dataDir?: string): Promise<Db> {
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);
  const db = drizzle(new PGlite(dataDir), { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  // Both drivers share the query-builder surface the app uses.
  return db as unknown as Db;
}

async function createPostgresDb(connectionString: string): Promise<Db> {
  const [{ Pool }, { drizzle }] = await Promise.all([
    import("pg"),
    import("drizzle-orm/node-postgres"),
  ]);
  // Hosted URLs say "require", which pg 9 will stop checking certificates for.
  const url = connectionString.replace("sslmode=require", "sslmode=verify-full");
  const pool = new Pool({
    connectionString: url,
    max: 5,
    connectionTimeoutMillis: 10_000,
    query_timeout: 30_000,
  });
  // The database closes idle connections. The next query simply opens a new one.
  pool.on("error", (error) => console.warn("[db] idle connection lost", error.message));
  return drizzle(pool, { schema });
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) return createPostgresDb(url);
  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is required in production");
  }
  const { mkdir } = await import("node:fs/promises");
  await mkdir(".data", { recursive: true });
  return createPgliteDb(".data/pg");
}

// Kept on globalThis so dev-server reloads reuse the open database.
const globalForDb = globalThis as typeof globalThis & { __amanahDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!globalForDb.__amanahDb) {
    globalForDb.__amanahDb = connect().catch((error) => {
      globalForDb.__amanahDb = undefined;
      throw error;
    });
  }
  return globalForDb.__amanahDb;
}
