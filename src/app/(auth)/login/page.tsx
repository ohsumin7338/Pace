import { LoginForm } from "../AuthForms";

export const metadata = { title: "로그인" };

export default function LoginPage() {
  return (
    <>
      <LoginForm />
      <p className="mt-6 text-center text-xs leading-relaxed text-muted">
        기록은 로그인한 본인에게만 보입니다. 실습 서비스이므로 민감한 개인정보는 넣지 마세요.
      </p>
    </>
  );
}
