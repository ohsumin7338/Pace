# 평가 기준 대응표

> CARD 1~5 공식 가이드 원본이 첨부되지 않아 **작업 지시문에 인용된 ID 만** 적었습니다(근거: [REQUIREMENTS.md](REQUIREMENTS.md) §2). 공식 문구와 대조 후 수정해야 합니다.
>
> 결과 표기
> - PASS: 자동 테스트로 확인(로컬 테스트 DB, 테스트 데이터)
> - NOT_RUN: 아직 확인할 수 없음(배포·실제 데이터·사용자 작성 필요)
> - FAIL: 실패
>
> 증거 이미지 `docs/evidence/test-env/` 는 **테스트 데이터 화면**입니다.

| ID | 기능 | 주요 파일 | 테스트 | 결과 | 증거 |
|---|---|---|---|---|---|
| C01 | 로그인 없는 공개 접근 | 인증 코드 없음 | 쿠키 없는 HTTP 요청으로 결과물·소스 URL 확인 (2026-12-09) | PASS — 결과물 200, GitHub 소스 200. 시크릿 창 육안 확인은 제출 전 권장 | https://pace-silk-xi.vercel.app , https://github.com/ohsumin7338/Pace |
| C04~C07 | 계획 기간·우선순위·성공 기준·예상 시간 저장 | `src/server/plans.ts`, `migrations/0001_init.sql` | `plans.test.ts` C04~C07, E2E C04~C08 | PASS | `02-plan-original-vs-current.png` |
| C08 | 수정 2회 후 최초 계획 보존 | `plan_revisions` + 트리거, `src/app/plans/[id]/page.tsx` | `plans.test.ts` C08 ×2, E2E | PASS | `02-plan-original-vs-current.png` |
| C09~C17 | 할 일 생성·수정·완료·취소·삭제·마감일·우선순위·태그·예상 시간 | `src/server/tasks.ts`, `src/app/tasks/**` | `tasks.test.ts`, E2E C09~C20 | PASS | `03-tasks-sorted.png`, `04-tasks-kanban.png` |
| C18 | 검색 | `listTasks` (SQL ILIKE, 이스케이프) | `tasks.test.ts` C18 | PASS | `03-tasks-sorted.png` |
| C19 | 필터 | `listTasks` | `tasks.test.ts` C19 | PASS | `03-tasks-sorted.png` |
| C20 | 표시 기준 정렬·동점 안정 | `listTasks` (보조 정렬 created_at, id), 정렬 상태 표시 | `tasks.test.ts` C20, E2E 새로고침 비교 | PASS | `03-tasks-sorted.png` |
| C21 | 중복 완료 → 기록 1건 | `src/server/completion.ts`, 부분 UNIQUE, `idempotency_keys` | `completion.test.ts` 동시 ×10 (같은 키/다른 키), E2E 연속 클릭 | PASS | `05-duplicate-complete-one-record.png` |
| C22 | 완료 수 정확히 +1 | 같음 + `stats.ts` | `stats.test.ts` "완료 수는 정확히 1 증가", E2E | PASS | `05-duplicate-complete-one-record.png` |
| C23~C26 | 시작·종료·실제 시간·막힘 사유 저장 | `src/server/logs.ts`, 생성 컬럼 `actual_minutes` | `logs.test.ts` C23~C26, E2E | PASS | `06-execution-log.png` |
| C27 | 원래 계획 값 유지 | 실행 기록은 다른 테이블만 변경 | `logs.test.ts` C27, E2E | PASS | `06-execution-log.png` |
| C28~C32 | 집계 규칙 (계획·완료·지연·막힘·시간, 데이터 없음 0) | `src/lib/aggregate.ts`, `src/server/stats.ts` | `aggregate.test.ts`, `stats.test.ts` | PASS | `07-see-dashboard.png` |
| C83 | 집계 값 클릭 → 정확한 근거 | `/see/evidence/[metric]`, `getEvidence` | `stats.test.ts` C83 (모든 지표), E2E | PASS | `08-evidence-actual.png`, `09-evidence-blocked.png` |
| C33 | 개선점 → 다음 계획 DB 연결 | `reviews.next_plan_id`, `createPlan(fromReviewId)` | `stats.test.ts` 회고 연결, E2E C33 | PASS | `10-review-next-plan.png` |
| C34 | 서버 DB 저장 | PostgreSQL(로컬) / Neon(운영) + Route Handlers | 전체 통합 테스트, 운영 `/api/health` | PASS — 로컬 테스트 DB, 운영 Neon 연결(`db: connected`). 운영 실제 기록 저장은 사용자 입력 후 확인 | — |
| C35 | 새로고침·새 브라우저 동일 | 서버 렌더링, UTC 저장 + KST 표시 | E2E C35 (새 브라우저 컨텍스트) | PASS (로컬) — 배포본 NOT_RUN | — |
| C36 | 전체 데이터 JSON 1개 + 원본 비교 | `src/server/export.ts`, `/api/export` | `export.test.ts` C36, E2E C36 | PASS | `export-sample.json` (테스트 데이터) |
| C57 | 스크립트 문자열을 텍스트로 표시 | React 텍스트 렌더링, `react/no-danger` 오류 규칙 | `export.test.ts` C57, E2E C57 | PASS | `11-xss-rendered-as-text.png` |
| C58 | 비밀값 원문 없음 | `.gitignore`, 서버 전용 환경변수(Sensitive), `scripts/check-secrets.mjs` | `npm run check:secrets`, `node scripts/check-secrets.mjs --history`, 운영 페이지 10개 + 브라우저 파일 19개 패턴 검사, GitHub 새 클론의 `git log -p` 검사 | PASS — 운영(Neon) 비밀값은 코드·이력·배포 파일 어디에도 없음. 초기 커밋에 있던 로컬 전용 DB 비밀번호는 교체로 무효화하고 이력에서 삭제(2026-12-09 강제 푸시, 새 클론 0건). **남은 점:** GitHub 는 고아가 된 옛 커밋을 커밋 주소로 한동안 보여 줌 → 완전 삭제는 GitHub 지원 요청 또는 저장소 재생성 필요 | — |
| C59 | 짧은 확인 방법 4줄 | README | — | 작성 (배포 URL 반영) — 제출 문구는 사용자 확인 필요 | `README.md` |
| C60 | AI와 내 판단 3줄 | README | — | 초안 작성 — 사용자 요청으로 AI 가 대화·운영 데이터의 실제 사실만 근거로 정리. **제출 전 본인 확인 필요** | `README.md` |
| C78 | 실제 계획 1개 이상 | `/guide` | 운영 `/api/plans` 조회 (2026-12-10 3차) | PASS — 실제 계획 5개 | — |
| C79 | 실제 할 일 5개 이상 | `/guide` | 운영 `/api/tasks` 조회 (2026-12-10 3차) | PASS — 실제 할 일 5개 | — |
| C80 | 실행 기록 3개 이상 | `/guide` | 운영 `/api/logs` 조회 (2026-12-10 3차) | PASS(주의) — 기록 7개, 같은 할 일·같은 시각 중복으로 보이는 2건을 빼도 5개. 같은 시각 재저장은 서버가 `DUPLICATE_LOG` 로 거부(배포 후 적용). 기존 중복 정리는 사용자 판단 | — |
| C81 | 실제 데이터 기반 비영 집계 | `/see` | 운영 `/api/stats` 조회 (2026-12-10 3차), 할 일별 실제 시간 합 = 전체 실제 시간(400분) 대조 | 부분 — 집계는 0이 아님(할 일 5·완료 1·완료율 20%·예상 180분·실제 400분)이나 중복 2건(110분)이 실제 시간에 포함됨. 중복 정리 후 290분이 되어야 함 | — |
| C82 | 첫 화면 공식 공개 안내 | `src/components/PublicNotice.tsx` | E2E C82 (문구 정확히 일치) | PASS | `01-dashboard-empty.png` |

## 운영 배포 확인 (2026-12-09)

| 항목 | 결과 |
|---|---|
| 배포 | Vercel Production `pace-silk-xi.vercel.app`, 빌드 로그 `[build-migrate] applied 0001_init.sql` |
| `/api/health` | `{"ok":true,"db":"connected"}` |
| 첫 화면 공식 문구 | 정확히 일치, 수정·삭제 안내 표시, 콘솔 오류 없음 |
| 보안 헤더 | X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, HSTS |
| 운영 데이터 | 비어 있음 (테스트 데이터 없음) |
| 비밀값 | 운영 페이지·브라우저 파일에서 `postgres://`, `npg_`, `neondb_owner`, `DATABASE_URL` 등 0건 |
| 오류 응답 | 잘못된 ID·JSON 에 내부 정보 없는 오류 코드 |

## 최근 실행 결과

2026-12-09, Windows 11, 로컬 PostgreSQL 19 (테스트 DB)

| 명령 | 결과 |
|---|---|
| `npm run typecheck` | 오류 0 |
| `npm run lint` | 오류 0, 경고 0 |
| `npx vitest run` | 11 파일, 61/61 통과 (중복 실행 기록 거부 테스트 추가) |
| `npx playwright test` | 12/12 통과 (시스템 Chrome) — 비밀번호를 .env 로 옮긴 뒤 재실행에서도 12/12 |
| `npm run contract:check` | contract matches database |
| `npm run build` | 성공 |
| `npm run check:secrets` | 소스 130 + 빌드 브라우저 파일 124, 비밀값 없음 (Git 저장소 없음 → Git 대상 목록 대신 폴더 탐색) |

참고: E2E 서버 로그의 hydration 경고는 Playwright 스크린샷이 커서를 숨기려고 넣는 `caret-color` 스타일 때문이며 앱 코드 문제가 아닙니다.
