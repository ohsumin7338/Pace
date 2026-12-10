# 보안 테스트 결과 (T07)

실제로 실행해서 확인한 것만 PASS 로 적습니다. 운영 확인은 2026-12-11 에 실행했습니다(아래 "운영 확인").

## 로컬 실행 결과 (2026-12-11, 브랜치 `t07`)

| 검사 | 명령 | 결과 |
|---|---|---|
| 타입 | `npm run typecheck` | PASS (오류 0) |
| 린트 | `npm run lint` | PASS (오류·경고 0) |
| 단위 + 통합 | `npm run test` | PASS — 15개 파일, 98개 테스트 |
| E2E | `npm run test:e2e` | PASS — 18개 (T06 화면 흐름 12 + T07 인증·인가·LAB·계정 삭제 6) |
| 운영 빌드 | `npm run build` | PASS |
| 비밀값 (현재 파일 + 빌드된 브라우저 파일) | `npm run check:secrets` | PASS — no secrets found |
| 비밀값 (Git 이력 전체) | `npm run check:secrets:history` | PASS — no secrets found |
| 스키마 계약 v3 | `npm run contract:check` | PASS — contract matches database |
| T06 commit 조상 | `git merge-base --is-ancestor 01c124a… HEAD` | PASS |

### 보안 통합 테스트 (`tests/integration/security.test.ts`, 23개 PASS)

- 가입: 이메일 정규화·중복 거절 / 비밀번호 길이 9✗ 10✓ 128✓ 129✗, 127자로 로그인 실패(자르지 않음) / 해시 형식·원문 없음·계정별 다른 값
- 로그인 실패 동일 응답 / 쿠키 속성·24시간 / 같은 IP 로그인 실패 5회까지 401, 이어지는 요청 429
- 로그아웃 후 재사용 401 / 위조 쿠키 3종 401 / 만료 세션 401 / private, no-store
- 비로그인 보호 API 34개 401 + DB 지문 불변, health 만 200
- A → B 17종 요청 404 + DB 지문 불변 / B → A 9종 404 + 불변 / 목록·태그·통계·내보내기 격리 / 본문 userId·ownerId 400, 쿼리 userId 무시 / 복합 외래키 23503
- 비밀번호 변경: 틀림 400 불변, 성공 시 세션 0·옛 비밀번호 실패·새 비밀번호 성공·상대 세션 유지 / 다른 세션 종료 / 계정 정보에 토큰·해시 없음
- 계정 삭제: 잘못된 비밀번호·문구·본문 userId 400 불변 / 본인 전체 삭제(완료 이력·관찰 포함)·B 불변·쿠키 삭제·재로그인 실패 / 설정 없이 추가 전용 이력 삭제 거부

### 요청·응답 원문 기록

[evidence/t07-test-env/security-http-evidence.md](evidence/t07-test-env/security-http-evidence.md) — `tests/integration/evidence.test.ts` 가 실제 요청을 보내 받은 상태·본문·DB 전후 건수를 그대로 적은 파일(쿠키는 앞 6자 외 가림, 해시는 검증 후 삭제한 일회성 계정 것).

### 화면 증거 (테스트 데이터)

`docs/evidence/t07-test-env/` — `20-login-first-screen.png`(비로그인 첫 화면), `21-b-cannot-see-a-plan.png`(B 로 A 계획 주소), `22-lab-day1-planned.png`(LAB 테스트), `23-account-delete-warning.png`(삭제 경고 문구) 외 T06 흐름 화면.

## 운영 확인 (2026-12-11, https://pace-t07.vercel.app)

`node scripts/prod-check.mjs https://pace-t07.vercel.app` — 운영 주소에 실제 HTTP 요청을 보내고 받은 응답을 그대로 [evidence/t07-prod/security-http-evidence.md](evidence/t07-prod/security-http-evidence.md) 에 기록. 검증용 일회성 계정 A·B(`@example.test`, 비밀번호 무작위·미기록)는 확인 후 계정 삭제 API 로 삭제.

| 확인 | 상태 |
|---|---|
| 첫 화면 = 로그인 (`/` → 307 `/login`, 비로그인 `/plans` → 307 `/login`) | PASS |
| health 200, DB connected / 비로그인 API 401 + `Cache-Control: private, no-store`, `Vary: Cookie` | PASS |
| 운영 세션 쿠키 `__Secure-pace.session_token`, HttpOnly·Secure·SameSite=Lax·Max-Age=86400 | PASS |
| ① 비로그인 401 ↔ 로그인 200 | PASS |
| ② 로그아웃 전 200 → 로그아웃 200 → 같은 쿠키 401 | PASS |
| ③ 본인 읽기 200 ↔ B 계획 읽기 404 | PASS |
| ④ 본인 수정 200 ↔ B 계획 수정 404 | PASS |
| ⑤ B 할 일 삭제 404 | PASS |
| B 계정으로 본 B 자료 전후 같음 (계획 1건·제목 'B의 계획'·할 일 1건) | PASS |
| 반대 방향 B → A 404 / 쿼리·헤더 userId 무시 / 본문 userId 400 / A 목록에 B 자료 없음 | PASS |
| 가입·로그인 응답에 비밀번호 원문 없음 | PASS |
| 없는 계정·틀린 비밀번호 같은 상태(401)·같은 본문 | PASS |
| 검증 계정 A·B 삭제 200 → 이전 쿠키 401 → 재로그인 401 | PASS |

- 스크립트는 두 번 실행했습니다. 첫 실행에서 B 계획 제목을 읽는 경로가 잘못되어(`plan.title`) 제목이 `undefined` 로 기록되었고, 수정 후 다시 실행한 결과가 위 표와 증거 파일입니다. 두 실행의 검증 계정 4개는 모두 삭제 응답 200·재로그인 401 을 확인했습니다.
- 운영 DB 에 직접 접속하지 않으므로 "DB 전후" 는 B 계정으로 API 를 통해 본 B 자료입니다. 저장 해시 모습(C103)은 운영 DB 를 직접 열지 않고 로컬 일회성 계정 증거로 둡니다.
- 운영 서버 로그의 비밀번호 원문 여부(C106)는 아직 Vercel 로그 화면에서 확인하지 않았습니다(대기).

## 알려진 한계

[AUTH_IMPLEMENTATION.md ⑥](AUTH_IMPLEMENTATION.md#-아직-못-막은-것-t07-c130) 참고. 특히 화면 주소로 남의 자료를 열면 본문은 "찾을 수 없음" 이지만 HTTP 상태는 200(스트리밍) 입니다 — E2E 에서 확인한 사실이며 API 는 404 입니다.
