import Link from "next/link";
import { ArrowRight, Clock3, FileSpreadsheet, ShieldAlert } from "lucide-react";
import { NewScreeningForm } from "@/components/new-screening-form";
import { ScorePill } from "@/components/score-pill";
import { StatusBadge } from "@/components/status-badge";
import { listScreenings } from "@/lib/screenings";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function Home() {
  const screenings = await listScreenings();
  const recentScreenings = screenings.slice(0, 5);

  return (
    <div className="space-y-6">
      <section className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-[32px] bg-[#0C4A6E] p-8 text-white shadow-[0_28px_80px_rgba(12,74,110,0.22)]">
          <p className="inline-flex rounded-full bg-white/12 px-3 py-1 text-xs font-semibold tracking-[0.14em] text-sky-100">
            批量简历筛选
          </p>
          <h2 className="mt-5 max-w-2xl text-4xl font-semibold tracking-tight">
            把 JD、简历和 AI 评分放进同一个招聘工作台。
          </h2>
          <p className="mt-4 max-w-2xl text-sm leading-8 text-sky-100/90">
            当前版本面向单管理员后台，支持手动粘贴岗位 JD、批量上传 PDF / DOCX 简历、统一评分排名、风险提示，以及历史任务回看。
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            <div className="rounded-[24px] border border-white/10 bg-white/10 p-4">
              <Clock3 className="h-5 w-5 text-sky-200" />
              <p className="mt-3 text-sm font-medium text-white">历史任务留存</p>
              <p className="mt-1 text-xs leading-6 text-sky-100/80">
                每次筛选都会保存结果，方便以后继续追加简历和回看复盘。
              </p>
            </div>
            <div className="rounded-[24px] border border-white/10 bg-white/10 p-4">
              <FileSpreadsheet className="h-5 w-5 text-sky-200" />
              <p className="mt-3 text-sm font-medium text-white">统一排名</p>
              <p className="mt-1 text-xs leading-6 text-sky-100/80">
                所有候选人按同一份 JD 统一打分，减少人工口径漂移。
              </p>
            </div>
            <div className="rounded-[24px] border border-white/10 bg-white/10 p-4">
              <ShieldAlert className="h-5 w-5 text-sky-200" />
              <p className="mt-3 text-sm font-medium text-white">风险提示</p>
              <p className="mt-1 text-xs leading-6 text-sky-100/80">
                直接标出信息缺失、简历疑点和建议追问方向。
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-[32px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-[#0C4A6E]">最近任务</h2>
              <p className="mt-1 text-sm text-slate-500">
                可直接回到最近一次筛选结果继续查看。
              </p>
            </div>
            <Link
              href="/screenings"
              className="inline-flex items-center gap-1 text-sm font-medium text-[#0369A1]"
            >
              查看全部
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {recentScreenings.length === 0 ? (
            <div className="mt-6 rounded-[24px] border border-dashed border-slate-200 bg-slate-50 p-6 text-sm leading-7 text-slate-500">
              还没有历史任务。创建第一批筛选任务后，这里会显示最近结果。
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              {recentScreenings.map((screening) => {
                const analyzedCount = screening.resumes.filter((resume) => resume.analysis).length;
                const bestScore = screening.resumes.reduce((best, resume) => {
                  return Math.max(best, resume.analysis?.overallScore ?? 0);
                }, 0);

                return (
                  <Link
                    key={screening.id}
                    href={`/screenings/${screening.id}`}
                    className="block rounded-[24px] border border-slate-100 bg-slate-50 px-4 py-4 transition hover:border-sky-100 hover:bg-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-700">
                          {screening.title}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          {formatDate(screening.createdAt)}
                        </p>
                      </div>
                      <StatusBadge status={screening.status} />
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-500">
                      <span>{screening.totalResumes} 份简历</span>
                      <span>{analyzedCount} 份已分析</span>
                      {bestScore > 0 ? <ScorePill score={bestScore} /> : null}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <NewScreeningForm />
    </div>
  );
}
