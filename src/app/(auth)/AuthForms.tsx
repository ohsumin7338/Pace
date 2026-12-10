"use client";
import Link from "next/link";
import { useState } from "react";

/** 로그인 실패 안내는 계정 없음·비밀번호 틀림 모두 같은 문구(T07-C99) */
export const LOGIN_FAILED = "이메일 또는 비밀번호가 올바르지 않습니다.";
const TOO_MANY = "요청이 너무 많습니다. 잠시 후 다시 시도하세요.";
const PW_MIN = 10;
const PW_MAX = 128;

async function post(path: string, body: unknown) {
  return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await post("/api/auth/sign-in/email", { email: email.trim().toLowerCase(), password });
      if (r.ok) {
        window.location.replace("/");
        return;
      }
      setMsg(r.status === 429 ? TOO_MANY : LOGIN_FAILED);
    } catch {
      setMsg("서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.");
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-6" aria-label="로그인" noValidate>
      <h1 className="text-lg font-semibold text-ink">로그인</h1>
      <div>
        <label htmlFor="login-email" className="field-label">이메일</label>
        <input id="login-email" type="email" autoComplete="username" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
      </div>
      <div>
        <label htmlFor="login-password" className="field-label">비밀번호</label>
        <input id="login-password" type="password" autoComplete="current-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} required maxLength={PW_MAX} />
      </div>
      {msg && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" data-testid="login-error">{msg}</p>}
      <button type="submit" className="btn-primary w-full justify-center" disabled={busy || !email || !password}>
        {busy ? "확인 중…" : "로그인"}
      </button>
      <p className="text-center text-sm text-muted">
        계정이 없나요? <Link href="/signup" className="font-semibold text-primary underline-offset-2 hover:underline">회원가입</Link>
      </p>
    </form>
  );
}

export function SignupForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const problems: string[] = [];
  if (name && name.trim().length > 40) problems.push("표시명은 40자 이하로 입력하세요.");
  if (password && password.length < PW_MIN) problems.push(`비밀번호는 ${PW_MIN}자 이상이어야 합니다.`);
  if (password.length > PW_MAX) problems.push(`비밀번호는 ${PW_MAX}자 이하여야 합니다.`);
  if (confirm && confirm !== password) problems.push("비밀번호 확인이 일치하지 않습니다.");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (problems.length || !name.trim() || !email.trim() || !password || password !== confirm) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await post("/api/auth/sign-up/email", { name: name.trim(), email: email.trim().toLowerCase(), password });
      if (r.ok) {
        window.location.replace("/");
        return;
      }
      const body = (await r.json().catch(() => null)) as { code?: string } | null;
      if (r.status === 429) setMsg(TOO_MANY);
      else if (body?.code === "USER_ALREADY_EXISTS" || body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL")
        setMsg("이미 가입된 이메일입니다. 로그인하거나 다른 이메일을 사용하세요.");
      else if (body?.code === "INVALID_EMAIL") setMsg("이메일 형식이 올바르지 않습니다.");
      else if (body?.code === "PASSWORD_TOO_SHORT") setMsg(`비밀번호는 ${PW_MIN}자 이상이어야 합니다.`);
      else if (body?.code === "PASSWORD_TOO_LONG") setMsg(`비밀번호는 ${PW_MAX}자 이하여야 합니다.`);
      else setMsg("가입하지 못했습니다. 입력값을 확인하세요.");
    } catch {
      setMsg("서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-6" aria-label="회원가입" noValidate>
      <h1 className="text-lg font-semibold text-ink">회원가입</h1>
      <div>
        <label htmlFor="su-name" className="field-label">표시명</label>
        <input id="su-name" className="input" autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />
      </div>
      <div>
        <label htmlFor="su-email" className="field-label">이메일</label>
        <input id="su-email" type="email" autoComplete="username" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
        <p className="mt-1 text-xs text-muted">앞뒤 공백을 지우고 소문자로 저장합니다. 같은 이메일로는 한 번만 가입할 수 있습니다.</p>
      </div>
      <div>
        <label htmlFor="su-password" className="field-label">비밀번호</label>
        <input id="su-password" type="password" autoComplete="new-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={PW_MIN} maxLength={PW_MAX} />
        <p className="mt-1 text-xs text-muted">{PW_MIN}~{PW_MAX}자. 긴 문장형 비밀번호도 그대로 저장됩니다.</p>
      </div>
      <div>
        <label htmlFor="su-confirm" className="field-label">비밀번호 확인</label>
        <input id="su-confirm" type="password" autoComplete="new-password" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} required maxLength={PW_MAX} />
      </div>
      {problems.length > 0 && (
        <ul className="space-y-0.5 text-xs text-danger" aria-live="polite">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      {msg && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" data-testid="signup-error">{msg}</p>}
      <button
        type="submit"
        className="btn-primary w-full justify-center"
        disabled={busy || problems.length > 0 || !name.trim() || !email.trim() || !password || password !== confirm}
      >
        {busy ? "가입 중…" : "가입하기"}
      </button>
      <p className="text-center text-sm text-muted">
        이미 계정이 있나요? <Link href="/login" className="font-semibold text-primary underline-offset-2 hover:underline">로그인</Link>
      </p>
    </form>
  );
}
