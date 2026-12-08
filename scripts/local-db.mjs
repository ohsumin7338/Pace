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
import pg from "pg";

const PORT = Number(process.env.LOCAL_PG_PORT ?? 54329);
const USER = "pace";
const PASSWORD = "REDACTED_LOCAL_PW"; // 로컬 전용 비밀번호 (외부 노출 없음)
const DATABASES = ["pace_dev", "pace_test", "pace_e2e"];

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
