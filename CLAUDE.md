@AGENTS.md

# PACE 작업 규칙

- 이 폴더(`pace`) 밖, 특히 SKT ALEPH 과제 1~5 의 폴더·저장소·배포본은 변경하지 않는다.
- 결제, 계정 로그인, 실제 개인정보 입력, 운영 DB 파괴적 변경, 공개 저장소 푸시, 공개 배포, 과제 제출은 사용자 승인 없이 하지 않는다.
- 실제 데이터처럼 보이는 날짜·실행 시간·완료 상태·막힘 사유를 만들어 저장하지 않는다. 테스트 데이터는 로컬 `pace_t07_test`, `pace_t07_e2e` 에만(T06 의 `pace_test`·`pace_e2e` 는 건드리지 않음).
- 운영 DB 에서 초기화·전체 삭제를 하지 않는다. `migrate.mjs --reset` 은 로컬 `_test`/`_e2e` 전용.
- DB 비밀값은 서버 환경변수에만. `NEXT_PUBLIC_` 금지, `.env*` 는 Git 에 넣지 않는다(`.env.example` 은 빈 값).
- `dangerouslySetInnerHTML` 금지(ESLint 오류). 대량 삭제 API 를 만들지 않는다.
- 스키마를 바꾸면: 새 마이그레이션 → `npm run contract:write` → `npm run test`.
- 구현·테스트하지 않은 기능을 문서에 완료로 적지 않는다. 학생 본인의 판단·경험을 지어내지 않는다.

## T07 (브랜치 `t07`)

- T06 `main`·제출 commit `01c124a`·T06 Vercel 프로젝트·T06 Neon DB 는 변경하지 않는다. T07 은 새 Vercel 프로젝트 + 새 Neon DB.
- 모든 보호 API 는 `authed()`, 모든 서버 함수는 첫 인자 `userId` 와 소유자 조건. 남의 자료 404, 비로그인 401.
- 비밀번호 해시·세션·난수는 Better Auth 에 맡기고 직접 만들지 않는다. `BETTER_AUTH_SECRET` 은 서버 환경변수에만.
- 운영 배포, T06 기록 이관(`scripts/import-t06.mjs --apply`), 5일 관찰 시작, Studio 과정 기록, 최종 제출은 학생 승인 후에만.
- 실제 5일 관찰 기록을 만들거나 날짜를 꾸미지 않는다. 테스트 시계(`now` 인자)는 테스트에서만.
- 학생 실제 계정·관찰 기록을 테스트로 지우지 않는다. 운영 검증 계정은 확인 후 삭제.

## 명령

- 로컬 DB: `npm run db:local` (계속 실행), 마이그레이션: `npm run db:migrate`
- 검증: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, `npm run build`, `npm run check:secrets`, `npm run contract:check`
