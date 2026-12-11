# T06 → T07 데이터 이관 (T07-C100)

> **상태 (2026-12-11): 이관 완료.** 학생 승인 후 학생이 본인 PC 에서 `--prod` 로 미리보기 → 적용을 실행했습니다(운영 DB 주소는 학생만 다룸). 결과는 아래 "이관 후 확인".

## 원칙

- 옮길 대상은 **학생 본인의 T06 운영 기록**이며, **학생 본인 계정 하나**로만 들어갑니다.
- 첫 가입자나 임의 요청자가 기존 데이터를 가져가는 공개 API 는 만들지 않았습니다. 이관은 운영자가 직접 실행하는 스크립트(`scripts/import-t06.mjs`)뿐입니다.
- T06 운영 DB·배포·저장소의 `main` 은 건드리지 않습니다. 원본은 T06 제출 시 내려받은 내보내기 파일입니다.
- T06 실제 기록을 테스트 데이터로 쓰지 않습니다. 스크립트 테스트는 테스트 DB 에서 만든 합성 기록으로 했습니다(`tests/integration/import-t06.test.ts`).

## 원본

| 항목 | 값 |
|---|---|
| 파일 | T06 운영 내보내기 JSON (`06_Plan_Do_See_Diary1/제출파일/pace-export-운영데이터.json`, 저장소 밖) |
| 형식 | `format: pace-export`, `schemaVersion: 2.0.0` |
| 파일의 행 수 | plans 5, plan_revisions 6, tasks 5, tags 2, task_tags 4, execution_logs 8(삭제 표시 2 포함), task_completions 4, reviews 0 |

> 이관 직전(2026-12-11) T06 운영 `GET /api/export` 를 다시 받아 비교 → 8개 표 모두 위 파일과 같음. 그래서 위 파일을 그대로 사용(다시 받은 사본은 비교 후 삭제).

## 스크립트가 하는 일

1. 대상 계정을 이메일로 찾음 — 없으면 중단(계정을 만들지 않음).
2. 대상 계정에 이미 기록이 있거나 파일의 id 가 DB 에 있으면 중단(두 번 이관·다른 계정으로 가져가기 방지).
3. 한 트랜잭션에서 `plans → plan_revisions → tags → tasks → task_tags → execution_logs → task_completions → reviews` 순서로 INSERT. id·시각·값은 그대로, `user_id` 만 대상 계정. DB 생성 열(`actual_minutes`)은 DB 가 다시 계산.
4. 테이블별 "파일 행 수 = 대상 계정 행 수" 를 같은 트랜잭션에서 검증, 지연 제약(완료 상태 일관성)도 즉시 검사 → 하나라도 어긋나면 전부 롤백.
5. 출력은 행 수뿐(제목·메모 등 내용 출력 안 함), 접속 정보는 호스트/DB 이름만.

## 실행 순서 (승인 후)

```powershell
# 1) 미리보기: 넣어 보고 검증한 뒤 전부 되돌림.
#    --prod: .env.local(로컬 DB)을 쓰지 않고 실행 중에 붙여 넣은 운영 DB 주소만 사용, neon.tech 가 아니면 중단
node scripts/import-t06.mjs --file "<T06 내보내기 파일>" --email "<본인 계정 이메일>" --prod
```

```powershell
# 2) 실제 이관 (한 트랜잭션)
node scripts/import-t06.mjs --file "<T06 내보내기 파일>" --email "<본인 계정 이메일>" --prod --apply
```

```powershell
# 3) 문제가 있으면 되돌리기 — 파일에 있는 id 이면서 본인 소유인 행만 삭제
node scripts/import-t06.mjs --file "<T06 내보내기 파일>" --email "<본인 계정 이메일>" --prod --rollback
```

## 이관 후 확인 (2026-12-11)

| 확인 | 결과 |
|---|---|
| 처음 두 번의 미리보기 | 운영 DB 주소가 들어가지 않아 로컬 `pace_t07_dev` 로 실행 → "대상 계정 없음" 으로 즉시 중단, 변경 없음. 그래서 `--prod`(주소 직접 입력, neon.tech 아니면 중단) 추가 |
| `--prod` 미리보기 | `mode: dry-run`, `committed: false`, 8개 표 모두 파일 = DB (plans 5, plan_revisions 6, tags 2, tasks 5, task_tags 4, execution_logs 8, task_completions 4, reviews 0) |
| `--prod --apply` | `mode: apply`, `committed: true`, 8개 표 모두 파일 = DB (위와 같은 행 수) |
| 다른 계정으로 같은 계획 id 접근 | `scripts/prod-check-migration.mjs`: 검증용 일회성 계정으로 이관된 계획 5개 `GET` → 모두 **404**, 그 계정 목록 0건·이관 id 없음, 비로그인 **401**. 검증 계정 삭제 200 → 같은 쿠키 401. 학생 자료에는 읽기 요청만 보냄 |
| 본인 로그인 후 계획 5개·최초 계획(revision 1) 보존 화면 | 학생이 운영 화면에서 확인(2026-12-11) |
| 내 데이터 내보내기 파일의 행 수 = 원본 파일 행 수 | 선택 항목 — 미확인 |

## 테스트 근거 (로컬)

`tests/integration/import-t06.test.ts` (3개 통과): dry-run 은 DB 에 아무것도 남기지 않음 / apply 후 id·최초 계획 보존, 다른 사용자 404, 재실행·다른 계정 이관 거절, rollback 후 0건 / 가입 안 된 이메일·T06 형식 아닌 파일 거절.
