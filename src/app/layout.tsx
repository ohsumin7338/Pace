import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { AppShell } from "@/components/shell/AppShell";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "PACE · 오늘의 실행이 내일의 계획이 됩니다", template: "%s · PACE" },
  description: "계획·실행·회고 데이터를 연결해 계획과 실행의 차이를 분석하는 Plan-Do-See 다이어리",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#275C4D", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${inter.variable} antialiased`}>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
