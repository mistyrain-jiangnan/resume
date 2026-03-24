"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Inbox, LoaderCircle, Trash2 } from "lucide-react";
import { ScorePill } from "@/components/score-pill";
import { StatusBadge } from "@/components/status-badge";
import { formatDate } from "@/lib/utils";

type ScreeningListItem = {
  id: string;
  title: string;
  jdText: string;
  status: string;
  totalResumes: number;
  processedResumes: number;
  failedResumes: number;
  createdAt: string;
  resumes: Array<{
    analysis: null | {
      overallScore: number;
    };
  }>;
};

export function ScreeningsHistoryList({
  initialScreenings,
}: {
  initialScreenings: ScreeningListItem[];
}) {
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function handleDelete(screening: ScreeningListItem) {
    const confirmed = window.confirm(
      `确认删除“${screening.title}”吗？该任务下的简历、分析结果和排名都会被永久删除。`,
    );

    if (!confirmed) {
      return;
    }

    setDeletingId(screening.id);
    setError("");

    try {
      const response = await fetch(`/api/screenings/${screening.id}`, {
        method: "DELETE",
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "删除历史任务失败。");
      }

      router.refresh();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "删除历史任务失败。",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <>
      {error ? (
        <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      ) : null}

      {initialScreenings.length === 0 ? (
        <div className="mt-8 rounded-[28px] border border-dashed border-slate-200 bg-slate-50 p-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white text-slate-400">
            <Inbox className="h-6 w-6" />
          </div>
          <p className="mt-4 text-base font-medium text-slate-700">还没有历史任务</p>
          <p className="mt-2 text-sm leading-7 text-slate-500">
            创建第一批简历筛选任务后，这里会保存所有历史结果。
          </p>
        </div>
      ) : (
        <div className="mt-8 overflow-hidden rounded-[28px] border border-slate-100">
          <div className="hidden grid-cols-[minmax(0,1.1fr)_160px_110px_110px_110px_120px_110px] gap-4 bg-slate-50 px-5 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-slate-400 lg:grid">
            <span>任务</span>
            <span>创建时间</span>
            <span>简历数</span>
            <span>已完成</span>
            <span>失败</span>
            <span>状态</span>
            <span>操作</span>
          </div>

          <div className="divide-y divide-slate-100">
            {initialScreenings.map((screening) => {
              const topScore = screening.resumes.reduce((best, resume) => {
                return Math.max(best, resume.analysis?.overallScore ?? 0);
              }, 0);

              return (
                <div
                  key={screening.id}
                  className="grid gap-4 px-5 py-4 lg:grid-cols-[minmax(0,1.1fr)_160px_110px_110px_110px_120px_110px] lg:items-center"
                >
                  <Link
                    href={`/screenings/${screening.id}`}
                    className="min-w-0 rounded-2xl transition hover:bg-sky-50 lg:-mx-3 lg:px-3 lg:py-2"
                  >
                    <p className="truncate text-sm font-semibold text-slate-700">
                      {screening.title}
                    </p>
                    <p className="mt-1 truncate text-xs text-slate-400">
                      {screening.jdText.slice(0, 72)}
                      {screening.jdText.length > 72 ? "..." : ""}
                    </p>
                    {topScore > 0 ? (
                      <div className="mt-3">
                        <ScorePill score={topScore} />
                      </div>
                    ) : null}
                  </Link>

                  <span className="text-sm text-slate-500">
                    {formatDate(screening.createdAt)}
                  </span>
                  <span className="font-mono text-sm text-slate-600">
                    {screening.totalResumes}
                  </span>
                  <span className="font-mono text-sm text-slate-600">
                    {screening.processedResumes}
                  </span>
                  <span className="font-mono text-sm text-rose-600">
                    {screening.failedResumes}
                  </span>
                  <div>
                    <StatusBadge status={screening.status} />
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => void handleDelete(screening)}
                      disabled={deletingId === screening.id}
                      className="inline-flex h-10 items-center gap-2 rounded-2xl border border-rose-200 px-4 text-sm font-medium text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400"
                    >
                      {deletingId === screening.id ? (
                        <>
                          <LoaderCircle className="h-4 w-4 animate-spin" />
                          删除中
                        </>
                      ) : (
                        <>
                          <Trash2 className="h-4 w-4" />
                          删除
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
