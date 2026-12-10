# T07 보안 확인 요청·응답 기록 (로컬 테스트 환경)

- 생성: 2026-12-10T15:11:05.521Z · 생성기: tests/integration/evidence.test.ts · DB: 로컬 pace_t07_test (테스트 후 비움)
- 계정 A·B 는 이번 실행에서 만든 일회성 테스트 계정(비밀번호는 무작위, 기록하지 않음). 쿠키 값은 앞 6자 외 가림.
- 요청은 실제 Next.js Route Handler 에 같은 형식의 Request 를 넣어 보낸 것이며 응답은 받은 그대로입니다.

계정 A 자료: 계획 1건(9bed9cfb-0d2f-4b07-bbad-14320329ec66) · 계정 B 자료: 계획 1건(7e1b8ff1-d781-462f-b5fd-e48ad605ded7), 할 일 1건(67186957-b4a8-4183-9d65-d079244e8a87)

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
Cookie: pace.session_token=r2DQs4…(가림)
```

```text
HTTP 200
{"items":[{"id":"9bed9cfb-0d2f-4b07-bbad-14320329ec66","userId":"K4sxNHu1wIdRqzUS3TukhUbKUDcd7SVE","title":"A의 계획","description":"설명","startDate":"2026-12-01","endDate":"2026-12-31","priority":"high","successCriteria":"기준","estimatedMinutes":600,"status":"active","currentRevision":1,"carriedImprovement":null,"createdAt":"2026-12-10T15:11:05.515Z","updatedAt":"2026-12-10T15:11:05.515Z","taskCount":0,"doneCount":0}]}
```

## ② 로그아웃 전 성공 → 로그아웃 → 같은 쿠키로 같은 요청 거절

#### 로그인 직후: GET /api/plans

```http
GET /api/plans
Cookie: pace.session_token=AF4hil…(가림)
```

```text
HTTP 200
{"items":[{"id":"9bed9cfb-0d2f-4b07-bbad-14320329ec66","userId":"K4sxNHu1wIdRqzUS3TukhUbKUDcd7SVE","title":"A의 계획","description":"설명","startDate":"2026-12-01","endDate":"2026-12-31","priority":"high","successCriteria":"기준","estimatedMinutes":600,"status":"active","currentRevision":1,"carriedImprovement":null,"createdAt":"2026-12-10T15:11:05.515Z","updatedAt":"2026-12-10T15:11:05.515Z","taskCount":0,"doneCount":0}]}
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
Cookie: pace.session_token=AF4hil…(가림)
```

```text
HTTP 401
{"error":{"code":"UNAUTHENTICATED","message":"로그인이 필요합니다."}}
```

## ③ 읽기 ④ 수정 ⑤ 삭제 — A 로그인 상태에서 B 의 자료 (성공 요청과 나란히)

#### 성공(본인): GET /api/plans/{A 계획}

```http
GET /api/plans/9bed9cfb-0d2f-4b07-bbad-14320329ec66
Cookie: pace.session_token=r2DQs4…(가림)
```

```text
HTTP 200
{"plan":{"id":"9bed9cfb-0d2f-4b07-bbad-14320329ec66","userId":"K4sxNHu1wIdRqzUS3TukhUbKUDcd7SVE","title":"A의 계획","description":"설명","startDate":"2026-12-01","endDate":"2026-12-31","priority":"high","successCriteria":"기준","estimatedMinutes":600,"status":"active","currentRevision":1,"carriedImprovement":null,"createdAt":"2026-12-10T15:11:05.515Z","updatedAt":"2026-12-10T15:11:05.515Z"},"revisions":[{"id":"0c1e20c5-14fe-4a5c-83db-849f38baa5de","userId":"K4sxNHu1wIdRqzUS3TukhUbKUDcd7SVE","planId":"9bed9cfb-0d2f-4b07-bbad-14320329ec66","revision":1,"title":"A의 계획","description":"설명","startDate":"20…(생략)
```

#### 거절: GET /api/plans/{B 계획}

```http
GET /api/plans/7e1b8ff1-d781-462f-b5fd-e48ad605ded7
Cookie: pace.session_token=r2DQs4…(가림)
```

```text
HTTP 404
{"error":{"code":"NOT_FOUND","message":"계획을(를) 찾을 수 없습니다."}}
```

DB 전: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  /  DB 후: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  →  변경 없음

#### 성공(본인): PATCH /api/plans/{A 계획}

```http
PATCH /api/plans/9bed9cfb-0d2f-4b07-bbad-14320329ec66
Cookie: pace.session_token=r2DQs4…(가림)

{"expectedRevision":1,"title":"A의 계획(수정)"}
```

```text
HTTP 200
{"plan":{"id":"9bed9cfb-0d2f-4b07-bbad-14320329ec66","userId":"K4sxNHu1wIdRqzUS3TukhUbKUDcd7SVE","title":"A의 계획(수정)","description":"설명","startDate":"2026-12-01","endDate":"2026-12-31","priority":"high","successCriteria":"기준","estimatedMinutes":600,"status":"active","currentRevision":2,"carriedImprovement":null,"createdAt":"2026-12-10T15:11:05.515Z","updatedAt":"2026-12-10T15:11:05.951Z"},"revision":2,"changedFields":["title"]}
```

#### 거절: PATCH /api/plans/{B 계획}

```http
PATCH /api/plans/7e1b8ff1-d781-462f-b5fd-e48ad605ded7
Cookie: pace.session_token=r2DQs4…(가림)

{"expectedRevision":1,"title":"A가 바꿈"}
```

```text
HTTP 404
{"error":{"code":"NOT_FOUND","message":"계획을(를) 찾을 수 없습니다."}}
```

DB 전: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  /  DB 후: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  →  변경 없음

#### 거절: DELETE /api/tasks/{B 할 일}

```http
DELETE /api/tasks/67186957-b4a8-4183-9d65-d079244e8a87
Cookie: pace.session_token=r2DQs4…(가림)
```

```text
HTTP 404
{"error":{"code":"NOT_FOUND","message":"할 일을(를) 찾을 수 없습니다."}}
```

DB 전: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  /  DB 후: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  →  변경 없음

## 반대 방향 (B → A)

#### 거절: B 가 GET /api/plans/{A 계획}

```http
GET /api/plans/9bed9cfb-0d2f-4b07-bbad-14320329ec66
Cookie: pace.session_token=pUNyJZ…(가림)
```

```text
HTTP 404
{"error":{"code":"NOT_FOUND","message":"계획을(를) 찾을 수 없습니다."}}
```

## 주소·헤더·본문에 다른 계정을 적은 요청

#### 쿼리·헤더에 B 를 적음: GET /api/plans?userId={B}

```http
GET /api/plans?userId=VzB5dJQpcg5rdQKS9toy2CfA0lUlCFYV
Cookie: pace.session_token=r2DQs4…(가림)
X-User-Id: VzB5dJQpcg5rdQKS9toy2CfA0lUlCFYV
```

```text
HTTP 200
{"items":[{"id":"9bed9cfb-0d2f-4b07-bbad-14320329ec66","userId":"K4sxNHu1wIdRqzUS3TukhUbKUDcd7SVE","title":"A의 계획(수정)","description":"설명","startDate":"2026-12-01","endDate":"2026-12-31","priority":"high","successCriteria":"기준","estimatedMinutes":600,"status":"active","currentRevision":2,"carriedImprovement":null,"createdAt":"2026-12-10T15:11:05.515Z","updatedAt":"2026-12-10T15:11:05.951Z","taskCount":0,"doneCount":0}]}
```

#### 본문에 B 를 적음: POST /api/plans

```http
POST /api/plans
Cookie: pace.session_token=r2DQs4…(가림)

{...계획 필드, "userId":"VzB5dJQpcg5rdQKS9toy2CfA0lUlCFYV"}
```

```text
HTTP 400
{"error":{"code":"VALIDATION_ERROR","message":"Unrecognized key: \"userId\"","details":[{"path":"","message":"Unrecognized key: \"userId\""}]}}
```

DB 전: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  /  DB 후: B plans=1, B tasks(삭제 안 됨)=1, B plan 제목='B의 계획'  →  변경 없음

## 비밀번호 저장 모습 (일회성 검증 계정, C103·C104)

같은 비밀번호로 가입한 두 일회성 계정의 accounts 행 (형식: 16바이트 솔트 hex : scrypt 64바이트 키 hex)

```text
hash-1-36b41cd2@example.test | credential | 8c527ee31ea9fd5142134b39f8067766:f54f904049a9a3c74f7eca1ee361e1f0309b3b11b5dd82d69031af2a9ec5cd53f2cc4ec02fa7b6482e1e3b1cdc8c47dca08dae48a4624f2544980e6f2e176e68
hash-2-127dc2db@example.test | credential | 8b8738bcdce281b8cf01b24b03f0582c:e2f4bfa1a09d677a87706f7849612846c2718abef7b585b3fe2070738d78b6403558667b98378e36568ccc1efc6e3498323ef6f5e1b5f5011d07cb0e4f883285
```

두 저장값이 같은가: 다름 · 저장값에 입력 비밀번호가 들어 있는가: 없음

## 로그인 요청·응답 (C105) — 요청 본문 비밀번호는 기록하지 않음

```http
POST /api/auth/sign-in/email

{"email":"hash-1-36b41cd2@example.test","password":"(가림)"}
```

```text
HTTP 200
{"redirect":false,"token":"ONRNZxXB1ZyXcsf9Ru5fNiHgRq9NS3ak","user":{"name":"테스트 hash-1","email":"hash-1-36b41cd2@example.test","emailVerified":false,"image":null,"createdAt":"2026-12-10T15:11:06.284Z","updatedAt":"2026-12-10T15:11:06.284Z","id":"2oylV55rVAdPcsYJ45ETU8KFHeGT3kU0"}}
Set-Cookie: pace.session_token=ONRNZx…(가림); Max-Age=86400; Path=/; HttpOnly; SameSite=Lax
```

응답 본문·헤더에 비밀번호 원문 포함 여부: 없음

## 비밀번호 변경 뒤 이전 세션 거절 (C114)

#### 변경 전: GET /api/plans

```http
GET /api/plans
Cookie: pace.session_token=ONRNZx…(가림)
```

```text
HTTP 200
{"items":[]}
```

#### 비밀번호 변경: POST /api/account/password

```http
POST /api/account/password
Cookie: pace.session_token=ONRNZx…(가림)

{"currentPassword":"(가림)","newPassword":"(가림)"}
```

```text
HTTP 200
{"changed":true,"revokedSessions":2,"reloginRequired":true}
```

#### 변경 뒤 같은 쿠키: GET /api/plans

```http
GET /api/plans
Cookie: pace.session_token=ONRNZx…(가림)
```

```text
HTTP 401
{"error":{"code":"UNAUTHENTICATED","message":"로그인이 필요합니다."}}
```

