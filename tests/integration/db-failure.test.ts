// DB 연결 실패 시 가짜 데이터 없이 503 + 안전한 메시지를 반환하는지 확인
import { afterAll, describe, expect, it } from "vitest";
import * as healthRoute from "@/app/api/health/route";
import * as plansRoute from "@/app/api/plans/route";
import { call } from "../support/api";

const g = globalThis as unknown as { __pacePool?: { end: () => Promise<void> }; __paceDb?: unknown };
const original = process.env.DATABASE_URL;

describe("database unavailable", () => {
  it("연결할 수 없는 DB 이면 503 DB_UNAVAILABLE, 접속 정보·스택 미노출", async () => {
    await g.__pacePool?.end().catch(() => {});
    g.__pacePool = undefined;
    g.__paceDb = undefined;
    process.env.DATABASE_URL = "postgres://pace:wrong-secret-pw@127.0.0.1:1/pace_test";
    const h = await call(healthRoute.GET);
    expect(h.status).toBe(503);
    expect(h.json.error.code).toBe("DB_UNAVAILABLE");
    const l = await call(plansRoute.GET);
    expect(l.status).toBe(503);
    expect(l.json.items).toBeUndefined();
    for (const r of [h, l]) expect(r.text).not.toMatch(/wrong-secret-pw|127\.0\.0\.1|ECONNREFUSED|at \w/);
  });
  afterAll(async () => {
    await (g.__pacePool as { end: () => Promise<void> } | undefined)?.end().catch(() => {});
    g.__pacePool = undefined;
    g.__paceDb = undefined;
    process.env.DATABASE_URL = original;
  });
});
