# 배포 가이드 (Neon + Vercel)

> 이 문서의 단계는 **아직 실행하지 않았습니다.** 계정 로그인·공개 저장소 푸시·공개 배포는 사용자 승인이 필요합니다.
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

## 2. Neon (운영 DB)

1. Neon 에서 새 프로젝트를 만들고 리전은 가까운 곳(예: AWS ap-northeast)을 고릅니다.
2. 운영용 데이터베이스 `pace_prod` 를 사용합니다. 개발·테스트는 로컬 DB(`pace_dev`, `pace_test`, `pace_e2e`)이므로 운영 DB 와 분리됩니다.
3. **소유자(owner) 연결 문자열**로 마이그레이션만 실행합니다(로컬 터미널, 일회성 환경변수):

```powershell
$env:DATABASE_URL = "<Neon owner 연결 문자열, sslmode=require>"
node scripts/migrate.mjs
npm run contract:check
Remove-Item Env:DATABASE_URL
```

`migrate.mjs` 는 원격 DB 에서 `--reset` 을 거부합니다. 운영 DB 에는 테스트 데이터나 초기화를 실행하지 않습니다.

4. 앱 전용 **최소 권한 역할**을 만듭니다(SQL 은 [DATABASE_DESIGN.md](DATABASE_DESIGN.md) "최소 권한" 절). 앱 역할은 SELECT/INSERT/UPDATE 만 갖고 DELETE·DDL 권한은 없습니다.
5. 앱 역할의 **pooled** 연결 문자열을 준비합니다.

## 3. Vercel

1. Vercel 에서 GitHub 저장소 `pace` 를 Import 합니다(Framework: Next.js, 기본 빌드 명령).
2. Environment Variables (Production):

| 이름 | 값 | 비고 |
|---|---|---|
| `DATABASE_URL` | 앱 역할 pooled 연결 문자열 | **`NEXT_PUBLIC_` 접두사 금지** |
| `PG_POOL_MAX` | `3` (선택) | 서버리스 인스턴스당 연결 수 |
| `PACE_WRITE_LIMIT_PER_MIN` | `120` (선택) | 인스턴스별 쓰기 요청 제한 |

3. Preview 환경에는 운영 DB 를 연결하지 않습니다(필요하면 Neon branch 를 별도로 사용).
4. Deploy.

## 4. 배포 후 확인

1. `https://<배포 주소>/api/health` → `{"ok":true,"db":"connected",…}`
2. **새 시크릿 창**에서 결과물 URL 과 GitHub 소스 URL 이 로그인 없이 열리는지 확인(C01).
3. 첫 화면에 공식 공개 안내 문구가 보이는지 확인(C82).
4. 개발자 도구 → Sources/Network 에서 `DATABASE_URL`, `postgres://`, 비밀번호가 보이지 않는지 확인(C58).
5. `/guide` 절차대로 **본인의 실제 기록**을 입력합니다(C78~C81). 테스트 데이터는 입력하지 않습니다.
6. 다른 브라우저에서 같은 계획·할 일의 ID·날짜·값·단위가 같은지 확인(C35).
7. `/data` 에서 내보내기 → 화면 값과 비교(C36).

## 5. 과제 7 대비

로그인·접근 제어는 이번 과제에 넣지 않았습니다. 추가 시 방향은 [ARCHITECTURE.md](ARCHITECTURE.md) "과제 7 확장" 절을 따릅니다(`owner_id` 컬럼 추가 마이그레이션, 서버 함수에 소유자 조건 추가, 공개 안내 문구 교체).

## 6. 롤백

- 앱: Vercel 에서 이전 배포로 Promote.
- DB: 마이그레이션은 추가만 하는 방식으로 작성합니다. 운영 데이터 삭제·초기화는 하지 않습니다. 필요하면 Neon 의 시점 복구(branch from timestamp)를 사용합니다.
