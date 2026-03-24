import type { Metadata } from "next";
import { JetBrains_Mono, Noto_Sans_SC } from "next/font/google";
import Link from "next/link";
import { SidebarNav } from "@/components/sidebar-nav";
import "./globals.css";

const notoSansSc = Noto_Sans_SC({
  variable: "--font-app-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-app-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Resume AI",
  description: "AI resume screening dashboard",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="zh-CN"
      suppressHydrationWarning
      className={`${notoSansSc.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body suppressHydrationWarning className="min-h-full">
        <div className="relative min-h-dvh bg-[radial-gradient(circle_at_top_left,_rgba(14,165,233,0.15),_transparent_28%),radial-gradient(circle_at_bottom_right,_rgba(22,163,74,0.10),_transparent_22%),linear-gradient(180deg,_#f4fbff_0%,_#edf7fb_100%)]">
          <div className="mx-auto grid min-h-dvh max-w-[1600px] lg:grid-cols-[280px_minmax(0,1fr)]">
            <aside className="border-b border-white/60 bg-white/60 px-5 py-6 backdrop-blur-xl lg:border-r lg:border-b-0 lg:px-6">
              <div className="flex items-center justify-between gap-3 lg:block">
                <Link href="/" className="inline-flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0C4A6E] text-sm font-bold text-white shadow-[0_12px_30px_rgba(12,74,110,0.18)]">
                    RA
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#0C4A6E]">Resume AI</p>
                    <p className="text-xs text-slate-500">招聘筛选工作台</p>
                  </div>
                </Link>
              </div>

              <div className="mt-8 hidden lg:block">
                <SidebarNav />
              </div>

              <div className="mt-8 hidden rounded-[24px] bg-[#0C4A6E] p-5 text-white lg:block">
                <p className="text-sm text-sky-100">当前目标</p>
                <p className="mt-3 text-lg font-semibold leading-8">
                  让 HR 在一个任务里完成 JD 录入、批量分析、统一排名，以及后续追加简历后的再次筛选。
                </p>
              </div>
            </aside>

            <div className="min-w-0 px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
              <header className="mb-6 rounded-[28px] border border-white/80 bg-white/70 px-5 py-4 shadow-[0_20px_60px_rgba(14,65,98,0.08)] backdrop-blur-xl">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">
                      AI Resume Screening
                    </p>
                    <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#0C4A6E]">
                      招聘决策后台
                    </h1>
                  </div>
                  <div className="rounded-full bg-sky-50 px-4 py-2 text-sm text-slate-600">
                    单管理员模式 · Codex API 分析链路
                  </div>
                </div>
              </header>

              {children}
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
