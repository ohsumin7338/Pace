import { config } from "dotenv";
// @ts-ignore — plain ESM script without types
import { migrate } from "../../scripts/migrate.mjs";

export default async function setup() {
  config({ path: ".env.test", override: true, quiet: true });
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error(".env.test DATABASE_URL missing");
  // 테스트 전용 로컬 DB(*_test)만 초기화 — migrate.mjs 내부에서 다시 한 번 검사
  await migrate(url, { reset: true, log: () => {} });
}
