-- PACE schema v2.0.0 — PostgreSQL 15+
-- 원칙
--  * 날짜(계획 기간, 마감일, 회고 기간)는 date 로 저장하고 Asia/Seoul 기준으로 해석한다.
--  * 실제 시각(시작·종료·생성·수정·삭제·완료)은 timestamptz(UTC)로 저장한다.
--  * 시간 단위는 모두 정수 "분(minute)". 실제 소요 시간은 DB 생성 컬럼으로 계산한다.
--  * 모든 관계는 외래키(ON DELETE RESTRICT)로 고아 기록을 막는다. 할 일/실행 기록은 soft delete.

-- ---------------------------------------------------------------- plans
CREATE TABLE plans (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  title                text        NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  description          text        NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  start_date           date        NOT NULL,
  end_date             date        NOT NULL,
  priority             text        NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
  success_criteria     text        NOT NULL CHECK (char_length(btrim(success_criteria)) BETWEEN 1 AND 1000),
  estimated_minutes    integer     NOT NULL CHECK (estimated_minutes BETWEEN 0 AND 100000),
  status               text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  current_revision     integer     NOT NULL DEFAULT 1 CHECK (current_revision >= 1),
  carried_improvement  text        NULL CHECK (carried_improvement IS NULL OR char_length(carried_improvement) <= 1000),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plans_period_chk CHECK (end_date >= start_date)
);
CREATE INDEX plans_status_idx ON plans (status, start_date);

-- ---------------------------------------------------------------- plan_revisions
-- 최초 계획(revision 1)과 모든 수정본의 전체 스냅샷. INSERT 전용(트리거로 UPDATE/DELETE 차단).
CREATE TABLE plan_revisions (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id            uuid        NOT NULL REFERENCES plans (id) ON DELETE RESTRICT,
  revision           integer     NOT NULL CHECK (revision >= 1),
  title              text        NOT NULL,
  description        text        NOT NULL,
  start_date         date        NOT NULL,
  end_date           date        NOT NULL,
  priority           text        NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
  success_criteria   text        NOT NULL,
  estimated_minutes  integer     NOT NULL CHECK (estimated_minutes BETWEEN 0 AND 100000),
  status             text        NOT NULL CHECK (status IN ('active', 'completed', 'archived')),
  changed_fields     text[]      NOT NULL DEFAULT '{}',
  change_note        text        NULL CHECK (change_note IS NULL OR char_length(change_note) <= 500),
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plan_revisions_plan_revision_uq UNIQUE (plan_id, revision),
  CONSTRAINT plan_revisions_period_chk CHECK (end_date >= start_date),
  CONSTRAINT plan_revisions_first_has_no_changes_chk CHECK (revision > 1 OR cardinality(changed_fields) = 0)
);

CREATE FUNCTION pace_forbid_modify() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'P0001';
END $$;

CREATE TRIGGER plan_revisions_append_only
  BEFORE UPDATE OR DELETE ON plan_revisions
  FOR EACH ROW EXECUTE FUNCTION pace_forbid_modify();

-- ---------------------------------------------------------------- tags
CREATE TABLE tags (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 30 AND name = btrim(name)),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX tags_name_lower_uq ON tags (lower(name));

-- ---------------------------------------------------------------- tasks
CREATE TABLE tasks (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id            uuid        NOT NULL REFERENCES plans (id) ON DELETE RESTRICT,
  title              text        NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  description        text        NOT NULL DEFAULT '' CHECK (char_length(description) <= 5000),
  due_date           date        NULL,
  priority           text        NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
  estimated_minutes  integer     NOT NULL CHECK (estimated_minutes BETWEEN 0 AND 10000),
  status             text        NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
  completion_cycle   integer     NOT NULL DEFAULT 0 CHECK (completion_cycle >= 0),
  version            integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  completed_at       timestamptz NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  deleted_at         timestamptz NULL,
  CONSTRAINT tasks_done_has_completed_at_chk CHECK ((status = 'done') = (completed_at IS NOT NULL)),
  CONSTRAINT tasks_done_has_cycle_chk CHECK (status <> 'done' OR completion_cycle >= 1)
);
CREATE INDEX tasks_plan_idx ON tasks (plan_id) WHERE deleted_at IS NULL;
CREATE INDEX tasks_due_idx ON tasks (due_date, id) WHERE deleted_at IS NULL;
CREATE INDEX tasks_status_idx ON tasks (status) WHERE deleted_at IS NULL;

CREATE TABLE task_tags (
  task_id  uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  tag_id   uuid NOT NULL REFERENCES tags (id) ON DELETE RESTRICT,
  PRIMARY KEY (task_id, tag_id)
);
CREATE INDEX task_tags_tag_idx ON task_tags (tag_id);

-- ---------------------------------------------------------------- execution_logs
-- actual_minutes = floor((ended_at - started_at) / 1분) - break_minutes  (DB 생성 컬럼, 초 단위 버림)
CREATE TABLE execution_logs (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id         uuid        NOT NULL REFERENCES tasks (id) ON DELETE RESTRICT,
  started_at      timestamptz NOT NULL,
  ended_at        timestamptz NULL,
  break_minutes   integer     NOT NULL DEFAULT 0 CHECK (break_minutes BETWEEN 0 AND 1440),
  actual_minutes  integer     GENERATED ALWAYS AS (
                    CASE WHEN ended_at IS NULL THEN NULL
                         ELSE (floor(extract(epoch FROM (ended_at - started_at)) / 60))::integer - break_minutes
                    END) STORED,
  blocker_reason  text        NULL CHECK (blocker_reason IS NULL OR char_length(btrim(blocker_reason)) BETWEEN 1 AND 500),
  memo            text        NOT NULL DEFAULT '' CHECK (char_length(memo) <= 2000),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz NULL,
  CONSTRAINT execution_logs_order_chk CHECK (ended_at IS NULL OR ended_at > started_at),
  CONSTRAINT execution_logs_max_span_chk CHECK (ended_at IS NULL OR ended_at - started_at <= interval '24 hours'),
  CONSTRAINT execution_logs_break_chk CHECK (
    ended_at IS NULL OR break_minutes <= (floor(extract(epoch FROM (ended_at - started_at)) / 60))::integer)
);
CREATE INDEX execution_logs_task_idx ON execution_logs (task_id, started_at) WHERE deleted_at IS NULL;
-- 할 일 하나에 진행 중(종료 전) 타이머는 최대 1개
CREATE UNIQUE INDEX execution_logs_one_running_uq ON execution_logs (task_id)
  WHERE ended_at IS NULL AND deleted_at IS NULL;

-- ---------------------------------------------------------------- task_completions
-- 완료 1회 = 1행. 완료 취소는 revoked_at 기록(삭제하지 않음). 활성 완료는 할 일당 최대 1건.
CREATE TABLE task_completions (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id           uuid        NOT NULL REFERENCES tasks (id) ON DELETE RESTRICT,
  cycle             integer     NOT NULL CHECK (cycle >= 1),
  completed_at      timestamptz NOT NULL DEFAULT now(),
  revoked_at        timestamptz NULL,
  idempotency_key   text        NULL CHECK (idempotency_key IS NULL OR char_length(idempotency_key) BETWEEN 8 AND 100),
  execution_log_id  uuid        NULL REFERENCES execution_logs (id) ON DELETE RESTRICT,
  CONSTRAINT task_completions_task_cycle_uq UNIQUE (task_id, cycle),
  CONSTRAINT task_completions_revoke_order_chk CHECK (revoked_at IS NULL OR revoked_at >= completed_at)
);
CREATE UNIQUE INDEX task_completions_one_active_uq ON task_completions (task_id) WHERE revoked_at IS NULL;

-- 완료 상태 ⇔ 활성 완료 기록 일관성: 트랜잭션 커밋 시점에 검사(DEFERRED)
CREATE FUNCTION pace_check_completion_consistency() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  t_id uuid;
  t record;
  active_count integer;
  active_cycle integer;
BEGIN
  IF TG_TABLE_NAME = 'tasks' THEN
    t_id := NEW.id;
  ELSE
    t_id := NEW.task_id;
  END IF;
  SELECT status, completion_cycle INTO t FROM tasks WHERE id = t_id;
  SELECT count(*), max(cycle) INTO active_count, active_cycle
    FROM task_completions WHERE task_id = t_id AND revoked_at IS NULL;
  IF t.status = 'done' AND (active_count <> 1 OR active_cycle <> t.completion_cycle) THEN
    RAISE EXCEPTION 'task % is done but has no matching active completion', t_id USING ERRCODE = '23514';
  END IF;
  IF t.status <> 'done' AND active_count > 0 THEN
    RAISE EXCEPTION 'task % is not done but has an active completion', t_id USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER tasks_completion_consistency
  AFTER INSERT OR UPDATE ON tasks DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION pace_check_completion_consistency();
CREATE CONSTRAINT TRIGGER task_completions_consistency
  AFTER INSERT OR UPDATE ON task_completions DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION pace_check_completion_consistency();

CREATE TRIGGER task_completions_no_delete
  BEFORE DELETE ON task_completions
  FOR EACH ROW EXECUTE FUNCTION pace_forbid_modify();

-- ---------------------------------------------------------------- idempotency_keys
CREATE TABLE idempotency_keys (
  scope         text        NOT NULL CHECK (char_length(scope) BETWEEN 1 AND 100),
  key           text        NOT NULL CHECK (char_length(key) BETWEEN 8 AND 100),
  request_hash  text        NOT NULL,
  status_code   integer     NOT NULL CHECK (status_code BETWEEN 200 AND 599),
  response      jsonb       NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, key)
);
CREATE INDEX idempotency_keys_created_idx ON idempotency_keys (created_at);

-- ---------------------------------------------------------------- reviews
CREATE TABLE reviews (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id       uuid        NOT NULL REFERENCES plans (id) ON DELETE RESTRICT,
  period_start  date        NOT NULL,
  period_end    date        NOT NULL,
  snapshot      jsonb       NOT NULL,
  snapshot_at   timestamptz NOT NULL DEFAULT now(),
  went_well     text        NOT NULL CHECK (char_length(btrim(went_well)) BETWEEN 1 AND 2000),
  difficulties  text        NOT NULL CHECK (char_length(btrim(difficulties)) BETWEEN 1 AND 2000),
  improvement   text        NOT NULL CHECK (char_length(btrim(improvement)) BETWEEN 1 AND 1000),
  next_plan_id  uuid        NULL REFERENCES plans (id) ON DELETE RESTRICT,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reviews_period_chk CHECK (period_end >= period_start),
  CONSTRAINT reviews_next_plan_uq UNIQUE (next_plan_id),
  CONSTRAINT reviews_next_plan_not_self_chk CHECK (next_plan_id IS NULL OR next_plan_id <> plan_id),
  CONSTRAINT reviews_snapshot_object_chk CHECK (jsonb_typeof(snapshot) = 'object')
);
CREATE INDEX reviews_plan_idx ON reviews (plan_id, created_at DESC);
