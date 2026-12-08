# 아키텍처

## 구성

```
브라우저 (React 19, Client Components: 폼·완료 버튼·타이머·차트)
   │  fetch JSON  (/api/*)                 ▲ 서버 렌더링 HTML (Server Components)
   ▼                                       │
Next.js 16 App Router (Node.js runtime)
   ├─ src/app/api/**/route.ts   ── HTTP 계층: 요청 크기·요청 수 제한, JSON 파싱, 오류 → 안전한 JSON
   ├─ src/app/**/page.tsx       ── 화면: Suspense + connection() 로 요청 시점에 서버 데이터 렌더링
   └─ src/server/*.ts           ── 데이터 접근·업무 규칙 계층 (Zod 검증, 트랜잭션, 집계)
          │  drizzle-orm (파라미터 바인딩) + node-postgres Pool
          ▼
PostgreSQL 15+  (로컬: 내장 PostgreSQL 19 / 운영: Neon 등 관리형 PostgreSQL)
   └─ 제약·트리거로 무결성 보장 (FK, CHECK, 부분 UNIQUE, append-only, DEFERRED 일관성 트리거, 생성 컬럼)
```

- 화면(Server Component)과 API 는 **같은 `src/server/*` 함수**를 호출합니다. 그래서 화면 숫자와 API 숫자가 갈라지지 않습니다.
- 쓰기(생성·수정·완료·삭제)는 모두 브라우저 → `/api/*` → `src/server/*` 경로로만 이루어집니다.
- 브라우저 저장소(localStorage/IndexedDB)는 사용하지 않습니다. 모든 데이터는 서버 DB 에만 있습니다.

## 폴더

| 경로 | 역할 |
|---|---|
| `migrations/0001_init.sql` | DB 구조의 원본 (테이블·제약·인덱스·트리거) |
| `contracts/pds-schema-v2.json` | 스키마 계약서 (tables 는 실제 DB 카탈로그에서 생성·검증) |
| `src/db/schema.ts`, `src/db/client.ts` | Drizzle 스키마(타입), 연결 풀 |
| `src/lib/validation.ts` | Zod 스키마·라벨 (서버 검증, 클라이언트 폼 공용) |
| `src/lib/time.ts` | 시간대(Asia/Seoul)·분 단위 규칙 |
| `src/lib/aggregate.ts` | 회고 집계 순수 함수 (단위 테스트 대상) |
| `src/server/plans.ts` | 계획 생성/수정(+revision) |
| `src/server/tasks.ts` | 할 일 CRUD, 서버 검색·필터·정렬, 태그 |
| `src/server/completion.ts` | 완료/완료 취소 (멱등성·잠금·주기) |
| `src/server/logs.ts` | 실행 기록, 타이머 |
| `src/server/stats.ts` | 집계·근거 |
| `src/server/reviews.ts` | 회고·스냅샷·다음 계획 |
| `src/server/export.ts` | 전체 내보내기 |
| `src/server/http.ts`, `errors.ts` | Route Handler 래퍼, 안전한 오류 응답 |
| `src/app/**` | 화면과 API 라우트 |
| `src/components/**` | UI 컴포넌트 |
| `scripts/*` | 로컬 DB, migration, 계약서 검사, 비밀값 검사 |
| `tests/unit`, `tests/integration`, `tests/e2e` | 테스트 |

## 검색·필터·정렬 처리 위치

- **모두 서버(PostgreSQL)에서 처리**합니다: `src/server/tasks.ts` `listTasks()`.
- 검색: `title ILIKE`, `description ILIKE`, 태그 이름 `ILIKE` (EXISTS 서브쿼리). `%`, `_`, `\` 는 이스케이프되어 문자 그대로 검색.
- 필터: 계획·상태·우선순위 = 동등 비교, 태그 = 대소문자 무시 일치, 마감일 = 범위, 지연 = `status <> 'done' AND due_date < 오늘(KST)`.
- 정렬: 마감일(NULL 은 항상 마지막) / 우선순위(높음=3, 보통=2, 낮음=1) / 생성 시각 / 예상 시간 / 제목(`COLLATE "C"`, 코드포인트 순).
  보조 정렬은 항상 `created_at ASC, id ASC` → 같은 값이어도 새로고침마다 같은 순서.
- 화면은 URL 쿼리(`/tasks?q=…&sort=…&order=…`)를 서버에 그대로 전달하고, 현재 기준·방향을 "정렬: 마감일 오름차순 (…)" 으로 표시합니다.

## 시간 규칙

- DB: `timestamptz`(UTC). 날짜 컬럼은 `date` 로 한국 달력 날짜.
- 화면: `Intl.DateTimeFormat(…, { timeZone: "Asia/Seoul" })`.
- 입력: `datetime-local` 값은 한국 시간으로 해석해 `+09:00` 을 붙여 ISO 로 전송(`fromKstLocalInput`). 서버는 시간대 없는 시각을 거부.
- 오늘(KST): 서버 UTC 시각 + 9시간의 날짜.
- 실제 소요 시간: DB 생성 컬럼 `floor((ended_at - started_at)/60초) - break_minutes` (분, 초 버림).

## 오류·로딩·빈 상태

- 각 화면은 `<Suspense>` 로딩 스켈레톤 → 서버 데이터. DB 오류 시 `error.tsx` 가 "서버 데이터를 불러오지 못했습니다" + **다시 시도** 버튼을 표시하며, 대체 데이터를 보여 주지 않습니다.
- API 는 DB 연결 실패 시 `503 DB_UNAVAILABLE` 을 반환(테스트: `tests/integration/db-failure.test.ts`).
- 빈 데이터는 0 과 빈 상태 안내로 표시하고 차트를 임의 값으로 채우지 않습니다.

## 과제 7(접근 제어) 확장 준비

1. **데이터 접근 경로 목록** — 모든 DB 접근은 `src/server/*.ts` 에 있습니다. 인가는 이 계층 함수의 첫 단계에 `actor` 인자를 추가해 검사하면 됩니다.
2. **인증·인가가 필요한 API**

   | API | 필요한 권한 |
   |---|---|
   | `GET /api/plans`, `GET /api/plans/{id}`, `GET /api/plans/{id}/revisions` | 소유자 읽기 |
   | `POST /api/plans`, `PATCH /api/plans/{id}` | 소유자 쓰기 (fromReviewId 의 회고도 소유자 확인) |
   | `GET/POST /api/tasks`, `GET/PATCH/DELETE /api/tasks/{id}` | 할 일의 plan 소유자 |
   | `POST /api/tasks/{id}/complete`, `/uncomplete` | 할 일의 plan 소유자 (idempotency scope 에 user 포함) |
   | `GET/POST /api/logs`, `PATCH/DELETE /api/logs/{id}`, `POST /api/logs/{id}/stop` | 기록 → 할 일 → plan 소유자 |
   | `GET /api/stats`, `GET /api/stats/evidence/{metric}` | 소유자 범위로만 집계 |
   | `GET/POST /api/reviews`, `GET/PATCH /api/reviews/{id}` | plan 소유자 |
   | `GET /api/tags` | 소유자 태그만 (태그 테이블에 owner 추가 필요) |
   | `GET /api/export` | 소유자 데이터만 |
   | `GET /api/health` | 공개 유지 가능 |
3. **데이터 모델** — `users` 테이블 추가 후 `plans.owner_id uuid NOT NULL REFERENCES users`, `tags.owner_id`. 하위 테이블은 plan 을 통해 소유가 결정되므로 컬럼 추가 없이 JOIN 으로 검사 가능.
4. **운영 데이터 migration 전략** — `0002_owners.sql`: ① users 생성 ② 현재 사용자 1명 생성 ③ `plans.owner_id` NULL 허용으로 추가 → 기존 행 백필 → NOT NULL 전환 ④ 인덱스 `(owner_id, status)` ⑤ `tags` UNIQUE 를 `(owner_id, lower(name))` 로 교체. 모두 한 트랜잭션, 적용 전 `/api/export` 로 백업.
5. **비밀값** — DB URL 은 서버 환경변수만. 인증 도입 시 세션 비밀값도 Vercel 환경변수로만 관리.
6. 이번 과제에서는 위 기능을 구현하지 않았고, 화면에도 접근 제어가 있는 것처럼 표시하지 않습니다.
