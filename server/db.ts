import postgres from "postgres";

export type Sql = ReturnType<typeof postgres>;
export type Tx = postgres.TransactionSql;
export type Db = Sql | Tx;

export function createSql(url: string, options: { max?: number } = {}): Sql {
  const isLocal = /(^|@)(localhost|127\.0\.0\.1)[:/]/.test(url);
  return postgres(url, {
    max: options.max ?? 10,
    prepare: false,
    ssl: isLocal ? false : "require",
    onnotice: () => {},
    transform: { undefined: null },
    connection: { application_name: "flowdesk" },
  });
}
