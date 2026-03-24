import {
  BarChart3,
  BriefcaseBusiness,
  CircleAlert,
  Sparkles,
  Trophy,
} from "lucide-react";
import { ScorePill } from "@/components/score-pill";
import { StatusBadge } from "@/components/status-badge";
import { listScreenings } from "@/lib/screenings";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

function average(values: number[]) {
  if (values.length === 0) {
    return null;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export default async function OverviewPage() {
  const screenings = await listScreenings();
  const analyzedResumes = screenings.flatMap((screening) =>
    screening.resumes.filter((resume) => resume.analysis),
  );
  const scores = analyzedResumes
    .map((resume) => resume.analysis?.overallScore ?? null)
    .filter((score): score is number => score !== null);
  const failedResumes = screenings.reduce(
    (count, screening) => count + screening.failedResumes,
    0,
  );
  const completedJobs = screenings.filter(
    (screening) =>
      screening.status === "COMPLETED" ||
      screening.status === "COMPLETED_WITH_ERRORS",
  ).length;
  const topCandidates = analyzedResumes
    .toSorted(
      (left, right) =>
        (right.analysis?.overallScore ?? 0) - (left.analysis?.overallScore ?? 0),
    )
    .slice(0, 5);
  const statusGroups = [
    {
      label: "进行中任务",
      value: screenings.filter(
        (screening) =>
          screening.status === "PENDING" || screening.status === "PROCESSING",
      ).length,
      tone: "text-sky-700 bg-sky-50",
    },
    {
      label: "已完成任务",
      value: completedJobs,
      tone: "text-emerald-700 bg-emerald-50",
    },
    {
      label: "异常任务",
      value: screenings.filter(
        (screening) =>
          screening.status === "FAILED" ||
          screening.status === "COMPLETED_WITH_ERRORS",
      ).length,
      tone: "text-amber-700 bg-amber-50",
    },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-[32px] bg-[#0C4A6E] p-8 text-white shadow-[0_28px_80px_rgba(12,74,110,0.22)]">
        <p className="inline-flex rounded-full bg-white/12 px-3 py-1 text-xs font-semibold tracking-[0.14em] text-sky-100">
          Screening Overview
        </p>
        <h2 className="mt-5 text-4xl font-semibold tracking-tight">数据概览</h2>
        <p className="mt-4 max-w-3xl text-sm leading-8 text-sky-100/90">
          这里汇总最近筛选任务的处理量、平均得分、异常情况和高匹配候选人，方便你先看整体，再进入单个任务细查。
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">筛选任务数</p>
            <BriefcaseBusiness className="h-5 w-5 text-[#0369A1]" />
          </div>
          <p className="mt-4 font-mono text-4xl font-semibold text-[#0C4A6E]">
            {screenings.length}
          </p>
        </div>

        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">已分析简历</p>
            <BarChart3 className="h-5 w-5 text-[#0369A1]" />
          </div>
          <p className="mt-4 font-mono text-4xl font-semibold text-[#0C4A6E]">
            {analyzedResumes.length}
          </p>
        </div>

        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">平均得分</p>
            <Sparkles className="h-5 w-5 text-[#0369A1]" />
          </div>
          <p className="mt-4 font-mono text-4xl font-semibold text-[#0C4A6E]">
            {average(scores)?.toFixed(1) ?? "--"}
          </p>
        </div>

        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">异常简历</p>
            <CircleAlert className="h-5 w-5 text-rose-500" />
          </div>
          <p className="mt-4 font-mono text-4xl font-semibold text-rose-600">
            {failedResumes}
          </p>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <h2 className="text-xl font-semibold text-[#0C4A6E]">任务状态分布</h2>
          <div className="mt-6 space-y-3">
            {statusGroups.map((group) => (
              <div
                key={group.label}
                className="flex items-center justify-between rounded-[22px] border border-slate-100 bg-slate-50 px-4 py-4"
              >
                <span className="text-sm font-medium text-slate-700">{group.label}</span>
                <span className={`rounded-full px-3 py-1 text-sm font-semibold ${group.tone}`}>
                  {group.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center gap-2 text-xl font-semibold text-[#0C4A6E]">
            <Trophy className="h-5 w-5 text-amber-500" />
            候选人高分榜
          </div>

          {topCandidates.length === 0 ? (
            <div className="mt-6 rounded-[24px] border border-dashed border-slate-200 bg-slate-50 p-8 text-sm text-slate-500">
              还没有可用于统计的分析结果。
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              {topCandidates.map((resume, index) => (
                <div
                  key={resume.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-slate-100 bg-slate-50 px-4 py-4"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
                      TOP {index + 1}
                    </p>
                    <p className="mt-1 truncate text-sm font-semibold text-slate-700">
                      {resume.candidateName || resume.fileName}
                    </p>
                    <p className="mt-1 truncate text-xs text-slate-400">{resume.fileName}</p>
                  </div>

                  <div className="flex items-center gap-3">
                    <ScorePill score={resume.analysis!.overallScore} />
                    <span className="text-sm text-slate-500">
                      {resume.analysis!.matchLevel}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
        <h2 className="text-xl font-semibold text-[#0C4A6E]">最近任务</h2>
        {screenings.length === 0 ? (
          <div className="mt-6 rounded-[24px] border border-dashed border-slate-200 bg-slate-50 p-8 text-sm text-slate-500">
            暂无历史任务。
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {screenings.slice(0, 8).map((screening) => (
              <div
                key={screening.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-slate-100 bg-slate-50 px-4 py-4"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-700">
                    {screening.title}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {formatDate(screening.createdAt)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {typeof screening.averageScore === "number" ? (
                    <ScorePill score={Math.round(screening.averageScore)} />
                  ) : null}
                  <span className="text-sm text-slate-500">
                    {screening.processedResumes}/{screening.totalResumes} 已处理
                  </span>
                  <StatusBadge status={screening.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
