# 배포 (T07 — 새 Vercel 프로젝트 + 새 Neon DB)

> **상태 (2026-12-11): 1~5단계 완료.** 운영 주소 https://pace-t07.vercel.app · 6~7단계(본인 가입·이관, 운영 보안 확인)는 대기.

## 배포 기록 (2026-12-11, 학생 승인)

- Vercel 새 프로젝트 `pace-t07` 생성, Production Branch = `t07`. 가져오기 화면에서 첫 배포가 `main`(01c124a)으로 시작되어 DB 없이 빌드 실패(의도대로, 아무 DB 도 건드리지 않음).
- Neon 새 DB `pace-t07-prod` (Free, iad1, Managed Better Auth 끔) → `pace-t07` **Production 에만** 연결. T06 `pace-prod` 는 연결하지 않음.
- 환경변수(Production): `BETTER_AUTH_URL`(Config), `BETTER_AUTH_SECRET`(Secret, 학생이 직접 생성·입력 — 값은 어디에도 기록하지 않음), Neon 연동 변수.
- `t07` f785fad 를 Production 으로 배포 → Ready. 빌드 로그: `[build-migrate] applied 0001_init.sql`, `applied 0002_auth_ownership.sql`, `migrations up to date`.
- 확인: `GET /api/health` 200 `{"ok":true,"db":"connected"}` / `/` → 307 `/login` / 비로그인 `GET /api/plans`·`/api/account` 401 + `Cache-Control: private, no-store`, `Vary: Cookie` / 첫 화면 로그인 폼과 비공개 안내 표시.
- T06 운영(https://pace-silk-xi.vercel.app) health 200 — 영향 없음. T06 배포 기록은 [t06/DEPLOYMENT.md](t06/DEPLOYMENT.md).

## 분리 원칙

| | T06 (변경 금지) | T07 (새로 만듦) |
|---|---|---|
| 저장소·브랜치 | `ohsumin7338/Pace` · `main` (제출 commit `01c124a`) | 같은 저장소 · **`t07`** |
| Vercel 프로젝트 | `pace` (https://pace-silk-xi.vercel.app) | 새 프로젝트 (Production Branch = `t07`) |
| DB | Neon `pace-prod` | **새 Neon DB** (Production 환경에만 연결) |

T06 의 로그인 없는 API 는 T06 DB 만 읽으므로 T07 의 인증된 자료를 읽을 수 없습니다.

### `t07` 푸시가 T06 프로젝트에 주는 영향

T06 Vercel 프로젝트는 같은 저장소를 보므로 `t07` 브랜치를 푸시하면 T06 프로젝트에 **Preview 배포**가 생깁니다.
- Production(`main`)과 운영 주소는 바뀌지 않습니다.
- `scripts/build-migrate.mjs` 는 `VERCEL_ENV=production` 일 때만 마이그레이션하므로 T06 운영 DB 는 건드리지 않습니다.
- T06 의 Neon 연동은 Production 환경에만 연결되어 있어 그 Preview 는 DB 없이 뜹니다(사용하지 않음).
- T06 프로젝트 설정은 바꾸지 않습니다.

## 절차 (승인 후)

1. Vercel → Add New Project → `ohsumin7338/Pace` Import. Settings → Git → **Production Branch = `t07`**.
2. Storage → Neon 새 DB 생성 → 이 프로젝트의 **Production** 에만 연결 (`DATABASE_URL`, `DATABASE_URL_UNPOOLED` 자동).
3. 환경변수 (Production, 서버 전용):
   - `BETTER_AUTH_SECRET` — 32자 이상 무작위 값. 학생 PC 에서 만들어 Vercel 화면에만 붙여 넣고 어디에도 저장·공유하지 않음:
     ```powershell
     node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
     ```
   - `BETTER_AUTH_URL` — 배포 후 확정되는 운영 주소(예: `https://<프로젝트>.vercel.app`).
4. 배포 → 빌드 로그에 `[build-migrate] applied 0001_init.sql`, `applied 0002_auth_ownership.sql` 확인.
5. `GET /api/health` → `{"ok":true,"db":"connected"}`. 시크릿 창에서 첫 화면이 로그인인지 확인.
6. 학생 본인 가입 → [DATA_MIGRATION.md](DATA_MIGRATION.md) 순서로 이관(별도 승인).
7. [SECURITY_TEST_PLAN.md](SECURITY_TEST_PLAN.md) "운영 확인 절차" 실행 → 결과를 SECURITY_TEST_RESULTS.md 에 기록 → 검증 계정 삭제.

## 되돌리기

- 앱: Vercel 이전 배포로 Promote.
- DB: 마이그레이션은 추가만 합니다. 운영 DB 초기화·전체 삭제는 하지 않습니다. 이관만 되돌릴 때는 `import-t06.mjs --rollback`.
