# 보안 테스트 계획 (T07)

## 환경

| 단계 | 환경 | 데이터 | 상태 |
|---|---|---|---|
| 1. 통합 테스트 | 로컬 PostgreSQL `pace_t07_test` (127.0.0.1, `--reset` 허용) | 실행마다 만드는 일회성 계정·합성 기록, 끝나면 비움 | 실행함 |
| 2. E2E | 로컬 `next dev` :3200 + `pace_t07_e2e`, 시스템 Chrome | E2E 전용 계정 A·B (무작위 비밀번호, 파일에 저장 안 함) | 실행함 |
| 3. 운영 확인 | T07 운영 URL (새 Vercel 프로젝트 + 새 Neon) | 검증용 일회성 계정 A·B — 확인 후 계정 삭제 기능으로 삭제 | **배포 승인 후** |

보안 확인은 본인이 만든 서비스와 위 환경으로만 합니다. 운영 DB 에 테스트 데이터를 남기지 않고, 학생 실제 계정·실제 관찰 기록은 테스트에 쓰거나 지우지 않습니다.

## 테스트 목록

| 영역 | 확인 내용 | 자동 테스트 | 공식 기준 |
|---|---|---|---|
| 가입 | 이메일 정규화(공백·대소문자), 같은 이메일 두 번 거절, 비밀번호 9자·129자 거절·10자·128자 허용, 자르지 않음 | security.test.ts | C94·C98 |
| 해시 | 저장값 `솔트:키` hex, 원문 미포함, 같은 비밀번호 두 계정 다른 값 | security.test.ts, evidence.test.ts | C101·C103·C104 |
| 로그인 실패 | 없는 계정·틀린 비밀번호 같은 상태·같은 본문, 화면 문구 동일 | security.test.ts, pace.spec.ts | C99 |
| 횟수 제한 | 같은 IP 로그인 실패 5회까지 401, 7번째 요청 429, DB `rate_limits` 기록 | security.test.ts | (⑥ 참고) |
| 쿠키 | HttpOnly·SameSite=Lax·Path=/·Max-Age=86400, 세션 행 만료 = 생성 + 24h | security.test.ts | C111·C112 |
| 로그아웃 | 세션 행 삭제, 같은 쿠키 재요청 401, 화면 로그아웃 후 쿠키 재사용 → /login | security.test.ts, evidence.test.ts, pace.spec.ts | C96·C109·C110·C114 |
| 위조·만료 | 변조 쿠키 401, 만료 세션 401, 위조 쿠키로 화면 → /login | security.test.ts, pace.spec.ts | C111 |
| 비로그인 | 보호 API 34개 401 + DB 불변, 화면 9개 → /login, 첫 화면 로그인 | security.test.ts, pace.spec.ts | C97·C124·C03 |
| A↔B | 읽기·수정·삭제·완료·하위 생성(할 일·실행 기록·회고)·통계 404 + DB 지문 불변, 반대 방향 | security.test.ts, evidence.test.ts, pace.spec.ts | C116~C122 |
| 위조 소유자 | 본문 userId/ownerId 400, 쿼리·헤더 userId 무시 | security.test.ts, evidence.test.ts | C123 |
| 목록 격리 | 목록·태그·통계·내보내기에 상대 자료·ID 없음 | security.test.ts | C125 |
| 비밀번호 변경 | 틀린 현재 비밀번호 400 불변, 변경 시 모든 세션 삭제·옛 비밀번호 실패 | security.test.ts, evidence.test.ts | C114 |
| 계정 삭제 | 잘못된 비밀번호·문구 400 불변, 성공 시 본인 전체(추가 전용 이력·관찰 포함) 삭제·상대 불변, 화면 경고 문구 | security.test.ts, pace.spec.ts | C134 |
| DB 방어 | 부모와 소유자가 다른 하위 행 INSERT 실패(23503), 추가 전용 이력 직접 삭제 거부 | security.test.ts | C126 |
| 비밀값 | 소스·빌드된 브라우저 파일·Git 이력에서 DB 주소·비밀키·해시·세션 값 패턴 검사 | `npm run check:secrets(:history)` | C113·C46·C131 |

## 운영 확인 절차 (배포 승인 후)

1. 시크릿 창에서 운영 URL → 로그인 화면이 첫 화면인지, 계정 없이 열리는지 (C01·C03).
2. 검증용 계정 A·B 가입(이메일은 `@example.test` 같은 비실재 주소, 비밀번호는 무작위·기록 안 함), 각각 계획 1개.
3. 브라우저 개발자 도구 또는 `curl` 로 ④ 의 다섯 쌍(성공·거절)을 운영 주소에 보내고 상태·본문을 기록, 쿠키 값은 가림.
4. A 로 B 자료 읽기·수정·삭제 전후 B 의 목록 건수 기록.
5. 확인이 끝나면 A·B 를 계정 설정 → 계정 삭제로 지움(세션 포함). 운영 DB 에 남은 행이 없는지 내 데이터 내보내기로 확인할 수 없으므로 삭제 응답과 재로그인 실패로 확인.
