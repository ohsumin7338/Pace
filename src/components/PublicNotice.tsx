import { LockKeyhole, ShieldAlert } from "lucide-react";

/** T07 실제 보안 상태 안내 — 적용하지 않은 기능을 적용했다고 쓰지 않는다 */
export const PRIVACY_NOTICE = "로그인한 본인만 자신의 계획·할 일·실행 기록·회고·관찰 기록을 보고 고칠 수 있습니다.";

export function PublicNotice() {
  return (
    <section aria-label="보안 안내" className="rounded-xl border border-line bg-surface px-4 py-3">
      <p className="flex items-start gap-2 text-sm font-semibold text-ink" data-testid="privacy-notice">
        <LockKeyhole className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <span>{PRIVACY_NOTICE}</span>
      </p>
      <p className="mt-1.5 flex items-start gap-2 text-[13px] text-muted">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        <span>
          이메일 소유 확인, 비밀번호 재설정, 2단계 인증은 아직 없습니다. 실습 서비스이므로 이름·연락처·건강·금융 정보 같은 민감한 기록은 넣지 마세요.
        </span>
      </p>
    </section>
  );
}
