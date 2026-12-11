// C58 보조 검사: 저장소에 커밋될 파일과 빌드 산출물(.next/static — 브라우저로 전송되는 코드)에서
// 비밀값 패턴을 찾습니다. 실제 비밀값 원문은 출력하지 않고 파일 경로와 패턴 이름만 표시합니다.
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const patterns = [
  // 로컬 주소도 예외 없음 (자리표시자는 아래 PLACEHOLDER 로 먼저 지움)
  ["postgres connection string with password", /postgres(?:ql)?:\/\/[^\s:"'`]+:[^\s@"'`]{6,}@/i],
  ["neon host", /\.neon\.tech/i],
  ["NEXT_PUBLIC database var", /NEXT_PUBLIC_[A-Z_]*(DATABASE|DB_|PG|SECRET|PASSWORD)/],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["generic api key", /(api[_-]?key|secret[_-]?key|access[_-]?token)\s*[:=]\s*["'][A-Za-z0-9_\-]{16,}["']/i],
  // T07 인증: 비밀키 대입, 저장된 비밀번호 해시(salt:key), 세션 쿠키 값
  ["BETTER_AUTH_SECRET value", /BETTER_AUTH_SECRET\s*[:=]\s*["']?[A-Za-z0-9_\-+/=]{16,}/],
  ["scrypt password hash", /\b[0-9a-f]{32}:[0-9a-f]{128}\b/],
  ["session cookie value", /session_token=[A-Za-z0-9._%\-]{20,}/],
];
// 실제 비밀값이 아닌 것이 확실한 자리표시자만 허용:
// 문서 예시 USER:PASSWORD, 이력 정리 치환값 REDACTED_*, 접속 실패 테스트용 가짜 값 wrong-secret-pw
const PLACEHOLDER = /postgres(?:ql)?:\/\/[^\s:"'`]+:(?:PASSWORD|REDACTED_[A-Z_]*|wrong-secret-pw)@/gi;
const HASH_EVIDENCE_FILE = "docs/evidence/t07-test-env/security-http-evidence.md";
const scrub = (t) => t.replace(PLACEHOLDER, "postgres://<placeholder>@");
const env = {};
for (const f of [".env", ".env.local", ".env.test", ".env.production", ".env.production.local"]) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+)\s*$/);
    // 공개 주소(BETTER_AUTH_URL)는 비밀값이 아니므로 원문 비교에서 제외
    if (m && m[2].length >= 8 && m[1] !== "BETTER_AUTH_URL") env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
// 실제 .env 값(원문)이 다른 파일에 그대로 들어가 있는지도 검사 (로컬 전용 테스트 비밀번호 포함)
const literalSecrets = Object.entries(env).map(([k, v]) => [`value of ${k}`, v]);
// 접속 주소 안의 비밀번호만 따로 꺼내 검사 (주소 전체가 아니라 비밀번호만 코드에 들어간 경우까지 잡음)
for (const [k, v] of Object.entries(env)) {
  try {
    const pw = decodeURIComponent(new URL(v).password);
    if (pw.length >= 6) literalSecrets.push([`password in ${k}`, pw]);
  } catch {}
}

let files = [];
try {
  files = execSync("git ls-files --cached --others --exclude-standard", { encoding: "utf8" }).split("\n").filter(Boolean);
} catch {
  const walk = (d) =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      if (["node_modules", ".next", ".git", "test-results", "playwright-report"].includes(e.name) || e.name.startsWith(".env")) return [];
      const p = path.join(d, e.name);
      return e.isDirectory() ? walk(p) : [p];
    });
  files = walk(".");
}
const staticDir = ".next/static";
const built = fs.existsSync(staticDir)
  ? fs.readdirSync(staticDir, { recursive: true }).map((f) => path.join(staticDir, String(f))).filter((f) => fs.statSync(f).isFile())
  : [];

const findings = [];
for (const f of [...files, ...built]) {
  if (/\.(png|jpg|ico|woff2?|zip)$/i.test(f) || f.startsWith(".env")) continue;
  let text;
  try {
    text = fs.readFileSync(f, "utf8");
  } catch {
    continue;
  }
  const clean = scrub(text);
  for (const [name, re] of patterns) {
    // C103 공식 증거: 일회성 테스트 계정(검증 후 삭제)의 해시만 이 파일 하나에 허용
    if (name === "scrypt password hash" && f.replace(/\\/g, "/") === HASH_EVIDENCE_FILE) continue;
    if (re.test(clean)) findings.push([f, name]);
  }
  for (const [name, v] of literalSecrets) if (text.includes(v)) findings.push([f, name]);
}
// --history: Git 이력 전체(모든 커밋의 변경 내용)도 같은 기준으로 검사
if (process.argv.includes("--history")) {
  let log = "";
  try {
    log = execSync("git log -p --all --no-color", { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });
  } catch {}
  // 파일별 변경 조각으로 나눠 검사(일회성 계정 해시 증거 파일만 해시 패턴 예외)
  // c0d026f 의 이관 스크립트 한 줄은 접속 주소가 아니라 "도메인 끝 확인" 코드(호스트·계정 정보 없음)이므로 이 문자열만 제외
  const KNOWN_SAFE = ["host.endsWith(", '"', ".neon", ".tech", '"', ")"].join("");
  const chunks = scrub(log).split(KNOWN_SAFE).join("host.endsWith(<suffix>)").split(/^diff --git /m);
  for (const chunk of chunks) {
    const evidence = chunk.startsWith(`a/${HASH_EVIDENCE_FILE} `);
    for (const [name, re] of patterns) {
      if (evidence && name === "scrypt password hash") continue;
      if (re.test(chunk)) findings.push(["git history", name]);
    }
  }
  for (const [name, v] of literalSecrets) if (log.includes(v)) findings.push(["git history", name]);
  files.push("(git history)");
}
const trackedEnv = files.filter((f) => /(^|\/)\.env(\.|$)/.test(f) && !f.endsWith(".env.example"));
for (const f of trackedEnv) findings.push([f, "env file would be committed"]);

console.log(`scanned ${files.length} source files + ${built.length} built browser files`);
if (findings.length) {
  for (const [f, n] of findings) console.log(`FOUND  ${n}  in  ${f}`);
  process.exit(1);
}
console.log("no secrets found");
