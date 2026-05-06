"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ChevronRight,
  FileUp,
  LoaderCircle,
  RefreshCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { ScorePill } from "@/components/score-pill";
import { StatusBadge } from "@/components/status-badge";
import { cn, formatDate } from "@/lib/utils";

type RuleCheck = {
  item: string;
  conclusion: "命中" | "未命中" | "待核验";
  reason: string;
};

type RiskGroup = {
  info_missing: string[];
  job_mismatch: string[];
  to_verify: string[];
};

type Analysis = {
  overallScore: number;
  matchLevel: string;
  summary: string;
  strengths: string[];
  risks: RiskGroup;
  hardRejectChecks: RuleCheck[];
  bonusMatches: RuleCheck[];
  interviewQuestions: string[];
  recommendation: string;
  analysisModel: string;
  candidateProfile: {
    education?: string;
    years_of_experience?: number;
    skills?: string[];
  };
  dimensions: Array<{
    id: string;
    dimensionName: string;
    score: number;
    reason: string;
  }>;
};

type Resume = {
  id: string;
  fileName: string;
  parseStatus: string;
  duplicateOfResumeId: string | null;
  candidateName: string | null;
  candidateEmail: string | null;
  candidatePhone: string | null;
  errorMessage: string | null;
  analysis: Analysis | null;
};

type Screening = {
  id: string;
  title: string;
  jdText: string;
  hardRejectCriteria: string | null;
  bonusCriteria: string | null;
  status: string;
  totalResumes: number;
  processedResumes: number;
  failedResumes: number;
  averageScore: number | null;
  highMatchCount: number;
  createdAt: string;
  resumes: Resume[];
};

type FilterMode = "all" | "high" | "risk" | "recommended";

const pendingResumeStatuses = new Set(["UPLOADED", "EXTRACTING", "EXTRACTED", "ANALYZING"]);
const failedResumeStatuses = new Set(["PARSE_FAILED", "ANALYSIS_FAILED"]);
const duplicateResumeStatuses = new Set(["DUPLICATE_SKIPPED"]);

async function fetchScreening(id: string) {
  const response = await fetch(`/api/screenings/${id}`, { cache: "no-store" });
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error ?? "加载筛选任务失败。");
  }

  return payload.screening as Screening;
}

function recommendationTone(recommendation: string) {
  if (recommendation.includes("优先")) return "bg-emerald-100 text-emerald-700";
  if (recommendation.includes("一面")) return "bg-sky-100 text-sky-700";
  if (recommendation.includes("保留")) return "bg-amber-100 text-amber-700";
  return "bg-rose-100 text-rose-700";
}

function hasRisk(risks: RiskGroup) {
  return risks.info_missing.length + risks.job_mismatch.length + risks.to_verify.length > 0;
}

function checkTone(conclusion: RuleCheck["conclusion"], kind: "reject" | "bonus") {
  if (conclusion === "待核验") return "bg-amber-100 text-amber-700";
  if (kind === "reject") {
    return conclusion === "命中"
      ? "bg-rose-100 text-rose-700"
      : "bg-emerald-100 text-emerald-700";
  }
  return conclusion === "命中"
    ? "bg-emerald-100 text-emerald-700"
    : "bg-slate-100 text-slate-700";
}

function SectionCard({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]", className)}>
      <div className="mb-4">
        <h2 className="text-xl font-semibold text-[#0C4A6E]">{title}</h2>
        {description ? <p className="mt-1 text-sm text-slate-500">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function RuleList({
  items,
  kind,
  emptyText,
}: {
  items: RuleCheck[];
  kind: "reject" | "bonus";
  emptyText: string;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-slate-500">{emptyText}</p>;
  }

  return (
    <div className="space-y-3">
      {items.map((item, index) => (
        <div key={`${item.item}-${index}`} className="rounded-2xl bg-white px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold text-slate-700">{item.item}</p>
            <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", checkTone(item.conclusion, kind))}>
              {item.conclusion}
            </span>
          </div>
          <p className="mt-2 text-sm leading-7 text-slate-600">{item.reason}</p>
        </div>
      ))}
    </div>
  );
}

export function ScreeningLiveView({
  screeningId,
  initialScreening,
}: {
  screeningId: string;
  initialScreening: Screening;
}) {
  const searchParams = useSearchParams();
  const [screening, setScreening] = useState(initialScreening);
  const [selectedResumeId, setSelectedResumeId] = useState<string | null>(
    initialScreening.resumes.find((resume) => resume.analysis)?.id ?? null,
  );
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [isStarting, setIsStarting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refreshScreening = useCallback(async () => {
    setScreening(await fetchScreening(screeningId));
  }, [screeningId]);

  useEffect(() => {
    if (!screening.resumes.some((resume) => resume.id === selectedResumeId && resume.analysis)) {
      setSelectedResumeId(screening.resumes.find((resume) => resume.analysis)?.id ?? null);
    }
  }, [screening.resumes, selectedResumeId]);

  const pendingResumeCount = useMemo(
    () => screening.resumes.filter((resume) => pendingResumeStatuses.has(resume.parseStatus)).length,
    [screening.resumes],
  );

  const analyzedResumeCount = useMemo(
    () => screening.resumes.filter((resume) => resume.analysis).length,
    [screening.resumes],
  );

  const rankedResumes = useMemo(
    () =>
      screening.resumes
        .filter((resume) => resume.analysis)
        .toSorted((a, b) => (b.analysis?.overallScore ?? 0) - (a.analysis?.overallScore ?? 0)),
    [screening.resumes],
  );

  const visibleResumes = useMemo(
    () =>
      rankedResumes.filter((resume) => {
        if (!resume.analysis) return false;
        if (filterMode === "high") return resume.analysis.overallScore >= 75;
        if (filterMode === "risk") return hasRisk(resume.analysis.risks);
        if (filterMode === "recommended") return resume.analysis.recommendation.includes("面试");
        return true;
      }),
    [filterMode, rankedResumes],
  );

  const selectedResume =
    screening.resumes.find((resume) => resume.id === selectedResumeId && resume.analysis) ??
    visibleResumes[0] ??
    rankedResumes[0] ??
    null;

  const failedResumes = screening.resumes.filter((resume) => failedResumeStatuses.has(resume.parseStatus));
  const duplicateResumes = screening.resumes.filter((resume) =>
    duplicateResumeStatuses.has(resume.parseStatus),
  );

  const startButtonLabel =
    screening.status === "PROCESSING"
      ? "分析进行中"
      : analyzedResumeCount === 0
        ? "开始分析"
        : pendingResumeCount > 0
          ? "分析新增简历"
          : "暂无可分析简历";

  const startScreening = useCallback(async () => {
    setIsStarting(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/screenings/${screeningId}/run`, { method: "POST" });
      const payload = await response.json();

      if (!response.ok) throw new Error(payload.error ?? "启动分析失败。");

      const nextScreening = payload.screening as Screening;

      setScreening({
        ...nextScreening,
        status: "PROCESSING",
      });
      void refreshScreening();
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : "启动分析失败。");
    } finally {
      setIsStarting(false);
    }
  }, [refreshScreening, screeningId]);

  useEffect(() => {
    if (
      searchParams.get("run") === "1" &&
      screening.status === "PENDING" &&
      pendingResumeCount > 0 &&
      analyzedResumeCount === 0
    ) {
      void startScreening();
    }
  }, [analyzedResumeCount, pendingResumeCount, screening.status, searchParams, startScreening]);

  useEffect(() => {
    const uploadedCount = Number(searchParams.get("uploaded") ?? 0);
    const duplicateCount = Number(searchParams.get("duplicates") ?? 0);

    if (uploadedCount <= 0 && duplicateCount <= 0) {
      return;
    }

    const noticeParts: string[] = [];

    if (uploadedCount > 0) {
      noticeParts.push(`已接收 ${uploadedCount} 份新简历`);
    }

    if (duplicateCount > 0) {
      noticeParts.push(`自动标记 ${duplicateCount} 份重复件`);
    }

    setNotice((current) => current || noticeParts.join("，"));
  }, [searchParams]);

  useEffect(() => {
    if (screening.status !== "PROCESSING") return;
    const timer = window.setInterval(() => void refreshScreening(), 3000);
    return () => window.clearInterval(timer);
  }, [refreshScreening, screening.status]);

  function updateUploadFiles(fileList: FileList | null) {
    if (!fileList) return;
    setUploadFiles((current) => [...current, ...Array.from(fileList)]);
  }

  async function handleUploadResumes() {
    if (uploadFiles.length === 0) {
      setError("请先选择要追加的 PDF 或 DOCX 简历。");
      return;
    }

    setIsUploading(true);
    setError("");
    setNotice("");

    try {
      const formData = new FormData();
      uploadFiles.forEach((file) => formData.append("files", file));
      const response = await fetch(`/api/screenings/${screeningId}/resumes`, {
        method: "POST",
        body: formData,
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "追加简历失败。");
      setScreening(payload.screening as Screening);
      setUploadFiles([]);
      const uploadedCount = Number(payload.uploadedCount ?? 0);
      const duplicateCount = Number(payload.duplicateCount ?? 0);
      const noticeParts = [`已接收 ${uploadedCount} 份新简历`];

      if (duplicateCount > 0) {
        noticeParts.push(`自动标记 ${duplicateCount} 份重复件`);
      }

      noticeParts.push("请手动点击“分析新增简历”。");
      setNotice(noticeParts.join("，"));
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "追加简历失败。");
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <SectionCard title={screening.title} description={screening.jdText.slice(0, 240) + (screening.jdText.length > 240 ? "..." : "")}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status={screening.status} />
                <span className="rounded-full bg-slate-100 px-3 py-1 font-mono text-xs text-slate-500">
                  {formatDate(screening.createdAt)}
                </span>
              </div>
              <p className="text-xs text-slate-500">当前按钮只会处理新增或未完成的简历，已完成结果不会重复跑。</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={() => void refreshScreening()} className="inline-flex h-11 items-center gap-2 rounded-2xl border border-slate-200 px-4 text-sm font-medium text-slate-600 transition hover:bg-slate-50">
                <RefreshCcw className="h-4 w-4" />
                刷新状态
              </button>
              <button
                type="button"
                onClick={() => void startScreening()}
                disabled={pendingResumeCount === 0 || screening.status === "PROCESSING" || isStarting}
                className="inline-flex h-11 items-center gap-2 rounded-2xl bg-[#0369A1] px-4 text-sm font-semibold text-white transition hover:bg-[#075985] disabled:cursor-not-allowed disabled:bg-slate-400"
              >
                {isStarting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {isStarting ? "正在启动..." : startButtonLabel}
              </button>
            </div>
          </div>
        </SectionCard>

        <div className="grid gap-4 sm:grid-cols-2">
          {[
            ["已分析简历", `${screening.processedResumes}/${screening.totalResumes}`, "text-white bg-[#0C4A6E]"],
            ["待分析简历", String(pendingResumeCount), "text-[#0C4A6E] bg-white"],
            ["平均分", typeof screening.averageScore === "number" ? screening.averageScore.toFixed(1) : "--", "text-[#0C4A6E] bg-white"],
            ["高匹配候选人", String(screening.highMatchCount), "text-emerald-600 bg-white"],
          ].map(([label, value, tone]) => (
            <div key={label} className={cn("rounded-[24px] p-5 shadow-[0_20px_50px_rgba(12,74,110,0.08)]", tone)}>
              <p className="text-sm opacity-80">{label}</p>
              <p className="mt-3 font-mono text-4xl font-semibold">{value}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <SectionCard title="筛选规则" description="手填规则优先，未填写时系统会结合岗位 JD 自动提炼。">
          <div className="grid gap-4 xl:grid-cols-2">
            <div className="rounded-[22px] bg-rose-50 p-4">
              <p className="text-sm font-semibold text-rose-800">硬性淘汰条件</p>
              <p className="mt-2 text-sm leading-7 text-rose-900">{screening.hardRejectCriteria || "未手动填写"}</p>
            </div>
            <div className="rounded-[22px] bg-emerald-50 p-4">
              <p className="text-sm font-semibold text-emerald-800">加分项</p>
              <p className="mt-2 text-sm leading-7 text-emerald-900">{screening.bonusCriteria || "未手动填写"}</p>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="追加简历" description={`当前任务共 ${screening.totalResumes} 份简历`}>
          <div className="space-y-4">
            <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-[24px] border-2 border-dashed border-sky-200 bg-sky-50/70 px-6 text-center transition hover:border-[#0EA5E9] hover:bg-white">
              <FileUp className="mb-3 h-8 w-8 text-[#0369A1]" />
              <span className="text-sm font-medium text-slate-700">点击选择文件，或直接拖拽到这里</span>
              <span className="mt-2 text-xs text-slate-500">支持 PDF / DOCX，上传后不会自动分析</span>
              <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" multiple className="sr-only" onChange={(event) => updateUploadFiles(event.target.files)} />
            </label>
            <div className="rounded-[24px] bg-slate-50 p-4">
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="font-medium text-slate-700">待追加文件</span>
                <span className="font-mono text-slate-500">{uploadFiles.length} 份</span>
              </div>
              {uploadFiles.length === 0 ? (
                <p className="text-sm leading-7 text-slate-500">还没有选择文件。你可以随时给同一岗位追加新简历，再手动触发新增分析。</p>
              ) : (
                <ul className="space-y-2">
                  {uploadFiles.map((file, index) => (
                    <li key={`${file.name}-${file.size}-${index}`} className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-700">{file.name}</p>
                        <p className="text-xs text-slate-400">{(file.size / 1024).toFixed(1)} KB</p>
                      </div>
                      <button type="button" onClick={() => setUploadFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))} className="inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600" aria-label={`删除 ${file.name}`}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => void handleUploadResumes()} disabled={isUploading || uploadFiles.length === 0} className="inline-flex h-11 items-center gap-2 rounded-2xl bg-[#0C4A6E] px-4 text-sm font-semibold text-white transition hover:bg-[#0A3B58] disabled:cursor-not-allowed disabled:bg-slate-400">
                  {isUploading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                  {isUploading ? "正在上传..." : "上传到当前岗位"}
                </button>
              </div>
            </div>
          </div>
        </SectionCard>
      </section>

      {notice ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div> : null}
      {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

      {(screening.status === "PROCESSING" || pendingResumeCount > 0) && (
        <SectionCard title="任务进度" description="系统会先提取简历文本，再调用 GPT 做分析，并与已有结果统一重排。">
          <div className="mb-5 h-3 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-gradient-to-r from-[#0369A1] to-[#0EA5E9]" style={{ width: `${Math.min(100, ((screening.processedResumes + screening.failedResumes) / Math.max(1, screening.totalResumes)) * 100)}%` }} />
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            {screening.resumes.map((resume) => (
              <div key={resume.id} className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="truncate text-sm font-medium text-slate-700">{resume.fileName}</p>
                  <StatusBadge status={resume.parseStatus} kind="resume" />
                </div>
                {resume.errorMessage ? <p className="mt-2 text-xs leading-6 text-rose-600">{resume.errorMessage}</p> : null}
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      <section className="grid gap-6 xl:grid-cols-[1.4fr_0.9fr] xl:items-start">
        <SectionCard title="候选人排名" description="所有已完成分析的简历都会统一按总分降序排列。" className="xl:flex xl:h-[calc(100vh-10rem)] xl:flex-col">
          <div className="mb-4 flex flex-wrap gap-2">
            {[
              ["all", "全部"],
              ["high", "只看高分"],
              ["risk", "只看风险"],
              ["recommended", "只看推荐"],
            ].map(([value, label]) => (
              <button key={value} type="button" onClick={() => setFilterMode(value as FilterMode)} className={cn("rounded-full px-4 py-2 text-sm font-medium transition", filterMode === value ? "bg-[#0C4A6E] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
                {label}
              </button>
            ))}
          </div>
          <div className="xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:pr-1">
            {visibleResumes.length === 0 ? (
              <div className="rounded-[24px] border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">当前筛选条件下没有候选人结果。</div>
            ) : (
              <div className="overflow-hidden rounded-[24px] border border-slate-100">
                <div className="divide-y divide-slate-100">
                  {visibleResumes.map((resume, index) => (
                    <button key={resume.id} type="button" onClick={() => setSelectedResumeId(resume.id)} className={cn("grid w-full gap-3 px-5 py-4 text-left transition hover:bg-sky-50 lg:grid-cols-[72px_minmax(0,1.2fr)_120px_120px_160px_90px] lg:items-center", selectedResume?.id === resume.id && "bg-sky-50")}>
                      <span className="font-mono text-lg font-semibold text-[#0C4A6E]">#{index + 1}</span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-700">{resume.candidateName || resume.fileName}</p>
                        <p className="truncate text-xs text-slate-400">{resume.candidateEmail || "未识别邮箱"} · {resume.fileName}</p>
                      </div>
                      <ScorePill score={resume.analysis!.overallScore} />
                      <span className="text-sm font-medium text-slate-600">{resume.analysis!.matchLevel}</span>
                      <span className={cn("inline-flex w-fit rounded-full px-3 py-1 text-xs font-semibold", recommendationTone(resume.analysis!.recommendation))}>{resume.analysis!.recommendation}</span>
                      <span className="inline-flex items-center gap-1 text-sm font-medium text-[#0369A1]">查看<ChevronRight className="h-4 w-4" /></span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </SectionCard>

        <SectionCard title={selectedResume?.candidateName || selectedResume?.fileName || "候选人详情"} description={selectedResume?.analysis ? `分析模型 ${selectedResume.analysis.analysisModel}` : undefined} className="xl:h-[calc(100vh-10rem)] xl:overflow-y-auto xl:pr-5">
          {selectedResume?.analysis ? (
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <ScorePill score={selectedResume.analysis.overallScore} />
                  <StatusBadge status={selectedResume.parseStatus} kind="resume" />
                </div>
                <p className="text-sm text-slate-500">
                  {selectedResume.candidateEmail || "未识别邮箱"}
                  {selectedResume.candidatePhone ? ` · ${selectedResume.candidatePhone}` : ""}
                </p>
                <p className="text-sm leading-7 text-slate-600">{selectedResume.analysis.summary}</p>
              </div>

              <div className="rounded-[22px] bg-slate-50 p-4 text-sm text-slate-600">
                <p>学历：{selectedResume.analysis.candidateProfile.education || "未明确"}</p>
                <p className="mt-2">
                  工作年限：
                  {selectedResume.analysis.candidateProfile.years_of_experience ?? "未明确"}
                  {typeof selectedResume.analysis.candidateProfile.years_of_experience === "number" ? " 年" : ""}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {(selectedResume.analysis.candidateProfile.skills || []).map((skill) => (
                    <span key={skill} className="rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-600">{skill}</span>
                  ))}
                </div>
              </div>

              <div className="rounded-[22px] bg-slate-50 p-4">
                <p className="mb-3 text-sm font-semibold text-[#0C4A6E]">维度得分</p>
                <div className="space-y-3">
                  {selectedResume.analysis.dimensions.map((dimension) => (
                    <div key={dimension.id}>
                      <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                        <span className="font-medium text-slate-700">{dimension.dimensionName}</span>
                        <span className="font-mono text-slate-500">{dimension.score}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-white">
                        <div className="h-full rounded-full bg-gradient-to-r from-[#0369A1] to-[#0EA5E9]" style={{ width: `${Math.max(6, dimension.score)}%` }} />
                      </div>
                      <p className="mt-1 text-xs leading-6 text-slate-500">{dimension.reason}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-[22px] bg-rose-50 p-4">
                <p className="mb-3 text-sm font-semibold text-rose-800">硬性淘汰检查</p>
                <RuleList items={selectedResume.analysis.hardRejectChecks} kind="reject" emptyText="当前没有生成可展示的硬性淘汰检查。" />
              </div>

              <div className="rounded-[22px] bg-emerald-50 p-4">
                <p className="mb-3 text-sm font-semibold text-emerald-800">加分项命中</p>
                <RuleList items={selectedResume.analysis.bonusMatches} kind="bonus" emptyText="当前没有生成可展示的加分项命中结果。" />
              </div>

              <div className="rounded-[22px] bg-amber-50 p-4">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-amber-800">
                  <ShieldAlert className="h-4 w-4" />
                  风险提示
                </div>
                {[
                  { title: "A. 信息缺失", items: selectedResume.analysis.risks.info_missing },
                  { title: "B. 岗位不匹配", items: selectedResume.analysis.risks.job_mismatch },
                  { title: "C. 待核验项", items: selectedResume.analysis.risks.to_verify },
                ].map((group) => (
                  <div key={group.title} className="mb-4 last:mb-0">
                    <p className="text-sm font-semibold text-amber-900">{group.title}</p>
                    {group.items.length > 0 ? (
                      <ul className="mt-2 space-y-2 text-sm leading-7 text-amber-900">
                        {group.items.map((item) => (
                          <li key={item} className="flex gap-2">
                            <AlertTriangle className="mt-1 h-4 w-4 shrink-0" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-sm text-amber-700">无</p>
                    )}
                  </div>
                ))}
              </div>

              <div className="rounded-[22px] bg-sky-50 p-4">
                <p className="mb-3 text-sm font-semibold text-sky-800">面试建议</p>
                <ul className="space-y-2 text-sm leading-7 text-sky-900">
                  {selectedResume.analysis.interviewQuestions.map((question) => (
                    <li key={question}>{question}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="rounded-[24px] border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">当前还没有可展示的候选人详情。</div>
          )}
        </SectionCard>
      </section>

      {failedResumes.length > 0 ? (
        <SectionCard title="失败文件">
          <div className="grid gap-3">
            {failedResumes.map((resume) => (
              <div key={resume.id} className="rounded-[22px] border border-rose-100 bg-rose-50 px-4 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-rose-800">{resume.fileName}</p>
                    <p className="mt-1 text-sm text-rose-700">{resume.errorMessage || "处理失败"}</p>
                  </div>
                  <StatusBadge status={resume.parseStatus} kind="resume" />
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {duplicateResumes.length > 0 ? (
        <SectionCard title="重复件">
          <div className="grid gap-3">
            {duplicateResumes.map((resume) => (
              <div key={resume.id} className="rounded-[22px] border border-amber-100 bg-amber-50 px-4 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-amber-900">{resume.fileName}</p>
                    <p className="mt-1 text-sm text-amber-800">
                      {resume.errorMessage || "重复件已跳过分析。"}
                    </p>
                  </div>
                  <StatusBadge status={resume.parseStatus} kind="resume" />
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}
