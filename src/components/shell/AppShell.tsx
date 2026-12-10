import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { FlaskConical, UserRound } from "lucide-react";
import { readSession } from "@/server/session";
import { headers } from "next/headers";
import { LogoutButton } from "./LogoutButton";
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
        <Suspense fallback={<div className="h-16" />}>
          <UserBox />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-surface/95 px-4 py-3 backdrop-blur md:hidden">
          <Logo />
          <div className="flex items-center gap-1">
            <Link href="/lab" className="btn-ghost btn-sm" aria-label="5일 관찰 LAB">
              <FlaskConical className="size-4" aria-hidden />
            </Link>
            <Link href="/account" className="btn-ghost btn-sm" aria-label="계정 설정">
              <UserRound className="size-4" aria-hidden />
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

/** 로그인 사용자 표시 + 로그아웃 (세션은 요청마다 서버에서 확인) */
async function UserBox() {
  const s = await readSession(await headers());
  if (!s) return null;
  return (
    <div className="mt-4 border-t border-line px-2.5 pt-4">
      <p className="truncate text-sm font-semibold text-ink" data-testid="current-user">{s.user.name}</p>
      <p className="truncate text-xs text-muted">{s.user.email}</p>
      <div className="mt-3 flex gap-2">
        <Link href="/account" className="btn-secondary btn-sm">계정 설정</Link>
        <LogoutButton />
      </div>
    </div>
  );
}
