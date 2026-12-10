# T06 → T07 데이터 이관 (T07-C100)

> **상태: 스크립트 작성·테스트 완료, 실제 이관은 아직 하지 않음.** 운영 T07 DB 생성 → 학생 본인 가입 → 학생 승인 후 아래 순서로 실행합니다.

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

> 내보낸 뒤 T06 운영에 새 기록을 넣었다면, 이관 직전에 T06 에서 다시 내보내 그 파일을 씁니다(학생 확인).

## 스크립트가 하는 일

1. 대상 계정을 이메일로 찾음 — 없으면 중단(계정을 만들지 않음).
2. 대상 계정에 이미 기록이 있거나 파일의 id 가 DB 에 있으면 중단(두 번 이관·다른 계정으로 가져가기 방지).
3. 한 트랜잭션에서 `plans → plan_revisions → tags → tasks → task_tags → execution_logs → task_completions → reviews` 순서로 INSERT. id·시각·값은 그대로, `user_id` 만 대상 계정. DB 생성 열(`actual_minutes`)은 DB 가 다시 계산.
4. 테이블별 "파일 행 수 = 대상 계정 행 수" 를 같은 트랜잭션에서 검증, 지연 제약(완료 상태 일관성)도 즉시 검사 → 하나라도 어긋나면 전부 롤백.
5. 출력은 행 수뿐(제목·메모 등 내용 출력 안 함), 접속 정보는 호스트/DB 이름만.

## 실행 순서 (승인 후)

```powershell
# 1) 미리보기: 넣어 보고 검증한 뒤 전부 되돌림 (운영 T07 DB 접속 주소는 이 터미널 환경변수로만)
$env:DATABASE_URL = "<T07 운영 DB 주소 — 문서·Git 에 적지 않음>"
node scripts/import-t06.mjs --file "<T06 내보내기 파일>" --email "<본인 계정 이메일>"
```

```powershell
# 2) 실제 이관 (한 트랜잭션)
node scripts/import-t06.mjs --file "<T06 내보내기 파일>" --email "<본인 계정 이메일>" --apply
```

```powershell
# 3) 문제가 있으면 되돌리기 — 파일에 있는 id 이면서 본인 소유인 행만 삭제
node scripts/import-t06.mjs --file "<T06 내보내기 파일>" --email "<본인 계정 이메일>" --rollback
```

## 이관 후 확인 (실행 후 결과를 여기에 기록)

| 확인 | 결과 |
|---|---|
| 스크립트 verify: 테이블별 파일 = DB | _(이관 후 기록)_ |
| 본인 로그인 후 계획 5개·최초 계획(revision 1) 보존 화면 | _(이관 후 기록)_ |
| 다른 테스트 계정으로 같은 계획 id 접근 → 404 | _(이관 후 기록)_ |
| 내 데이터 내보내기 파일의 행 수 = 원본 파일 행 수 | _(이관 후 기록)_ |

## 테스트 근거 (로컬)

`tests/integration/import-t06.test.ts` (3개 통과): dry-run 은 DB 에 아무것도 남기지 않음 / apply 후 id·최초 계획 보존, 다른 사용자 404, 재실행·다른 계정 이관 거절, rollback 후 0건 / 가입 안 된 이메일·T06 형식 아닌 파일 거절.
