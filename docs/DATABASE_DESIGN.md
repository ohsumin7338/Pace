# 데이터베이스 설계

- DBMS: PostgreSQL 15 이상 (로컬 개발·테스트는 PostgreSQL 19 바이너리로 검증)
- 구조의 원본: `migrations/0001_init.sql` · 기계 판독 계약서: `contracts/pds-schema-v2.json`
- 계약서와 실제 DB 일치 검증: `npm run contract:check`, `tests/integration/contract.test.ts`

## ERD

```mermaid
erDiagram
  plans ||--|{ plan_revisions : "1:N (rev 1 = 최초)"
  plans ||--o{ tasks : "1:N"
  tasks ||--o{ task_tags : ""
  tags ||--o{ task_tags : "N:M"
  tasks ||--o{ execution_logs : "1:N"
  tasks ||--o{ task_completions : "1:N (활성 ≤ 1)"
  execution_logs |o--o| task_completions : "완료와 함께 제출"
  plans ||--o{ reviews : "1:N"
  reviews |o--o| plans : "next_plan_id (UNIQUE)"

  plans { uuid id PK; text title; date start_date; date end_date; text priority; text success_criteria; int estimated_minutes; text status; int current_revision; text carried_improvement; timestamptz created_at; timestamptz updated_at }
  plan_revisions { uuid id PK; uuid plan_id FK; int revision; text title; date start_date; date end_date; text priority; text success_criteria; int estimated_minutes; text status; text_arr changed_fields; text change_note; timestamptz created_at }
  tasks { uuid id PK; uuid plan_id FK; text title; text description; date due_date; text priority; int estimated_minutes; text status; int completion_cycle; int version; timestamptz completed_at; timestamptz created_at; timestamptz updated_at; timestamptz deleted_at }
  tags { uuid id PK; text name }
  task_tags { uuid task_id PK_FK; uuid tag_id PK_FK }
  execution_logs { uuid id PK; uuid task_id FK; timestamptz started_at; timestamptz ended_at; int break_minutes; int actual_minutes "GENERATED"; text blocker_reason; text memo; timestamptz deleted_at }
  task_completions { uuid id PK; uuid task_id FK; int cycle; timestamptz completed_at; timestamptz revoked_at; text idempotency_key; uuid execution_log_id FK }
  idempotency_keys { text scope PK; text key PK; text request_hash; int status_code; jsonb response }
  reviews { uuid id PK; uuid plan_id FK; date period_start; date period_end; jsonb snapshot; timestamptz snapshot_at; text went_well; text difficulties; text improvement; uuid next_plan_id FK }
```

## 테이블별 핵심 컬럼과 제약

| 테이블 | 핵심 제약 |
|---|---|
| plans | PK id; CHECK 제목 1~120자, 성공 기준 1~1000자, 예상 0~100000분, 우선순위 ∈ {high,medium,low}, 상태 ∈ {active,completed,archived}, `end_date >= start_date` |
| plan_revisions | FK plan_id RESTRICT; **UNIQUE (plan_id, revision)**; revision 1 은 changed_fields 비어 있음 CHECK; **트리거로 UPDATE/DELETE 금지(append-only)** |
| tags | UNIQUE INDEX `lower(name)` |
| tasks | FK plan_id RESTRICT; CHECK `(status='done') = (completed_at IS NOT NULL)`, done 이면 cycle ≥ 1, 예상 0~10000분; 부분 인덱스(deleted_at IS NULL) |
| task_tags | PK (task_id, tag_id); task 삭제 시 CASCADE(물리 삭제 API 는 없음), tag RESTRICT |
| execution_logs | FK task_id RESTRICT; CHECK `ended_at > started_at`, 24시간 이내, 휴식 ≤ 전체; **actual_minutes 생성 컬럼**; 부분 UNIQUE: 할 일당 진행 중 타이머 1개 |
| task_completions | **부분 UNIQUE (task_id) WHERE revoked_at IS NULL** (활성 완료 ≤ 1); **UNIQUE (task_id, cycle)**; DELETE 금지 트리거 |
| (교차) | **DEFERRABLE INITIALLY DEFERRED 제약 트리거**: 커밋 시점에 `tasks.status='done'` ⇔ cycle 이 같은 활성 완료 1건 |
| idempotency_keys | PK (scope, key) |
| reviews | FK plan_id, next_plan_id RESTRICT; **UNIQUE (next_plan_id)**; 자기 자신 금지 CHECK; 기간 CHECK; snapshot 은 JSON object |

## 삭제 정책

- 업무 데이터의 물리 삭제 API 는 없습니다. 할 일·실행 기록은 `deleted_at` soft delete, 완료 취소는 `revoked_at`.
- 외래키는 `ON DELETE RESTRICT` → 부모를 지우려 해도 DB 가 거부하므로 고아 기록이 생기지 않습니다.
- soft delete 된 행은 **서버 쿼리에서** 제외됩니다(프런트 숨김 아님). 내보내기에는 `is_deleted=true` 로 포함.

## 트랜잭션 단위

| 작업 | 트랜잭션 내부 |
|---|---|
| 계획 생성 | plans INSERT + plan_revisions(rev 1) INSERT (+ fromReview 시 reviews 잠금·next_plan_id UPDATE) |
| 계획 수정 | plans `FOR UPDATE` → revision 검증 → UPDATE + plan_revisions INSERT |
| 할 일 생성/수정 | tasks INSERT/UPDATE(`FOR UPDATE`, version 검증) + task_tags 재설정 |
| 완료 | tasks `FOR UPDATE` → idempotency 조회 → cycle 검증 → (실행 기록 INSERT) → task_completions INSERT → tasks UPDATE → idempotency_keys INSERT |
| 완료 취소 | tasks `FOR UPDATE` → idempotency 조회 → task_completions revoked_at → tasks UPDATE → idempotency_keys INSERT |
| 실행 기록 | tasks `FOR UPDATE` → execution_logs INSERT (+ todo → in_progress) |
| 회고 | plans `FOR SHARE` → 같은 트랜잭션에서 집계 → reviews INSERT(snapshot) |
| 내보내기 | REPEATABLE READ READ ONLY 단일 트랜잭션 |

트랜잭션이 가능한 드라이버: `pg`(node-postgres) Pool + `drizzle-orm/node-postgres`. 운영(Neon)에서도 TCP 연결의 pooled connection string 을 사용하므로 `BEGIN … COMMIT` 이 그대로 동작합니다. HTTP 단발 쿼리 드라이버는 사용하지 않습니다.

## 단위·반올림

- 예상 시간·실제 시간·휴식: 정수 **분**
- 실제 시간 = floor((종료 − 시작)초 / 60) − 휴식 (초 버림). DB 생성 컬럼이라 앱이 다른 값을 넣을 수 없음
- 완료율 = 완료 수 / 계획 수 × 100, 소수 첫째 자리 반올림, 분모 0 이면 0

## 회고 집계 규칙

`contracts/pds-schema-v2.json` → `aggregationRules` 참고. 요약:

- 대상: 선택 계획(또는 전체)의 **삭제되지 않은** 할 일. 기간 지정 시 마감일이 기간 안인 할 일만
- 계획 수 = 대상 수 / 완료 수 = status done / 지연 = 미완료 ∧ 마감일 < 오늘(KST) / 막힘 = 막힘 사유가 있는 삭제되지 않은 실행 기록을 가진 **서로 다른** 할 일 수
- 예상 = 대상 할 일 예상 합 / 실제 = 대상 할 일의 종료된·삭제되지 않은 실행 기록 합 / 차이 = 실제 − 예상

## DB 계정 최소 권한 (운영 권장)

```sql
-- migration 은 소유자 계정으로 실행, 앱은 DML 전용 계정으로 접속
CREATE ROLE pace_app LOGIN PASSWORD '<Neon 콘솔에서 생성>';
GRANT USAGE ON SCHEMA public TO pace_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO pace_app;
GRANT DELETE ON task_tags TO pace_app;          -- 태그 재설정에만 필요
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM pace_app;
```

앱 코드에는 DELETE 가 `task_tags` 에만 있습니다(그 외 삭제는 soft delete UPDATE).
