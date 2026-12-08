import Link from "next/link";
import { PublicNotice } from "@/components/PublicNotice";
import { PageHeader, Section } from "@/components/ui/page";

export const metadata = { title: "실제 기록 입력 가이드" };

const steps = [
  {
    t: "1. 실제 계획 1개 등록",
    d: "지금 실제로 진행 중인 학습·프로젝트를 계획으로 등록합니다. 기간, 우선순위, 측정 가능한 성공 기준, 예상 시간(분)을 적습니다. 저장한 내용이 최초 계획(revision 1)으로 영구 보존됩니다.",
    href: "/plans/new",
    cta: "계획 추가",
  },
  {
    t: "2. 그 계획의 실제 할 일 5개 이상",
    d: "계획을 실제로 끝내기 위해 해야 하는 일을 5개 이상 등록합니다. 마감일·우선순위·예상 시간·태그를 정직하게 입력하세요. 예상 시간은 나중에 실제 시간과 비교됩니다.",
    href: "/tasks/new",
    cta: "할 일 추가",
  },
  {
    t: "3. 실제 실행 기록 3개 이상",
    d: "실제로 작업한 뒤 시작·종료 시각을 기록하거나 타이머를 사용합니다. 막힌 점이 있었다면 막힘 사유를 남깁니다. 실제로 하지 않은 시간을 만들어 넣지 마세요.",
    href: "/do",
    cta: "실행 기록",
  },
  {
    t: "4. 실제로 끝낸 할 일 완료 처리",
    d: "실제로 끝난 할 일만 ‘완료’를 누릅니다. 실수로 눌렀다면 ‘완료 취소’로 되돌릴 수 있고 이력은 남습니다.",
    href: "/tasks",
    cta: "할 일 목록",
  },
  {
    t: "5. 회고 작성과 다음 계획 반영",
    d: "회고·분석에서 집계(계획 수·완료·지연·막힘·예상/실제/차이)를 확인하고 회고를 저장합니다. 개선점 한 가지를 ‘다음 계획에 반영’ 버튼으로 새 계획에 연결합니다.",
    href: "/see",
    cta: "회고·분석",
  },
];

export default function GuidePage() {
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="실제 기록 입력 가이드" description="과제 제출에는 본인이 실제로 세우고 실행한 기록이 필요합니다. 아래 순서로 직접 입력하세요." />
      <PublicNotice />
      <ol className="space-y-3">
        {steps.map((s) => (
          <li key={s.t} className="card flex flex-wrap items-start justify-between gap-3 p-4">
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">{s.t}</h2>
              <p className="mt-1 text-sm text-muted">{s.d}</p>
            </div>
            <Link href={s.href} className="btn-secondary btn-sm">{s.cta}</Link>
          </li>
        ))}
      </ol>
      <Section title="입력하면 안 되는 것">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>실제로 하지 않은 실행 시간, 완료 상태, 막힘 사유 (평가 데이터의 진실성)</li>
          <li>이름·연락처·주소·학번 등 개인 식별 정보, 건강·금융 정보, 비밀번호나 키</li>
          <li>회사·팀의 비공개 정보 — 이 서비스는 링크를 아는 누구나 보고 수정할 수 있습니다</li>
        </ul>
      </Section>
      <Section title="제출 전 확인">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>대시보드의 계획 수·완료 수·지연 수·막힘 수·예상/실제/차이가 실제 데이터 기반으로 표시되는지</li>
          <li>각 값을 눌렀을 때 근거 기록의 합이 ‘일치’로 표시되는지</li>
          <li>회고 상세에서 ‘반영된 다음 계획’ 링크가 보이는지</li>
          <li><Link href="/data" className="text-primary underline">데이터 내보내기</Link>로 전체 JSON 을 받아 보관했는지</li>
        </ul>
      </Section>
    </div>
  );
}
