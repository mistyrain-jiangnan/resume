import {
  CheckCircle2,
  Cloud,
  Database,
  FolderArchive,
  Sparkles,
} from "lucide-react";
import { ModelServiceSettingsForm } from "@/components/model-service-settings-form";
import { env } from "@/lib/env";
import { getPublicModelConfig } from "@/lib/model-service-config";

export const dynamic = "force-dynamic";

const capabilityList = [
  "Paste a job description manually",
  "Upload resume files in PDF or DOCX",
  "Score, rank, and flag resume risk points",
  "Save screening history and analysis results",
  "Append new resumes to the same job and rerank",
  "Store source files in Tencent Cloud COS",
];

export default async function SettingsPage() {
  const databaseConfigured = Boolean(env.databaseUrl);
  const supabaseConfigured =
    Boolean(env.supabaseUrl) &&
    Boolean(env.supabaseAnonKey) &&
    Boolean(env.supabaseServiceRoleKey);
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
          System Settings
        </p>
        <h2 className="mt-5 text-4xl font-semibold tracking-tight">Settings</h2>
        <p className="mt-4 max-w-3xl text-sm leading-8 text-sky-100/90">
          System-wide runtime dependencies are managed here. The model service now uses a shared database-backed configuration instead of preset OpenAI env values.
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">Model service</p>
            <Sparkles className="h-5 w-5 text-[#0369A1]" />
          </div>
          <p className="mt-4 text-lg font-semibold text-[#0C4A6E]">
            {modelConfig.model || "Not configured"}
          </p>
          <p className="mt-2 break-all text-sm leading-7 text-slate-500">
            {modelConfig.baseUrl || "No base URL"}
          </p>
          <p className="mt-4 text-sm text-slate-600">
            Status: {modelConfigured ? "Connected" : "Not configured"}
          </p>
        </div>

        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">Supabase</p>
            <Cloud className="h-5 w-5 text-[#0369A1]" />
          </div>
          <p className="mt-4 break-all text-lg font-semibold text-[#0C4A6E]">
            {env.supabaseUrl || "Not configured"}
          </p>
          <p className="mt-4 text-sm text-slate-600">
            Status: {supabaseConfigured ? "Connected" : "Not configured"}
          </p>
        </div>

        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">Tencent COS</p>
            <FolderArchive className="h-5 w-5 text-[#0369A1]" />
          </div>
          <p className="mt-4 text-lg font-semibold text-[#0C4A6E]">
            {env.tencentCosBucket || "Not configured"}
          </p>
          <p className="mt-2 break-all text-sm leading-7 text-slate-500">
            Region: {env.tencentCosRegion || "Not configured"}
          </p>
          <p className="mt-4 text-sm text-slate-600">
            Status: {cosConfigured ? "Connected" : "Not configured"}
          </p>
        </div>
      </section>

      <ModelServiceSettingsForm initialConfig={modelConfig} />

      <section className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center gap-2 text-xl font-semibold text-[#0C4A6E]">
            <Database className="h-5 w-5 text-[#0369A1]" />
            Dependency status
          </div>
          <div className="mt-6 space-y-3">
            {[
              { label: "Database", ok: databaseConfigured },
              { label: "Supabase client", ok: supabaseConfigured },
              { label: "Tencent COS", ok: cosConfigured },
              { label: "Model API", ok: modelConfigured },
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
                  {item.ok ? "Ready" : "Missing"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
          <div className="flex items-center gap-2 text-xl font-semibold text-[#0C4A6E]">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            Current capabilities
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
