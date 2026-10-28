import postgres from "postgres";

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;

/** Column names are camelCased in results (`machine_id` → `machineId`). bigint comes back as string. */
export function createSql(url: string): Sql {
  return postgres(url, {
    max: 10,
    idle_timeout: 30,
    transform: postgres.camel,
    onnotice: () => {},
  });
}
