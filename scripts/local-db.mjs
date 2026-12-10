// 로컬 개발·테스트 전용 실제 PostgreSQL 서버
// - @embedded-postgres/windows-x64 패키지에 포함된 PostgreSQL 바이너리를 사용합니다.
// - Windows에서 경로에 한글이 있으면 initdb 가 실패하므로, 바이너리와 데이터를
//   %LOCALAPPDATA%\pace-pg (ASCII 경로, OneDrive 동기화 대상 아님)로 복사해 실행합니다.
// - 운영 DB(Neon)와 완전히 분리된 로컬 서버이며, 127.0.0.1 에서만 접속을 받습니다.
// 사용법: npm run db:local   (Ctrl+C 로 종료)
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";
import { config } from "dotenv";

function loadOrCreatePassword() {
  const local = config({ path: ".env.local", quiet: true, processEnv: {} }).parsed?.DATABASE_URL;
  if (local) {
    const u = new URL(local);
    if (u.hostname === "127.0.0.1" && u.password) return decodeURIComponent(u.password);
  }
  if (fs.existsSync(path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), "pace-pg", "data", "PG_VERSION"))) {
    throw new Error(".env.local 에 로컬 DATABASE_URL 이 없습니다. 기존 로컬 DB 의 접속 주소를 .env.local 에 넣어 주세요.");
  }
  const pw = crypto.randomBytes(18).toString("base64url");
  const url = (db) => `postgres://pace:${pw}@127.0.0.1:${process.env.LOCAL_PG_PORT ?? 54329}/${db}`;
  for (const [file, db] of [[".env.local", "pace_t07_dev"], [".env.test", "pace_t07_test"]]) {
    if (fs.existsSync(file)) throw new Error(`${file} 이 이미 있어 덮어쓰지 않습니다. DATABASE_URL 을 확인하세요.`);
    fs.writeFileSync(file, `DATABASE_URL=${url(db)}
`);
  }
  console.log("created .env.local and .env.test with a random local password");
  return pw;
}

const PORT = Number(process.env.LOCAL_PG_PORT ?? 54329);
const USER = "pace";
// 비밀번호는 코드에 두지 않습니다. Git 에서 제외된 .env.local 의 DATABASE_URL 에서 읽고,
// 처음 실행이라 없으면 무작위로 만들어 .env.local(pace_t07_dev)·.env.test(pace_t07_test)에 저장합니다.
const PASSWORD = loadOrCreatePassword();
const DATABASES = ["pace_t07_dev", "pace_t07_test", "pace_t07_e2e"];

const root = path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), "pace-pg");
const nativeDst = path.join(root, "native");
const dataDir = path.join(root, "data");
const bin = (name) => path.join(nativeDst, "bin", process.platform === "win32" ? `${name}.exe` : name);

function ensureBinaries() {
  if (fs.existsSync(bin("postgres"))) return;
  const pkgDir = path.join(process.cwd(), "node_modules", "@embedded-postgres", "windows-x64");
  console.log("copying PostgreSQL binaries to", nativeDst);
  fs.cpSync(path.join(pkgDir, "native"), nativeDst, { recursive: true });
}

function ensureCluster() {
  if (fs.existsSync(path.join(dataDir, "PG_VERSION"))) return;
  fs.mkdirSync(root, { recursive: true });
  const pwfile = path.join(root, "pwfile.tmp");
  fs.writeFileSync(pwfile, PASSWORD);
  const r = spawnSync(
    bin("initdb"),
    ["-D", dataDir, "-U", USER, "--pwfile", pwfile, "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C", "--no-instructions"],
    { stdio: "inherit", env: { ...process.env, LC_MESSAGES: "C", LANG: "C" } },
  );
  fs.rmSync(pwfile, { force: true });
  if (r.status !== 0) throw new Error("initdb failed");
}

async function createDatabases() {
  for (let i = 0; i < 50; i++) {
    const c = new pg.Client({ host: "127.0.0.1", port: PORT, user: USER, password: PASSWORD, database: "postgres" });
    try {
      await c.connect();
      for (const db of DATABASES) {
        const { rowCount } = await c.query("select 1 from pg_database where datname = $1", [db]);
        if (!rowCount) {
          await c.query(`create database ${db}`);
          console.log(`created database ${db}`);
        }
      }
      await c.end();
      return;
    } catch {
      await c.end().catch(() => {});
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error("PostgreSQL did not become ready");
}

ensureBinaries();
ensureCluster();
const server = spawn(
  bin("postgres"),
  ["-D", dataDir, "-p", String(PORT), "-c", "listen_addresses=127.0.0.1", "-c", "timezone=UTC", "-c", "lc_messages=C"],
  { stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, LC_MESSAGES: "C" } },
);
server.on("exit", (code) => {
  console.log("postgres exited", code);
  process.exit(code ?? 0);
});
await createDatabases();
console.log(`Local PostgreSQL ready on 127.0.0.1:${PORT} (databases: ${DATABASES.join(", ")})`);

const stop = () => server.kill("SIGINT");
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
