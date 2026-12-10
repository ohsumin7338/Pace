# 테스트 계획

## 원칙

- 테스트 데이터는 **로컬 테스트 DB 에만** 만듭니다: 통합 테스트 `pace_test`, E2E `pace_e2e`. 개발 DB `pace_dev`, 운영 DB 에는 테스트 fixture 를 넣지 않습니다.
- 초기화 스크립트(`migrate.mjs --reset`, `truncateAll`)는 **로컬 호스트 + DB 이름이 `_test`/`_e2e` 로 끝날 때만** 동작하고, 그 외에는 예외로 중단합니다.
- 동시성·중복 완료는 실제 PostgreSQL 에 병렬 요청을 보내 검증합니다(모의 객체 없음).
- E2E 스크린샷은 `docs/evidence/test-env/` 에 저장하며 **테스트 데이터 화면**입니다. 실제 기록 화면과 섞지 않습니다.

## 실행 방법 (Windows PowerShell, `pace` 폴더)

```powershell
npm run db:local          # 로컬 PostgreSQL (127.0.0.1:54329) 실행 — 별도 터미널 유지
npm run db:migrate        # pace_dev 마이그레이션
npm run typecheck
npm run lint
npm run test              # = vitest run (단위 + 통합, pace_test 사용)
npm run test:e2e          # Playwright, 시스템 Chrome, pace_e2e 사용, 포트 3200
npm run contract:check    # contracts/pds-schema-v2.json ↔ 실제 DB 비교
npm run build
npm run check:secrets     # Git 대상 파일 + .next/static 비밀값 검사 (build 이후)
```

## 테스트 구성

| 계층 | 파일 | 수 | 확인 내용 |
|---|---|---|---|
| 단위 | `tests/unit/time.test.ts` | 5 | KST 날짜 경계(UTC 14:59/15:00), KST↔UTC 변환, 실제 분 계산(초 버림 후 휴식 차감), 분 표시, 월 경계 |
| 단위 | `tests/unit/aggregate.test.ts` | 6 | 지연·막힘 규칙, 진행 중 타이머 제외, 빈 데이터 = 0(NaN 없음), 완료율 반올림·차이 부호, KST 추이 합계 |
| 단위 | `tests/unit/validation.test.ts` | 4 | 없는 날짜·역전 기간·초과 길이 거부, 시간대 없는 시각 거부, 부분 수정 시 태그 유지, 멱등성 키 형식 |
| 통합 | `tests/integration/plans.test.ts` | 7 | 생성 시 revision 1, 2회 수정 후 최초 불변, 이력 append-only 트리거, 오래된 revision 409, 동시 수정 1건만 성공, 입력 검증, 목록 할 일 수 회귀 |
| 통합 | `tests/integration/tasks.test.ts` | 9 | 생성(계획·마감일·우선순위·태그·예상 시간), 없는 계획 거부, version 보호 수정, 완료·취소, soft delete, 검색(LIKE 특수문자), 필터, 정렬 + 동점 안정성, 잘못된 정렬 키 400 |
| 통합 | `tests/integration/completion.test.ts` | 9 | 같은 키 동시 ×10 → 1건, 다른 키 동시 ×10 → 활성 1건, 순차 재시도, 같은 키 다른 본문 422, 취소 후 재완료 = 새 cycle·늦은 요청 거부, 동시 취소, 완료+실행 기록 롤백, DB 제약 직접 위반, 키 누락 400 |
| 통합 | `tests/integration/logs.test.ts` | 6 | 시각·서버 계산 분·막힘 저장, 예상 값·최초 계획 불변, 역전·휴식 초과·24시간 초과 거부(API·DB), 여러 기록·타이머, 수정 재계산·soft delete, 같은 시각 중복 저장 거부(DUPLICATE_LOG) |
| 통합 | `tests/integration/stats.test.ts` | 7 | 지표 규칙, 독립 SQL 집계와 일치, 데이터 없음 = 0, 기간 범위, 모든 지표 근거 합 일치, 완료 수 정확히 +1, 회고 스냅샷·다음 계획 연결 |
| 통합 | `tests/integration/export.test.ts` | 4 | 전체 테이블 JSON·DB 행 일치, health API 의 DB 연결, 스크립트 문자열 원문 보존, 오류 응답에 내부 정보 없음 |
| 통합 | `tests/integration/contract.test.ts` | 3 | 계약 JSON 유효, tables 섹션 = 실제 DB 카탈로그, Drizzle 스키마 = 계약서 |
| 통합 | `tests/integration/db-failure.test.ts` | 1 | DB 접속 실패 → 503 DB_UNAVAILABLE, 가짜 데이터 없음 |
| E2E | `tests/e2e/pace.spec.ts` | 12 | 공개 안내(C82), 계획 원본 보존(C04~C08), 할 일·검색·필터·정렬·칸반(C09~C20), 연속 클릭 완료 1건(C21·C22), 실행 기록(C23~C27), 근거 드릴다운(C28~C32·C83), 회고→다음 계획(C33), XSS(C57), 내보내기(C36), 새 컨텍스트 동일성(C35), 모바일, 키보드 |

## 평가 기준별 확인

평가 기준 ID 별 테스트·결과·증거 경로는 [EVALUATION_MATRIX.md](EVALUATION_MATRIX.md) 에 있습니다.

## 자동화로 확인할 수 없는 항목

| 항목 | 이유 | 확인 방법 |
|---|---|---|
| C01 시크릿 창 접근 | 공개 배포 전 | 배포 후 새 시크릿 창에서 결과물·소스 URL 열기 |
| C35 별도 브라우저 동일성 | 로컬은 E2E 새 컨텍스트로 확인, 배포본은 미확인 | 배포 후 다른 브라우저에서 같은 ID·날짜·값·단위 비교 |
| C58 Git 이력 | 저장소 미생성 | `git init` 후 `npm run check:secrets`, 푸시 후 원격 이력 검색 |
| C78~C81 실제 데이터 | 사용자가 직접 입력해야 함 | `/guide` 절차대로 입력 후 `/see` 확인 |
