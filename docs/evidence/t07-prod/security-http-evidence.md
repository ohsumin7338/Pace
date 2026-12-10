# T07 운영 보안 확인 요청·응답 기록

- 대상: https://pace-t07.vercel.app (운영, 새 Neon DB) · 실행: 2026-12-10T21:57:22.974Z · 생성기: scripts/prod-check.mjs
- 계정 A·B 는 이번 실행에서 만든 검증용 일회성 계정(`@example.test`, 비밀번호 무작위·기록 안 함). 확인 후 계정 삭제 API 로 삭제.
- 쿠키·토큰 값은 앞 6자 외 가림. 응답은 받은 그대로이며 DB 전후는 B 계정으로 본 B 자료(운영 DB 직접 접속 없음).

## 0. 준비 — 검증 계정 가입과 자료 만들기

#### 가입 A: POST /api/auth/sign-up/email

```http
POST /api/auth/sign-up/email

{"email":"pace-verify-a-1c2e4718@example.test","password":"(가림)","name":"검증 A"}
```

```text
HTTP 200
{"token":"gCFcK5…(가림)","user":{"name":"검증 A","email":"pace-verify-a-1c2e4718@example.test","emailVerified":false,"image":null,"createdAt":"2026-12-10T21:57:23.296Z","updatedAt":"2026-12-10T21:57:23.296Z","id":"DSpXwoFmmCcTtYRjamotC5Jy7PuxGW8I"}}
Set-Cookie: __Secure-pace.session_token=gCFcK5…(가림); Max-Age=86400; Path=/; HttpOnly; Secure; SameSite=Lax
```

#### 가입 B: POST /api/auth/sign-up/email

```http
POST /api/auth/sign-up/email

{"email":"pace-verify-b-1c2e4718@example.test","password":"(가림)","name":"검증 B"}
```

```text
HTTP 200
{"token":"a8y6eW…(가림)","user":{"name":"검증 B","email":"pace-verify-b-1c2e4718@example.test","emailVerified":false,"image":null,"createdAt":"2026-12-10T21:57:23.719Z","updatedAt":"2026-12-10T21:57:23.719Z","id":"fawdsvbzTypMjiT2jDdxwFUxXaB1Xq4o"}}
Set-Cookie: __Secure-pace.session_token=a8y6eW…(가림); Max-Age=86400; Path=/; HttpOnly; Secure; SameSite=Lax
```

자료 생성: B 계획 HTTP 201, B 할 일 HTTP 201, A 계획 HTTP 201 · A 계획 3c0fa865-dcb8-4b24-b657-e84854c03e41 · B 계획 5403a6de-7d76-42b0-8b8d-cec5582ea2e7 · B 할 일 310e26ea-41af-4c68-b1d2-82042daac21f

## ① 비로그인 요청 거절 vs 로그인 요청 성공 (C124)

#### 비로그인: GET /api/plans (쿠키 없음)

```http
GET /api/plans
(쿠키 없음)
```

```text
HTTP 401
{"error":{"code":"UNAUTHENTICATED","message":"로그인이 필요합니다."}}
```

Cache-Control: private, no-store · Vary: Cookie

#### 로그인(A): GET /api/plans

```http
GET /api/plans
Cookie: __Secure-pace.session_token=gCFcK5…(가림)
```

```text
HTTP 200
{"items":[{"id":"3c0fa865-dcb8-4b24-b657-e84854c03e41","userId":"DSpXwoFmmCcTtYRjamotC5Jy7PuxGW8I","title":"A의 계획","description":"운영 보안 확인용","startDate":"2026-12-11","endDate":"2026-12-12","priority":"low","successCriteria":"확인","estimatedMinutes":30,"status":"active","currentRevision":1,"carriedImprovement":null,"createdAt":"2026-12-10T21:57:24.612Z","updatedAt":"2026-12-10T21:57:24.612Z","taskCount":0,"doneCount":0}]}
```

비로그인 화면 요청 GET /plans → HTTP 307, Location: /login

## ② 로그아웃 전 성공 → 로그아웃 → 같은 쿠키로 같은 요청 거절 (C109·C110)

#### 로그인(A): POST /api/auth/sign-in/email

```http
POST /api/auth/sign-in/email

{"email":"pace-verify-a-1c2e4718@example.test","password":"(가림)"}
```

```text
HTTP 200
{"redirect":false,"token":"W6oCbt…(가림)","user":{"name":"검증 A","email":"pace-verify-a-1c2e4718@example.test","emailVerified":false,"image":null,"createdAt":"2026-12-10T21:57:23.296Z","updatedAt":"2026-12-10T21:57:23.296Z","id":"DSpXwoFmmCcTtYRjamotC5Jy7PuxGW8I"}}
Set-Cookie: __Secure-pace.session_token=W6oCbt…(가림); Max-Age=86400; Path=/; HttpOnly; Secure; SameSite=Lax
```

#### 로그아웃 전: GET /api/plans

```http
GET /api/plans
Cookie: __Secure-pace.session_token=W6oCbt…(가림)
```

```text
HTTP 200
{"items":[{"id":"3c0fa865-dcb8-4b24-b657-e84854c03e41","userId":"DSpXwoFmmCcTtYRjamotC5Jy7PuxGW8I","title":"A의 계획","description":"운영 보안 확인용","startDate":"2026-12-11","endDate":"2026-12-12","priority":"low","successCriteria":"확인","estimatedMinutes":30,"status":"active","currentRevision":1,"carriedImprovement":null,"createdAt":"2026-12-10T21:57:24.612Z","updatedAt":"2026-12-10T21:57:24.612Z","taskCount":0,"doneCount":0}]}
```

#### 로그아웃: POST /api/auth/sign-out

```http
POST /api/auth/sign-out
Cookie: __Secure-pace.session_token=W6oCbt…(가림)
```

```text
HTTP 200
{"success":true}
Set-Cookie: __Secure-pace.session_token=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax | __Secure-pace.session_data=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax | __Secure-pace.dont_remember=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax
```

#### 로그아웃 뒤 같은 쿠키: GET /api/plans

```http
GET /api/plans
Cookie: __Secure-pace.session_token=W6oCbt…(가림)
```

```text
HTTP 401
{"error":{"code":"UNAUTHENTICATED","message":"로그인이 필요합니다."}}
Set-Cookie: __Secure-pace.session_token=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=lax | __Secure-pace.session_data=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=lax | __Secure-pace.dont_remember=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=lax
```

## ③ 읽기 ④ 수정 ⑤ 삭제 — A 로그인 상태에서 B 의 자료 (C117~C122)

#### 성공(본인): GET /api/plans/{A 계획}

```http
GET /api/plans/3c0fa865-dcb8-4b24-b657-e84854c03e41
Cookie: __Secure-pace.session_token=gCFcK5…(가림)
```

```text
HTTP 200
{"plan":{"id":"3c0fa865-dcb8-4b24-b657-e84854c03e41","userId":"DSpXwoFmmCcTtYRjamotC5Jy7PuxGW8I","title":"A의 계획","description":"운영 보안 확인용","startDate":"2026-12-11","endDate":"2026-12-12","priority":"low","successCriteria":"확인","estimatedMinutes":30,"status":"active","currentRevision":1,"carriedImprovement":null,"createdAt":"2026-12-10T21:57:24.612Z","updatedAt":"2026-12-10T21:57:24.612Z"},"revisions":[{"id":"3775b5aa-33e3-4c04-9961-35e1606bade1","userId":"DSpXwoFmmCcTtYRjamotC5Jy7PuxGW8I","planId":"3c0fa865-dcb8-4b24-b657-e84854c03e41","revision":1,"title":"A의 계획","description":"운영 보안 확인용","st…(생략)
```

#### 거절: GET /api/plans/{B 계획}

```http
GET /api/plans/5403a6de-7d76-42b0-8b8d-cec5582ea2e7
Cookie: __Secure-pace.session_token=gCFcK5…(가림)
```

```text
HTTP 404
{"error":{"code":"NOT_FOUND","message":"계획을(를) 찾을 수 없습니다."}}
```

#### 성공(본인): PATCH /api/plans/{A 계획}

```http
PATCH /api/plans/3c0fa865-dcb8-4b24-b657-e84854c03e41
Cookie: __Secure-pace.session_token=gCFcK5…(가림)

{"expectedRevision":1,"title":"A의 계획(수정)"}
```

```text
HTTP 200
{"plan":{"id":"3c0fa865-dcb8-4b24-b657-e84854c03e41","userId":"DSpXwoFmmCcTtYRjamotC5Jy7PuxGW8I","title":"A의 계획(수정)","description":"운영 보안 확인용","startDate":"2026-12-11","endDate":"2026-12-12","priority":"low","successCriteria":"확인","estimatedMinutes":30,"status":"active","currentRevision":2,"carriedImprovement":null,"createdAt":"2026-12-10T21:57:24.612Z","updatedAt":"2026-12-10T21:57:28.130Z"},"revision":2,"changedFields":["title"]}
```

#### 거절: PATCH /api/plans/{B 계획}

```http
PATCH /api/plans/5403a6de-7d76-42b0-8b8d-cec5582ea2e7
Cookie: __Secure-pace.session_token=gCFcK5…(가림)

{"expectedRevision":1,"title":"A가 바꿈"}
```

```text
HTTP 404
{"error":{"code":"NOT_FOUND","message":"계획을(를) 찾을 수 없습니다."}}
```

#### 거절: DELETE /api/tasks/{B 할 일}

```http
DELETE /api/tasks/310e26ea-41af-4c68-b1d2-82042daac21f
Cookie: __Secure-pace.session_token=gCFcK5…(가림)
```

```text
HTTP 404
{"error":{"code":"NOT_FOUND","message":"할 일을(를) 찾을 수 없습니다."}}
```

B 계정으로 본 B 자료 — 거절 요청 전: B 계획 1건, B 계획 제목 'B의 계획', B 할 일 1건  /  후: B 계획 1건, B 계획 제목 'B의 계획', B 할 일 1건  →  변경 없음

## 반대 방향 (B → A, C120) · 다른 계정을 적은 요청 (C123)

#### 거절: B 가 GET /api/plans/{A 계획}

```http
GET /api/plans/3c0fa865-dcb8-4b24-b657-e84854c03e41
Cookie: __Secure-pace.session_token=a8y6eW…(가림)
```

```text
HTTP 404
{"error":{"code":"NOT_FOUND","message":"계획을(를) 찾을 수 없습니다."}}
```

#### 본문에 userId 를 적음: POST /api/plans

```http
POST /api/plans
Cookie: __Secure-pace.session_token=gCFcK5…(가림)

{...계획 필드, "userId":"someone-else"}
```

```text
HTTP 400
{"error":{"code":"VALIDATION_ERROR","message":"Unrecognized key: \"userId\"","details":[{"path":"","message":"Unrecognized key: \"userId\""}]}}
```

## 로그인 실패 응답 비교 (C99)

#### 없는 계정

```http
POST /api/auth/sign-in/email

{"email":"pace-verify-none-…@example.test","password":"(가림)"}
```

```text
HTTP 401
{"message":"Invalid email or password","code":"INVALID_EMAIL_OR_PASSWORD"}
```

#### 틀린 비밀번호

```http
POST /api/auth/sign-in/email

{"email":"pace-verify-a-1c2e4718@example.test","password":"(가림)"}
```

```text
HTTP 401
{"message":"Invalid email or password","code":"INVALID_EMAIL_OR_PASSWORD"}
```

## 정리 — 검증 계정 삭제

#### 계정 삭제 A: POST /api/account/delete

```http
POST /api/account/delete
Cookie: __Secure-pace.session_token=gCFcK5…(가림)

{"password":"(가림)","confirmText":"계정 삭제"}
```

```text
HTTP 200
{"deleted":true}
Set-Cookie: __Secure-pace.session_token=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=lax | __Secure-pace.session_data=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=lax | __Secure-pace.dont_remember=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=lax
```

#### 계정 삭제 B: POST /api/account/delete

```http
POST /api/account/delete
Cookie: __Secure-pace.session_token=a8y6eW…(가림)

{"password":"(가림)","confirmText":"계정 삭제"}
```

```text
HTTP 200
{"deleted":true}
Set-Cookie: __Secure-pace.session_token=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=lax | __Secure-pace.session_data=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=lax | __Secure-pace.dont_remember=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=lax
```

삭제 뒤 A 재로그인: HTTP 401 {"message":"Invalid email or password","code":"INVALID_EMAIL_OR_PASSWORD"}

삭제 뒤 B 재로그인: HTTP 401 {"message":"Invalid email or password","code":"INVALID_EMAIL_OR_PASSWORD"}

## 판정 요약

| 확인 | 결과 | 값 |
|---|---|---|
| 가입 A 쿠키 속성 | PASS | __Secure-pace.session_token=gCFcK5…(가림); Max-Age=86400; Path=/; HttpOnly; Secure; SameSite=Lax |
| 가입 A 응답에 비밀번호 없음 | PASS |  |
| 가입 B 쿠키 속성 | PASS | __Secure-pace.session_token=a8y6eW…(가림); Max-Age=86400; Path=/; HttpOnly; Secure; SameSite=Lax |
| 가입 B 응답에 비밀번호 없음 | PASS |  |
| ① 비로그인 401 / 로그인 200 | PASS | 401 / 200 |
| ① A 목록에 B 자료 없음 (C125) | PASS |  |
| ① 비로그인 화면 /plans → /login | PASS | 307 /login |
| 로그인 응답에 비밀번호 없음 (C105) | PASS |  |
| ② 로그아웃 전 200 / 뒤 401 | PASS | 200 / 200 / 401 |
| ③ 본인 읽기 200 / B 읽기 404 | PASS | 200 / 404 |
| ④ 본인 수정 200 / B 수정 404 | PASS | 200 / 404 |
| ⑤ B 삭제 404 | PASS | 404 |
| ③④⑤ B 자료 변화 없음 (C122) | PASS | B 계획 1건, B 계획 제목 'B의 계획', B 할 일 1건 |
| 반대 방향 404 | PASS | 404 |
| 쿼리·헤더 userId 무시 | PASS | 200 |
| 본문 userId 400 | PASS | 400 |
| 없는 계정·틀린 비밀번호 같은 상태·본문 | PASS | 401 / 401 |
| 계정 삭제 A | PASS | 200 |
| 삭제 뒤 A 쿠키 401 | PASS | 401 |
| 계정 삭제 B | PASS | 200 |
| 삭제 뒤 B 쿠키 401 | PASS | 401 |
| 삭제 뒤 A 재로그인 실패 | PASS | 401 |
| 삭제 뒤 B 재로그인 실패 | PASS | 401 |
