"use client";

import { useState } from "react";
import { CheckCircle2, LoaderCircle, Save, ShieldCheck, Sparkles } from "lucide-react";
import { formatDate } from "@/lib/utils";
import type { PublicModelConfig } from "@/lib/model-service-config";

type SaveResponse = {
  config: PublicModelConfig;
};

function statusTone(status: PublicModelConfig["connectionStatus"]) {
  if (status === "CONNECTED") {
    return "bg-emerald-50 text-emerald-700";
  }

  if (status === "FAILED") {
    return "bg-rose-50 text-rose-700";
  }

  return "bg-amber-50 text-amber-700";
}

function statusLabel(status: PublicModelConfig["connectionStatus"]) {
  if (status === "CONNECTED") {
    return "Connected";
  }

  if (status === "FAILED") {
    return "Failed";
  }

  return "Not configured";
}

export function ModelServiceSettingsForm({
  initialConfig,
}: {
  initialConfig: PublicModelConfig;
}) {
  const [baseUrl, setBaseUrl] = useState(initialConfig.baseUrl);
  const [model, setModel] = useState(initialConfig.model);
  const [apiKey, setApiKey] = useState("");
  const [savedConfig, setSavedConfig] = useState(initialConfig);
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function readPayload(response: Response) {
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error ?? "Request failed.");
    }

    return payload;
  }

  async function handleTestConnection() {
    setIsTesting(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      await readPayload(
        await fetch("/api/settings/model-config/test", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            baseUrl,
            model,
            apiKey,
          }),
        }),
      );

      setSuccessMessage("Connection test succeeded.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Connection test failed.");
    } finally {
      setIsTesting(false);
    }
  }

  async function handleSave() {
    setIsSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const payload = (await readPayload(
        await fetch("/api/settings/model-config", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            baseUrl,
            model,
            apiKey,
          }),
        }),
      )) as SaveResponse;

      setSavedConfig(payload.config);
      setBaseUrl(payload.config.baseUrl);
      setModel(payload.config.model);
      setApiKey("");
      setSuccessMessage("Model config saved.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_60px_rgba(14,65,98,0.08)]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold tracking-[0.12em] text-sky-700">
            <Sparkles className="h-3.5 w-3.5" />
            ChatGPT / OpenAI Compatible
          </div>
          <h3 className="mt-4 text-2xl font-semibold tracking-tight text-[#0C4A6E]">
            Model Service
          </h3>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-500">
            This is a shared system-wide config. The API key is encrypted before it is stored.
          </p>
        </div>
        <div className={`rounded-full px-4 py-2 text-sm font-semibold ${statusTone(savedConfig.connectionStatus)}`}>
          Status: {statusLabel(savedConfig.connectionStatus)}
        </div>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <label className="block">
          <span className="mb-2 block text-sm font-medium text-slate-700">Base URL</span>
          <input
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            placeholder="https://www.vbcode.io/v1"
            className="h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-700 outline-none transition focus:border-[#0EA5E9] focus:bg-white focus:ring-2 focus:ring-[#BAE6FD]"
          />
        </label>

        <label className="block">
          <span className="mb-2 block text-sm font-medium text-slate-700">Model</span>
          <input
            value={model}
            onChange={(event) => setModel(event.target.value)}
            placeholder="gpt-5.4"
            className="h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-700 outline-none transition focus:border-[#0EA5E9] focus:bg-white focus:ring-2 focus:ring-[#BAE6FD]"
          />
        </label>
      </div>

      <label className="mt-5 block">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-700">API Key</span>
          <span className="text-xs text-slate-400">
            {savedConfig.hasApiKey
              ? `Saved ${savedConfig.apiKeyHint}; leave blank to keep it unchanged`
              : "No API key saved yet"}
          </span>
        </div>
        <input
          type="password"
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
          onCopy={(event) => event.preventDefault()}
          onCut={(event) => event.preventDefault()}
          autoComplete="new-password"
          placeholder={savedConfig.hasApiKey ? "Enter a new API key to replace the saved one" : "Enter API key"}
          className="h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-700 outline-none transition focus:border-[#0EA5E9] focus:bg-white focus:ring-2 focus:ring-[#BAE6FD]"
        />
      </label>

      <div className="mt-5 rounded-[24px] bg-slate-50 p-4 text-sm text-slate-600">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <span>The API key is only handled on the server and is never returned in plaintext.</span>
        </div>
        {savedConfig.lastTestedAt ? (
          <p className="mt-2 text-slate-500">Last successful test: {formatDate(savedConfig.lastTestedAt)}</p>
        ) : null}
      </div>

      {successMessage ? (
        <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {successMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMessage}
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleTestConnection()}
          disabled={isTesting || isSaving}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 px-5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:border-slate-100 disabled:text-slate-400"
        >
          {isTesting ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Testing...
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4" />
              Test connection
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={isSaving || isTesting}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#0369A1] px-5 text-sm font-semibold text-white transition hover:bg-[#075985] disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {isSaving ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              Save config
            </>
          )}
        </button>
      </div>
    </section>
  );
}
