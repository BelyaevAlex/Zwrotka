import { readdirSync, readFileSync } from "node:fs";
import type { Sql } from "./index";

const DIR = new URL("./migrations/", import.meta.url);

/**
 * Applies `migrations/*.sql` in filename order, each in its own transaction.
 * Number ranges per module owner: 0001–0099 core, 0100–0199 catalog/ingest/status,
 * 0200–0299 reports/rewards/prediction, 0300–0499 notifications/public-api,
 * 0500–0599 vouchers.
 */
export async function migrate(sql: Sql, log: (msg: string) => void = console.log): Promise<string[]> {
  await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  const applied = new Set(
    (await sql<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name),
  );
  const files = readdirSync(DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const done: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const body = readFileSync(new URL(file, DIR), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into schema_migrations (name) values (${file})`;
    });
    log(`migrated ${file}`);
    done.push(file);
  }
  return done;
}
