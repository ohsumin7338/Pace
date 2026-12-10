-- PACE Private Workspace (T07) — 인증 테이블, 사용자별 소유권, 5일 관찰
-- 전제: T07 전용의 비어 있는 DB 에 적용한다. 기존 T06 데이터는 이 마이그레이션 뒤에
--       scripts/import-t06.mjs 로 지정한 학생 계정 소유로 넣는다(학생 승인 후).
--       PDS 테이블에 행이 이미 있으면 user_id NOT NULL 추가가 실패해 잘못된 일괄 배정을 막는다.

-- ================================================================ 인증 (Better Auth 공식 스키마, 테이블·컬럼 이름만 snake_case)
CREATE TABLE users (
  id              text        PRIMARY KEY,
  name            text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40),
  email           text        NOT NULL CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
  email_verified  boolean     NOT NULL DEFAULT false,
  image           text        NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_uq UNIQUE (email)
);

CREATE TABLE sessions (
  id          text        PRIMARY KEY,
  user_id     text        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token       text        NOT NULL,
  expires_at  timestamptz NOT NULL,
  ip_address  text        NULL,
  user_agent  text        NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sessions_token_uq UNIQUE (token)
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE accounts (
  id                        text        PRIMARY KEY,
  user_id                   text        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  account_id                text        NOT NULL,
  provider_id               text        NOT NULL,
  access_token              text        NULL,
  refresh_token             text        NULL,
  id_token                  text        NULL,
  access_token_expires_at   timestamptz NULL,
  refresh_token_expires_at  timestamptz NULL,
  scope                     text        NULL,
  password                  text        NULL,  -- scrypt 해시 "솔트hex:키hex" (평문 아님)
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT accounts_provider_account_uq UNIQUE (provider_id, account_id)
);
CREATE INDEX accounts_user_idx ON accounts (user_id);

CREATE TABLE verifications (
  id          text        PRIMARY KEY,
  identifier  text        NOT NULL,
  value       text        NOT NULL,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX verifications_identifier_idx ON verifications (identifier);

-- 로그인·가입 요청 제한 카운터 (서버리스 인스턴스 간 공유를 위해 DB 저장)
CREATE TABLE rate_limits (
  id            text    PRIMARY KEY,
  key           text    NOT NULL,
  count         integer NOT NULL,
  last_request  bigint  NOT NULL,
  CONSTRAINT rate_limits_key_uq UNIQUE (key)
);

-- ================================================================ PDS 소유권
-- 모든 PDS 행에 user_id. 하위 테이블은 (부모 id, user_id) 복합 외래키로 부모와 소유자가 어긋날 수 없다.
-- 사용자 삭제 시 ON DELETE CASCADE 로 함께 삭제. PDS 내부 외래키는 같은 문장 안의 연쇄 삭제가 가능하도록
-- RESTRICT → NO ACTION(문장 끝 검사)으로 바꾼다. 일반 삭제 API 는 여전히 없다(할 일·실행 기록은 soft delete).

ALTER TABLE plans ADD COLUMN user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE plans ADD CONSTRAINT plans_id_user_uq UNIQUE (id, user_id);
DROP INDEX plans_status_idx;
CREATE INDEX plans_user_status_idx ON plans (user_id, status, start_date);

ALTER TABLE plan_revisions ADD COLUMN user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE plan_revisions DROP CONSTRAINT plan_revisions_plan_id_fkey;
ALTER TABLE plan_revisions ADD CONSTRAINT plan_revisions_plan_owner_fk
  FOREIGN KEY (plan_id, user_id) REFERENCES plans (id, user_id);

ALTER TABLE tags ADD COLUMN user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE tags ADD CONSTRAINT tags_id_user_uq UNIQUE (id, user_id);
DROP INDEX tags_name_lower_uq;
CREATE UNIQUE INDEX tags_user_name_lower_uq ON tags (user_id, lower(name));

ALTER TABLE tasks ADD COLUMN user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE tasks ADD CONSTRAINT tasks_id_user_uq UNIQUE (id, user_id);
ALTER TABLE tasks DROP CONSTRAINT tasks_plan_id_fkey;
ALTER TABLE tasks ADD CONSTRAINT tasks_plan_owner_fk FOREIGN KEY (plan_id, user_id) REFERENCES plans (id, user_id);
CREATE INDEX tasks_user_idx ON tasks (user_id, deleted_at);

ALTER TABLE task_tags ADD COLUMN user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE task_tags DROP CONSTRAINT task_tags_task_id_fkey;
ALTER TABLE task_tags DROP CONSTRAINT task_tags_tag_id_fkey;
ALTER TABLE task_tags ADD CONSTRAINT task_tags_task_owner_fk
  FOREIGN KEY (task_id, user_id) REFERENCES tasks (id, user_id) ON DELETE CASCADE;
ALTER TABLE task_tags ADD CONSTRAINT task_tags_tag_owner_fk FOREIGN KEY (tag_id, user_id) REFERENCES tags (id, user_id);

ALTER TABLE execution_logs ADD COLUMN user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE execution_logs ADD CONSTRAINT execution_logs_id_user_uq UNIQUE (id, user_id);
ALTER TABLE execution_logs DROP CONSTRAINT execution_logs_task_id_fkey;
ALTER TABLE execution_logs ADD CONSTRAINT execution_logs_task_owner_fk
  FOREIGN KEY (task_id, user_id) REFERENCES tasks (id, user_id);
CREATE INDEX execution_logs_user_idx ON execution_logs (user_id, started_at);

ALTER TABLE task_completions ADD COLUMN user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE task_completions DROP CONSTRAINT task_completions_task_id_fkey;
ALTER TABLE task_completions DROP CONSTRAINT task_completions_execution_log_id_fkey;
ALTER TABLE task_completions ADD CONSTRAINT task_completions_task_owner_fk
  FOREIGN KEY (task_id, user_id) REFERENCES tasks (id, user_id);
ALTER TABLE task_completions ADD CONSTRAINT task_completions_log_owner_fk
  FOREIGN KEY (execution_log_id, user_id) REFERENCES execution_logs (id, user_id);

ALTER TABLE idempotency_keys ADD COLUMN user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE;

ALTER TABLE reviews ADD COLUMN user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE reviews DROP CONSTRAINT reviews_plan_id_fkey;
ALTER TABLE reviews DROP CONSTRAINT reviews_next_plan_id_fkey;
ALTER TABLE reviews ADD CONSTRAINT reviews_plan_owner_fk FOREIGN KEY (plan_id, user_id) REFERENCES plans (id, user_id);
ALTER TABLE reviews ADD CONSTRAINT reviews_next_plan_owner_fk FOREIGN KEY (next_plan_id, user_id) REFERENCES plans (id, user_id);
DROP INDEX reviews_plan_idx;
CREATE INDEX reviews_user_plan_idx ON reviews (user_id, plan_id, created_at DESC);

-- 추가 전용(append-only) 테이블도 "계정 삭제" 트랜잭션 안에서 그 계정의 행만은 삭제를 허용한다.
-- 계정 삭제 함수가 SET LOCAL pace.deleting_user_id = '<id>' 를 건 경우에만 해당 사용자 행 삭제를 통과시킨다.
CREATE OR REPLACE FUNCTION pace_forbid_modify() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.user_id IS NOT NULL
     AND OLD.user_id = current_setting('pace.deleting_user_id', true) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'P0001';
END $$;

-- ================================================================ 5일 관찰 LAB
-- 질문·지표·단위·계산 규칙·결측/중복/이상값/반올림·주 시작 요일은 실험 시작 때 고정(UPDATE 금지 트리거).
CREATE TABLE observation_runs (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            text        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  question           text        NOT NULL CHECK (char_length(btrim(question)) BETWEEN 5 AND 300),
  metric_name        text        NOT NULL CHECK (char_length(btrim(metric_name)) BETWEEN 2 AND 100),
  unit               text        NOT NULL CHECK (unit = '분'),
  metric_formula     text        NOT NULL,
  missing_policy     text        NOT NULL,
  duplicate_policy   text        NOT NULL,
  outlier_policy     text        NOT NULL,
  rounding_policy    text        NOT NULL,
  week_start_day     text        NOT NULL CHECK (week_start_day = 'monday'),
  timezone           text        NOT NULL CHECK (timezone = 'Asia/Seoul'),
  rule_before        text        NOT NULL CHECK (char_length(btrim(rule_before)) BETWEEN 2 AND 300),
  rule_after         text        NOT NULL CHECK (char_length(btrim(rule_after)) BETWEEN 2 AND 300),
  after_max_ratio    numeric(3,2) NULL CHECK (after_max_ratio IS NULL OR (after_max_ratio > 0 AND after_max_ratio <= 1)),
  status             text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  started_at         timestamptz NOT NULL DEFAULT now(),
  start_date         date        NOT NULL,
  CONSTRAINT observation_runs_id_user_uq UNIQUE (id, user_id)
);
CREATE UNIQUE INDEX observation_runs_one_active_uq ON observation_runs (user_id) WHERE status = 'active';

CREATE FUNCTION pace_observation_run_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.question IS DISTINCT FROM OLD.question OR NEW.metric_name IS DISTINCT FROM OLD.metric_name
     OR NEW.unit IS DISTINCT FROM OLD.unit OR NEW.metric_formula IS DISTINCT FROM OLD.metric_formula
     OR NEW.missing_policy IS DISTINCT FROM OLD.missing_policy OR NEW.duplicate_policy IS DISTINCT FROM OLD.duplicate_policy
     OR NEW.outlier_policy IS DISTINCT FROM OLD.outlier_policy OR NEW.rounding_policy IS DISTINCT FROM OLD.rounding_policy
     OR NEW.week_start_day IS DISTINCT FROM OLD.week_start_day OR NEW.timezone IS DISTINCT FROM OLD.timezone
     OR NEW.rule_before IS DISTINCT FROM OLD.rule_before OR NEW.rule_after IS DISTINCT FROM OLD.rule_after
     OR NEW.after_max_ratio IS DISTINCT FROM OLD.after_max_ratio OR NEW.started_at IS DISTINCT FROM OLD.started_at
     OR NEW.start_date IS DISTINCT FROM OLD.start_date OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'observation run definition is frozen after start' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER observation_runs_frozen BEFORE UPDATE ON observation_runs
  FOR EACH ROW EXECUTE FUNCTION pace_observation_run_frozen();

-- 일별 관찰: 계획 확정(planned) → 기록 확정(recorded). 확정 값은 계산 당시 원본 관계와 함께 보존.
CREATE TABLE daily_observations (
  id                        uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id                    uuid        NOT NULL,
  user_id                   text        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  day_number                integer     NOT NULL CHECK (day_number BETWEEN 1 AND 5),
  observed_date             date        NOT NULL,
  rule_version              integer     NOT NULL CHECK (rule_version IN (1, 2)),
  available_minutes         integer     NOT NULL CHECK (available_minutes BETWEEN 1 AND 1440),
  planned_minutes           integer     NOT NULL CHECK (planned_minutes BETWEEN 0 AND 100000),
  plan_snapshot             jsonb       NOT NULL CHECK (jsonb_typeof(plan_snapshot) = 'array'),
  source_task_ids           uuid[]      NOT NULL,
  status                    text        NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'recorded', 'missed')),
  actual_minutes            integer     NULL CHECK (actual_minutes IS NULL OR actual_minutes BETWEEN 0 AND 100000),
  metric_value              integer     NULL CHECK (metric_value IS NULL OR metric_value >= 0),
  source_execution_log_ids  uuid[]      NULL,
  actual_snapshot           jsonb       NULL,
  confirmed_no_work         boolean     NOT NULL DEFAULT false,
  notes                     text        NOT NULL DEFAULT '' CHECK (char_length(notes) <= 1000),
  planned_at                timestamptz NOT NULL DEFAULT now(),
  recorded_at               timestamptz NULL,
  CONSTRAINT daily_observations_run_owner_fk FOREIGN KEY (run_id, user_id) REFERENCES observation_runs (id, user_id),
  CONSTRAINT daily_observations_run_date_uq UNIQUE (run_id, observed_date),
  CONSTRAINT daily_observations_user_date_uq UNIQUE (user_id, observed_date),
  CONSTRAINT daily_observations_recorded_chk CHECK (
    (status IN ('planned', 'missed') AND actual_minutes IS NULL AND metric_value IS NULL AND recorded_at IS NULL)
    OR (status = 'recorded' AND actual_minutes IS NOT NULL AND metric_value IS NOT NULL AND recorded_at IS NOT NULL
        AND metric_value = abs(actual_minutes - planned_minutes) AND source_execution_log_ids IS NOT NULL)
  ),
  CONSTRAINT daily_observations_rule_version_chk CHECK ((day_number <= 2 AND rule_version = 1) OR (day_number >= 3 AND rule_version = 2))
);

-- 기록 확정 뒤에는 값이 바뀌지 않는다(계정 삭제 제외).
-- 당일 확정하지 못한 계획은 'missed'(누락)로 남고 값을 추정하지 않는다. 같은 차수는 누락이 아닌 행 1개만.
CREATE UNIQUE INDEX daily_observations_run_day_uq ON daily_observations (run_id, day_number) WHERE status <> 'missed';

CREATE FUNCTION pace_daily_observation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status IN ('recorded', 'missed') THEN
    RAISE EXCEPTION 'recorded observation is final' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.day_number <> OLD.day_number OR NEW.observed_date <> OLD.observed_date
     OR NEW.run_id <> OLD.run_id OR NEW.user_id <> OLD.user_id OR NEW.rule_version <> OLD.rule_version
     OR NEW.planned_minutes <> OLD.planned_minutes OR NEW.plan_snapshot <> OLD.plan_snapshot
     OR NEW.available_minutes <> OLD.available_minutes OR NEW.planned_at <> OLD.planned_at) THEN
    RAISE EXCEPTION 'observation plan is fixed once confirmed' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER daily_observations_guard BEFORE UPDATE ON daily_observations
  FOR EACH ROW EXECUTE FUNCTION pace_daily_observation_guard();
CREATE TRIGGER daily_observations_no_delete BEFORE DELETE ON daily_observations
  FOR EACH ROW EXECUTE FUNCTION pace_forbid_modify();

-- 계획 규칙 변경: 실험당 정확히 한 번, 1·2일차 기록을 가리킴.
CREATE TABLE observation_rule_changes (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id          uuid        NOT NULL,
  user_id         text        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  before_rule     text        NOT NULL,
  after_rule      text        NOT NULL,
  reason          text        NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 5 AND 1000),
  day1_record_id  uuid        NOT NULL REFERENCES daily_observations (id),
  day2_record_id  uuid        NOT NULL REFERENCES daily_observations (id),
  changed_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT observation_rule_changes_run_owner_fk FOREIGN KEY (run_id, user_id) REFERENCES observation_runs (id, user_id),
  CONSTRAINT observation_rule_changes_one_per_run_uq UNIQUE (run_id),
  CONSTRAINT observation_rule_changes_days_differ_chk CHECK (day1_record_id <> day2_record_id)
);
CREATE TRIGGER observation_rule_changes_append_only BEFORE UPDATE OR DELETE ON observation_rule_changes
  FOR EACH ROW EXECUTE FUNCTION pace_forbid_modify();
