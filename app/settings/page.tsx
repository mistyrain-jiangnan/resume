import {
  CheckCircle2,
  Database,
  FolderArchive,
  Sparkles,
} from "lucide-react";
import { ModelServiceSettingsForm } from "@/components/model-service-settings-form";
import { env } from "@/lib/env";
import { getPublicModelConfig } from "@/lib/model-service-config";

export const dynamic = "force-dynamic";

const capabilityList = [
  "支持手动粘贴岗位 JD",
  "支持上传 PDF 或 DOCX 简历",
  "支持自动评分、排序并标注风险点",
  "支持保存筛选历史和分析结果",
  "支持向同一任务追加简历并重新排序",
  "支持将原始文件存储到腾讯云 COS",
];

export default async function SettingsPage() {
  const databaseConfigured = Boolean(env.sqliteDatabaseUrl || env.databaseUrl);
  const sqliteConfigured =
    Boolean(env.sqliteDatabaseUrl || env.databaseUrl) &&
    (env.sqliteDatabaseUrl || env.databaseUrl)?.startsWith("file:");
  const cosConfigured = Boolean(env.tencentCosBucket) && Boolean(env.tencentCosRegion);
  const modelConfig = await getPublicModelConfig();
  const modelConfigured =
    modelConfig.connectionStatus === "CONNECTED" &&
    modelConfig.hasApiKey &&
    Boolean(modelConfig.baseUrl) &&
    Boolean(modelConfig.model);

  return (
    <div className="space-y-6">
      <section className="rounded-[32px] bg-[#0C4A6E] p-8 text-white shadow-[0_28px_80px_rgba(12,74,110,0.22)]">
        <p className="inline-flex rounded-full bg-white/12 px-3 py-1 text-xs font-semibold tracking-[0.14em] text-sky-100">
          系统设置
        </p>
        <h2 className="mt-5 text-4xl font-semibold tracking-tight">设置中心</h2>
        <p className="mt-4 max-w-3xl text-sm leading-8 text-sky-100/90">
          这里统一管理系统运行依赖。模型服务现在使用共享的数据库配置，不再依赖预设的 OpenAI 环境变量。
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">模型服务</p>
            <Sparkles className="h-5 w-5 text-[#0369A1]" />
          </div>
          <p className="mt-4 text-lg font-semibold text-[#0C4A6E]">
            {modelConfig.model || "未配置"}
          </p>
          <p className="mt-2 break-all text-sm leading-7 text-slate-500">
            {modelConfig.baseUrl || "未配置 Base URL"}
          </p>
          <p className="mt-4 text-sm text-slate-600">
            状态：{modelConfigured ? "已连接" : "未配置"}
          </p>
        </div>

        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">本地 SQLite</p>
            <Database className="h-5 w-5 text-[#0369A1]" />
          </div>
          <p className="mt-4 break-all text-lg font-semibold text-[#0C4A6E]">
            {env.sqliteDatabaseUrl || env.databaseUrl || "未配置"}
          </p>
          <p className="mt-4 text-sm text-slate-600">
            状态：{sqliteConfigured ? "已连接" : "未配置"}
          </p>
        </div>

        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">腾讯云 COS</p>
            <FolderArchive className="h-5 w-5 text-[#0369A1]" />
          </div>
          <p className="mt-4 text-lg font-semibold text-[#0C4A6E]">
            {env.tencentCosBucket || "未配置"}
          </p>
          <p className="mt-2 break-all text-sm leading-7 text-slate-500">
            地域：{env.tencentCosRegion || "未配置"}
          </p>
          <p className="mt-4 text-sm text-slate-600">
            状态：{cosConfigured ? "已连接" : "未配置"}
          </p>
        </div>
      </section>

      <ModelServiceSettingsForm initialConfig={modelConfig} />

      <section className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center gap-2 text-xl font-semibold text-[#0C4A6E]">
            <Database className="h-5 w-5 text-[#0369A1]" />
            依赖状态
          </div>
          <div className="mt-6 space-y-3">
            {[
              { label: "数据库", ok: databaseConfigured },
              { label: "本地 SQLite", ok: sqliteConfigured },
              { label: "腾讯云 COS", ok: cosConfigured },
              { label: "模型 API", ok: modelConfigured },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-[22px] border border-slate-100 bg-slate-50 px-4 py-4"
              >
                <span className="text-sm font-medium text-slate-700">{item.label}</span>
                <span
                  className={`rounded-full px-3 py-1 text-sm font-semibold ${
                    item.ok
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {item.ok ? "就绪" : "缺失"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center gap-2 text-xl font-semibold text-[#0C4A6E]">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            当前能力
          </div>
          <ul className="mt-6 space-y-3 text-sm leading-7 text-slate-600">
            {capabilityList.map((item) => (
              <li
                key={item}
                className="rounded-[20px] border border-slate-100 bg-slate-50 px-4 py-3"
              >
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
