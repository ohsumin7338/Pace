# T06 기준선 (과제 7이 이어 쓰는 과제 6 최종 제출본)

확인일: 2026-12-10 (Asia/Seoul)

## 공식 제출 기록 (ALEPH Studio「내 제출 현황」에서 직접 확인)

| 항목 | 값 |
|---|---|
| 과제 | T06 · Plan-Do-See 다이어리 1 · 계획·실행·회고 데이터 연계 |
| 상태 | 최종 확인 완료 (마스터 승인) |
| 제출 시각 | 2026-12-10 오후 03:03 |
| 결과물 URL | https://pace-silk-xi.vercel.app/ |
| 소스 URL | https://github.com/ohsumin7338/Pace/commit/01c124aaf863474406f18d446a0063052d49a238 |
| 제출 commit (40자리) | `01c124aaf863474406f18d446a0063052d49a238` |
| 제출 파일 | EVALUATION_MATRIX.md, pace-export-운영데이터.json, pds-schema-v2.json, README.md, WORK_LOG.md |

로컬 T06 저장소(`00_과제/06_Plan_Do_See_Diary1/pace`)의 `main` HEAD 와 원격 `origin/main` 도 같은 commit 이다.

## T07 연속성 (T07-C77, T07-C78)

- T07 작업 폴더: `00_과제/07_Plan_Do_See_Diary2/PACE-T07` — GitHub 저장소를 이력째 `git clone` 했다(소스 복사 아님).
- T07 브랜치 `t07` 은 위 T06 제출 commit 에서 만들었다.
- 조상 관계 확인: `git merge-base --is-ancestor 01c124aaf863474406f18d446a0063052d49a238 HEAD` → 종료 코드 0 (조상임). 최종 T07 commit 에서 다시 확인해 `docs/EVALUATION_MATRIX.md` 에 기록한다.
- T06 `main` 브랜치, 제출 commit, 운영 배포(pace-silk-xi)와 운영 Neon DB 는 변경하지 않는다.

## T06 기술 스택

| 구분 | 사용 기술 (package.json 기준) |
|---|---|
| 프레임워크 | Next.js 16.5.1 (App Router, Route Handlers, cacheComponents), React 19.3.1, TypeScript 5 |
| 스타일 | Tailwind CSS 4.3.3, Pretendard, Lucide, Recharts |
| DB | PostgreSQL — 운영 Neon(Vercel Marketplace 연동, Production 전용 환경변수), 로컬 embedded-postgres(127.0.0.1:54329) |
| 접근 | Drizzle ORM 0.45 + pg 8, 마이그레이션은 직접 작성한 SQL(`migrations/0001_init.sql`)을 `scripts/migrate.mjs` 가 적용(advisory lock) |
| 검증 | Zod 4 |
| 테스트 | Vitest 5(단위·통합 61개), Playwright(E2E 12개) |
| 배포 | Vercel. 운영 빌드 때 `scripts/build-migrate.mjs` 가 마이그레이션 적용 |

## T06 DB (migrations/0001_init.sql)

테이블 9개: `plans`, `plan_revisions`, `tags`, `tasks`, `task_tags`, `execution_logs`, `task_completions`, `idempotency_keys`, `reviews`.
로그인·사용자 테이블이 없고, 모든 PDS 데이터가 하나의 공용 공간에 있다. 데이터 계약은 `contracts/pds-schema-v2.json`(변경하지 않고 보존).

## T06 API (17개 Route Handler, 모두 인증 없음)

`/api/health`, `/api/export`, `/api/plans`, `/api/plans/[id]`, `/api/plans/[id]/revisions`, `/api/tasks`, `/api/tasks/[id]`, `/api/tasks/[id]/complete`, `/api/tasks/[id]/uncomplete`, `/api/logs`, `/api/logs/[id]`, `/api/logs/[id]/stop`, `/api/reviews`, `/api/reviews/[id]`, `/api/stats`, `/api/stats/evidence/[metric]`, `/api/tags`.
화면(서버 컴포넌트)은 API 를 거치지 않고 `src/server/*` 함수를 직접 호출한다. → T07 에서 API 와 화면 경로 모두 인가가 필요하다.

## T06 실제 학생 데이터 (제출 파일 `pace-export-운영데이터.json`, 2026-12-10 내보내기)

| 항목 | 건수 |
|---|---|
| plans | 5 |
| plan_revisions | 6 |
| tasks | 5 (삭제 0) |
| tags / task_tags | 2 / 4 |
| execution_logs | 8 (그중 삭제 표시 2 — 사용자가 정리한 중복) |
| task_completions | 4 |
| reviews | 0 |

이 데이터는 T07 이관의 원본 비교 기준이다. 이관은 학생 승인 후에만 한다(`docs/DATA_MIGRATION.md`).

## T06 테스트 결과 (제출 시점)

typecheck·lint 통과, Vitest 61/61, Playwright E2E 12/12, `contract:check`, `check:secrets`, `check:secrets:history` 통과 (`docs/EVALUATION_MATRIX.md` T06 판, `docs/WORK_LOG.md`).

## T06 공개 상태에 대한 주의

T06 운영 서비스는 로그인 없이 누구나 읽고 쓸 수 있고, 학생의 실제 기록이 그대로 공개되어 있다. T07 에 인증을 붙여도 T06 공개본의 데이터는 계속 공개 상태로 남는다. T06 보존 요구 때문에 T06 공개 상태는 임의로 바꾸지 않으며, 처리 여부는 학생이 결정한다.
