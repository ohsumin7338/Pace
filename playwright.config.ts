import { defineConfig, devices } from "@playwright/test";
import { e2eDatabaseUrl } from "./tests/support/e2e-db";

// E2E 는 운영·개발 DB 와 분리된 로컬 pace_t07_e2e DB 를 사용합니다 (global-setup 에서 초기화).
const E2E_DB = e2eDatabaseUrl();
const PORT = 3200;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 180_000, // next dev 첫 컴파일이 느린 화면이 있어 여유를 둠
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: "chrome", // 시스템에 설치된 Chrome 사용 (브라우저 별도 다운로드 없음)
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    // global-setup 이 실제 가입 API 로 만든 E2E 전용 계정 A 의 세션 쿠키 (test-results/ 는 Git 제외)
    storageState: "test-results/.auth/a.json",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "desktop-chrome", use: { ...devices["Desktop Chrome"], channel: "chrome" } }],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { DATABASE_URL: E2E_DB, PACE_WRITE_LIMIT_PER_MIN: "10000", BETTER_AUTH_URL: `http://localhost:${PORT}` },
  },
});
