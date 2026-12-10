# 배포 가이드 (Neon + Vercel)

> 2026-12-09 사용자 승인 후 이 절차로 배포했습니다: GitHub `ohsumin7338/Pace`(공개), Vercel 프로젝트 `pace`, Neon `pace-prod`(Washington iad1, Free), 운영 주소 https://pace-silk-xi.vercel.app
> 기존 SKT ALEPH 과제 1~5 의 저장소·Vercel 프로젝트·DB 는 사용하지 말고, PACE 전용으로 새로 만드세요.

## 0. 사전 확인 (로컬)

```powershell
npm run typecheck
npm run lint
npm run test
npm run build
npm run check:secrets
```

## 1. GitHub 저장소

1. GitHub 에서 **새 저장소** `pace` 를 만듭니다. 공개 여부는 과제 제출 조건(소스 URL 이 시크릿 창에서 열려야 함, C01)을 확인한 뒤 결정합니다.
2. 로컬에서:

```powershell
git init
git add .
git status    # .env, .env.local, .env.test 가 목록에 없는지 확인
npm run check:secrets
git commit -m "PACE initial"
git branch -M main
git remote add origin https://github.com/<계정>/pace.git
git push -u origin main
```

## 2. Vercel 프로젝트 + Neon 운영 DB

실제로 사용한 방식은 **Vercel 의 Neon 연동(Storage → Neon)** 입니다. 연동이 `DATABASE_URL`(풀러 경유)과 `DATABASE_URL_UNPOOLED`(직접 연결)를 Vercel 환경변수로 넣어 주므로, 접속 문자열을 사람이 복사·붙여넣기 하지 않습니다.

1. Vercel 에서 GitHub 저장소 `pace` 를 Import 합니다(Framework: Next.js, 빌드 명령 기본값 `npm run build`).
2. 프로젝트 → Storage → Neon 데이터베이스 생성 후 프로젝트에 연결합니다. **Production 환경에만** 연결합니다(Preview 빌드가 운영 DB 를 쓰지 않도록).
3. 선택 환경변수

| 이름 | 값 | 비고 |
|---|---|---|
| `PG_POOL_MAX` | `3` | 서버리스 인스턴스당 연결 수 |
| `PACE_WRITE_LIMIT_PER_MIN` | `120` | 인스턴스별 쓰기 요청 제한 |

`NEXT_PUBLIC_` 접두사가 붙은 DB 변수는 만들지 않습니다.

4. Redeploy(Production).

### 마이그레이션

`npm run build` = `node scripts/build-migrate.mjs && next build`.

- `VERCEL_ENV=production` 일 때만 `migrations/*.sql` 중 아직 적용되지 않은 파일을 적용합니다. `DATABASE_URL_UNPOOLED` 를 우선 사용합니다.
- 로컬·Preview 빌드에서는 건너뜁니다.
- `pg_advisory_lock` 으로 동시 빌드에서도 한 번만 실행되고, 초기화(`--reset`)는 원격 DB 에서 항상 거부됩니다.
- 마이그레이션이 실패하면 빌드가 실패하므로, 스키마가 맞지 않는 앱이 배포되지 않습니다.

### 최소 권한 역할 (권장, 후속 작업)

Neon 연동 기본 역할은 DB 소유자입니다. 운영 안정화 후 [DATABASE_DESIGN.md](DATABASE_DESIGN.md) "DB 계정 최소 권한" 의 `pace_app` 역할을 만들고, Vercel `DATABASE_URL` 을 그 역할의 주소로 바꾸는 것을 권장합니다(마이그레이션은 `DATABASE_URL_UNPOOLED` 소유자 주소로 계속 실행).

## 3. 배포 후 확인

1. `https://pace-silk-xi.vercel.app/api/health` → `{"ok":true,"db":"connected",…}`
2. **새 시크릿 창**에서 결과물 URL 과 GitHub 소스 URL 이 로그인 없이 열리는지 확인(C01).
3. 첫 화면에 공식 공개 안내 문구가 보이는지 확인(C82).
4. 개발자 도구 → Sources/Network 에서 `DATABASE_URL`, `postgres://`, 비밀번호가 보이지 않는지 확인(C58).
5. `/guide` 절차대로 **본인의 실제 기록**을 입력합니다(C78~C81). 테스트 데이터는 입력하지 않습니다.
6. 다른 브라우저에서 같은 계획·할 일의 ID·날짜·값·단위가 같은지 확인(C35).
7. `/data` 에서 내보내기 → 화면 값과 비교(C36).

## 4. 과제 7 대비

로그인·접근 제어는 이번 과제에 넣지 않았습니다. 추가 시 방향은 [ARCHITECTURE.md](ARCHITECTURE.md) "과제 7 확장" 절을 따릅니다(`owner_id` 컬럼 추가 마이그레이션, 서버 함수에 소유자 조건 추가, 공개 안내 문구 교체).

## 5. 롤백

- 앱: Vercel 에서 이전 배포로 Promote.
- DB: 마이그레이션은 추가만 하는 방식으로 작성합니다. 운영 데이터 삭제·초기화는 하지 않습니다. 필요하면 Neon 의 시점 복구(branch from timestamp)를 사용합니다.
