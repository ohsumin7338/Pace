# PACE — Plan · Do · See

**오늘의 실행이 내일의 계획이 됩니다.**
Plan better. Learn from doing.

PACE(Plan · Act · Check · Evolve)는 계획을 세우고(Plan), 실제로 한 일을 기록하고(Do), 계획과 실행의 차이를 근거와 함께 돌아보는(See) 웹 서비스입니다. 회고에서 나온 개선점은 다음 계획과 DB 관계로 연결됩니다.

> 지금은 로그인이 없어 링크를 아는 사람은 누구나 볼 수 있습니다. 남이 봐도 괜찮은 내용만 넣으세요.

## 주요 기능

| 영역 | 내용 |
|---|---|
| Plan | 기간·우선순위·성공 기준·예상 시간. 수정해도 최초 계획(revision 1)이 영구 보존되고 원본 vs 현재 비교 |
| Tasks | 생성·수정·완료·완료 취소·삭제(soft), 마감일·우선순위·태그·예상 시간, 검색·필터·정렬(정렬 상태 표시, 동점 안정), 리스트·칸반 |
| 완료 중복 방지 | Idempotency-Key + DB UNIQUE + 트랜잭션·행 잠금 + 완료 주기(cycle). 동시 요청 10건에도 완료 기록 1건 |
| Do | 타이머 또는 직접 입력. 실제 소요 시간은 서버(DB)에서 계산, 종료 ≤ 시작 거부, 계획 값 불변 |
| See | 계획·기간별 집계, 예상 vs 실제 차트, 추이, 막힘 사유. 모든 집계 값을 클릭하면 그 값을 만든 기록만 보이고 합계가 일치 |
| 회고 | 저장 시점 집계 스냅샷 보존, "다음 계획에 반영" → 새 계획과 DB 연결 |
| 데이터 | 전체 데이터 JSON 한 파일 내보내기 |

## 기술 스택

Next.js 16 (App Router, Route Handlers) · TypeScript · Tailwind CSS 4 · Lucide · Recharts · PostgreSQL (운영: Neon) · Drizzle ORM · Zod · Vitest · Playwright

## 로컬 실행 (Windows PowerShell)

```powershell
npm install
```

`npm run db:local` 은 `127.0.0.1:54329` 에 로컬 PostgreSQL 과 `pace_dev`, `pace_test`, `pace_e2e` 를 만듭니다(이 터미널은 계속 켜 둡니다). 처음 실행하면 무작위 비밀번호로 `.env.local`, `.env.test` 를 만들며, 두 파일은 Git 에 올라가지 않습니다. 다른 DB 를 쓰려면 `.env.example` 을 `.env.local` 로 복사해 `DATABASE_URL` 을 채웁니다.

```powershell
npm run db:local
```

```powershell
npm run db:migrate
```

```powershell
npm run dev
```

브라우저에서 `http://localhost:3000` 을 엽니다. 처음 사용할 때는 `/guide` 의 입력 순서를 따릅니다.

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

테스트는 로컬 `pace_test`, `pace_e2e` DB 에만 데이터를 만듭니다. 결과와 평가 기준 대응은 [docs/EVALUATION_MATRIX.md](docs/EVALUATION_MATRIX.md) 를 참고하세요.

## 문서

- [요구사항](docs/REQUIREMENTS.md) · [아키텍처](docs/ARCHITECTURE.md) · [DB 설계](docs/DATABASE_DESIGN.md) · [API 명세](docs/API_SPEC.md)
- [테스트 계획](docs/TEST_PLAN.md) · [평가 기준 대응표](docs/EVALUATION_MATRIX.md) · [배포](docs/DEPLOYMENT.md) · [작업 기록](docs/WORK_LOG.md)
- 데이터 계약: [contracts/pds-schema-v2.json](contracts/pds-schema-v2.json)

## 보안·데이터 정책

- DB 접속 정보는 서버 환경변수에만 있고 브라우저로 전달되지 않습니다. `.env*` 는 Git 에서 제외됩니다.
- 모든 입력은 서버에서 Zod 로 검증하고, SQL 은 파라미터 바인딩으로 실행합니다. 입력 문자열은 HTML 로 해석하지 않고 텍스트로 표시합니다.
- 대량 삭제 API 가 없고, 할 일·실행 기록 삭제는 복구 가능한 soft delete 입니다.
- DB 연결에 실패하면 가짜 데이터 대신 오류와 다시 시도 버튼을 보여 줍니다.
- 로그인·접근 제어는 과제 7 범위입니다.

## 링크

- 서비스: https://pace-silk-xi.vercel.app
- 소스: https://github.com/ohsumin7338/Pace

## 제출용 짧은 확인 방법 4줄

1. https://pace-silk-xi.vercel.app 을 새 시크릿 창에서 열면 로그인 없이 첫 화면에 공개 안내 문구가 보입니다.
2. 계획 상세에서 "최초 계획 vs 현재 계획"으로 수정 전 원본이 보존된 것을 확인합니다.
3. See 화면의 집계 숫자를 누르면 그 값을 만든 할 일·실행 기록만 나오고 합계가 같습니다.
4. 데이터 화면에서 JSON 을 내려받아 화면의 ID·날짜·값과 비교합니다.

## AI와 내 판단 3줄

> 초안: AI(Claude)가 작업 대화와 운영 데이터에서 실제로 있었던 일만 근거로 정리했습니다. 제출 전 본인 확인·수정 필요.

1. 코드 작성·테스트·배포 설정은 AI에게 맡겼지만, GitHub 저장소 생성, Vercel·Neon 로그인과 약관 동의, 공개 범위는 내가 직접 결정하고 처리했다.
2. AI가 "로컬 DB 비밀번호는 커밋되지 않았다"고 잘못 보고한 것이 드러났을 때, 이미 무효인 값이어도 공개 저장소 이력에서 지우기로 내가 판단했다. AI의 "확인했다"는 말도 근거를 다시 봐야 한다는 것을 배웠다.
3. 실제 기록은 내 기말 준비와 과제로 입력했고, "9주차 실습 자료 바탕 공부 준비"는 예상 30분, 실제 110분으로 차이가 컸다. 다음 계획에서는 복습형 할 일의 예상 시간을 더 크게 잡겠다.
