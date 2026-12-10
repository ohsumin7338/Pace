# PACE Private Workspace — Plan · Do · See (T07)

**오늘의 실행이 내일의 계획이 됩니다.** 로그인한 본인만 자신의 계획·할 일·실행 기록·회고·관찰 기록을 보고 고칠 수 있는 Plan-Do-See 다이어리입니다.

T06(로그인 없는 공개 실습판, 최종 제출 commit `01c124a`) 위에 회원 인증·인가·세션 관리와 5일 관찰 LAB 을 더했습니다. T06 README 는 [docs/t06/README.md](docs/t06/README.md).

> **현재 상태 (2026-12-11):** 운영 배포 완료 — **https://pace-t07.vercel.app** (새 Vercel 프로젝트 + 새 Neon DB). T06 본인 기록 이관, 운영 보안 확인, 실제 5일 관찰은 아직 하지 않았습니다(학생 승인 후 진행).

## 무엇이 달라졌나

| 영역 | 내용 |
|---|---|
| 인증 | Better Auth 1.7.30, 이메일·비밀번호, scrypt 해시, DB 서버 세션(24시간 고정 만료), HttpOnly 쿠키 |
| 인가 | 모든 PDS 행에 `user_id`, 모든 API 세션 확인 — 비로그인 401, 남의 자료 404, 복합 외래키로 DB 수준 방어 |
| 화면 | 첫 화면 로그인, 가입, 계정 설정(세션 목록·다른 세션 종료·비밀번호 변경·내보내기·계정 삭제) |
| 5일 관찰 LAB | 질문·지표·단위 고정, 하루 한 차수(서버 날짜), 규칙 1회 변경, 3일차부터 가용 시간 80% 제한, 전후 요약 |
| 내보내기 | 본인 데이터만, 비밀번호·해시·세션 제외 |
| 이관 | `scripts/import-t06.mjs` (미리보기·적용·되돌리기) |

## 문서

| 문서 | 내용 |
|---|---|
| [AUTH_IMPLEMENTATION](docs/AUTH_IMPLEMENTATION.md) | 인증 구현 설명서 ①~⑥ (제출용) |
| [AUTH_DECISION](docs/AUTH_DECISION.md) | 인증 방식 비교·결정 |
| [ACCESS_CONTROL_MATRIX](docs/ACCESS_CONTROL_MATRIX.md) | API·화면·DB 접근 제어 표 |
| [SECURITY_TEST_PLAN](docs/SECURITY_TEST_PLAN.md) · [RESULTS](docs/SECURITY_TEST_RESULTS.md) | 보안 테스트 계획·결과 |
| [DATA_MIGRATION](docs/DATA_MIGRATION.md) | T06 → T07 이관 |
| [OBSERVATION_PROTOCOL](docs/OBSERVATION_PROTOCOL.md) | 5일 관찰 규칙 |
| [EVALUATION_MATRIX](docs/EVALUATION_MATRIX.md) | 평가 기준 대응 |
| [DEPLOYMENT](docs/DEPLOYMENT.md) | 배포 절차 (T06 과 분리) |
| [T06_BASELINE](docs/T06_BASELINE.md) · [T07_REQUIREMENTS](docs/T07_REQUIREMENTS.md) | 기준선·공식 요구 |
| [SUBMISSION_DRAFT](docs/SUBMISSION_DRAFT.md) | 제출 초안 |
| 스키마 계약 | `contracts/pds-schema-v3.json` (T07), `contracts/pds-schema-v2.json` (T06, 변경 없음) |

## 로컬 실행 (Windows PowerShell)

```powershell
npm install
```

로컬 PostgreSQL(`127.0.0.1:54329`, DB `pace_t07_dev`·`pace_t07_test`·`pace_t07_e2e`)을 켜 둡니다. `.env.local`·`.env.test` 에 `DATABASE_URL`, `BETTER_AUTH_SECRET`(32자 이상 무작위), `BETTER_AUTH_URL` 이 필요하며 두 파일은 Git 에 올라가지 않습니다. 형식은 `.env.example` 참고.

```powershell
npm run db:local
```

```powershell
npm run db:migrate
```

```powershell
npm run dev
```

## 검증

```powershell
npm run typecheck
```

```powershell
npm run lint
```

```powershell
npm run test
```

```powershell
npm run test:e2e
```

```powershell
npm run build
```

```powershell
npm run check:secrets
```

```powershell
npm run contract:check
```

테스트 데이터는 로컬 `pace_t07_test`·`pace_t07_e2e` 에만 만듭니다. 2026-12-11 결과: 단위+통합 98개, E2E 18개 통과 ([SECURITY_TEST_RESULTS](docs/SECURITY_TEST_RESULTS.md)).

## 기술 스택

Next.js 16 (App Router, Route Handlers, proxy) · React 19 · TypeScript · Tailwind CSS 4 · PostgreSQL (운영: Neon) · Drizzle ORM · Better Auth · Zod · Vitest · Playwright
