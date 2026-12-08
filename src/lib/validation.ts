// 서버 입력 검증 (Zod). 클라이언트 폼도 같은 스키마/제한값을 사용합니다.
import { z } from "zod";

export const PRIORITIES = ["high", "medium", "low"] as const;
export const PLAN_STATUSES = ["active", "completed", "archived"] as const;
export const TASK_STATUSES = ["todo", "in_progress", "done"] as const;

export const PRIORITY_LABEL: Record<(typeof PRIORITIES)[number], string> = { high: "높음", medium: "보통", low: "낮음" };
export const PLAN_STATUS_LABEL: Record<(typeof PLAN_STATUSES)[number], string> = {
  active: "진행 중",
  completed: "종료",
  archived: "보관",
};
export const TASK_STATUS_LABEL: Record<(typeof TASK_STATUSES)[number], string> = {
  todo: "예정",
  in_progress: "진행 중",
  done: "완료",
};

const isRealDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 2000 && y <= 2100;
};

export const zDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "날짜는 YYYY-MM-DD 형식이어야 합니다.")
  .refine(isRealDate, "존재하지 않는 날짜입니다.");
export const zUuid = z.uuid("올바른 ID 형식이 아닙니다.");
export const zDateTime = z.iso.datetime({ offset: true, message: "시각은 시간대가 포함된 ISO 8601 형식이어야 합니다." });

const trimmed = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, min > 0 ? `${label}을(를) 입력하세요.` : undefined)
    .max(max, `${label}은(는) ${max}자 이하여야 합니다.`);

const minutes = (max: number) =>
  z.number().int("분 단위 정수로 입력하세요.").min(0, "0 이상이어야 합니다.").max(max, `${max}분 이하여야 합니다.`);

const planFields = {
  title: trimmed(1, 120, "계획명"),
  description: trimmed(0, 2000, "설명").default(""),
  startDate: zDate,
  endDate: zDate,
  priority: z.enum(PRIORITIES),
  successCriteria: trimmed(1, 1000, "성공 기준"),
  estimatedMinutes: minutes(100000),
};

export const planCreateSchema = z
  .object({
    ...planFields,
    fromReviewId: zUuid.optional(),
  })
  .strict()
  .refine((v) => v.endDate >= v.startDate, { message: "종료일은 시작일 이후여야 합니다.", path: ["endDate"] });

export const planUpdateSchema = z
  .object({
    expectedRevision: z.number().int().min(1),
    title: planFields.title.optional(),
    description: trimmed(0, 2000, "설명").optional(),
    startDate: zDate.optional(),
    endDate: zDate.optional(),
    priority: z.enum(PRIORITIES).optional(),
    successCriteria: planFields.successCriteria.optional(),
    estimatedMinutes: planFields.estimatedMinutes.optional(),
    status: z.enum(PLAN_STATUSES).optional(),
    changeNote: trimmed(0, 500, "수정 사유").optional(),
  })
  .strict();

const tagArray = z
  .array(z.string().trim().min(1).max(30, "태그는 30자 이하여야 합니다.").regex(/^[^,]+$/, "태그에 쉼표를 넣을 수 없습니다."))
  .max(10, "태그는 10개까지 지정할 수 있습니다.");
export const tagListSchema = tagArray.default([]);

export const taskCreateSchema = z
  .object({
    planId: zUuid,
    title: trimmed(1, 200, "제목"),
    description: trimmed(0, 5000, "상세 내용").default(""),
    dueDate: zDate.nullable().default(null),
    priority: z.enum(PRIORITIES),
    estimatedMinutes: minutes(10000),
    status: z.enum(["todo", "in_progress"]).default("todo"),
    tags: tagListSchema,
  })
  .strict();

export const taskUpdateSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    planId: zUuid.optional(),
    title: trimmed(1, 200, "제목").optional(),
    description: trimmed(0, 5000, "상세 내용").optional(),
    dueDate: zDate.nullable().optional(),
    priority: z.enum(PRIORITIES).optional(),
    estimatedMinutes: minutes(10000).optional(),
    // 완료/완료 취소는 전용 API로만 처리 (여기서는 todo ↔ in_progress 만)
    status: z.enum(["todo", "in_progress"]).optional(),
    tags: tagArray.optional(),
  })
  .strict();

export const TASK_SORT_KEYS = ["dueDate", "priority", "createdAt", "estimatedMinutes", "title"] as const;
export const TASK_SORT_LABEL: Record<(typeof TASK_SORT_KEYS)[number], string> = {
  dueDate: "마감일",
  priority: "우선순위",
  createdAt: "생성일",
  estimatedMinutes: "예상 시간",
  title: "제목",
};

export const taskQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  planId: zUuid.optional(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  tag: z.string().trim().min(1).max(30).optional(),
  dueFrom: zDate.optional(),
  dueTo: zDate.optional(),
  overdue: z.enum(["true", "false"]).optional(),
  sort: z.enum(TASK_SORT_KEYS).default("dueDate"),
  order: z.enum(["asc", "desc"]).default("asc"),
  ids: z.string().max(20000).optional(), // 집계 근거 화면 전용(쉼표 구분 uuid)
});
export type TaskQuery = z.infer<typeof taskQuerySchema>;

const blockerUpdate = z
  .string()
  .trim()
  .max(500, "막힘 사유는 500자 이하여야 합니다.")
  .nullable()
  .transform((v) => (v ? v : null));

const logBase = {
  startedAt: zDateTime,
  endedAt: zDateTime.nullable().default(null),
  breakMinutes: minutes(1440).default(0),
  blockerReason: z
    .string()
    .trim()
    .max(500, "막힘 사유는 500자 이하여야 합니다.")
    .nullable()
    .default(null)
    .transform((v) => (v ? v : null)),
  memo: trimmed(0, 2000, "실행 메모").default(""),
};

function checkLogTimes(v: { startedAt?: string; endedAt?: string | null; breakMinutes?: number }, ctx: z.RefinementCtx) {
  if (!v.startedAt || !v.endedAt) return;
  const s = new Date(v.startedAt).getTime();
  const e = new Date(v.endedAt).getTime();
  if (e <= s) ctx.addIssue({ code: "custom", message: "종료 시각은 시작 시각보다 늦어야 합니다.", path: ["endedAt"] });
  else if (e - s > 24 * 3600_000)
    ctx.addIssue({ code: "custom", message: "실행 기록 1건은 24시간을 넘을 수 없습니다.", path: ["endedAt"] });
  else if ((v.breakMinutes ?? 0) > Math.floor((e - s) / 60000))
    ctx.addIssue({ code: "custom", message: "휴식 시간이 전체 시간보다 깁니다.", path: ["breakMinutes"] });
}

export const logCreateSchema = z
  .object({ taskId: zUuid, ...logBase })
  .strict()
  .superRefine(checkLogTimes);

export const logUpdateSchema = z
  .object({
    startedAt: zDateTime.optional(),
    endedAt: zDateTime.nullable().optional(),
    breakMinutes: minutes(1440).optional(),
    blockerReason: blockerUpdate.optional(),
    memo: trimmed(0, 2000, "실행 메모").optional(),
  })
  .strict();

export const logStopSchema = z
  .object({
    endedAt: zDateTime.optional(),
    breakMinutes: minutes(1440).optional(),
    blockerReason: blockerUpdate.optional(),
    memo: trimmed(0, 2000, "실행 메모").optional(),
  })
  .strict();

export const completeSchema = z
  .object({
    expectedCycle: z.number().int().min(0),
    executionLog: z
      .object(logBase)
      .strict()
      .superRefine(checkLogTimes)
      .optional(),
  })
  .strict();

export const uncompleteSchema = z.object({ expectedCycle: z.number().int().min(1) }).strict();

export const idempotencyKeySchema = z
  .string()
  .min(8, "Idempotency-Key 는 8자 이상이어야 합니다.")
  .max(100)
  .regex(/^[A-Za-z0-9._:-]+$/, "Idempotency-Key 형식이 올바르지 않습니다.");

export const statsQuerySchema = z
  .object({
    planId: zUuid.optional(),
    from: zDate.optional(),
    to: zDate.optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: "기간 시작일은 종료일 이전이어야 합니다." });
export type StatsQuery = z.infer<typeof statsQuerySchema>;

export const METRICS = ["planned", "completed", "delayed", "blocked", "estimated", "actual", "diff"] as const;
export type Metric = (typeof METRICS)[number];

export const reviewCreateSchema = z
  .object({
    planId: zUuid,
    periodStart: zDate.optional(),
    periodEnd: zDate.optional(),
    wentWell: trimmed(1, 2000, "잘된 점"),
    difficulties: trimmed(1, 2000, "어려웠던 점"),
    improvement: trimmed(1, 1000, "개선점"),
  })
  .strict()
  .refine((v) => !v.periodStart || !v.periodEnd || v.periodStart <= v.periodEnd, {
    message: "기간 시작일은 종료일 이전이어야 합니다.",
    path: ["periodEnd"],
  });

export const reviewUpdateSchema = z
  .object({
    wentWell: trimmed(1, 2000, "잘된 점").optional(),
    difficulties: trimmed(1, 2000, "어려웠던 점").optional(),
    improvement: trimmed(1, 1000, "개선점").optional(),
  })
  .strict();
