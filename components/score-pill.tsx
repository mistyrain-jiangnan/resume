import { cn } from "@/lib/utils";

export function ScorePill({ score }: { score: number }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-14 items-center justify-center rounded-full px-3 py-1 font-mono text-sm font-semibold",
        score >= 80
          ? "bg-emerald-100 text-emerald-700"
          : score >= 65
            ? "bg-sky-100 text-sky-700"
            : score >= 45
              ? "bg-amber-100 text-amber-700"
              : "bg-rose-100 text-rose-700",
      )}
    >
      {score}
    </span>
  );
}
