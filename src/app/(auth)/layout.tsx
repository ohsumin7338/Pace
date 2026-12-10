import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main" className="grid min-h-dvh place-items-center bg-bg px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="grid size-11 place-items-center rounded-xl bg-primary text-base font-bold text-accent">P</span>
          <p className="mt-3 text-lg font-bold tracking-[0.08em] text-ink">PACE</p>
          <p className="mt-1 text-sm text-muted">오늘의 실행이 내일의 계획이 됩니다.</p>
        </div>
        {children}
      </div>
    </main>
  );
}
