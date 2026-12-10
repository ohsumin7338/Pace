"use client";
import { useState } from "react";

async function send(path: string, method: string, body?: unknown) {
  const r = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
  return { ok: r.ok, status: r.status, message: json?.error?.message };
}

export function PasswordChangeForm() {
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const mismatch = confirm.length > 0 && confirm !== next;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mismatch || !cur || !next) return;
    setBusy(true);
    setMsg(null);
    const r = await send("/api/account/password", "POST", { currentPassword: cur, newPassword: next });
    setCur("");
    setNext("");
    setConfirm("");
    setBusy(false);
    if (r.ok) {
      window.location.replace("/login?changed=1");
      return;
    }
    setMsg(r.status === 429 ? "요청이 너무 많습니다. 잠시 후 다시 시도하세요." : (r.message ?? "비밀번호를 바꾸지 못했습니다."));
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3" aria-label="비밀번호 변경" noValidate>
      <div>
        <label htmlFor="pw-cur" className="field-label">현재 비밀번호</label>
        <input id="pw-cur" type="password" autoComplete="current-password" className="input" value={cur} onChange={(e) => setCur(e.target.value)} maxLength={128} />
      </div>
      <div>
        <label htmlFor="pw-new" className="field-label">새 비밀번호 (10~128자)</label>
        <input id="pw-new" type="password" autoComplete="new-password" className="input" value={next} onChange={(e) => setNext(e.target.value)} maxLength={128} />
      </div>
      <div>
        <label htmlFor="pw-confirm" className="field-label">새 비밀번호 확인</label>
        <input id="pw-confirm" type="password" autoComplete="new-password" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} maxLength={128} />
      </div>
      {mismatch && <p className="text-xs text-danger sm:col-span-3">새 비밀번호 확인이 일치하지 않습니다.</p>}
      {msg && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3">
        <button type="submit" className="btn-primary btn-sm" disabled={busy || mismatch || !cur || next.length < 10}>
          {busy ? "변경 중…" : "비밀번호 변경"}
        </button>
      </div>
    </form>
  );
}

export function RevokeOthersButton() {
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    await send("/api/account/sessions", "DELETE");
    window.location.reload();
  }
  return (
    <button type="button" className="btn-secondary btn-sm" onClick={go} disabled={busy}>
      {busy ? "종료 중…" : "이 기기 외 다른 세션 모두 종료"}
    </button>
  );
}

export function DeleteAccountForm() {
  const [pw, setPw] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (text !== "계정 삭제" || !pw) return;
    setBusy(true);
    setMsg(null);
    const r = await send("/api/account/delete", "POST", { password: pw, confirmText: text });
    setPw("");
    setBusy(false);
    if (r.ok) {
      window.location.replace("/login?deleted=1");
      return;
    }
    setMsg(r.message ?? "계정을 삭제하지 못했습니다.");
  }

  return (
    <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2" aria-label="계정 삭제" noValidate>
      <div>
        <label htmlFor="del-pw" className="field-label">비밀번호 재확인</label>
        <input id="del-pw" type="password" autoComplete="current-password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} maxLength={128} />
      </div>
      <div>
        <label htmlFor="del-text" className="field-label">확인 문구: 계정 삭제</label>
        <input id="del-text" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="계정 삭제" />
      </div>
      {msg && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger sm:col-span-2">{msg}</p>}
      <div className="sm:col-span-2">
        <button type="submit" className="btn-danger btn-sm" disabled={busy || text !== "계정 삭제" || !pw} data-testid="delete-account">
          {busy ? "삭제 중…" : "계정과 모든 기록 영구 삭제"}
        </button>
      </div>
    </form>
  );
}
