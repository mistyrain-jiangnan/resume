import Link from "next/link";
import { ScreeningsHistoryList } from "@/components/screenings-history-list";
import { listScreenings } from "@/lib/screenings";

export const dynamic = "force-dynamic";

export default async function ScreeningsPage() {
  const screenings = await listScreenings();

  return (
    <div className="rounded-[32px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#0C4A6E]">
            历史筛选任务
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            回看过去的 JD、排名结果、风险提示和失败文件。
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex h-11 items-center rounded-2xl bg-[#0369A1] px-5 text-sm font-semibold text-white transition hover:bg-[#075985]"
        >
          新建任务
        </Link>
      </div>
      <ScreeningsHistoryList
        initialScreenings={JSON.parse(JSON.stringify(screenings))}
      />
    </div>
  );
}
