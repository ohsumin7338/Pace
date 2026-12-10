// 사용법: node scripts/contract.mjs --check   (계약서 tables == 실제 DB 구조인지 검사, 불일치 시 exit 1)
//         node scripts/contract.mjs --write   (실제 DB 구조로 계약서의 tables 부분만 갱신, 정책 섹션은 유지)
import fs from "node:fs";
import { config } from "dotenv";
import { isDeepStrictEqual } from "node:util";
import { introspect } from "./introspect.mjs";

config({ path: process.env.DOTENV_PATH ?? ".env.local", quiet: true });
const file = "contracts/pds-schema-v3.json";
const contract = JSON.parse(fs.readFileSync(file, "utf8"));
const actual = await introspect(process.env.DATABASE_URL);

if (process.argv.includes("--write")) {
  contract.tables = Object.fromEntries(
    Object.entries(actual).map(([name, t]) => [name, { description: contract.tables?.[name]?.description ?? "", ...t }]),
  );
  fs.writeFileSync(file, JSON.stringify(contract, null, 2) + "\n");
  console.log("contract tables updated from database");
} else {
  const strip = (t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).filter(([kk]) => kk !== "description"))]));
  if (!isDeepStrictEqual(strip(contract.tables), actual)) {
    console.error("contract mismatch: contracts/pds-schema-v3.json tables differ from the database");
    process.exit(1);
  }
  console.log("contract matches database");
}
