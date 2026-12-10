import { Suspense } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { LoadingBlock, PageHeader, Section } from "@/components/ui/page";
import { formatDateTime } from "@/lib/time";
import { getAccount } from "@/server/account";
import { requirePageSession } from "@/server/session";
import { SESSION_TTL_SECONDS } from "@/server/auth";
import { DeleteAccountForm, PasswordChangeForm, RevokeOthersButton } from "@/components/account/AccountForms";
import { LogoutButton } from "@/components/shell/LogoutButton";

export const metadata = { title: "계정 설정" };

export default function AccountPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="계정 설정" description="계정 정보, 로그인 세션, 비밀번호, 내 데이터, 계정 삭제를 관리합니다." />
      <Suspense fallback={<LoadingBlock />}>
        <Account />
      </Suspense>
    </div>
  );
}

async function Account() {
  const s = await requirePageSession();
  const a = await getAccount(s.user.id, s.session.id);
  return (
    <>
      <Section title="계정 정보">
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-muted">표시명</dt><dd className="mt-0.5 font-medium">{a.user.name}</dd></div>
          <div><dt className="text-xs text-muted">이메일(로그인 아이디)</dt><dd className="mt-0.5 break-all font-medium">{a.user.email}</dd></div>
          <div><dt className="text-xs text-muted">가입</dt><dd className="num mt-0.5">{formatDateTime(a.user.createdAt)}</dd></div>
        </dl>
        <div className="mt-4"><LogoutButton className="btn-secondary btn-sm" /></div>
      </Section>

      <Section
        title="로그인 세션"
        description={`세션은 서버 DB 에 저장되며 로그인 후 ${SESSION_TTL_SECONDS / 3600}시간이 지나면 만료됩니다(자동 연장 없음). 로그아웃·비밀번호 변경 시 서버에서 폐기됩니다.`}
      >
        <ul className="divide-y divide-line text-sm" data-testid="session-list">
          {a.sessions.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                {x.current && <span className="mr-2 rounded bg-primary-soft px-1.5 py-0.5 text-xs font-semibold text-primary">현재 기기</span>}
                <span className="text-muted">{x.userAgent ?? "알 수 없는 기기"}</span>
              </span>
              <span className="num text-xs text-muted">로그인 {formatDateTime(x.createdAt)} · 만료 {formatDateTime(x.expiresAt)}</span>
            </li>
          ))}
        </ul>
        {a.sessions.length > 1 && <div className="mt-3"><RevokeOthersButton /></div>}
      </Section>

      <Section title="비밀번호 변경" description="현재 비밀번호를 확인한 뒤 바꿉니다. 바꾸면 이 기기를 포함한 모든 세션이 종료되어 다시 로그인해야 합니다.">
        <PasswordChangeForm />
      </Section>

      <Section title="내 데이터 내보내기" description="내 계획·수정 이력·할 일·완료 이력·실행 기록·회고·5일 관찰 기록을 JSON 파일 하나로 내려받습니다.">
        <Link href="/data" className="btn-secondary btn-sm"><Download className="size-3.5" aria-hidden /> 내보내기 화면으로</Link>
      </Section>

      <Section title="계정 삭제">
        <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-danger" data-testid="delete-warning">
          계정을 삭제하면 해당 계정의 계획, 할 일, 실행 기록, 회고 및 관찰 기록도 함께 삭제됩니다.
        </p>
        <p className="mt-2 text-sm text-muted">
          삭제한 계정과 기록은 되돌릴 수 없습니다. 먼저 <Link href="/data" className="font-semibold text-primary underline">내 데이터 내보내기</Link>로 파일을 받아 두세요.
        </p>
        <DeleteAccountForm />
      </Section>
    </>
  );
}
