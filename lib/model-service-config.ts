import OpenAI from "openai";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  decryptConfigSecret,
  encryptConfigSecret,
} from "@/lib/model-config-crypto";

const GLOBAL_MODEL_CONFIG_ID = "global";

const editableModelConfigSchema = z.object({
  baseUrl: z.string().trim().min(1, "Base URL is required.").url("Base URL is invalid."),
  model: z
    .string()
    .trim()
    .min(1, "Model is required.")
    .max(120, "Model must be 120 characters or fewer."),
  apiKey: z.string().trim().optional(),
});

type StoredModelConfig = Awaited<ReturnType<typeof prisma.modelServiceConfig.findUnique>>;

export type EditableModelConfigInput = z.infer<typeof editableModelConfigSchema>;

export type PublicModelConfig = {
  provider: "OPENAI";
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyHint: string | null;
  connectionStatus: "NOT_CONFIGURED" | "CONNECTED" | "FAILED";
  lastTestedAt: string | null;
  lastConnectionError: string | null;
};

export type ActiveModelConfig = {
  provider: "OPENAI";
  baseUrl: string;
  model: string;
  apiKey: string;
};

function normalizeBaseUrl(value: string) {
  return value.trim().replace(/\/+$/, "");
}

function getApiKeyHint(last4: string | null | undefined) {
  return last4 ? `****${last4}` : null;
}

function toPublicModelConfig(config: StoredModelConfig): PublicModelConfig {
  if (!config) {
    return {
      provider: "OPENAI",
      baseUrl: "",
      model: "gpt-5.4",
      hasApiKey: false,
      apiKeyHint: null,
      connectionStatus: "NOT_CONFIGURED",
      lastTestedAt: null,
      lastConnectionError: null,
    };
  }

  return {
    provider: "OPENAI",
    baseUrl: config.baseUrl ?? "",
    model: config.model,
    hasApiKey: Boolean(config.apiKeyEncrypted),
    apiKeyHint: getApiKeyHint(config.apiKeyLast4),
    connectionStatus: config.connectionStatus,
    lastTestedAt: config.lastTestedAt?.toISOString() ?? null,
    lastConnectionError: config.lastConnectionError,
  };
}

function getApiKeyLast4(apiKey: string) {
  return apiKey.slice(-4);
}

function formatOpenAIError(error: unknown) {
  if (error instanceof z.ZodError) {
    return error.issues[0]?.message ?? "Config validation failed.";
  }

  if (error instanceof OpenAI.APIError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Model service request failed.";
}

function buildModelsUrl(baseUrl: string) {
  return new URL("models", `${normalizeBaseUrl(baseUrl)}/`).toString();
}

async function assertJsonResponse(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";
  const bodyText = await response.text();

  if (!response.ok) {
    if (contentType.includes("application/json")) {
      try {
        const payload = JSON.parse(bodyText) as { error?: { message?: string } | string };
        if (typeof payload.error === "string") {
          throw new Error(payload.error);
        }

        if (payload.error && typeof payload.error === "object" && payload.error.message) {
          throw new Error(payload.error.message);
        }
      } catch {
        throw new Error(`Gateway request failed with status ${response.status}.`);
      }
    }

    if (contentType.includes("text/html")) {
      throw new Error(
        "The configured Base URL returned an HTML page instead of an OpenAI-compatible API response. Check that the Base URL points to the API root, for example .../v1.",
      );
    }

    throw new Error(`Gateway request failed with status ${response.status}.`);
  }

  if (!contentType.includes("application/json")) {
    if (contentType.includes("text/html") || bodyText.startsWith("<!doctype html")) {
      throw new Error(
        "The configured Base URL returned HTML instead of JSON. This usually means the URL points to the web UI, not the OpenAI-compatible API endpoint.",
      );
    }

    throw new Error("Gateway did not return JSON.");
  }

  return JSON.parse(bodyText) as { data?: unknown[] };
}

async function getStoredModelConfig() {
  return prisma.modelServiceConfig.findUnique({
    where: { id: GLOBAL_MODEL_CONFIG_ID },
  });
}

async function resolveApiKey(apiKey: string | undefined, existingConfig: StoredModelConfig) {
  const trimmedApiKey = apiKey?.trim();

  if (trimmedApiKey) {
    return trimmedApiKey;
  }

  if (existingConfig?.apiKeyEncrypted) {
    return decryptConfigSecret(existingConfig.apiKeyEncrypted);
  }

  throw new Error("API key is required.");
}

async function resolveEditableInput(input: EditableModelConfigInput) {
  const parsed = editableModelConfigSchema.parse(input);
  const existingConfig = await getStoredModelConfig();
  const apiKey = await resolveApiKey(parsed.apiKey, existingConfig);

  return {
    existingConfig,
    config: {
      provider: "OPENAI" as const,
      baseUrl: normalizeBaseUrl(parsed.baseUrl),
      model: parsed.model.trim(),
      apiKey,
    },
  };
}

export function getModelConfigErrorMessage(error: unknown) {
  return formatOpenAIError(error);
}

export async function getPublicModelConfig() {
  const storedConfig = await getStoredModelConfig();
  return toPublicModelConfig(storedConfig);
}

export async function getActiveModelConfig(): Promise<ActiveModelConfig> {
  const storedConfig = await getStoredModelConfig();

  if (!storedConfig?.baseUrl || !storedConfig.apiKeyEncrypted) {
    throw new Error(
      "Model service is not configured. Save Base URL, Model, and API key first.",
    );
  }

  return {
    provider: "OPENAI",
    baseUrl: storedConfig.baseUrl,
    model: storedConfig.model,
    apiKey: decryptConfigSecret(storedConfig.apiKeyEncrypted),
  };
}

export async function testModelConfigConnection(input: EditableModelConfigInput) {
  const { config } = await resolveEditableInput(input);
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseUrl,
  });

  try {
    try {
      const response = await fetch(buildModelsUrl(config.baseUrl), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          Accept: "application/json",
        },
      });
      await assertJsonResponse(response);
    } catch (modelsError) {
      await client.responses.create({
        model: config.model,
        input: "Reply with OK.",
      });

      if (modelsError instanceof Error) {
        console.warn(
          "Model gateway /models check failed, but responses probe succeeded:",
          modelsError.message,
        );
      }
    }

    return {
      ...config,
      apiKeyHint: getApiKeyHint(getApiKeyLast4(config.apiKey)),
    };
  } catch (error) {
    throw new Error(formatOpenAIError(error));
  }
}

export async function saveModelConfig(input: EditableModelConfigInput) {
  const { existingConfig, config } = await resolveEditableInput(input);
  const apiKeyToStore = input.apiKey?.trim() ? config.apiKey : null;
  const encryptedApiKey = apiKeyToStore
    ? encryptConfigSecret(apiKeyToStore)
    : existingConfig?.apiKeyEncrypted;
  const apiKeyLast4 = apiKeyToStore
    ? getApiKeyLast4(apiKeyToStore)
    : existingConfig?.apiKeyLast4;

  if (!encryptedApiKey || !apiKeyLast4) {
    throw new Error("API key is required.");
  }

  const savedConfig = await prisma.modelServiceConfig.upsert({
    where: { id: GLOBAL_MODEL_CONFIG_ID },
    update: {
      provider: config.provider,
      baseUrl: config.baseUrl,
      model: config.model,
      apiKeyEncrypted: encryptedApiKey,
      apiKeyLast4,
      connectionStatus: "CONNECTED",
      lastTestedAt: new Date(),
      lastConnectionError: null,
    },
    create: {
      id: GLOBAL_MODEL_CONFIG_ID,
      provider: config.provider,
      baseUrl: config.baseUrl,
      model: config.model,
      apiKeyEncrypted: encryptedApiKey,
      apiKeyLast4,
      connectionStatus: "CONNECTED",
      lastTestedAt: new Date(),
      lastConnectionError: null,
    },
  });

  return toPublicModelConfig(savedConfig);
}
