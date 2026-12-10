import { AppShell } from "@/components/shell/AppShell";

// 로그인 후 영역. 실제 접근 판정은 각 화면의 데이터 컴포넌트가 requirePageUser() 로 서버에서 수행한다.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
