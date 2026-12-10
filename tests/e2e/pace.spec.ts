// 실제 화면 조작 E2E (테스트 전용 DB: pace_t07_e2e, E2E 전용 계정 A 로 로그인). 증거 스크린샷은 docs/evidence/t07-test-env/ 에 저장 — 테스트 데이터 화면입니다.
// T06 증거(docs/evidence/t07-test-env/)는 덮어쓰지 않습니다.
import { expect, test, type Page } from "@playwright/test";
import { e2eDatabasePassword } from "../support/e2e-db";
import fs from "node:fs";

const shot = (page: Page, name: string) => page.screenshot({ path: `docs/evidence/t07-test-env/${name}.png`, fullPage: true });
const PRIVACY = "로그인한 본인만 자신의 계획·할 일·실행 기록·회고·관찰 기록을 보고 고칠 수 있습니다.";
const AUTH = { A: "test-results/.auth/a.json", B: "test-results/.auth/b.json" };
fs.mkdirSync("docs/evidence/t07-test-env", { recursive: true });

test.describe.configure({ mode: "serial" });

let planId = "";
const taskIds: Record<string, string> = {};

test("T07: 로그인 후 대시보드에 실제 보안 상태 안내와 내 계정이 보인다", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("privacy-notice")).toHaveText(PRIVACY);
  await expect(page.getByText("이메일 소유 확인, 비밀번호 재설정, 2단계 인증은 아직 없습니다", { exact: false })).toBeVisible();
  await expect(page.getByTestId("current-user")).toHaveText("E2E A");
  await expect(page.getByTestId("metric-planned")).toHaveText("0");
  await shot(page, "01-dashboard-empty");
});

test("C04~C08: 화면에서 계획 등록 후 두 번 수정해도 최초 계획이 보존된다", async ({ page }) => {
  await page.goto("/plans/new");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("계획명 *").fill("[E2E] 알고리즘 스터디");
  await page.getByLabel("설명").fill("테스트 환경 데이터");
  await page.getByLabel("시작일 *").fill("2026-12-01");
  await page.getByLabel("종료일 *").fill("2026-12-31");
  await page.getByLabel("우선순위 *").selectOption("high");
  await page.getByLabel("예상 시간(분) *").fill("600");
  await page.getByLabel("성공 기준 *").fill("문제 20개 풀이");
  await page.getByRole("button", { name: "계획 저장" }).click();
  await page.waitForURL(/\/plans\/[0-9a-f-]{36}$/);
  planId = page.url().split("/").pop()!;

  for (const [field, value, btn] of [
    ["예상 시간(분) *", "900", "수정 저장"],
    ["계획명 *", "[E2E] 알고리즘 스터디 (확장)", "수정 저장"],
  ] as const) {
    await page.goto(`/plans/${planId}/edit`);
    await page.waitForLoadState("networkidle");
    await page.getByLabel(field).fill(value);
    await page.getByRole("button", { name: btn }).click();
    await page.waitForURL(new RegExp(`/plans/${planId}$`));
  }
  const table = page.getByTestId("original-vs-current");
  await expect(table).toContainText("600분");
  await expect(table).toContainText("900분");
  await expect(table).toContainText("[E2E] 알고리즘 스터디 (확장)");
  await expect(page.getByTestId("revision-history").locator(":scope > li")).toHaveCount(3);
  const revs = await (await page.request.get(`/api/plans/${planId}/revisions`)).json();
  expect(revs.items[0]).toMatchObject({ revision: 1, title: "[E2E] 알고리즘 스터디", estimatedMinutes: 600 });
  await shot(page, "02-plan-original-vs-current");
});

test("C09~C20: 할 일 생성·수정·검색·필터·정렬(새로고침 후 안정)", async ({ page }) => {
  await page.goto(`/tasks/new?planId=${planId}`);
  await page.getByLabel("제목 *").fill("[E2E] DP 문제 풀이");
  await page.getByLabel("상세 내용").fill("knapsack 복습");
  await page.getByLabel("마감일").fill("2026-12-05");
  await page.getByLabel("우선순위 *").selectOption("high");
  await page.getByLabel("예상 시간(분) *").fill("60");
  await page.getByLabel("태그").fill("코딩, 복습");
  await page.getByRole("button", { name: "할 일 저장" }).click();
  await page.waitForURL(/\/tasks\/[0-9a-f-]{36}$/);
  taskIds.dp = page.url().split("/").pop()!;

  const mk = async (key: string, body: Record<string, unknown>) => {
    const r = await page.request.post("/api/tasks", { data: { planId, priority: "medium", estimatedMinutes: 30, ...body } });
    expect(r.status()).toBe(201);
    taskIds[key] = (await r.json()).id;
  };
  await mk("graph", { title: "[E2E] 그래프 탐색", dueDate: "2026-12-20", estimatedMinutes: 60, tags: ["코딩"] });
  await mk("vocab", { title: "[E2E] 영어 단어", dueDate: "2027-01-10", priority: "low", estimatedMinutes: 20 });
  await mk("notes", { title: "[E2E] 정리 노트", dueDate: null, estimatedMinutes: 60 });
  await mk("trash", { title: "[E2E] 삭제할 일", dueDate: "2026-12-01", estimatedMinutes: 500 });

  // 수정
  await page.goto(`/tasks/${taskIds.dp}/edit`);
  await page.getByLabel("예상 시간(분) *").fill("45");
  await page.getByRole("button", { name: "수정 저장" }).click();
  await page.waitForURL(new RegExp(`/tasks/${taskIds.dp}$`));
  await expect(page.getByText("45분").first()).toBeVisible();

  // 삭제 (confirm 수락)
  await page.goto(`/tasks/${taskIds.trash}`);
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("delete-task-btn").click();
  await page.waitForURL(/\/tasks$/);
  await expect(page.getByTestId("task-row")).toHaveCount(4);
  await expect(page.getByTestId("task-list")).not.toContainText("[E2E] 삭제할 일");

  // 검색 (태그)
  await page.goto("/tasks?q=코딩");
  await expect(page.getByTestId("task-row")).toHaveCount(2);
  // 필터 (우선순위)
  await page.goto("/tasks?priority=low");
  await expect(page.getByTestId("task-title")).toHaveText(["[E2E] 영어 단어"]);
  // 정렬: 예상 시간 내림차순, 동점(60분 2건)은 생성 순 → 새로고침해도 동일
  await page.goto("/tasks?sort=estimatedMinutes&order=desc");
  await expect(page.getByTestId("sort-state")).toContainText("예상 시간 내림차순");
  const first = await page.getByTestId("task-title").allTextContents();
  expect(first).toEqual(["[E2E] 그래프 탐색", "[E2E] 정리 노트", "[E2E] DP 문제 풀이", "[E2E] 영어 단어"]);
  await page.reload();
  expect(await page.getByTestId("task-title").allTextContents()).toEqual(first);
  await shot(page, "03-tasks-sorted");
  await page.goto("/tasks?view=kanban");
  await shot(page, "04-tasks-kanban");
});

test("C21·C22: 완료 버튼 연속 클릭과 동시 요청에도 완료 기록은 1건, 완료 수 +1", async ({ page }) => {
  const before = (await (await page.request.get(`/api/stats?planId=${planId}`)).json()).metrics.completedCount;
  await page.goto(`/tasks/${taskIds.dp}`);
  await page.waitForLoadState("networkidle"); // 하이드레이션 전 DOM 클릭은 무시되므로 대기
  const btn = page.getByTestId("complete-btn");
  await expect(btn).toBeEnabled();
  // 버튼 비활성화를 우회해 DOM 이벤트로 두 번 연속 클릭
  await btn.evaluate((el: HTMLButtonElement) => {
    el.click();
    el.disabled = false;
    el.click();
  });
  await expect(page.getByTestId("uncomplete-btn")).toBeVisible();
  // 브라우저에서 서로 다른 키로 동시 요청 5건
  const statuses = await page.evaluate(async (id) => {
    const rs = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        fetch(`/api/tasks/${id}/complete`, {
          method: "POST",
          headers: { "content-type": "application/json", "Idempotency-Key": `e2e-concurrent-${i}-xx` },
          body: JSON.stringify({ expectedCycle: 0 }),
        }).then((r) => r.status),
      ),
    );
    return rs;
  }, taskIds.dp);
  expect(statuses.every((s) => s === 200 || s === 201)).toBe(true);
  const detail = await (await page.request.get(`/api/tasks/${taskIds.dp}`)).json();
  expect(detail.completions).toHaveLength(1);
  const after = (await (await page.request.get(`/api/stats?planId=${planId}`)).json()).metrics.completedCount;
  expect(after).toBe(before + 1);
  await page.reload();
  await expect(page.getByTestId("completion-history").locator(":scope > li")).toHaveCount(1);
  await shot(page, "05-duplicate-complete-one-record");

  // 완료 취소 → 진행 중 → 다시 완료 = 2번째 주기
  await page.getByTestId("uncomplete-btn").click();
  await expect(page.getByTestId("complete-btn")).toBeVisible();
  await page.getByTestId("complete-btn").click();
  await expect(page.getByTestId("uncomplete-btn")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("completion-history")).toContainText("2번째 완료");
});

test("C23~C27: 실행 기록 직접 입력, 역전 시각 거부, 예상 시간 불변", async ({ page }) => {
  await page.goto(`/tasks/${taskIds.graph}`);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("시작 시각 *").fill("2026-12-08T10:00");
  await page.getByLabel("종료 시각 *").fill("2026-12-08T09:00");
  await page.getByRole("button", { name: "실행 기록 저장" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "종료 시각은 시작 시각보다 늦어야" })).toBeVisible();

  await page.getByLabel("시작 시각 *").fill("2026-12-08T10:00");
  await page.getByLabel("종료 시각 *").fill("2026-12-08T11:25");
  await page.getByLabel("휴식(분)").fill("5");
  await page.getByLabel("막힘 사유").fill("BFS 방문 처리 실수");
  await page.getByLabel("실행 메모").fill("[E2E] 테스트 기록");
  await page.getByRole("button", { name: "실행 기록 저장" }).click();
  await expect(page.getByText("서버 계산 실제 시간 80분")).toBeVisible();
  await expect(page.getByTestId("task-logs")).toContainText("80분");
  await expect(page.getByTestId("task-logs")).toContainText("BFS 방문 처리 실수");

  for (const [s, e] of [["2026-12-09T20:00:00+09:00", "2026-12-09T20:30:00+09:00"], ["2026-12-07T09:00:00+09:00", "2026-12-07T09:40:00+09:00"]]) {
    expect((await page.request.post("/api/logs", { data: { taskId: taskIds.dp, startedAt: s, endedAt: e, blockerReason: "점화식 이해 부족" } })).status()).toBe(201);
  }
  const t = await (await page.request.get(`/api/tasks/${taskIds.graph}`)).json();
  expect(t.task.estimatedMinutes).toBe(60);
  const p = await (await page.request.get(`/api/plans/${planId}`)).json();
  expect(p.plan.estimatedMinutes).toBe(900);
  await shot(page, "06-execution-log");
});

test("C28~C32·C83: 집계 값 클릭 시 근거 기록만 보이고 합계가 일치한다", async ({ page }) => {
  test.setTimeout(180_000); // 7개 지표를 차례로 여는 dev 서버 첫 컴파일 시간 포함
  await page.goto(`/see?planId=${planId}`);
  await expect(page.getByTestId("metric-planned").first()).toHaveText("4");
  await expect(page.getByTestId("metric-blocked").first()).toHaveText("2");
  await shot(page, "07-see-dashboard");
  for (const m of ["planned", "completed", "delayed", "blocked", "estimated", "actual", "diff"]) {
    await page.goto(`/see?planId=${planId}`);
    await page.locator(`a[data-metric="${m}"]`).first().click();
    await page.waitForURL(new RegExp(`/see/evidence/${m}`));
    await expect(page.getByTestId("evidence-match")).toHaveText("일치");
    if (m === "actual") await shot(page, "08-evidence-actual");
    if (m === "blocked") await shot(page, "09-evidence-blocked");
  }
});

test("C33: 회고 저장 → 다음 계획에 반영 → 원본 회고에서 연결 확인", async ({ page }) => {
  await page.goto(`/reviews/new?planId=${planId}`);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("잘된 점 *").fill("[E2E] 매일 기록");
  await page.getByLabel("어려웠던 점 *").fill("[E2E] 그래프 문제에서 막힘");
  await page.getByLabel("개선점 한 가지 *").fill("[E2E] 막히면 20분 안에 풀이 참고");
  await page.getByRole("button", { name: "회고 저장" }).click();
  await page.waitForURL(/\/reviews\/[0-9a-f-]{36}$/);
  const reviewUrl = page.url();
  await expect(page.getByTestId("snapshot-table")).toContainText("계획 수");
  await page.getByRole("link", { name: "다음 계획에 반영" }).click();
  await page.waitForURL(/\/plans\/new\?fromReview=/);
  await expect(page.getByTestId("carried-improvement")).toContainText("막히면 20분 안에 풀이 참고");
  await page.getByLabel("계획명 *").fill("[E2E] 다음 스터디");
  await page.getByLabel("성공 기준 *").fill("막힘 20분 규칙 지키기");
  await page.getByRole("button", { name: "계획 저장" }).click();
  await page.waitForURL(/\/plans\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("plan-source-review")).toContainText("막히면 20분 안에 풀이 참고");
  await page.goto(reviewUrl);
  await expect(page.getByTestId("review-next-plan")).toContainText("[E2E] 다음 스터디");
  await shot(page, "10-review-next-plan");
});

test("C57: 스크립트 문자열은 실행되지 않고 텍스트로 보인다", async ({ page }) => {
  const xss = `<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>`;
  let dialog = false;
  page.on("dialog", (d) => {
    dialog = true;
    d.dismiss();
  });
  const r = await page.request.post("/api/tasks", { data: { planId, title: xss, description: xss, priority: "low", estimatedMinutes: 1, tags: ["<b>x</b>"] } });
  const id = (await r.json()).id;
  await page.goto(`/tasks/${id}`);
  await expect(page.getByTestId("task-detail-title")).toHaveText(xss);
  await page.goto("/tasks");
  await expect(page.getByText(xss).first()).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  expect(await page.locator("img[src='x']").count()).toBe(0);
  expect(dialog).toBe(false);
  await shot(page, "11-xss-rendered-as-text");
  await page.request.delete(`/api/tasks/${id}`);
});

test("C36: 전체 데이터를 JSON 파일 하나로 내려받고 원본과 비교한다", async ({ page }) => {
  await page.goto("/data");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-link").click()]);
  expect(dl.suggestedFilename()).toMatch(/^pace-export-\d{4}-\d{2}-\d{2}\.json$/);
  const file = await dl.path();
  const text = fs.readFileSync(file!, "utf8");
  const data = JSON.parse(text);
  expect(data.data.plans.map((p: { id: string }) => p.id)).toContain(planId);
  const plans = (await (await page.request.get("/api/plans")).json()).items;
  expect(data.data.plans).toHaveLength(plans.length);
  expect(data.data.tasks.filter((t: { is_deleted: boolean }) => t.is_deleted).length).toBeGreaterThanOrEqual(1);
  expect(text).not.toMatch(/postgres:\/\/|DATABASE_URL/);
  expect(text).not.toContain(e2eDatabasePassword());
  fs.mkdirSync("docs/evidence/test-env", { recursive: true });
  fs.writeFileSync("docs/evidence/t07-test-env/export-sample.json", text);
});

test("C35: 새 브라우저(새 컨텍스트)에서 ID·날짜·값·단위가 동일하다", async ({ page, browser }) => {
  await page.goto(`/plans/${planId}`);
  const a = await page.getByTestId("original-vs-current").innerText();
  const ctx = await browser.newContext({ locale: "ko-KR", timezoneId: "Asia/Seoul", storageState: AUTH.A });
  const p2 = await ctx.newPage();
  await p2.goto(`http://localhost:3200/plans/${planId}`);
  expect(await p2.getByTestId("original-vs-current").innerText()).toBe(a);
  await expect(p2.getByText(planId)).toBeVisible();
  await ctx.close();
});

test("모바일: 하단 내비게이션과 반응형 레이아웃", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ko-KR", storageState: AUTH.A });
  const p = await ctx.newPage();
  await p.goto("http://localhost:3200/");
  const nav = p.getByRole("navigation", { name: "주 메뉴" }).last();
  await expect(nav).toBeVisible();
  await expect(p.getByTestId("privacy-notice")).toBeVisible();
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
  await p.screenshot({ path: "docs/evidence/t07-test-env/12-mobile-dashboard.png", fullPage: true });
  await nav.getByRole("link", { name: "할 일" }).click();
  await p.waitForURL(/\/tasks/);
  await ctx.close();
});

test("키보드: 건너뛰기 링크와 포커스 이동", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "본문으로 건너뛰기" })).toBeFocused();
});

// ---------------------------------------------------------------- T07 인증·인가 화면
test("T07-C94: 로그인하지 않으면 첫 화면은 로그인 화면이고, 기록 화면·API 는 열리지 않는다", async ({ browser }) => {
  const ctx = await browser.newContext({ locale: "ko-KR", storageState: { cookies: [], origins: [] } });
  const p = await ctx.newPage();
  await p.goto("http://localhost:3200/");
  await p.waitForURL(/\/login$/);
  await expect(p.getByRole("heading", { name: "로그인" })).toBeVisible();
  await p.screenshot({ path: "docs/evidence/t07-test-env/20-login-first-screen.png", fullPage: true });
  for (const path of ["/plans", `/plans/${planId}`, "/tasks", "/do", "/see", "/data", "/lab", "/account"]) {
    await p.goto(`http://localhost:3200${path}`);
    await p.waitForURL(/\/login$/);
  }
  const api = await p.request.get("http://localhost:3200/api/plans");
  expect(api.status()).toBe(401);
  expect(await api.text()).not.toContain("알고리즘");
  // 위조 쿠키로 화면 진입 → 서버 세션 확인에서 거절되어 로그인 화면
  await ctx.addCookies([{ name: "pace.session_token", value: "forged.value", domain: "localhost", path: "/" }]);
  await p.goto(`http://localhost:3200/plans/${planId}`);
  await p.waitForURL(/\/login$/);
  await ctx.close();
});

test("T07-C99: 없는 계정과 틀린 비밀번호는 같은 안내 문구", async ({ browser }) => {
  const ctx = await browser.newContext({ locale: "ko-KR", storageState: { cookies: [], origins: [] } });
  const p = await ctx.newPage();
  const msgs: string[] = [];
  for (const email of [process.env.E2E_A_EMAIL!, "nobody@example.test"]) {
    await p.goto("http://localhost:3200/login");
    await p.getByLabel("이메일").fill(email);
    await p.getByLabel("비밀번호").fill("wrong-password-123");
    await p.getByRole("button", { name: "로그인" }).click();
    msgs.push(await p.getByTestId("login-error").innerText());
  }
  expect(msgs[0]).toBe(msgs[1]);
  expect(msgs[0]).toBe("이메일 또는 비밀번호가 올바르지 않습니다.");
  await ctx.close();
});

test("T07-C95: B 로 로그인하면 A 의 계획 주소는 404, 목록에도 없다", async ({ browser }) => {
  const ctx = await browser.newContext({ locale: "ko-KR", storageState: AUTH.B });
  const p = await ctx.newPage();
  // 화면은 스트리밍(Suspense) 중에 판정하므로 HTTP 상태는 200 으로 먼저 나가고 본문만 "찾을 수 없음"으로 바뀐다.
  // 상태 코드 판정은 아래 API 요청(404)으로 확인하고, 화면에서는 A 의 내용이 전혀 보이지 않는지 확인한다.
  await p.goto(`http://localhost:3200/plans/${planId}`);
  await expect(p.getByText("찾을 수 없는 페이지입니다")).toBeVisible();
  await expect(p.getByText("알고리즘 스터디")).toHaveCount(0);
  expect(await p.content()).not.toContain("문제 20개 풀이");
  await p.screenshot({ path: "docs/evidence/t07-test-env/21-b-cannot-see-a-plan.png", fullPage: true });
  await p.goto("http://localhost:3200/plans");
  await expect(p.getByText("알고리즘 스터디")).toHaveCount(0);
  expect((await p.request.get(`http://localhost:3200/api/plans/${planId}`)).status()).toBe(404);
  await ctx.close();
});

test("T07-C92: 화면에서 로그인 → 로그아웃하면 이전 쿠키로 다시 들어갈 수 없다", async ({ browser }) => {
  const ctx = await browser.newContext({ locale: "ko-KR", storageState: { cookies: [], origins: [] } });
  const p = await ctx.newPage();
  await p.goto("http://localhost:3200/login");
  await p.getByLabel("이메일").fill(process.env.E2E_A_EMAIL!);
  await p.getByLabel("비밀번호").fill(process.env.E2E_A_PASSWORD!);
  await p.getByRole("button", { name: "로그인" }).click();
  await p.waitForURL("http://localhost:3200/");
  const before = (await ctx.cookies()).find((c) => c.name.endsWith("session_token"))!;
  await p.getByTestId("logout").first().click();
  await p.waitForURL(/\/login$/);
  const ctx2 = await browser.newContext({ locale: "ko-KR", storageState: { cookies: [], origins: [] } });
  await ctx2.addCookies([{ name: before.name, value: before.value, domain: "localhost", path: "/" }]);
  const p2 = await ctx2.newPage();
  await p2.goto("http://localhost:3200/plans");
  await p2.waitForURL(/\/login$/);
  expect((await p2.request.get("http://localhost:3200/api/plans")).status()).toBe(401);
  await ctx.close();
  await ctx2.close();
});

test("T07: 5일 관찰 LAB — 시작하고 오늘 계획을 확정한다(테스트 DB)", async ({ page }) => {
  await page.goto("/lab");
  await page.getByTestId("lab-start").click();
  await expect(page.getByLabel("오늘 가용 시간(분)")).toBeVisible();
  await page.getByLabel("오늘 가용 시간(분)").fill("240");
  await page.locator('input[type="checkbox"]').first().check();
  await page.getByTestId("lab-plan").click();
  await expect(page.getByTestId("lab-days")).toContainText("1일차");
  await expect(page.getByTestId("lab-record")).toBeVisible();
  await page.screenshot({ path: "docs/evidence/t07-test-env/22-lab-day1-planned.png", fullPage: true });
});

test("T07-C104: 가입한 계정은 계정 설정에서 경고 확인 후 삭제되고 다시 로그인할 수 없다", async ({ browser }) => {
  const ctx = await browser.newContext({ locale: "ko-KR", storageState: { cookies: [], origins: [] } });
  const p = await ctx.newPage();
  const email = `e2e-del-${Date.now()}@example.test`;
  const pw = `Del-${Math.random().toString(36).slice(2)}-pw`;
  await p.goto("http://localhost:3200/signup");
  await p.getByLabel("표시명").fill("삭제 테스트");
  await p.getByLabel("이메일").fill(email);
  await p.getByLabel("비밀번호", { exact: true }).fill(pw);
  await p.getByLabel("비밀번호 확인").fill(pw);
  await p.getByRole("button", { name: "가입하기" }).click();
  await p.waitForURL("http://localhost:3200/");
  await p.goto("http://localhost:3200/account");
  await expect(p.getByTestId("delete-warning")).toHaveText("계정을 삭제하면 해당 계정의 계획, 할 일, 실행 기록, 회고 및 관찰 기록도 함께 삭제됩니다.");
  await p.screenshot({ path: "docs/evidence/t07-test-env/23-account-delete-warning.png", fullPage: true });
  await p.getByLabel("비밀번호 재확인").fill(pw);
  await p.getByLabel("확인 문구: 계정 삭제").fill("계정 삭제");
  await p.getByTestId("delete-account").click();
  await p.waitForURL(/\/login/);
  await p.getByLabel("이메일").fill(email);
  await p.getByLabel("비밀번호").fill(pw);
  await p.getByRole("button", { name: "로그인" }).click();
  await expect(p.getByTestId("login-error")).toBeVisible();
  await ctx.close();
});
