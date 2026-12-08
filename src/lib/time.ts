// 시간대 규칙: DB 는 UTC(timestamptz), 날짜(date)와 화면 표시는 Asia/Seoul.
export const TIME_ZONE = "Asia/Seoul";
const KST_OFFSET_MS = 9 * 60 * 60 * 1000; // 한국은 일광절약시간이 없어 +09:00 고정

/** 주어진 시각의 한국 날짜 (YYYY-MM-DD) */
export function kstDate(at: Date = new Date()): string {
  return new Date(at.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 오늘(한국 시간) */
export function todayKst(now: Date = new Date()): string {
  return kstDate(now);
}

/** 'YYYY-MM-DDTHH:mm' (한국 시간 입력값) → Date(UTC) */
export function fromKstLocalInput(value: string): Date {
  return new Date(`${value.length === 16 ? `${value}:00` : value}+09:00`);
}

/** Date → 'YYYY-MM-DDTHH:mm' (datetime-local 입력용, 한국 시간) */
export function toKstLocalInput(at: Date | string): string {
  const d = typeof at === "string" ? new Date(at) : at;
  return new Date(d.getTime() + KST_OFFSET_MS).toISOString().slice(0, 16);
}

export function formatDateTime(at: Date | string | null | undefined): string {
  if (!at) return "—";
  const d = typeof at === "string" ? new Date(at) : at;
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatTime(at: Date | string | null | undefined): string {
  if (!at) return "—";
  const d = typeof at === "string" ? new Date(at) : at;
  return new Intl.DateTimeFormat("ko-KR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

/** 'YYYY-MM-DD' → '2026. 12. 09. (수)' */
export function formatDate(d: string | null | undefined, withWeekday = false): string {
  if (!d) return "—";
  const [y, m, day] = d.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, day));
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(withWeekday ? { weekday: "short" as const } : {}),
  }).format(utc);
}

/** 분 → '1시간 30분' */
export function formatMinutes(min: number | null | undefined, signed = false): string {
  if (min === null || min === undefined || Number.isNaN(min)) return "—";
  const sign = min < 0 ? "−" : signed && min > 0 ? "+" : "";
  const a = Math.abs(Math.trunc(min));
  const h = Math.floor(a / 60);
  const m = a % 60;
  const body = h > 0 ? (m > 0 ? `${h}시간 ${m}분` : `${h}시간`) : `${m}분`;
  return `${sign}${body}`;
}

/** 서버 규칙과 동일: floor((종료-시작)/60초) - 휴식(분) */
export function computeActualMinutes(startedAt: Date, endedAt: Date, breakMinutes = 0): number {
  return Math.floor((endedAt.getTime() - startedAt.getTime()) / 60000) - breakMinutes;
}

export function addDays(d: string, n: number): string {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
}
