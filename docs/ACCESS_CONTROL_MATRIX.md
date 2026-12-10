# 접근 제어 표 (T07)

원칙: **소유자는 서버가 세션에서 확인한 `user.id` 하나로만 정합니다.** 주소·쿼리·헤더·본문의 사용자 값은 쓰지 않습니다.
비로그인은 401 `UNAUTHENTICATED`, 남의 자료는 존재를 드러내지 않도록 404 `NOT_FOUND` 입니다. 보호 응답은 `Cache-Control: private, no-store`, `Vary: Cookie`.

## API (보호 경로 전체 목록)

검증: `tests/integration/security.test.ts` — 비로그인 34개 요청 401, A↔B 양방향 404 + DB 지문 불변.

| 메서드 · 경로 | 비로그인 | 본인 | 남의 자료 | 소유자 조건 위치 |
|---|---|---|---|---|
| GET /api/plans | 401 | 200 본인 목록 | 목록에 없음 | `plans.ts listPlans` |
| POST /api/plans | 401 | 201 | — (본문 userId → 400) | insert `userId` = 세션 |
| GET /api/plans/{id} | 401 | 200 | 404 | `plans.ts getPlan` |
| PATCH /api/plans/{id} | 401 | 200 | 404, 변경 없음 | `plans.ts updatePlan` (FOR UPDATE + user_id) |
| GET /api/plans/{id}/revisions | 401 | 200 | 404 | `plans.ts listRevisions` |
| GET /api/tasks | 401 | 200 | 목록에 없음 | `tasks.ts listTasks` |
| POST /api/tasks | 401 | 201 | 남의 planId → 404 | `tasks.ts assertPlan` |
| GET /api/tasks/{id} | 401 | 200 | 404 | `tasks.ts getTask` |
| PATCH /api/tasks/{id} | 401 | 200 | 404 | `tasks.ts updateTask` |
| DELETE /api/tasks/{id} | 401 | 200 (soft delete) | 404 | `tasks.ts deleteTask` |
| POST /api/tasks/{id}/complete · uncomplete | 401 | 201/200 | 404 | `completion.ts lockTask` |
| GET /api/logs | 401 | 200 | 목록에 없음 | `logs.ts listLogs` |
| POST /api/logs | 401 | 201 | 남의 taskId → 404 | `logs.ts lockLiveTask` |
| PATCH · DELETE /api/logs/{id}, POST /api/logs/{id}/stop | 401 | 200 | 404 | `logs.ts lockLog` |
| GET /api/reviews | 401 | 200 | 목록에 없음 | `reviews.ts listReviews` |
| POST /api/reviews | 401 | 201 | 남의 planId → 404 | `reviews.ts createReview` |
| GET · PATCH /api/reviews/{id} | 401 | 200 | 404 | `reviews.ts getReview/updateReview` |
| GET /api/stats, /api/stats/evidence/{metric} | 401 | 200 본인 기록만 | 남의 planId → 404 | `stats.ts loadScope` |
| GET /api/tags | 401 | 200 | 목록에 없음 | `tasks.ts listTags` |
| GET /api/export | 401 | 200 본인 데이터만 | 포함 안 됨 | `export.ts exportAll(userId)` |
| GET /api/account | 401 | 200 (토큰·해시 없음) | — | `account.ts getAccount` |
| POST /api/account/password | 401 | 200, 모든 세션 삭제 | — | `account.ts changePassword` |
| DELETE /api/account/sessions | 401 | 200 (현재 세션만 남김) | — | `account.ts revokeOtherSessions` |
| POST /api/account/delete | 401 | 200, 본인 전체 삭제 | 본문 userId → 400 | `account.ts deleteAccount` |
| GET /api/lab, POST /api/lab/start · days · rule-change | 401 | 200/201 | — | `observation.ts` (모든 쿼리 user_id) |
| POST /api/lab/days/{id}/record | 401 | 200 | 404 | `observation.ts recordDay` |

공개 경로: `GET /api/health` (DB 연결만 확인, 자료 없음), `/api/auth/*` (Better Auth: 가입·로그인·로그아웃·세션 조회).

## 화면

| 경로 | 비로그인 | 로그인 |
|---|---|---|
| `/login`, `/signup` | 열림 (첫 화면) | 열림 |
| `/`, `/plans/**`, `/tasks/**`, `/do`, `/see/**`, `/reviews/**`, `/data`, `/lab`, `/account` | `/login` 으로 이동 (`proxy.ts` 1차, 각 화면 `requirePageUser()` 최종) | 본인 자료만 |
| `/guide` | `/login` 으로 이동 (`proxy.ts`) | 열림 (사용자 자료 없음) |
| 남의 자료 주소 (`/plans/{B id}` 등) | — | "찾을 수 없는 페이지입니다" (자료 미표시, ⑥ 참고: HTTP 200) |

## DB 수준 방어

| 장치 | 내용 |
|---|---|
| `user_id NOT NULL REFERENCES users ON DELETE CASCADE` | PDS 9개 + 관찰 3개 테이블 |
| 복합 외래키 | `tasks(plan_id,user_id)→plans(id,user_id)`, `execution_logs(task_id,user_id)→tasks`, `task_completions`, `task_tags`, `plan_revisions`, `reviews(plan_id/next_plan_id,user_id)`, 관찰 테이블 → 부모와 소유자가 다르면 INSERT 실패 (테스트: security.test.ts "DB 수준에서도…") |
| 추가 전용 트리거 | 계획 수정 이력·완료 이력·일별 관찰·규칙 변경은 UPDATE/DELETE 거부. 예외는 계정 삭제 트랜잭션에서 `pace.deleting_user_id` = 본인일 때 그 사용자 행 삭제뿐 |
