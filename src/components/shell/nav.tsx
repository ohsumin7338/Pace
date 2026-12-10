"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpenCheck, CalendarRange, Database, FlaskConical, LayoutDashboard, ListChecks, PlayCircle, LineChart, UserRound } from "lucide-react";

export const NAV = [
  { href: "/", label: "대시보드", short: "홈", icon: LayoutDashboard },
  { href: "/plans", label: "계획", short: "계획", icon: CalendarRange, step: "Plan" },
  { href: "/tasks", label: "할 일", short: "할 일", icon: ListChecks, step: "Plan" },
  { href: "/do", label: "실행 기록", short: "실행", icon: PlayCircle, step: "Do" },
  { href: "/see", label: "회고·분석", short: "회고", icon: LineChart, step: "See" },
] as const;
export const NAV_EXTRA = [
  { href: "/lab", label: "5일 관찰 LAB", icon: FlaskConical },
  { href: "/account", label: "계정 설정", icon: UserRound },
  { href: "/data", label: "내 데이터 내보내기", icon: Database },
  { href: "/guide", label: "기록 입력 가이드", icon: BookOpenCheck },
] as const;

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
}

export function SideNav() {
  return <SideNavView path={usePathname()} />;
}

/** usePathname 없이도 렌더 가능한 정적 버전 (Suspense fallback 용) */
export function SideNavView({ path }: { path: string }) {
  return (
    <nav aria-label="주 메뉴" className="flex flex-1 flex-col gap-6">
      <ul className="space-y-0.5">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                  active ? "bg-primary-soft font-semibold text-primary" : "text-muted hover:bg-bg hover:text-ink"
                }`}
              >
                <Icon className="size-[18px]" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
      <ul className="space-y-0.5 border-t border-line pt-4">
        {NAV_EXTRA.map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors ${
                  active ? "bg-primary-soft font-semibold text-primary" : "text-muted hover:bg-bg hover:text-ink"
                }`}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function BottomNav() {
  return <BottomNavView path={usePathname()} />;
}

export function BottomNavView({ path }: { path: string }) {
  return (
    <nav aria-label="주 메뉴" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur md:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {NAV.map(({ href, short, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${active ? "font-semibold text-primary" : "text-muted"}`}
              >
                <Icon className="size-5" aria-hidden />
                {short}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
