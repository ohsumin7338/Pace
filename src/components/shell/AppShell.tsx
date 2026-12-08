import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { BookOpenCheck, Database } from "lucide-react";
import { BottomNav, BottomNavView, SideNav, SideNavView } from "./nav";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2" aria-label="PACE 홈">
      <span className="grid size-8 place-items-center rounded-lg bg-primary text-[13px] font-bold tracking-tight text-accent">P</span>
      <span className="leading-tight">
        <span className="block text-[15px] font-bold tracking-[0.08em] text-ink">PACE</span>
        <span className="block text-[10.5px] text-muted">Plan · Do · See</span>
      </span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh md:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:shadow">
        본문으로 건너뛰기
      </a>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface px-3 py-5 md:flex">
        <div className="mb-7 px-2.5">
          <Logo />
        </div>
        <Suspense fallback={<SideNavView path="" />}>
          <SideNav />
        </Suspense>
        <p className="px-2.5 text-[11px] leading-relaxed text-muted">
          로그인 없는 공개 실습 서비스입니다.
          <br />
          민감한 내용은 저장하지 마세요.
        </p>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-surface/95 px-4 py-3 backdrop-blur md:hidden">
          <Logo />
          <div className="flex items-center gap-1">
            <Link href="/guide" className="btn-ghost btn-sm" aria-label="실제 기록 입력 가이드">
              <BookOpenCheck className="size-4" aria-hidden />
            </Link>
            <Link href="/data" className="btn-ghost btn-sm" aria-label="데이터 내보내기">
              <Database className="size-4" aria-hidden />
            </Link>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 md:px-8 md:pb-12 md:pt-8">
          {children}
        </main>
      </div>
      <Suspense fallback={<BottomNavView path="" />}>
        <BottomNav />
      </Suspense>
    </div>
  );
}
