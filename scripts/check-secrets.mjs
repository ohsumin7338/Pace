// C58 보조 검사: 저장소에 커밋될 파일과 빌드 산출물(.next/static — 브라우저로 전송되는 코드)에서
// 비밀값 패턴을 찾습니다. 실제 비밀값 원문은 출력하지 않고 파일 경로와 패턴 이름만 표시합니다.
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const patterns = [
  ["postgres connection string with password", /postgres(?:ql)?:\/\/[^\s:"'`]+:[^\s@"'`]{6,}@(?!127\.0\.0\.1|localhost)/i],
  ["neon host", /\.neon\.tech/i],
  ["NEXT_PUBLIC database var", /NEXT_PUBLIC_[A-Z_]*(DATABASE|DB_|PG|SECRET|PASSWORD)/],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["generic api key", /(api[_-]?key|secret[_-]?key|access[_-]?token)\s*[:=]\s*["'][A-Za-z0-9_\-]{16,}["']/i],
];
const env = {};
for (const f of [".env", ".env.local", ".env.production", ".env.production.local"]) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+)\s*$/);
    if (m && m[2].length >= 8) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
// 실제 .env 값(원문)이 다른 파일에 그대로 들어가 있는지도 검사 (로컬 전용 테스트 비밀번호 포함)
const literalSecrets = Object.entries(env).map(([k, v]) => [`value of ${k}`, v]);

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
  for (const [name, re] of patterns) if (re.test(text)) findings.push([f, name]);
  for (const [name, v] of literalSecrets) {
    const isLocalOnly = v.includes("@127.0.0.1:") || v.includes("@localhost:");
    if (text.includes(v) && !(isLocalOnly && !f.startsWith(".next"))) findings.push([f, name]);
  }
}
const trackedEnv = files.filter((f) => /(^|\/)\.env(\.|$)/.test(f) && !f.endsWith(".env.example"));
for (const f of trackedEnv) findings.push([f, "env file would be committed"]);

console.log(`scanned ${files.length} source files + ${built.length} built browser files`);
if (findings.length) {
  for (const [f, n] of findings) console.log(`FOUND  ${n}  in  ${f}`);
  process.exit(1);
}
console.log("no secrets found");
