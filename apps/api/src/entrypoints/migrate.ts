import { loadConfig } from "../config";
import { createSql } from "../db";
import { migrate } from "../db/migrate";

const sql = createSql(loadConfig().DATABASE_URL);
try {
  const applied = await migrate(sql);
  console.log(applied.length ? `applied ${applied.length} migration(s)` : "database is up to date");
} finally {
  await sql.end();
}
