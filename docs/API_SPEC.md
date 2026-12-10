# API 명세

- 기본 경로: `/api` · 요청·응답: JSON (UTF-8) · 인증: 없음(과제 6 공개 실습)
- 날짜: `YYYY-MM-DD` (한국 날짜) · 시각: ISO 8601, 요청은 **시간대 오프셋 필수**(`…Z` 또는 `…+09:00`), 응답은 UTC `Z`
- 시간 단위: 정수 분
- 쓰기 요청 본문 최대 32 KiB(초과 413), `Content-Type: application/json` 필수(아니면 415)
- 쓰기 요청 수 제한: 인스턴스당 IP 별 분당 120회(초과 429) — 서버리스 인스턴스별 완화책
- 모든 응답 `Cache-Control: no-store`

## 오류 형식

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "종료일은 시작일 이후여야 합니다.", "details": [{ "path": "endDate", "message": "…" }] } }
```

| HTTP | code | 의미 |
|---|---|---|
| 400 | VALIDATION_ERROR, INVALID_JSON, INVALID_REFERENCE, CONSTRAINT_VIOLATION, NO_CHANGES | 입력 오류 |
| 404 | NOT_FOUND | 없는 ID |
| 409 | STALE_REVISION, STALE_VERSION, STALE_CYCLE, REVIEW_ALREADY_LINKED, TIMER_RUNNING, DUPLICATE_LOG, ALREADY_STOPPED, USE_UNCOMPLETE, LINKED_TO_COMPLETION, DUPLICATE, TASK_DELETED, RETRY | 상태 충돌 |
| 413 / 415 | PAYLOAD_TOO_LARGE / UNSUPPORTED_MEDIA_TYPE | |
| 422 | IDEMPOTENCY_KEY_REUSED | 같은 키, 다른 본문 |
| 429 | RATE_LIMITED | |
| 503 | DB_UNAVAILABLE | DB 연결 실패 (가짜 데이터 반환 안 함) |
| 500 | INTERNAL | SQL·스택·접속 문자열은 응답에 포함하지 않음 |

## 상태

| Method | Path | 설명 |
|---|---|---|
| GET | `/api/health` | DB 연결 확인 → `{ ok, db: "connected", latencyMs }` |

## 계획

| Method | Path | 요청 | 응답 |
|---|---|---|---|
| GET | `/api/plans` | — | `{ items: Plan & { taskCount, doneCount }[] }` |
| POST | `/api/plans` | `{ title, description?, startDate, endDate, priority, successCriteria, estimatedMinutes, fromReviewId? }` | 201 `Plan` (revision 1 동시 저장. fromReviewId 가 있으면 회고 `next_plan_id` 연결, 이미 연결되었으면 409) |
| GET | `/api/plans/{id}` | — | `{ plan, revisions: Revision[], sourceReview }` |
| PATCH | `/api/plans/{id}` | `{ expectedRevision, …바꿀 필드, status?, changeNote? }` | `{ plan, revision, changedFields }` · revision 불일치 409 STALE_REVISION · 변경 없음 400 NO_CHANGES |
| GET | `/api/plans/{id}/revisions` | — | `{ items: Revision[] }` (revision 오름차순, 1 = 최초) |

`Plan = { id, title, description, startDate, endDate, priority: "high"|"medium"|"low", successCriteria, estimatedMinutes, status: "active"|"completed"|"archived", currentRevision, carriedImprovement, createdAt, updatedAt }`

## 할 일

| Method | Path | 요청 | 응답 |
|---|---|---|---|
| GET | `/api/tasks` | 쿼리: `q, planId, status, priority, tag, dueFrom, dueTo, overdue=true\|false, sort=dueDate\|priority\|createdAt\|estimatedMinutes\|title, order=asc\|desc` | `{ query, today, items: Task[] }` (최대 1000건, 삭제 제외) |
| POST | `/api/tasks` | `{ planId, title, description?, dueDate?\|null, priority, estimatedMinutes, status?: "todo"\|"in_progress", tags?: string[] }` | 201 `Task` · 없는 계획 404 |
| GET | `/api/tasks/{id}` | — | `{ task, completions, logs }` |
| PATCH | `/api/tasks/{id}` | `{ expectedVersion, …바꿀 필드 }` (완료 상태는 변경 불가) | `Task` · version 불일치 409 |
| DELETE | `/api/tasks/{id}?expectedVersion=n` | — | `{ id, deletedAt }` (soft delete) |
| POST | `/api/tasks/{id}/complete` | 헤더 `Idempotency-Key`, 본문 `{ expectedCycle, executionLog?: { startedAt, endedAt, breakMinutes?, blockerReason?, memo? } }` | 201 `completed` / 200 `already_completed` / 409 STALE_CYCLE / 422 |
| POST | `/api/tasks/{id}/uncomplete` | 헤더 `Idempotency-Key`, 본문 `{ expectedCycle }` | 200 `uncompleted` 또는 `already_uncompleted` / 409 |

`Task = { id, planId, planTitle, title, description, dueDate, priority, estimatedMinutes, status: "todo"|"in_progress"|"done", completionCycle, version, completedAt, createdAt, updatedAt, deletedAt, tags, actualMinutes, logCount, blockerCount, isDelayed }`

완료 응답: `{ outcome, replayed, task: { id, status, completionCycle, version, completedAt }, completion: { id, cycle, completedAt, revokedAt, executionLogId }, executionLog? }` · 재생 응답은 헤더 `Idempotent-Replayed: true`.

`expectedCycle` 규칙: 완료 요청은 **클릭 시점의** `completionCycle`(미완료 상태 값), 완료 취소는 현재 `completionCycle`.

## 실행 기록

| Method | Path | 요청 | 응답 |
|---|---|---|---|
| GET | `/api/logs?taskId=&planId=&running=true` | — | `{ items: Log[] }` (시작 시각 내림차순) |
| POST | `/api/logs` | `{ taskId, startedAt, endedAt?\|null, breakMinutes?, blockerReason?, memo? }` — endedAt 없으면 타이머 시작 | 201 `Log` · 종료 ≤ 시작 400 · 진행 중 타이머 중복 409 |
| PATCH | `/api/logs/{id}` | `{ startedAt?, endedAt?, breakMinutes?, blockerReason?, memo? }` | `Log` (서버 재검증·재계산) |
| POST | `/api/logs/{id}/stop` | `{ endedAt?, breakMinutes?, blockerReason?, memo? }` (endedAt 생략 = 서버 현재 시각) | `Log` |
| DELETE | `/api/logs/{id}` | — | soft delete된 `Log` · 활성 완료와 연결된 기록은 409 |

`Log = { id, taskId, startedAt, endedAt, breakMinutes, actualMinutes (DB 계산, 진행 중이면 null), blockerReason, memo, createdAt, updatedAt, deletedAt }`

## 집계·근거

| Method | Path | 쿼리 | 응답 |
|---|---|---|---|
| GET | `/api/stats` | `planId?, from?, to?` (마감일 기간) | `{ schemaVersion, computedAt, scope{planId, planTitle, from, to, today, conditions[]}, metrics{plannedCount, completedCount, delayedCount, blockedCount, completionRate, estimatedMinutes, actualMinutes, diffMinutes}, perPlan[], perTask[], trend[{date, minutes}], blockers[], taskIds[] }` |
| GET | `/api/stats/evidence/{metric}` | metric ∈ `planned, completed, delayed, blocked, estimated, actual, diff` + 위 쿼리 | `{ metric, label, rule, unit, scope, metricValue, evidenceTotal, matches, tasks[], logs[] }` |

## 회고

| Method | Path | 요청 | 응답 |
|---|---|---|---|
| GET | `/api/reviews?planId=` | — | `{ items: Review[] }` |
| POST | `/api/reviews` | `{ planId, periodStart?, periodEnd?, wentWell, difficulties, improvement }` | 201 `Review` (저장 시점 집계 `snapshot` 포함) |
| GET | `/api/reviews/{id}` | — | `Review` (`nextPlanId`, `nextPlanTitle` 포함) |
| PATCH | `/api/reviews/{id}` | `{ wentWell?, difficulties?, improvement? }` | `Review` (스냅샷·다음 계획 연결은 변경 불가) |

**개선점을 다음 계획에 반영** = `POST /api/plans` 에 `fromReviewId` 를 넣는 것. 한 트랜잭션에서 새 계획 + revision 1 + `reviews.next_plan_id` 를 저장하고, 새 계획의 `carriedImprovement` 에 개선점 원문을 보존합니다.

## 기타

| Method | Path | 응답 |
|---|---|---|
| GET | `/api/tags` | `{ items: { name, count }[] }` (삭제되지 않은 할 일에서 쓰이는 태그) |
| GET | `/api/export` | `pace-export-YYYY-MM-DD.json` 첨부 파일 — 형식은 `contracts/pds-schema-v2.json` `exportRules` |

대량 삭제 API, 계획·회고 삭제 API 는 제공하지 않습니다.
