import { Eye, PencilLine } from "lucide-react";

/** 공식 과제 요구 문구(C82) — 문장을 변경하지 말 것 */
export const OFFICIAL_PUBLIC_NOTICE = "지금은 로그인이 없어 링크를 아는 사람은 누구나 볼 수 있습니다. 남이 봐도 괜찮은 내용만 넣으세요";

export function PublicNotice() {
  return (
    <section aria-label="공개 안내" className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-3">
      <p className="flex items-start gap-2 text-sm font-semibold text-ink" data-testid="official-notice">
        <Eye className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        <span>{OFFICIAL_PUBLIC_NOTICE}</span>
      </p>
      <p className="mt-1.5 flex items-start gap-2 text-[13px] text-ink/80">
        <PencilLine className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        <span>
          또한 접근 제어가 없으므로 링크를 아는 사람은 누구나 계획·할 일·실행 기록·회고를 <strong>수정하거나 삭제</strong>할 수 있습니다.
          이름·연락처·건강·금융 정보 등 민감한 기록은 넣지 마세요.
        </span>
      </p>
    </section>
  );
}
