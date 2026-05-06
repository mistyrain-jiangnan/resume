import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date) {
  return new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Shanghai",
  }).format(new Date(date));
}

export function safeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, "-");
}

export function deriveScreeningTitle(jdText: string) {
  const firstLine = jdText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);

  if (firstLine) {
    return firstLine.slice(0, 48);
  }

  return `筛选任务 ${formatDate(new Date())}`;
}

export function isTerminalResumeStatus(status: string) {
  return [
    "ANALYZED",
    "PARSE_FAILED",
    "ANALYSIS_FAILED",
    "DUPLICATE_SKIPPED",
  ].includes(status);
}
