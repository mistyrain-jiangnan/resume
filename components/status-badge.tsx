import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  LoaderCircle,
  ScanSearch,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

type BadgeTone = {
  label: string;
  className: string;
  icon: typeof CircleDashed;
};

const jobStatusMap: Record<string, BadgeTone> = {
  PENDING: {
    label: "待处理",
    className: "bg-slate-100 text-slate-700",
    icon: CircleDashed,
  },
  PROCESSING: {
    label: "处理中",
    className: "bg-sky-100 text-sky-700",
    icon: LoaderCircle,
  },
  COMPLETED: {
    label: "已完成",
    className: "bg-emerald-100 text-emerald-700",
    icon: CheckCircle2,
  },
  COMPLETED_WITH_ERRORS: {
    label: "部分完成",
    className: "bg-amber-100 text-amber-700",
    icon: AlertTriangle,
  },
  FAILED: {
    label: "失败",
    className: "bg-rose-100 text-rose-700",
    icon: XCircle,
  },
};

const resumeStatusMap: Record<string, BadgeTone> = {
  UPLOADED: {
    label: "已上传",
    className: "bg-slate-100 text-slate-700",
    icon: CircleDashed,
  },
  EXTRACTING: {
    label: "提取文本中",
    className: "bg-sky-100 text-sky-700",
    icon: ScanSearch,
  },
  EXTRACTED: {
    label: "已提取文本",
    className: "bg-cyan-100 text-cyan-700",
    icon: CheckCircle2,
  },
  ANALYZING: {
    label: "AI 分析中",
    className: "bg-violet-100 text-violet-700",
    icon: LoaderCircle,
  },
  ANALYZED: {
    label: "已完成",
    className: "bg-emerald-100 text-emerald-700",
    icon: CheckCircle2,
  },
  PARSE_FAILED: {
    label: "解析失败",
    className: "bg-rose-100 text-rose-700",
    icon: XCircle,
  },
  ANALYSIS_FAILED: {
    label: "分析失败",
    className: "bg-rose-100 text-rose-700",
    icon: XCircle,
  },
  DUPLICATE_SKIPPED: {
    label: "重复件",
    className: "bg-amber-100 text-amber-800",
    icon: AlertTriangle,
  },
};

export function StatusBadge({
  status,
  kind = "job",
}: {
  status: string;
  kind?: "job" | "resume";
}) {
  const tone =
    (kind === "job" ? jobStatusMap[status] : resumeStatusMap[status]) ??
    jobStatusMap.PENDING;
  const Icon = tone.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
        tone.className,
      )}
    >
      <Icon
        className={cn(
          "h-3.5 w-3.5",
          status === "PROCESSING" || status === "ANALYZING" ? "animate-spin" : "",
        )}
      />
      {tone.label}
    </span>
  );
}
