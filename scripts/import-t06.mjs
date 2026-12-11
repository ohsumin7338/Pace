// T06 내보내기 JSON → T07 DB 의 "학생 본인 계정"으로 이관 (학생 승인 후에만 --apply)
//
// 사용법 (DATABASE_URL = 대상 T07 DB, 출력에는 호스트/DB 이름만 표시):
//   node scripts/import-t06.mjs --file <export.json> --email <본인 계정 이메일>             # 미리보기(dry-run): 넣어 보고 전부 되돌림
//   ... --prod  : 운영 DB 주소를 실행 중에 직접 붙여 넣음(.env.local 무시, neon.tech 아니면 중단)
//   node scripts/import-t06.mjs --file <export.json> --email <본인 계정 이메일> --apply     # 실제 이관 (한 트랜잭션)
//   node scripts/import-t06.mjs --file <export.json> --email <본인 계정 이메일> --rollback  # 이관한 행만 되돌림 (파일의 id + 본인 user_id)
//
// 안전 장치
// - 공개 API 가 아니라 운영자가 직접 실행하는 스크립트. 첫 가입자·임의 요청자가 가져갈 수 있는 경로 없음.
// - 대상 계정은 이메일로 지정하며 이미 가입되어 있어야 함(스크립트가 계정을 만들지 않음).
// - 대상 계정에 PDS 기록이 이미 있거나, 파일의 id 가 DB 에 이미 있으면 중단.
// - 기본키·외래키·시각·값을 그대로 보존하고 user_id 만 대상 계정으로 채움. DB 생성 열(actual_minutes)과
//   내보내기 편의 열(is_deleted, is_active)은 넣지 않음.
// - 이관 후 테이블별 행 수가 파일의 행 수와 같은지 같은 트랜잭션 안에서 검증하고, 다르면 전부 롤백.
// - 내용(제목·메모 등)은 출력하지 않고 행 수만 출력.
import fs from "node:fs";
import pg from "pg";
import { config } from "dotenv";

export const ORDER = ["plans", "plan_revisions", "tags", "tasks", "task_tags", "execution_logs", "task_completions", "reviews"];

async function insertableColumns(client, table) {
  const { rows } = await client.query(
    `select column_name from information_schema.columns
      where table_schema = 'public' and table_name = $1 and is_generated = 'NEVER' and column_name <> 'user_id'`,
    [table],
  );
  return new Set(rows.map((r) => r.column_name));
}

export function validateExport(data) {
  if (!data || data.format !== "pace-export") throw new Error("pace-export 형식이 아닙니다.");
  if (!String(data.schemaVersion ?? "").startsWith("2.")) throw new Error(`T06 내보내기(schemaVersion 2.x)만 지원합니다: ${data.schemaVersion}`);
  for (const t of ORDER) if (!Array.isArray(data.data?.[t])) throw new Error(`data.${t} 배열이 없습니다.`);
}

/** 트랜잭션 안에서 이관. apply=false 면 검증까지 한 뒤 ROLLBACK. 결과는 행 수만. */
export async function importExport(client, data, email, { apply = false } = {}) {
  validateExport(data);
  const { rows: users } = await client.query("select id from users where email = $1", [String(email).trim().toLowerCase()]);
  if (users.length !== 1) throw new Error("대상 계정을 찾을 수 없습니다. 먼저 T07 에 가입하세요.");
  const userId = users[0].id;

  await client.query("BEGIN");
  try {
    for (const t of ORDER) {
      const { rows } = await client.query(`select count(*)::int n from ${t} where user_id = $1`, [userId]);
      if (rows[0].n > 0) throw new Error(`대상 계정에 이미 ${t} 기록이 있어 중단합니다.`);
    }
    for (const t of ORDER.filter((x) => x !== "task_tags")) {
      const ids = data.data[t].map((r) => r.id);
      if (!ids.length) continue;
      const { rows } = await client.query(`select count(*)::int n from ${t} where id = any($1::uuid[])`, [ids]);
      if (rows[0].n > 0) throw new Error(`${t} 의 id 가 이미 DB 에 있어 중단합니다.`);
    }

    const inserted = {};
    for (const t of ORDER) {
      const cols = await insertableColumns(client, t);
      let n = 0;
      for (const row of data.data[t]) {
        const keys = Object.keys(row).filter((k) => cols.has(k));
        const values = keys.map((k) => {
          const v = row[k];
          return v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v;
        });
        const sql = `insert into ${t} (user_id, ${keys.join(", ")}) values ($1, ${keys.map((_, i) => `$${i + 2}`).join(", ")})`;
        await client.query(sql, [userId, ...values]);
        n++;
      }
      inserted[t] = n;
    }
    // 이관 결과 검증: 파일 행 수 == 대상 계정 행 수
    const verify = {};
    for (const t of ORDER) {
      const { rows } = await client.query(`select count(*)::int n from ${t} where user_id = $1`, [userId]);
      verify[t] = { file: data.data[t].length, db: rows[0].n };
      if (rows[0].n !== data.data[t].length) throw new Error(`${t} 행 수 불일치 (파일 ${data.data[t].length}, DB ${rows[0].n})`);
    }
    // 완료 상태 일관성 같은 DEFERRED 제약을 지금 검사
    await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    await client.query(apply ? "COMMIT" : "ROLLBACK");
    return { mode: apply ? "apply" : "dry-run", committed: apply, inserted, verify };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  }
}

/** 이관 되돌리기: 파일에 있는 id 이면서 대상 계정 소유인 행만, 계정 삭제와 같은 허용 설정으로 삭제 */
export async function rollbackImport(client, data, email) {
  validateExport(data);
  const { rows: users } = await client.query("select id from users where email = $1", [String(email).trim().toLowerCase()]);
  if (users.length !== 1) throw new Error("대상 계정을 찾을 수 없습니다.");
  const userId = users[0].id;
  await client.query("BEGIN");
  try {
    await client.query("select set_config('pace.deleting_user_id', $1, true)", [userId]);
    const removed = {};
    for (const t of [...ORDER].reverse()) {
      if (t === "task_tags") {
        const taskIds = data.data.tasks.map((r) => r.id);
        const r = await client.query("delete from task_tags where user_id = $1 and task_id = any($2::uuid[])", [userId, taskIds]);
        removed[t] = r.rowCount;
        continue;
      }
      const ids = data.data[t].map((r) => r.id);
      const r = await client.query(`delete from ${t} where user_id = $1 and id = any($2::uuid[])`, [userId, ids]);
      removed[t] = r.rowCount;
    }
    await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    await client.query("COMMIT");
    return { mode: "rollback", removed };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  }
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop());
if (isMain) {
  config({ path: process.env.DOTENV_PATH ?? ".env.local", quiet: true });
  const arg = (name) => {
    const i = process.argv.indexOf(name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const file = arg("--file");
  const email = arg("--email");
  if (!file || !email) {
    console.error("usage: node scripts/import-t06.mjs --file <export.json> --email <email> [--apply | --rollback]");
    process.exit(2);
  }
  if (process.argv.includes("--prod")) {
    // 운영 이관: .env.local(로컬 DB)을 쓰지 않고, 실행한 사람이 터미널에서 직접 붙여 넣은 주소만 사용.
    // 주소는 화면·파일·로그에 남기지 않는다(호스트 이름만 출력).
    const rl = (await import("node:readline/promises")).createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question("T07 운영 DB 주소(DATABASE_URL_UNPOOLED)를 붙여 넣고 Enter: ")).trim();
    rl.close();
    process.stdout.write("\x1b[1A\x1b[2K"); // 붙여 넣은 줄을 화면에서 지움
    let host = "";
    try {
      host = new URL(answer).hostname;
    } catch {}
    if (!host.endsWith(".neon.tech")) {
      console.error("중단: Neon 운영 DB 주소(…neon.tech)가 아닙니다. 아무것도 바꾸지 않았습니다.");
      process.exit(2);
    }
    process.env.DATABASE_URL = answer;
  }
  const url = new URL(process.env.DATABASE_URL);
  console.log(`target database: ${url.hostname}${url.pathname}`);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const out = process.argv.includes("--rollback")
      ? await rollbackImport(client, data, email)
      : await importExport(client, data, email, { apply: process.argv.includes("--apply") });
    console.log(JSON.stringify(out, null, 2));
  } catch (e) {
    console.error(`중단: ${e.message}`);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}
