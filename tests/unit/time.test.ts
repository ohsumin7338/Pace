import { describe, expect, it } from "vitest";
import { addDays, computeActualMinutes, formatMinutes, fromKstLocalInput, kstDate, toKstLocalInput } from "@/lib/time";

describe("time rules", () => {
  it("KST 날짜 경계: UTC 14:59 는 같은 날, 15:00 은 다음 날", () => {
    expect(kstDate(new Date("2026-12-08T14:59:59Z"))).toBe("2026-12-08");
    expect(kstDate(new Date("2026-12-08T15:00:00Z"))).toBe("2026-12-09");
  });
  it("datetime-local(KST) ↔ UTC 변환", () => {
    expect(fromKstLocalInput("2026-12-09T09:30").toISOString()).toBe("2026-12-09T00:30:00.000Z");
    expect(toKstLocalInput("2026-12-09T00:30:00.000Z")).toBe("2026-12-09T09:30");
  });
  it("실제 시간은 초 단위 버림 후 휴식 차감", () => {
    expect(computeActualMinutes(new Date("2026-12-09T00:00:00Z"), new Date("2026-12-09T01:00:59Z"), 5)).toBe(55);
  });
  it("분 표시", () => {
    expect(formatMinutes(0)).toBe("0분");
    expect(formatMinutes(90)).toBe("1시간 30분");
    expect(formatMinutes(-30)).toBe("−30분");
    expect(formatMinutes(120, true)).toBe("+2시간");
  });
  it("addDays 는 월 경계를 넘는다", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
