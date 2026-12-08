import { Suspense } from "react";
import { connection } from "next/server";
import { Download, ShieldCheck } from "lucide-react";
import { LoadingBlock, PageHeader, Section } from "@/components/ui/page";
import { getPool } from "@/db/client";

export const metadata = { title: "데이터 내보내기" };

export default function DataPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="데이터 내보내기" description="서버 DB 의 전체 데이터를 하나의 JSON 파일로 내려받습니다." />
      <Section title="전체 데이터 (JSON 1개 파일)">
        <p className="text-sm text-muted">
          계획, 계획 수정 이력(최초 계획 포함), 할 일(삭제 표시 포함), 태그, 실행 기록, 완료 이력, 회고와 다음 계획 관계를 기본키·외래키 그대로 포함합니다.
          시각은 UTC ISO 8601, 날짜는 한국 날짜, 시간은 분 단위입니다.
        </p>
        <a href="/api/export" className="btn-primary mt-4" download data-testid="export-link">
          <Download className="size-4" aria-hidden /> 전체 데이터 내보내기
        </a>
        <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden /> DB 접속 문자열, 환경변수, 서버 비밀값은 포함되지 않습니다. 구조 설명은 저장소의 contracts/pds-schema-v2.json 에 있습니다.
        </p>
      </Section>
      <Suspense fallback={<LoadingBlock label="DB 현황을 불러오는 중…" />}>
        <Counts />
      </Suspense>
    </div>
  );
}

async function Counts() {
  await connection();
  const { rows } = await getPool().query(`select
    (select count(*) from plans)::int plans,
    (select count(*) from plan_revisions)::int plan_revisions,
    (select count(*) from tasks where deleted_at is null)::int tasks,
    (select count(*) from tasks where deleted_at is not null)::int tasks_deleted,
    (select count(*) from execution_logs where deleted_at is null)::int execution_logs,
    (select count(*) from task_completions)::int task_completions,
    (select count(*) from reviews)::int reviews`);
  const c = rows[0];
  const items: [string, number][] = [
    ["계획", c.plans],
    ["계획 수정 이력", c.plan_revisions],
    ["할 일", c.tasks],
    ["삭제 표시된 할 일", c.tasks_deleted],
    ["실행 기록", c.execution_logs],
    ["완료 이력", c.task_completions],
    ["회고", c.reviews],
  ];
  return (
    <Section title="현재 서버 DB 기록 수">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(([k, v]) => (
          <div key={k} className="rounded-lg bg-bg px-3 py-2">
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="num text-lg font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
