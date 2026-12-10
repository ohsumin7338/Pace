"use client";
import { useState } from "react";
import { LogOut } from "lucide-react";

/** 로그아웃: 서버가 sessions 행을 지우고 쿠키를 삭제 → 전체 페이지 이동으로 클라이언트 캐시도 비움 */
export function LogoutButton({ className = "btn-ghost btn-sm" }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    } finally {
      window.location.replace("/login");
    }
  }
  return (
    <button type="button" onClick={logout} disabled={busy} className={className} data-testid="logout">
      <LogOut className="size-3.5" aria-hidden /> {busy ? "로그아웃 중…" : "로그아웃"}
    </button>
  );
}
