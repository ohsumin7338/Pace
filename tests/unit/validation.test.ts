import { describe, expect, it } from "vitest";
import { completeSchema, idempotencyKeySchema, logCreateSchema, planCreateSchema, taskUpdateSchema } from "@/lib/validation";

const id = "11111111-1111-4111-8111-111111111111";
describe("input validation", () => {
  it("계획: 존재하지 않는 날짜·역전 기간·초과 길이 거부", () => {
    const base = { title: "a", startDate: "2026-12-01", endDate: "2026-12-02", priority: "low", successCriteria: "b", estimatedMinutes: 1 };
    expect(planCreateSchema.safeParse(base).success).toBe(true);
    expect(planCreateSchema.safeParse({ ...base, startDate: "2026-13-01" }).success).toBe(false);
    expect(planCreateSchema.safeParse({ ...base, endDate: "2026-11-30" }).success).toBe(false);
    expect(planCreateSchema.safeParse({ ...base, title: "x".repeat(121) }).success).toBe(false);
    expect(planCreateSchema.safeParse({ ...base, estimatedMinutes: 1.5 }).success).toBe(false);
  });
  it("실행 기록: 시간대 없는 시각·역전 시각 거부", () => {
    expect(logCreateSchema.safeParse({ taskId: id, startedAt: "2026-12-09T10:00:00" }).success).toBe(false);
    expect(logCreateSchema.safeParse({ taskId: id, startedAt: "2026-12-09T10:00:00Z", endedAt: "2026-12-09T09:00:00Z" }).success).toBe(false);
  });
  it("부분 수정에서 생략한 태그는 undefined 로 유지(빈 배열로 덮어쓰지 않음)", () => {
    expect(taskUpdateSchema.parse({ expectedVersion: 1 }).tags).toBeUndefined();
  });
  it("완료 요청과 멱등성 키 형식", () => {
    expect(completeSchema.safeParse({ expectedCycle: -1 }).success).toBe(false);
    expect(idempotencyKeySchema.safeParse("short").success).toBe(false);
    expect(idempotencyKeySchema.safeParse("abc def ghi").success).toBe(false);
    expect(idempotencyKeySchema.safeParse(crypto.randomUUID()).success).toBe(true);
  });
});
