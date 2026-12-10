# 인증 구현 방식 결정 (T07-C91 ~ C93, C101 ~ C102, C107 ~ C108)

상태: 설계 확정안 (2026-12-10). 버전·설정 값은 설치 후 실제 소스로 다시 확인해 `docs/AUTH_IMPLEMENTATION.md` 에 최종 기록한다.

## 1. 비교한 세 가지 방식

| 방식 | 후보 | 판단 |
|---|---|---|
| 직접 구현 | node:crypto scrypt + 직접 만든 세션 테이블 | **선택 안 함.** 해시·세션 발급·쿠키·요청 제한을 모두 직접 만들면 검증되지 않은 보안 코드가 늘고, 과제 시간(6~8h) 대부분이 인증 자체에 쓰인다. |
| 인증 라이브러리 | **Better Auth 1.7.30** | **선택.** 아래 2절 |
| 인증 서비스 | Clerk, Auth0, Supabase Auth 등 | **선택 안 함.** 사용자·세션이 외부 서비스에 있어 PDS 테이블과 같은 DB 트랜잭션·외래키로 소유권을 묶을 수 없고, 계정 삭제·데이터 이관·세션 폐기를 외부 API 와 맞춰야 한다. 외부 계정 가입·유료 요금제 문제도 있다. |
| (라이브러리 대안) | Auth.js(NextAuth) | **선택 안 함.** 이메일·비밀번호(Credentials) 방식에서 DB 세션을 공식 지원하지 않아 JWT 세션이 되고, 로그아웃 후 이전 토큰을 서버에서 무효화하는 요구(T07-C109, C114)를 별도 구현해야 한다. |

## 2. Better Auth 를 고른 이유

- **기존 스택과 호환:** 1.7.30 의 peerDependencies 가 T06 의 next 16, react 19, pg 8, drizzle-orm 0.45, vitest 5 를 모두 허용한다(`npm view better-auth peerDependencies`). T06 를 다시 만들지 않고 붙일 수 있다.
- **같은 PostgreSQL 에 저장:** 사용자·계정·세션 테이블이 PDS 와 같은 DB 에 있어, `plans.user_id → users.id` 외래키와 트랜잭션으로 소유권·계정 삭제를 묶을 수 있다.
- **DB 세션:** 세션이 `sessions` 테이블 행이므로 로그아웃·비밀번호 변경 시 행을 지우면 이전 쿠키 값이 즉시 거절된다(T07-C109, C114 를 실제 요청으로 보일 수 있음).
- **비밀번호 처리 위임:** 해시·검증·솔트 생성을 라이브러리가 한다(T07-C107).

## 3. 비밀번호 해시 (설치 전 패키지 소스로 확인)

- 알고리즘: **scrypt** — `better-auth/dist/crypto/password.mjs` 가 `@better-auth/utils/password` 를 사용, Node 런타임에서는 `node:crypto` 의 `scrypt` 를 씀.
- 파라미터(`@better-auth/utils@0.5.2` `password.node.mjs`): N=16384, r=16, p=1, 키 길이 64바이트, 입력은 NFKC 정규화.
- 솔트: 계정마다 `randomBytes(16)`(16바이트, hex 32자) — 같은 비밀번호라도 저장값이 다름(T07-C104).
- 저장 형식: `솔트hex:키hex`. 검증은 `timingSafeEqual`.
- 고른 이유(T07-C102): scrypt 는 메모리를 많이 쓰게 설계된 비밀번호 전용 해시라 GPU 대량 추측 비용이 크고, Node 에 내장되어 Vercel 서버리스에서 별도 네이티브 모듈 없이 동작한다.

## 4. 세션 설계 (T07-C108, C111, C112)

| 항목 | 값 |
|---|---|
| 식별 방식 | 서버 DB 세션. 브라우저에는 서명된 세션 토큰 쿠키(`better-auth.session_token`, 운영은 `__Secure-` 접두) 하나만 |
| 유효기간 | **24시간 고정** (`session.expiresIn = 86400`, `disableSessionRefresh: true` — 슬라이딩 연장 없음, 최대도 24시간) |
| 쿠키 | HttpOnly, 운영 HTTPS 에서 Secure, SameSite=Lax, Path=/, Domain 지정 안 함 |
| 쿠키 캐시 | 끔 (`cookieCache` 미사용) — 요청마다 DB 세션을 조회해 폐기가 즉시 반영됨 |
| URL | 세션 값은 URL·쿼리·fragment 에 넣지 않음 |
| 비밀키 | `BETTER_AUTH_SECRET` 서버 환경변수만. `NEXT_PUBLIC_` 금지, Git·`.env.example` 에 값 없음 |
| 로그아웃 | 서버 `sessions` 행 삭제 + 쿠키 삭제 |
| 비밀번호 변경 | 현재 비밀번호 확인 → 변경 → **현재 세션 포함 그 사용자의 모든 세션 삭제** → 다시 로그인. 라이브러리의 `revokeOtherSessions` 는 현재 세션을 남길 수 있어 별도로 전부 폐기하고 실제 요청으로 확인 |

## 5. 계정·로그인 정책 (T07-C94 ~ C99)

- 식별자: 이메일. 앞뒤 공백 제거 후 소문자로 정규화, DB UNIQUE 로 중복 가입 차단.
- 비밀번호: 최소 10자, 최대 128자(잘라 저장하지 않고 초과면 거부). 비밀번호 확인 입력 일치 검사.
- 표시명: 1~40자.
- 로그인 실패: 계정 없음·비밀번호 틀림 모두 같은 문구 "이메일 또는 비밀번호가 올바르지 않습니다." 와 같은 상태 코드·형식.
- 요청 제한: Better Auth rate limit 을 켜고 저장소를 DB 로 둔다(서버리스 인스턴스마다 메모리가 따로라 메모리 저장은 효과가 약함).

## 6. 인가(접근 제어) 정책 (T07-C116 ~ C126)

- 인증(누구인가)과 인가(이 자료가 그 사람 것인가)를 분리한다. 소유자는 **서버가 세션에서 꺼낸 user id 만** 쓴다. URL·쿼리·헤더·본문의 userId/ownerId 는 무시한다(본문에 오면 검증 단계에서 제거).
- 비로그인 API 요청 → **401**. 다른 사용자 자료 → **404**(존재 여부를 숨김). 403 은 쓰지 않는다.
- 모든 조회·변경 쿼리에 `user_id = 세션 사용자` 조건을 붙이고, 변경은 소유권 확인과 같은 트랜잭션에서 한다.
- 화면 보호와 API 보호를 따로 구현: 화면은 서버에서 세션을 확인해 로그인 화면으로 보내고, API 는 각 Route Handler 에서 401/404 를 낸다.
- 사용자별 응답은 `Cache-Control: private, no-store`, 사용자 데이터를 공유 캐시에 두지 않는다.

## 7. DB 설계 요약 (상세는 `docs/DATA_MIGRATION.md`)

- 인증 테이블: Better Auth 공식 스키마를 `users`, `accounts`, `sessions`, `verifications`, `rate_limits` 이름으로 생성(SQL 마이그레이션 `0002`).
- PDS 테이블 전부에 `user_id` 를 추가하고, 하위 테이블은 `(부모_id, user_id) → 부모(id, user_id)` 복합 외래키로 부모 소유자와 어긋날 수 없게 한다. 태그 이름 UNIQUE 는 사용자별로 바꾼다.
- 기존 T06 행은 이관 전까지 `user_id` 가 비어 있고, 학생 승인 후 서버 관리용 스크립트로 학생 계정에 배정한 뒤 `NOT NULL` 을 건다. 공개 API 로 "기존 데이터 가져가기"는 만들지 않는다.
- 5일 관찰: `observation_runs`, `daily_observations`, `observation_rule_changes`(모두 user_id 소유).

## 8. 배포·DB 분리

- T06 운영(pace-silk-xi, T06 Neon DB)은 건드리지 않는다.
- T07 은 **별도 Vercel 프로젝트 + 별도 Neon DB**. 같은 DB 자격증명을 공유하지 않으므로 인증 없는 T06 API 가 T07 데이터를 읽을 수 없다.
- 소스 저장소 방식은 학생이 정한다(같은 저장소의 `t07` 브랜치 또는 이력을 그대로 가진 새 저장소). 어느 쪽이든 T06 제출 commit 이 조상으로 남는다.
