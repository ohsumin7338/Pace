# T07 보안 확인 요청·응답 기록 (로컬 테스트 환경)

- 생성: 2026-12-10T15:17:40.602Z · 생성기: tests/integration/evidence.test.ts · DB: 로컬 pace_t07_test (테스트 후 비움)
- 계정 A·B 는 이번 실행에서 만든 일회성 테스트 계정(비밀번호는 무작위, 기록하지 않음). 쿠키 값은 앞 6자 외 가림.
- 요청은 실제 Next.js Route Handler 에 같은 형식의 Request 를 넣어 보낸 것이며 응답은 받은 그대로입니다.

계정 A 자료: 계획 1건(e7d8acbc-de07-4eda-8da6-88c5360a569a) · 계정 B 자료: 계획 1건(63292f34-616b-49e1-9538-b0f31bad1cf0), 할 일 1건(758bca0a-7e85-4f79-a246-85ef41ca8f6f)

## ① 비로그인 요청 거절 (C124) vs 로그인 요청 성공

#### 비로그인: GET /api/plans (쿠키 없음)

```http
GET /api/plans
(쿠키 없음)
```

```text
HTTP 401
{"error":{"code":"UNAUTHENTICATED","message":"로그인이 필요합니다."}}
```

#### 로그인(A): GET /api/plans

```http
GET /api/plans
Cookie: pace.session_token=lEp6Bf…(가림)
```

```text
HTTP 200
{"items":[{"id":"e7d8acbc-de07-4eda-8da6-88c5360a569a","userId":"nxk0uFcXonFVA69ybqKwlLsGfycyvtOs","title":"A의 계획","description":"설명","startDate":"2026-12-01","endDate":"2026-12-31","priority":"high","successCriteria":"기준","estimatedMinutes":600,"status":"active","currentRevision":1,"carriedImprovement":null,"createdAt":"2026-12-10T15:17:40.598Z","updatedAt":"2026-12-10T15:17:40.598Z","taskCount":0,"doneCount":0}]}
```

## ② 로그아웃 전 성공 → 로그아웃 → 같은 쿠키로 같은 요청 거절

#### 로그인 직후: GET /api/plans

```http
GET /api/plans
Cookie: pace.session_token=Nt3tDM…(가림)
```

```text
HTTP 200
{"items":[{"id":"e7d8acbc-de07-4eda-8da6-88c5360a569a","userId":"nxk0uFcXonFVA69ybqKwlLsGfycyvtOs","title":"A의 계획","description":"설명","startDate":"2026-12-01","endDate":"2026-12-31","priority":"high","successCriteria":"기준","estimatedMinutes":600,"status":"active","currentRevision":1,"carriedImprovement":null,"createdAt":"2026-12-10T15:17:40.598Z","updatedAt":"2026-12-10T15:17:40.598Z","taskCount":0,"doneCount":0}]}
```

#### 로그아웃: POST /api/auth/sign-out

```text
HTTP 200
{"success":true}
Set-Cookie: pace.session_token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax | pace.session_data=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax | pace.dont_remember=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax
```

#### 로그아웃 뒤 같은 쿠키: GET /api/plans

```http
GET /api/plans
Cookie: pace.session_token=Nt3tDM…(가림)
```

```text
HTTP 401
{"error":{"code":"UNAUTHENTICATED","message":"로그인이 필요합니다."}}
```

## ③ 읽기 ④ 수정 ⑤ 삭제 — A 로그인 상태에서 B 의 자료 (성공 요청과 나란히)

#### 성공(본인): GET /api/plans/{A 계획}

```http
GET /api/plans/e7d8acbc-de07-4eda-8da6-88c5360a569a
Cookie: pace.session_token=lEp6Bf…(가림)
```

```text
HTTP 200
{"plan":{"id":"e7d8acbc-de07-4eda-8da6-88c5360a569a","userId":"nxk0uFcXonFVA69ybqKwlLsGfycyvtOs","title":"A의 계획","description":"설명","startDate":"2026-12-01","endDate":"2026-12-31","priority":"high","successCriteria":"기준","estimatedMinutes":600,"status":"active","currentRevision":1,"carriedImprovement":null,"createdAt":"2026-12-10T15:17:40.598Z","updatedAt":"2026-12-10T15:17:40.598Z"},"revisions":[{"id":"3889ab5d-6098-4967-9b4b-09cbdefd2631","userId":"nxk0uFcXonFVA69ybqKwlLsGfycyvtOs","planId":"e7d8acbc-de07-4eda-8da6-88c5360a569a","revision":1,"title":"A의 계획","description":"설명","startDate":"20…(생략)
```

#### 거절: GET /api/plans/{B 계획}

```http
GET /api/plans/63292f34-616b-49e1-9538-b0f31bad1cf0
Cookie: pace.session_token=lEp6Bf…(가림)
```

```text
HTTP 404
{"error":{"code":"NOT_FOUND","message":"계획을(를) 찾을 수 없습니다."}}
```

DB 전: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  /  DB 후: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  →  변경 없음

#### 성공(본인): PATCH /api/plans/{A 계획}

```http
PATCH /api/plans/e7d8acbc-de07-4eda-8da6-88c5360a569a
Cookie: pace.session_token=lEp6Bf…(가림)

{"expectedRevision":1,"title":"A의 계획(수정)"}
```

```text
HTTP 200
{"plan":{"id":"e7d8acbc-de07-4eda-8da6-88c5360a569a","userId":"nxk0uFcXonFVA69ybqKwlLsGfycyvtOs","title":"A의 계획(수정)","description":"설명","startDate":"2026-12-01","endDate":"2026-12-31","priority":"high","successCriteria":"기준","estimatedMinutes":600,"status":"active","currentRevision":2,"carriedImprovement":null,"createdAt":"2026-12-10T15:17:40.598Z","updatedAt":"2026-12-10T15:17:40.945Z"},"revision":2,"changedFields":["title"]}
```

#### 거절: PATCH /api/plans/{B 계획}

```http
PATCH /api/plans/63292f34-616b-49e1-9538-b0f31bad1cf0
Cookie: pace.session_token=lEp6Bf…(가림)

{"expectedRevision":1,"title":"A가 바꿈"}
```

```text
HTTP 404
{"error":{"code":"NOT_FOUND","message":"계획을(를) 찾을 수 없습니다."}}
```

DB 전: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  /  DB 후: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  →  변경 없음

#### 거절: DELETE /api/tasks/{B 할 일}

```http
DELETE /api/tasks/758bca0a-7e85-4f79-a246-85ef41ca8f6f
Cookie: pace.session_token=lEp6Bf…(가림)
```

```text
HTTP 404
{"error":{"code":"NOT_FOUND","message":"할 일을(를) 찾을 수 없습니다."}}
```

DB 전: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  /  DB 후: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  →  변경 없음

## 반대 방향 (B → A)

#### 거절: B 가 GET /api/plans/{A 계획}

```http
GET /api/plans/e7d8acbc-de07-4eda-8da6-88c5360a569a
Cookie: pace.session_token=c58JgS…(가림)
```

```text
HTTP 404
{"error":{"code":"NOT_FOUND","message":"계획을(를) 찾을 수 없습니다."}}
```

## 주소·헤더·본문에 다른 계정을 적은 요청

#### 쿼리·헤더에 B 를 적음: GET /api/plans?userId={B}

```http
GET /api/plans?userId=qaisduyjO6yMZGwVMcEjDR5rC6hrjNZR
Cookie: pace.session_token=lEp6Bf…(가림)
X-User-Id: qaisduyjO6yMZGwVMcEjDR5rC6hrjNZR
```

```text
HTTP 200
{"items":[{"id":"e7d8acbc-de07-4eda-8da6-88c5360a569a","userId":"nxk0uFcXonFVA69ybqKwlLsGfycyvtOs","title":"A의 계획(수정)","description":"설명","startDate":"2026-12-01","endDate":"2026-12-31","priority":"high","successCriteria":"기준","estimatedMinutes":600,"status":"active","currentRevision":2,"carriedImprovement":null,"createdAt":"2026-12-10T15:17:40.598Z","updatedAt":"2026-12-10T15:17:40.945Z","taskCount":0,"doneCount":0}]}
```

#### 본문에 B 를 적음: POST /api/plans

```http
POST /api/plans
Cookie: pace.session_token=lEp6Bf…(가림)

{...계획 필드, "userId":"qaisduyjO6yMZGwVMcEjDR5rC6hrjNZR"}
```

```text
HTTP 400
{"error":{"code":"VALIDATION_ERROR","message":"Unrecognized key: \"userId\"","details":[{"path":"","message":"Unrecognized key: \"userId\""}]}}
```

DB 전: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  /  DB 후: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  →  변경 없음

## 비밀번호 저장 모습 (일회성 검증 계정, C103·C104)

같은 비밀번호로 가입한 두 일회성 계정의 accounts 행 (형식: 16바이트 솔트 hex : scrypt 64바이트 키 hex)

```text
hash-1-69ca4bb5@example.test | credential | 1ae64bb465c0a321b360d6c9513a9ea9:68391a25587901329aa6db9ba84b65fc1c455ade775f39c294286f4981cbceafae5f00bc78046a0d6feb02e04042620ed1e7e663ce89861c9f9f3d5ceb73dfd2
hash-2-a2c2f90f@example.test | credential | d6cb3a5389124195b517ccf58d9d8c49:3db09c9f0cff3764c10a6c8b5592e05a2e39f86cd41b2d2208f4a2cc8faea1933fe10cb0028292e1984341540ec0e139f75e95d0908618cd2bb6bcd45fb80a11
```

두 저장값이 같은가: 다름 · 저장값에 입력 비밀번호가 들어 있는가: 없음

## 로그인 요청·응답 (C105) — 요청 본문 비밀번호는 기록하지 않음

```http
POST /api/auth/sign-in/email

{"email":"hash-1-69ca4bb5@example.test","password":"(가림)"}
```

```text
HTTP 200
{"redirect":false,"token":"2DpKPgjKkNGmuyPIYEglt2PxTflVyvjR","user":{"name":"테스트 hash-1","email":"hash-1-69ca4bb5@example.test","emailVerified":false,"image":null,"createdAt":"2026-12-10T15:17:41.207Z","updatedAt":"2026-12-10T15:17:41.207Z","id":"oJUCC4KkD3cOKR6Cy6Lp6P2MtCsikABM"}}
Set-Cookie: pace.session_token=2DpKPg…(가림); Max-Age=86400; Path=/; HttpOnly; SameSite=Lax
```

응답 본문·헤더에 비밀번호 원문 포함 여부: 없음

## 비밀번호 변경 뒤 이전 세션 거절 (C114)

#### 변경 전: GET /api/plans

```http
GET /api/plans
Cookie: pace.session_token=2DpKPg…(가림)
```

```text
HTTP 200
{"items":[]}
```

#### 비밀번호 변경: POST /api/account/password

```http
POST /api/account/password
Cookie: pace.session_token=2DpKPg…(가림)

{"currentPassword":"(가림)","newPassword":"(가림)"}
```

```text
HTTP 200
{"changed":true,"revokedSessions":2,"reloginRequired":true}
```

#### 변경 뒤 같은 쿠키: GET /api/plans

```http
GET /api/plans
Cookie: pace.session_token=2DpKPg…(가림)
```

```text
HTTP 401
{"error":{"code":"UNAUTHENTICATED","message":"로그인이 필요합니다."}}
```

