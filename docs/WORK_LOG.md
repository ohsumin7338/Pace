# 작업 기록

AI 코딩 도구(Claude Code)로 개발한 과정입니다. 사용자 판단이 필요한 결정은 "승인 대기"로 남겼습니다.

## STEP 0 — 환경 확인

- 작업 폴더 `06_Plan_Do_See_Diary1/pace` 에서만 작업. 과제 1~5 폴더·저장소·배포본은 건드리지 않음.
- Node 20+, npm 확인. Git 저장소 없음(초기화는 승인 후).
- **CARD 1~5 공식 가이드 원본이 첨부되지 않음** → 지시문에 인용된 평가 ID 만 사용하고, 없는 ID 는 만들지 않음.

## STEP 1~2 — 요구사항·DB 설계

- `docs/REQUIREMENTS.md`, `docs/DATABASE_DESIGN.md`, `contracts/pds-schema-v2.json` 작성.
- 핵심 결정
  - 계획 이력: `plan_revisions` 에 전체 스냅샷, append-only 트리거, revision 1 영구 보존.
  - 완료 중복 방지: Idempotency-Key 테이블 + 활성 완료 부분 UNIQUE + `SELECT … FOR UPDATE` + `completion_cycle` + 지연 제약 트리거.
  - 실제 시간: DB 생성 컬럼(정수 분, 초 버림 후 휴식 차감).
  - 시간: UTC 저장, 한국 날짜(KST) 기준 집계.
  - 삭제: 할 일·실행 기록은 soft delete, FK 는 ON DELETE RESTRICT.

## 로컬 DB 구성

- 설치형 PostgreSQL 없이 `embedded-postgres` 바이너리를 사용.
- 문제: 경로에 한글이 있어 `initdb` 가 "invalid byte sequence" 로 실패.
  → 바이너리를 `%LOCALAPPDATA%\pace-pg` (ASCII 경로)로 복사해 직접 실행(`scripts/local-db.mjs`).
- DB 분리: `pace_dev`(개발), `pace_test`(통합 테스트), `pace_e2e`(E2E). 초기화는 `_test`/`_e2e` + 로컬에서만 허용.

## STEP 3~4 — 기능·UI 구현

- Route Handlers + 서버 함수(`src/server/*`), Zod 검증, Drizzle(파라미터 바인딩).
- 화면: 대시보드, 계획(원본 vs 현재), 할 일(리스트·칸반, 정렬 상태 표시), Do(타이머·직접 입력), See(차트·근거), 회고, 입력 가이드, 데이터 내보내기.
- 차트 색상은 색각 이상 검증 스크립트로 확인(예상 #4E79D6 / 실제 #0F8A6A / 초과 #C2711E).

## STEP 5 — 테스트 중 발견·수정한 버그

| 발견 경로 | 문제 | 수정 |
|---|---|---|
| 통합 테스트 | 계획 수정 시 생략한 설명이 `""` 로 덮어써짐(수정 스키마의 `.default`) | 수정 스키마에서 기본값 제거, 태그·막힘 사유도 동일 처리 |
| 통합 테스트 | 완료 일관성 지연 트리거가 `tasks` 테이블에서 `NEW.task_id` 를 참조해 커밋 실패 | 테이블별 분기로 수정 |
| E2E | 계획 목록의 할 일 수가 모두 0/0 (상관 서브쿼리의 `id` 가 한정되지 않음) | `"plans"."id"` 로 한정, 회귀 테스트 추가 |
| E2E 스크린샷 | 차트가 빈 영역으로 캡처됨(애니메이션 중 캡처) | 차트 애니메이션 끔, 숫자 셀 줄바꿈 방지 |
| 빌드 | `usePathname` 이 Suspense 밖에 있어 빌드 실패 | 내비게이션을 Suspense 로 감쌈 |
| 빌드 | Tailwind v4 에서 `@layer components` 클래스를 `@apply` 불가 | `@utility` 로 전환 |

## 환경 이슈

- C: 드라이브 여유 공간 부족(수십 MB)으로 Playwright 브라우저 다운로드·Turbopack 캐시 쓰기 실패.
  → `.next`, Playwright 임시 프로필, npm 캐시 정리. Playwright 는 시스템 Chrome 사용, 개발 서버 파일시스템 캐시 끔.

## STEP 6 — 배포 (2026-12-09, 사용자 승인)

- GitHub: 사용자가 공개 저장소 `ohsumin7338/Pace` 생성. 첫 푸시가 GitHub 이메일 비공개 보호로 거부됨 → 이 저장소만 GitHub noreply 주소로 작성자 변경 후 푸시.
- Vercel: 사용자가 로그인·가져오기, Neon 약관 동의·본인 인증. Neon `pace-prod`(Free, iad1, Better Auth 끔)를 Production 환경에만 연결.
- 운영 DB 마이그레이션은 Vercel production 빌드에서만 실행(`scripts/build-migrate.mjs`) → 접속 문자열을 사람이 다루지 않음.

| 발견 경로 | 문제 | 수정 |
|---|---|---|
| Vercel 빌드 | `build-migrate.mjs` 도 이름이 `migrate.mjs` 로 끝나, import 할 때 migrate CLI 분기가 실행되어 빌드 중단 | 파일 이름 전체 비교 |
| 빌드 로그 | 프리렌더 중단 신호를 API 핸들러가 오류로 기록 | `unstable_rethrow` 로 재전달 |
| 배포 후 `git log -p` 검사 | 로컬 전용 DB 비밀번호가 코드 4곳(E2E 설정·로컬 DB 스크립트)에 하드코딩되어 공개 저장소 이력에 포함. 첫 커밋 전 검사 명령이 잘못되어 놓침 | 로컬 DB 비밀번호 교체(옛 값 거부 확인), 코드는 Git 제외 `.env.local`·`.env.test` 에서 읽도록 변경. 운영(Neon) 비밀값은 영향 없음 |

### 이력 정리 (사용자 승인)

- `git filter-branch` 로 과거 커밋 3개의 해당 4줄만 `REDACTED_LOCAL_PW` 로 바꿈(커밋별 변경이 정확히 4줄인지 비교, 최신 트리는 동일).
- 원격이 예상한 커밋(02488e2)일 때만 덮어쓰도록 `--force-with-lease` 로 강제 푸시 → `main` = 916486c.
- 로컬 옛 객체 삭제(`reflog expire`, `gc --prune=now`), GitHub 새 클론의 전체 이력에서 0건 확인.
- 남은 점: GitHub 는 옛 커밋을 커밋 주소(예: `/commit/0c94e61`)로 한동안 계속 보여 줌. 완전 삭제는 GitHub 지원 요청 또는 저장소 삭제·재생성이 필요(사용자 결정). 비밀번호는 이미 무효.

## 실행 기록 중복 저장 방지 (2026-12-10)

- 발견: 운영 실제 기록에서 같은 할 일·같은 시작·종료 시각의 실행 기록이 7~13초 간격으로 두 번 저장된 사례 2건. 저장 후에도 입력값이 남고 버튼이 다시 활성화되어 한 번 더 누르면 그대로 저장되는 구조였음.
- 수정: `insertLog` 에서 같은 할 일(잠금 상태)에 삭제되지 않은 동일 시작·종료 시각 기록이 있으면 409 `DUPLICATE_LOG` 로 거부.
- 검증: typecheck·lint 통과, vitest 61/61(새 테스트 포함), E2E 12/12, contract:check, check:secrets 통과. 운영 반영은 푸시 후 배포 필요. 이미 저장된 중복 기록은 운영 데이터라 삭제하지 않음.

## 승인 대기

- GitHub 에 남은 옛 커밋 캐시 완전 삭제 여부(지원 요청 또는 저장소 재생성)
- 실제 기록: 완료(2026-12-10 4차 확인) — 계획 5·할 일 5·실행 기록 5, 중복 정리됨, 집계 실제 290분이 할 일별 합과 일치
- "AI와 내 판단 3줄": AI 초안을 사용자가 확인해 확정(2026-12-10)
- 공식 가이드 원본과 평가 ID 대조

---

# T07 작업 기록 (브랜치 `t07`)

## 2026-12-10 STEP 0
- T06 기준선 확인(공식 제출 commit 01c124a = 로컬·원격 main), Studio 에서 T07 공식 기준 확인 → T06_BASELINE, T07_REQUIREMENTS, AUTH_DECISION.
- 학생 결정: 새 저장소가 아니라 기존 Pace 저장소의 `t07` 브랜치.

## 2026-12-10 ~ 11 STEP 1~7 (로컬)
- `0002_auth_ownership.sql`: 인증 테이블, 모든 PDS `user_id` + 복합 외래키, 관찰 테이블 3개(누락 상태 `missed` 포함).
- Better Auth 설정(24시간 고정 세션, 쿠키 캐시 끔, DB 저장 횟수 제한), 서버 함수 전부 사용자 범위, API 17개 `authed`, 계정·LAB API.
- 화면: 로그인 첫 화면, 가입, 계정 설정, LAB, 안내 문구를 실제 보안 상태로 교체. 기존 화면은 `(app)` 그룹으로 이동.
- 로컬 DB 이름을 `pace_t07_*` 로 분리(T06 로컬 DB 보존). E2E 증거는 `docs/evidence/t07-test-env/` (T06 증거 보존).
- 발견·수정: 공백이 붙은 이메일을 Better Auth 가 400 으로 거절 → 인증 라우트에서 먼저 정규화 / 테스트에서 앱 쓰기 제한·가입 제한이 걸림 → 테스트만 쓰기 제한 완화, 가입 제한은 요청마다 다른 문서용 IP 로 유지 / 완료 E2E 가 하이드레이션 전 클릭 → 대기 추가 / 남의 자료 화면이 HTTP 200(스트리밍) → 본문·API 404 로 검증하고 ⑥ 에 한계로 기록.
- 검증: typecheck·lint·test 98·E2E 18·build·check:secrets(이력 포함)·contract:check 통과.

## 승인 대기 (T07)
- `t07` 브랜치를 공개 저장소에 푸시 (T06 프로젝트에 Preview 배포가 생김 — 운영 영향 없음)
- 새 Vercel 프로젝트 + 새 Neon DB 생성·배포, `BETTER_AUTH_SECRET` 설정
- 학생 본인 가입 후 T06 기록 이관
- 운영 보안 확인(검증 계정 A·B, 확인 후 삭제)
- 5일 관찰 시작과 Studio 과정 기록, 설명서 ⑤·AI와 내 판단 3줄·확인 방법 4줄 학생 작성, 최종 제출
