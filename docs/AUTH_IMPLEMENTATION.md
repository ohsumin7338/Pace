# 인증 구현 설명서 — PACE Private Workspace (T07)

> 공식 제출물 3번 "인증 구현 설명서" 의 원본입니다. 여섯 항목을 ①~⑥ 으로 나눴습니다(T07-C127).
> 비밀번호·세션 토큰·비밀키 원문은 이 문서에 없습니다. 쿠키 값은 앞 6자 외에는 가렸습니다(T07-C115·C131).
> **현재 상태:** ④ 는 운영 주소 https://pace-t07.vercel.app 에서 2026-12-11 에 확인한 결과입니다(검증용 일회성 계정 A·B, 확인 후 삭제). 로컬 테스트 환경 결과도 함께 남깁니다.

---

## ① 무엇으로 붙였나 (T07-C91·C92·C101·C107·C108)

| 항목 | 내용 |
|---|---|
| 방식 | **인증 라이브러리** — Better Auth `1.7.30` (`package.json` 에 정확한 버전 고정) |
| 로그인 수단 | 이메일 + 비밀번호 (외부 로그인·이메일 인증 없음) |
| 비밀번호 해시 | **scrypt** — Better Auth 기본 구현(`@better-auth/utils` 의 Node `crypto.scrypt`). N=16384, r=16, p=1, 키 64바이트, 계정마다 16바이트 무작위 솔트. 저장 형식 `솔트hex:키hex`. 직접 만든 해시·난수 코드 없음 |
| 사용자 식별 | **DB 서버 세션** — 로그인하면 `sessions` 테이블에 행이 생기고 브라우저에는 서명된 세션 토큰 쿠키만 감 |
| 쿠키 | `pace.session_token` (운영 HTTPS 는 `__Secure-pace.session_token`), HttpOnly, Secure(운영), SameSite=Lax, Path=/ |
| 만료 | **로그인 후 24시간 고정**(86400초). 사용 중 자동 연장 없음, 쿠키 캐시 없음 → 요청마다 DB 의 세션 행과 만료 시각을 확인 |
| 비밀키 | `BETTER_AUTH_SECRET` — 서버 환경변수(Vercel)에만. `NEXT_PUBLIC_` 아님, Git·브라우저 코드에 없음 |
| DB | PostgreSQL (운영: T06 과 분리된 새 Neon DB). 테이블 `users`, `sessions`, `accounts`, `verifications`, `rate_limits` 추가 |

## ② 왜 그걸 골랐나 (T07-C93·C102)

- **직접 구현을 고르지 않은 이유:** 비밀번호 해시, 솔트·난수, 세션 토큰 서명, 쿠키 속성을 직접 만들면 실수 하나가 곧 보안 사고입니다. 과제 지시도 "직접 암호학적 해시나 난수 생성 방식을 발명하지 말 것" 이었습니다.
- **인증 서비스(Clerk·Supabase Auth 등)를 고르지 않은 이유:** 사용자·세션이 외부 서비스에 저장되어 "세션 행이 지워지면 즉시 거절" 을 우리 DB 에서 직접 보여 주기 어렵고, 외부 계정·요금제·추가 도메인이 생깁니다. T06 의 PostgreSQL 에 사용자와 소유권을 같이 두는 편이 인가(남의 자료 404)를 DB 외래키까지 일관되게 만들 수 있습니다.
- **Auth.js(NextAuth) 를 고르지 않은 이유:** 이메일·비밀번호(Credentials) 로그인에서는 DB 세션을 공식적으로 지원하지 않고 JWT 세션을 권장합니다. JWT 는 로그아웃해도 만료 전까지 토큰이 유효하므로 "로그아웃 뒤 같은 값 재요청 거절(C109·C114)" 을 따로 막아야 합니다.
- **Better Auth 를 고른 이유:** 이메일·비밀번호 + DB 세션을 기본으로 지원하고, 우리 PostgreSQL 풀을 그대로 쓰며, 세션 만료·쿠키 속성·요청 횟수 제한을 설정으로 정할 수 있습니다.
- **scrypt 를 고른 이유(한 문장):** 메모리를 많이 쓰게 설계된 표준 해시라 GPU 대량 추측에 강하고, Node 표준 라이브러리에 있어 추가 네이티브 모듈 없이 Vercel 에서 동작하며, Better Auth 의 기본값이라 검증된 코드 경로를 그대로 씁니다.

자세한 비교: [AUTH_DECISION.md](AUTH_DECISION.md)

## ③ 어디를 어떻게 고쳤나 (T07-C128·C100·C126)

### 네 흐름의 소스 경로

| 흐름 | 화면 | 서버 |
|---|---|---|
| 가입 | `src/app/(auth)/signup/page.tsx` → `src/app/(auth)/AuthForms.tsx` `SignupForm` (POST `/api/auth/sign-up/email`) | `src/app/api/auth/[...all]/route.ts` (이메일 공백 제거·소문자) → Better Auth (`src/server/auth.ts` 설정: 비밀번호 10~128자, scrypt) |
| 로그인 | `src/app/(auth)/login/page.tsx` → `AuthForms.tsx` `LoginForm` (POST `/api/auth/sign-in/email`, 실패 문구 하나 `LOGIN_FAILED`) | 같은 라우트 → Better Auth 가 `sessions` 행 생성 + HttpOnly 쿠키 |
| 로그아웃 | `src/components/shell/LogoutButton.tsx` (POST `/api/auth/sign-out` 후 `/login` 으로 전체 이동) | Better Auth 가 `sessions` 행 삭제 + 쿠키 삭제 |
| 자료 조회 | 예: `src/app/(app)/plans/[id]/page.tsx` → `requirePageUser()` | API 예: `src/app/api/plans/[id]/route.ts` → `authed()` → `getPlan(user.id, id)` |

### 거절을 만드는 소스 위치 (T07-C126)

| 거절 | 위치 |
|---|---|
| 비로그인 API → 401 | `src/server/http.ts:81` `authed()` 가 `requireApiUser(req)` 호출 → `src/server/session.ts:29` `throw unauthenticated()` |
| 세션 확인(서명·DB 행·만료) | `src/server/session.ts:14` `readSession()` — Better Auth `getSession` (쿠키 캐시 끔) + 만료 재확인 |
| 비로그인 화면 → /login | `src/server/session.ts:36` `redirect("/login")` (서버 판정), 앞단 `src/proxy.ts:14` (쿠키 자체가 없을 때 빠른 이동) |
| 남의 계획 읽기 → 404 | `src/server/plans.ts:65-66` `where(id = ? and user_id = 세션 사용자)` → 없으면 `notFound` |
| 남의 계획 수정 → 404 | `src/server/plans.ts:144-145` 같은 조건으로 행 잠금 → 없으면 `notFound` (쓰기 전에 끝남) |
| 남의 할 일 삭제 → 404 | `src/server/tasks.ts:249-251` |
| 남의 계획 밑에 할 일·회고 만들기 → 404 | `src/server/tasks.ts` `assertPlan(tx, userId, planId)`, `src/server/reviews.ts` `createReview` |
| 본문에 `userId` 를 넣은 요청 → 400 | `src/lib/validation.ts` 의 모든 본문 스키마 `.strict()` |
| DB 최종 방어 | `migrations/0002_auth_ownership.sql` — 하위 행 `(부모 id, user_id)` 복합 외래키: 부모와 소유자가 다르면 INSERT 자체가 실패 |

### T06 에서 바뀐 것 (T07-C100)

- T06 최종 제출 commit `01c124aaf863474406f18d446a0063052d49a238` 위에 `t07` 브랜치로 이어서 작업(조상 관계 확인: `git merge-base --is-ancestor`).
- DB: `migrations/0002_auth_ownership.sql` — 인증 테이블, 모든 PDS 테이블에 `user_id`, 복합 외래키, 사용자별 태그 이름, 5일 관찰 테이블 3개.
- 서버: `src/server/*.ts` 모든 함수가 첫 인자로 `userId` 를 받고 모든 쿼리에 소유자 조건.
- API 17개 전부 `handler` → `authed` (공개는 `/api/health`, `/api/auth/*` 뿐). 계정·LAB API 추가.
- 화면: 로그인·가입, 계정 설정, 5일 관찰 LAB, 공개 안내 문구를 실제 보안 상태로 교체.
- T06 본인 기록 이관: `scripts/import-t06.mjs` — **학생 승인 후 실행 예정** ([DATA_MIGRATION.md](DATA_MIGRATION.md)).

## ④ 안 열리는 것을 확인한 기록 (T07-C129·C109·C110·C117~C124)

운영 원문: [evidence/t07-prod/security-http-evidence.md](evidence/t07-prod/security-http-evidence.md) (`scripts/prod-check.mjs` 가 운영 주소에 실제 요청을 보내 받은 응답을 그대로 기록). 아래는 그 요약이며 성공과 거절을 나란히 둡니다. 쿠키는 운영에서 `__Secure-pace.session_token` 이고 앞 6자 외 가렸습니다.

| # | 확인 | 성공 요청 → 응답 | 거절 요청 → 응답 | 전후 (B 계정으로 본 B 자료) |
|---|---|---|---|---|
| 1 | 비로그인 직접 요청 | `GET /api/plans` + A 쿠키 → **200** | `GET /api/plans` 쿠키 없음 → **401** `UNAUTHENTICATED` | — |
| 2 | 로그아웃 뒤 같은 값 | `GET /api/plans` + 로그인 쿠키 → **200** | `POST /api/auth/sign-out` → 200, 같은 쿠키로 같은 `GET /api/plans` → **401** | — |
| 3 | 다른 계정 자료 읽기 | `GET /api/plans/{A 계획}` (A) → **200** | `GET /api/plans/{B 계획}` (A) → **404** | 계획 1건·제목 'B의 계획'·할 일 1건 그대로 |
| 4 | 다른 계정 자료 수정 | `PATCH /api/plans/{A 계획}` (A) → **200** | `PATCH /api/plans/{B 계획}` (A) → **404** | 그대로 |
| 5 | 다른 계정 자료 삭제 | (본인 삭제: 검증 계정 삭제 `POST /api/account/delete` → 200) | `DELETE /api/tasks/{B 할 일}` (A) → **404** | 그대로 |

로컬 테스트 환경 원문(DB 행 수 직접 비교 포함): [evidence/t07-test-env/security-http-evidence.md](evidence/t07-test-env/security-http-evidence.md). 아래는 로컬 결과 요약입니다.

| # | 확인 | 성공 요청 → 응답 | 거절 요청 → 응답 | DB 전후 |
|---|---|---|---|---|
| 1 | 비로그인 직접 요청 | `GET /api/plans` + A 쿠키 → **200** (A 계획 1건) | `GET /api/plans` 쿠키 없음 → **401** `UNAUTHENTICATED` | — |
| 2 | 로그아웃 뒤 같은 값 | `GET /api/plans` + 로그인 쿠키(가림) → **200** | `POST /api/auth/sign-out` → 200, 같은 쿠키로 같은 `GET /api/plans` → **401** | 세션 행 1개 감소 |
| 3 | 다른 계정 자료 읽기 | `GET /api/plans/{A 계획}` (A) → **200** | `GET /api/plans/{B 계획}` (A) → **404** `NOT_FOUND` | B 계획 1·할 일 1·제목 그대로 |
| 4 | 다른 계정 자료 수정 | `PATCH /api/plans/{A 계획}` (A) → **200** revision 2 | `PATCH /api/plans/{B 계획}` (A) → **404** | B 제목 그대로 |
| 5 | 다른 계정 자료 삭제 | (본인 삭제는 `tests/integration/tasks.test.ts`) | `DELETE /api/tasks/{B 할 일}` (A) → **404** | B 할 일 1 그대로 |

추가로 확인한 것 (같은 증거 파일·`tests/integration/security.test.ts`):
- 반대 방향 B → A 읽기·수정·삭제 모두 404, DB 지문(테이블별 행 수 + 내용 해시) 변화 없음 (C120·C122).
- 쿼리 `?userId=B`, 헤더 `X-User-Id: B` 를 넣어도 A 의 자료만 반환, 본문 `"userId":"B"` 는 400 (C123).
- 목록·태그·통계·내보내기 응답에 B 자료·B 의 ID 가 하나도 없음 (C125).
- 비로그인으로 보호 API 34개 요청 → 모두 401, DB 변화 없음 (C124).
- 비밀번호 변경 후 이전 쿠키 → 401, 다른 기기 세션도 401 (C114).
- 위조·변조 쿠키 → 401, 만료 시각이 지난 세션 → 401 (C111).

## ⑤ AI와 나

> 이 항목은 **학생이 직접 작성**합니다. 아래 사실 기록은 참고용이며 학생의 판단을 대신 쓰지 않았습니다.

- AI(Claude Code)가 한 일(사실): 인증 방식 비교표 작성, Better Auth 설정·마이그레이션·서버 소유권 검사·화면 구현, 보안·관찰·이관 테스트 작성과 실행, 요청·응답 증거 자동 기록, 문서 초안.
- 학생이 결정한 일(대화 기록 기준): T07 을 기존 Pace 저장소의 `t07` 브랜치로 진행. (그 밖의 판단은 학생이 작성)
- 학생 작성란: _(작성 필요)_

## ⑥ 아직 못 막은 것 (T07-C130)

| 못 막은 것 | 왜 위험한가 |
|---|---|
| 이메일 소유 확인 없음 | 남의 이메일 주소로 가입할 수 있습니다. 그 주소의 진짜 주인은 나중에 같은 이메일로 가입할 수 없습니다. |
| 가입 화면이 "이미 가입된 이메일" 을 알려 줌 | 로그인 실패 문구는 하나로 통일했지만, 가입 시도로 어떤 이메일이 가입되어 있는지 알아낼 수 있습니다(계정 존재 노출). |
| 비밀번호 재설정·2단계 인증 없음 | 비밀번호를 잊으면 복구할 방법이 없고, 비밀번호가 새면 바로 계정이 넘어갑니다. |
| 요청 횟수 제한이 IP 기준 | 여러 IP 를 쓰는 공격자는 로그인 5회/분 제한을 나눠서 피할 수 있습니다. 계정 잠금은 없습니다. |
| 앱 쓰기 요청 제한(120회/분)은 서버 인스턴스 메모리 기준 | 서버리스 인스턴스가 여러 개면 합산되지 않습니다. |
| 화면 주소로 남의 자료를 열면 HTTP 상태가 200 | 화면은 스트리밍으로 그려져 상태 코드가 먼저 200 으로 나갑니다. 본문은 "찾을 수 없음" 이고 자료는 보이지 않으며, API 는 404 입니다. |
| 세션 24시간 중 탈취되면 그동안 유효 | HttpOnly 로 스크립트 접근은 막았지만, 기기 자체가 털리면 로그아웃·비밀번호 변경 전까지 쓸 수 있습니다. |
