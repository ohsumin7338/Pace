// 실제 PostgreSQL 카탈로그에서 테이블 구조를 읽어 계약서 형식으로 변환합니다.
// contracts/pds-schema-v3.json 의 tables 부분과 비교(검증)하거나 갱신(--write)할 때 사용합니다.
import pg from "pg";

export const CONTRACT_TABLES = [
  "plans",
  "plan_revisions",
  "tags",
  "tasks",
  "task_tags",
  "execution_logs",
  "task_completions",
  "idempotency_keys",
  "reviews",
  "users",
  "sessions",
  "accounts",
  "verifications",
  "rate_limits",
  "observation_runs",
  "daily_observations",
  "observation_rule_changes",
];

export async function introspect(connectionString) {
  const c = new pg.Client({ connectionString });
  await c.connect();
  try {
    const tables = {};
    for (const t of CONTRACT_TABLES) {
      const cols = await c.query(
        `select column_name, data_type, udt_name, is_nullable, column_default, is_generated, generation_expression
           from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position`,
        [t],
      );
      const cons = await c.query(
        `select con.conname, con.contype, pg_get_constraintdef(con.oid) as def,
                (select array_agg(a.attname order by k.ord) from unnest(con.conkey) with ordinality k(attnum, ord)
                   join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum) as cols,
                confrel.relname as ref_table,
                (select array_agg(a.attname order by k.ord) from unnest(con.confkey) with ordinality k(attnum, ord)
                   join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.attnum) as ref_cols,
                con.confdeltype
           from pg_constraint con
           join pg_class rel on rel.oid = con.conrelid
           left join pg_class confrel on confrel.oid = con.confrelid
          where rel.relname = $1 and rel.relnamespace = 'public'::regnamespace
          order by con.conname`,
        [t],
      );
      const idx = await c.query(
        `select indexname, indexdef from pg_indexes where schemaname = 'public' and tablename = $1 order by indexname`,
        [t],
      );
      const trg = await c.query(
        `select tgname from pg_trigger where tgrelid = ('public.' || $1)::regclass and not tgisinternal order by tgname`,
        [t],
      );
      const type = (r) => (r.data_type === "ARRAY" ? `${r.udt_name.replace(/^_/, "")}[]` : r.data_type);
      const del = { a: "NO ACTION", r: "RESTRICT", c: "CASCADE", n: "SET NULL", d: "SET DEFAULT" };
      const pk = cons.rows.find((r) => r.contype === "p");
      const pkIndexNames = new Set(cons.rows.filter((r) => r.contype === "p" || r.contype === "u").map((r) => r.conname));
      tables[t] = {
        columns: cols.rows.map((r) => ({
          name: r.column_name,
          type: type(r),
          nullable: r.is_nullable === "YES",
          default: r.column_default,
          ...(r.is_generated === "ALWAYS" ? { generated: r.generation_expression } : {}),
        })),
        primaryKey: pk ? pk.cols : [],
        foreignKeys: cons.rows
          .filter((r) => r.contype === "f")
          .map((r) => ({ name: r.conname, columns: r.cols, references: { table: r.ref_table, columns: r.ref_cols }, onDelete: del[r.confdeltype] })),
        uniqueConstraints: cons.rows.filter((r) => r.contype === "u").map((r) => ({ name: r.conname, columns: r.cols })),
        uniqueIndexes: idx.rows
          .filter((r) => /CREATE UNIQUE INDEX/.test(r.indexdef) && !pkIndexNames.has(r.indexname))
          .map((r) => ({ name: r.indexname, definition: r.indexdef.replace(/ ON public\./, " ON ") })),
        checkConstraints: cons.rows.filter((r) => r.contype === "c").map((r) => ({ name: r.conname, definition: r.def })),
        indexes: idx.rows
          .filter((r) => !/CREATE UNIQUE INDEX/.test(r.indexdef))
          .map((r) => ({ name: r.indexname, definition: r.indexdef.replace(/ ON public\./, " ON ") })),
        triggers: trg.rows.map((r) => r.tgname),
      };
    }
    return tables;
  } finally {
    await c.end();
  }
}
