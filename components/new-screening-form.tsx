"use client";

import { startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, LoaderCircle, Sparkles, Trash2 } from "lucide-react";

export function NewScreeningForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [jdText, setJdText] = useState("");
  const [hardRejectCriteria, setHardRejectCriteria] = useState("");
  const [bonusCriteria, setBonusCriteria] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  function updateFiles(fileList: FileList | null) {
    if (!fileList) {
      return;
    }

    setFiles((current) => [...current, ...Array.from(fileList)]);
  }

  function removeFile(index: number) {
    setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!jdText.trim()) {
      setError("请先粘贴岗位 JD。");
      return;
    }

    if (files.length === 0) {
      setError("请至少上传一份 PDF 或 DOCX 简历。");
      return;
    }

    setError("");
    setIsSubmitting(true);

    const formData = new FormData();
    formData.set("title", title);
    formData.set("jdText", jdText);
    formData.set("hardRejectCriteria", hardRejectCriteria);
    formData.set("bonusCriteria", bonusCriteria);
    files.forEach((file) => formData.append("files", file));

    async function submitForm() {
      try {
        const response = await fetch("/api/screenings", {
          method: "POST",
          body: formData,
        });

        const payload = await response.json();

        if (!response.ok) {
          throw new Error(payload.error ?? "创建筛选任务失败。");
        }

        const nextParams = new URLSearchParams({ run: "1" });
        const uploadedCount = Number(payload.uploadedCount ?? 0);
        const duplicateCount = Number(payload.duplicateCount ?? 0);

        if (uploadedCount > 0) {
          nextParams.set("uploaded", String(uploadedCount));
        }

        if (duplicateCount > 0) {
          nextParams.set("duplicates", String(duplicateCount));
        }

        router.push(`/screenings/${payload.screeningId}?${nextParams.toString()}`);
      } catch (submitError) {
        setError(
          submitError instanceof Error
            ? submitError.message
            : "创建筛选任务失败。",
        );
        setIsSubmitting(false);
      }
    }

    startTransition(() => {
      void submitForm();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <section className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[#0C4A6E]">岗位输入</h2>
            <p className="mt-1 text-sm text-slate-500">
              支持只粘贴 JD，也支持额外手填“硬性淘汰条件”和“加分项”。
            </p>
          </div>
          <Sparkles className="h-5 w-5 text-[#0EA5E9]" />
        </div>

        <div className="space-y-4">
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-slate-700">
              任务标题
            </span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="例如：高级前端工程师 / 上海"
              className="h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm outline-none transition focus:border-[#0EA5E9] focus:bg-white focus:ring-2 focus:ring-[#BAE6FD]"
            />
          </label>

          <label className="block">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">岗位 JD</span>
              <span className="font-mono text-xs text-slate-400">
                {jdText.length} 字
              </span>
            </div>
            <textarea
              value={jdText}
              onChange={(event) => setJdText(event.target.value)}
              placeholder="请粘贴完整的岗位描述、职责要求、技能要求、经验要求等内容。"
              className="min-h-64 w-full rounded-[22px] border border-slate-200 bg-slate-50 px-4 py-4 text-sm leading-7 outline-none transition focus:border-[#0EA5E9] focus:bg-white focus:ring-2 focus:ring-[#BAE6FD]"
            />
          </label>

          <div className="grid gap-4 xl:grid-cols-2">
            <label className="block">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700">硬性淘汰条件</span>
                <span className="text-xs text-slate-400">可选</span>
              </div>
              <textarea
                value={hardRejectCriteria}
                onChange={(event) => setHardRejectCriteria(event.target.value)}
                placeholder="例如：1. 必须 5 年以上 ToB SaaS 经验 2. 不接受纯外包背景 3. 本科及以上"
                className="min-h-40 w-full rounded-[22px] border border-slate-200 bg-slate-50 px-4 py-4 text-sm leading-7 outline-none transition focus:border-[#0EA5E9] focus:bg-white focus:ring-2 focus:ring-[#BAE6FD]"
              />
            </label>

            <label className="block">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700">加分项</span>
                <span className="text-xs text-slate-400">可选</span>
              </div>
              <textarea
                value={bonusCriteria}
                onChange={(event) => setBonusCriteria(event.target.value)}
                placeholder="例如：1. 有 AI 产品经验 2. 有 0-1 搭建后台系统经历 3. 有团队管理经验"
                className="min-h-40 w-full rounded-[22px] border border-slate-200 bg-slate-50 px-4 py-4 text-sm leading-7 outline-none transition focus:border-[#0EA5E9] focus:bg-white focus:ring-2 focus:ring-[#BAE6FD]"
              />
            </label>
          </div>
        </div>
      </section>

      <section className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
        <div className="mb-4">
          <h2 className="text-xl font-semibold text-[#0C4A6E]">批量上传简历</h2>
          <p className="mt-1 text-sm text-slate-500">
            支持 PDF / DOCX。系统会在同一个 JD 下统一解析、打分和排名。
          </p>
        </div>

        <label className="flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-[24px] border-2 border-dashed border-sky-200 bg-sky-50/70 px-6 text-center transition hover:border-[#0EA5E9] hover:bg-white">
          <FileUp className="mb-3 h-8 w-8 text-[#0369A1]" />
          <span className="text-sm font-medium text-slate-700">
            点击选择文件，或直接拖拽到这里
          </span>
          <span className="mt-2 text-xs text-slate-500">
            建议上传同一岗位下的多份候选人简历
          </span>
          <input
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            multiple
            className="sr-only"
            onChange={(event) => updateFiles(event.target.files)}
          />
        </label>

        <div className="mt-4 rounded-[20px] bg-slate-50 p-4">
          <div className="mb-3 flex items-center justify-between text-sm">
            <span className="font-medium text-slate-700">待分析文件</span>
            <span className="font-mono text-slate-500">{files.length} 份</span>
          </div>

          {files.length === 0 ? (
            <p className="text-sm text-slate-500">
              还没有上传文件。创建任务后会自动进入该岗位的分析页。
            </p>
          ) : (
            <ul className="space-y-2">
              {files.map((file, index) => (
                <li
                  key={`${file.name}-${file.size}-${index}`}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-700">
                      {file.name}
                    </p>
                    <p className="text-xs text-slate-400">
                      {(file.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFile(index)}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                    aria-label={`删除 ${file.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {error ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {error}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 rounded-[28px] border border-white/80 bg-white/90 p-4 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex h-12 min-w-40 items-center justify-center gap-2 rounded-2xl bg-[#0369A1] px-5 text-sm font-semibold text-white transition hover:bg-[#075985] disabled:cursor-not-allowed disabled:bg-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] focus-visible:ring-offset-2"
        >
          {isSubmitting ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              正在创建任务...
            </>
          ) : (
            "开始分析"
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setTitle("");
            setJdText("");
            setHardRejectCriteria("");
            setBonusCriteria("");
            setFiles([]);
            setError("");
          }}
          className="inline-flex h-12 items-center justify-center rounded-2xl border border-slate-200 px-5 text-sm font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] focus-visible:ring-offset-2"
        >
          清空重填
        </button>
      </div>
    </form>
  );
}
