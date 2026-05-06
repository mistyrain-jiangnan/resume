import OpenAI, { APIError } from "openai";
import { ZodError } from "zod";
import {
  getActiveModelConfig,
  type ActiveModelConfig,
} from "@/lib/model-service-config";
import {
  normalizeResumeAnalysisOutput,
  resumeAnalysisSchema,
  type ResumeAnalysisOutput,
} from "@/lib/analysis-schema";

type AnalyzeResumeInput = {
  jdText: string;
  resumeText: string;
  fileName: string;
  hardRejectCriteria?: string | null;
  bonusCriteria?: string | null;
  runtimeConfig?: ActiveModelConfig;
};

type NormalizationResult = {
  normalized: ResumeAnalysisOutput;
  repairIssues: string[];
};

const MATCH_LEVEL_VALUES = [
  "高匹配",
  "较高匹配",
  "一般匹配",
  "低匹配",
] as const;

const RECOMMENDATION_VALUES = [
  "建议优先面试",
  "建议进入一面",
  "建议保留观察",
  "建议淘汰",
] as const;

const CHECK_CONCLUSION_VALUES = ["命中", "未命中", "待核验"] as const;

const ANALYSIS_JSON_SPEC = `Return exactly one JSON object with these fields:
{
  "candidate_profile": {
    "name": "string",
    "email": "string",
    "phone": "string",
    "years_of_experience": 0,
    "education": "string",
    "skills": ["string"]
  },
  "scoring": {
    "overall_score": 0,
    "match_level": "高匹配 | 较高匹配 | 一般匹配 | 低匹配",
    "dimensions": [
      {
        "key": "string",
        "name": "string",
        "score": 0,
        "reason": "string"
      }
    ]
  },
  "summary": "string",
  "strengths": ["string"],
  "risks": {
    "info_missing": ["string"],
    "job_mismatch": ["string"],
    "to_verify": ["string"]
  },
  "hard_reject_checks": [
    {
      "item": "string",
      "conclusion": "命中 | 未命中 | 待核验",
      "reason": "string"
    }
  ],
  "bonus_matches": [
    {
      "item": "string",
      "conclusion": "命中 | 未命中 | 待核验",
      "reason": "string"
    }
  ],
  "interview_questions": ["string"],
  "recommendation": "建议优先面试 | 建议进入一面 | 建议保留观察 | 建议淘汰"
}`;

const MODEL_INSTRUCTION = [
  "You are a rigorous recruitment screening analyst.",
  "Evaluate the candidate only from the provided job description, optional manual rules, and raw resume text.",
  "Do not invent work experience, education, projects, or skills.",
  "If manual reject rules or bonus rules are present, they take precedence over inferred rules.",
  "All field values in the final JSON must be Chinese except email, phone, and dimension keys.",
  "overall_score must be between 0 and 100.",
  "Return raw JSON only. Do not wrap it in markdown.",
  ANALYSIS_JSON_SPEC,
].join("\n");

const ANALYSIS_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "candidate_profile",
    "scoring",
    "summary",
    "strengths",
    "risks",
    "hard_reject_checks",
    "bonus_matches",
    "interview_questions",
    "recommendation",
  ],
  properties: {
    candidate_profile: {
      type: "object",
      additionalProperties: false,
      required: [
        "name",
        "email",
        "phone",
        "years_of_experience",
        "education",
        "skills",
      ],
      properties: {
        name: { type: "string" },
        email: { type: "string" },
        phone: { type: "string" },
        years_of_experience: { type: "number" },
        education: { type: "string" },
        skills: {
          type: "array",
          items: { type: "string" },
        },
      },
    },
    scoring: {
      type: "object",
      additionalProperties: false,
      required: ["overall_score", "match_level", "dimensions"],
      properties: {
        overall_score: { type: "number" },
        match_level: {
          type: "string",
          enum: [...MATCH_LEVEL_VALUES],
        },
        dimensions: {
          type: "array",
          minItems: 3,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["key", "name", "score", "reason"],
            properties: {
              key: { type: "string" },
              name: { type: "string" },
              score: { type: "number" },
              reason: { type: "string" },
            },
          },
        },
      },
    },
    summary: { type: "string" },
    strengths: {
      type: "array",
      items: { type: "string" },
      minItems: 1,
    },
    risks: {
      type: "object",
      additionalProperties: false,
      required: ["info_missing", "job_mismatch", "to_verify"],
      properties: {
        info_missing: {
          type: "array",
          items: { type: "string" },
        },
        job_mismatch: {
          type: "array",
          items: { type: "string" },
        },
        to_verify: {
          type: "array",
          items: { type: "string" },
        },
      },
    },
    hard_reject_checks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["item", "conclusion", "reason"],
        properties: {
          item: { type: "string" },
          conclusion: {
            type: "string",
            enum: [...CHECK_CONCLUSION_VALUES],
          },
          reason: { type: "string" },
        },
      },
    },
    bonus_matches: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["item", "conclusion", "reason"],
        properties: {
          item: { type: "string" },
          conclusion: {
            type: "string",
            enum: [...CHECK_CONCLUSION_VALUES],
          },
          reason: { type: "string" },
        },
      },
    },
    interview_questions: {
      type: "array",
      items: { type: "string" },
      minItems: 3,
    },
    recommendation: {
      type: "string",
      enum: [...RECOMMENDATION_VALUES],
    },
  },
} as const;

export class ModelOutputValidationError extends Error {
  rawOutput: string;
  repairedOutput?: string;

  constructor(message: string, rawOutput: string, repairedOutput?: string) {
    super(message);
    this.name = "ModelOutputValidationError";
    this.rawOutput = rawOutput;
    this.repairedOutput = repairedOutput;
  }
}

async function createOpenAIClient(runtimeConfig?: ActiveModelConfig) {
  const config = runtimeConfig ?? (await getActiveModelConfig());

  return {
    client: new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseUrl,
    }),
    config,
  };
}

function buildRulesText(label: string, value?: string | null) {
  if (!value?.trim()) {
    return `${label}: not filled manually; infer from the job description when needed.`;
  }

  return `${label}:\n${value.trim()}`;
}

function buildAnalysisPrompt({
  jdText,
  resumeText,
  fileName,
  hardRejectCriteria,
  bonusCriteria,
}: AnalyzeResumeInput) {
  return [
    `File name: ${fileName}`,
    "",
    `Job description:\n${jdText}`,
    "",
    buildRulesText("Hard reject rules", hardRejectCriteria),
    "",
    buildRulesText("Bonus rules", bonusCriteria),
    "",
    `Resume text:\n${resumeText}`,
  ].join("\n");
}

function truncateForError(value: string, max = 2_000) {
  return value.length > max ? `${value.slice(0, max)}...` : value;
}

function formatModelAccessError(error: APIError<number>) {
  if (error.status === 401) {
    return "模型服务认证失败，请检查 API Key 或 Base URL。";
  }

  if (error.status === 403) {
    return "模型服务没有访问权限，请检查 API Key 的模型权限。";
  }

  return error.message;
}

function isModelAccessError(error: unknown): error is APIError<number> {
  return error instanceof APIError && (error.status === 401 || error.status === 403);
}

function safeSerialize(value: unknown) {
  try {
    const serialized = JSON.stringify(value, null, 2);
    return serialized ?? String(value);
  } catch {
    return String(value);
  }
}

function extractResponseText(response: {
  output_text?: string | null;
  output?: Array<{
    type?: string | null;
    content?: Array<{ type?: string | null; text?: string | null }>;
  }>;
}) {
  if (typeof response.output_text === "string" && response.output_text.trim()) {
    return response.output_text.trim();
  }

  if (!Array.isArray(response.output)) {
    return "";
  }

  return response.output
    .flatMap((item) => item.content ?? [])
    .filter((item) => item.type === "output_text" && typeof item.text === "string")
    .map((item) => item.text?.trim() ?? "")
    .join("")
    .trim();
}

function stripMarkdownCodeFence(value: string) {
  const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced?.[1]?.trim() ?? value.trim();
}

function extractJsonObjectCandidate(value: string) {
  const trimmed = stripMarkdownCodeFence(value);

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    return trimmed;
  }

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");

  if (start >= 0 && end > start) {
    return trimmed.slice(start, end + 1);
  }

  return trimmed;
}

function parseJsonLoosely(rawOutput: string) {
  const candidate = extractJsonObjectCandidate(rawOutput);
  return JSON.parse(candidate) as unknown;
}

function coerceStringArray(value: unknown) {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  if (typeof value === "string" && value.trim()) {
    return value
      .split(/[\n,，;；]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
}

function clampScore(value: unknown) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return 0;
  }

  return Math.max(0, Math.min(100, Math.round(value)));
}

function normalizeMatchLevel(value: unknown) {
  if (typeof value !== "string") {
    return "一般匹配";
  }

  const normalized = value.trim();
  const lower = normalized.toLowerCase();

  if (MATCH_LEVEL_VALUES.includes(normalized as (typeof MATCH_LEVEL_VALUES)[number])) {
    return normalized as (typeof MATCH_LEVEL_VALUES)[number];
  }

  if (
    normalized.includes("高匹配") ||
    lower.includes("strong match") ||
    lower.includes("high match")
  ) {
    return "高匹配";
  }

  if (
    normalized.includes("较高") ||
    lower.includes("good match") ||
    lower.includes("medium-high")
  ) {
    return "较高匹配";
  }

  if (
    normalized.includes("低匹配") ||
    normalized.includes("较低") ||
    lower.includes("low match")
  ) {
    return "低匹配";
  }

  return "一般匹配";
}

function normalizeRecommendation(value: unknown) {
  if (typeof value !== "string") {
    return "建议保留观察";
  }

  const normalized = value.trim();
  const lower = normalized.toLowerCase();

  if (
    RECOMMENDATION_VALUES.includes(
      normalized as (typeof RECOMMENDATION_VALUES)[number],
    )
  ) {
    return normalized as (typeof RECOMMENDATION_VALUES)[number];
  }

  if (
    normalized.includes("优先") ||
    lower.includes("priority interview") ||
    lower.includes("strongly recommend")
  ) {
    return "建议优先面试";
  }

  if (
    normalized.includes("一面") ||
    normalized.includes("进入面试") ||
    lower.includes("first round") ||
    lower.includes("interview")
  ) {
    return "建议进入一面";
  }

  if (
    normalized.includes("淘汰") ||
    normalized.includes("不建议") ||
    normalized.includes("拒绝") ||
    lower.includes("reject")
  ) {
    return "建议淘汰";
  }

  return "建议保留观察";
}

function deriveRecommendation(
  overallScore: number,
  hardRejectChecks: Array<{ conclusion: string }>,
) {
  if (hardRejectChecks.some((item) => item.conclusion === "命中")) {
    return "建议淘汰" as const;
  }

  if (overallScore >= 80) {
    return "建议优先面试" as const;
  }

  if (overallScore >= 70) {
    return "建议进入一面" as const;
  }

  if (overallScore >= 60) {
    return "建议保留观察" as const;
  }

  return "建议淘汰" as const;
}

function normalizeCheckConclusion(value: unknown) {
  if (typeof value !== "string") {
    return "待核验";
  }

  const normalized = value.trim();
  const lower = normalized.toLowerCase();

  if (
    CHECK_CONCLUSION_VALUES.includes(
      normalized as (typeof CHECK_CONCLUSION_VALUES)[number],
    )
  ) {
    return normalized as (typeof CHECK_CONCLUSION_VALUES)[number];
  }

  if (normalized.includes("未命中") || lower.includes("not hit") || lower.includes("no")) {
    return "未命中";
  }

  if (normalized.includes("命中") || lower.includes("hit") || lower.includes("yes")) {
    return "命中";
  }

  return "待核验";
}

function normalizeCheckList(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item, index) => {
      if (typeof item === "string" && item.trim()) {
        return {
          item: item.trim(),
          conclusion: "待核验" as const,
          reason: "模型只返回了文本条目，系统已自动补齐。",
        };
      }

      if (!item || typeof item !== "object") {
        return null;
      }

      return {
        item:
          typeof item.item === "string" && item.item.trim()
            ? item.item.trim()
            : `未命名规则 ${index + 1}`,
        conclusion: normalizeCheckConclusion(item.conclusion),
        reason:
          typeof item.reason === "string" && item.reason.trim()
            ? item.reason.trim()
            : "模型未提供原因，系统已自动补齐。",
      };
    })
    .filter(
      (
        item,
      ): item is {
        item: string;
        conclusion: (typeof CHECK_CONCLUSION_VALUES)[number];
        reason: string;
      } => Boolean(item),
    );
}

function normalizeRisks(value: unknown) {
  if (Array.isArray(value)) {
    return {
      info_missing: [],
      job_mismatch: [],
      to_verify: coerceStringArray(value),
    };
  }

  if (!value || typeof value !== "object") {
    return {
      info_missing: [],
      job_mismatch: [],
      to_verify: [],
    };
  }

  const source = value as Record<string, unknown>;

  return {
    info_missing: coerceStringArray(source.info_missing ?? source.infoMissing),
    job_mismatch: coerceStringArray(source.job_mismatch ?? source.jobMismatch),
    to_verify: coerceStringArray(source.to_verify ?? source.toVerify),
  };
}

function normalizeDimensions(value: unknown, overallScore: number) {
  const baseDimensions = Array.isArray(value)
    ? value
        .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
        .map((item, index) => ({
          key:
            typeof item.key === "string" && item.key.trim()
              ? item.key.trim()
              : `dimension_${index + 1}`,
          name:
            typeof item.name === "string" && item.name.trim()
              ? item.name.trim()
              : `维度 ${index + 1}`,
          score: clampScore(item.score),
          reason:
            typeof item.reason === "string" && item.reason.trim()
              ? item.reason.trim()
              : "模型未提供原因，系统已自动补齐。",
        }))
    : [];

  if (baseDimensions.length >= 3) {
    return baseDimensions;
  }

  return [
    ...baseDimensions,
    {
      key: "overall_fit",
      name: "综合匹配度",
      score: overallScore,
      reason: "模型未完整返回评分维度，系统已自动补齐。",
    },
    {
      key: "experience_fit",
      name: "经历匹配度",
      score: overallScore,
      reason: "模型未完整返回评分维度，系统已自动补齐。",
    },
    {
      key: "skill_fit",
      name: "能力匹配度",
      score: overallScore,
      reason: "模型未完整返回评分维度，系统已自动补齐。",
    },
  ].slice(0, 3);
}

function normalizeCandidateProfile(value: unknown) {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};

  return {
    name:
      typeof source.name === "string" && source.name.trim()
        ? source.name.trim()
        : "未提供",
    email: typeof source.email === "string" ? source.email.trim() : "",
    phone: typeof source.phone === "string" ? source.phone.trim() : "",
    years_of_experience:
      typeof source.years_of_experience === "number"
        ? Math.max(0, Math.min(60, source.years_of_experience))
        : 0,
    education:
      typeof source.education === "string" && source.education.trim()
        ? source.education.trim()
        : "未明确",
    skills: coerceStringArray(source.skills),
  };
}

function collectRepairIssues(source: Record<string, unknown>) {
  const issues: string[] = [];
  const candidateProfile = source.candidate_profile ?? source.candidateProfile ?? source.profile;
  const scoring =
    source.scoring && typeof source.scoring === "object"
      ? (source.scoring as Record<string, unknown>)
      : null;
  const strengths = source.strengths;
  const risks = source.risks;
  const interviewQuestions =
    source.interview_questions ?? source.interviewQuestions;
  const recommendation = source.recommendation;

  if (!candidateProfile || typeof candidateProfile !== "object") {
    issues.push("candidate_profile 缺失或不是对象");
  }

  if (!scoring) {
    issues.push("scoring 缺失或不是对象");
  } else {
    if (typeof (scoring.overall_score ?? scoring.overallScore) !== "number") {
      issues.push("scoring.overall_score 缺失或不是数字");
    }

    if (typeof (scoring.match_level ?? scoring.matchLevel) !== "string") {
      issues.push("scoring.match_level 缺失或不是字符串");
    }

    if (!Array.isArray(scoring.dimensions) || scoring.dimensions.length < 3) {
      issues.push("scoring.dimensions 少于 3 项");
    }
  }

  if (typeof source.summary !== "string" || !source.summary.trim()) {
    issues.push("summary 缺失或为空");
  }

  if (!Array.isArray(strengths) || strengths.length === 0) {
    issues.push("strengths 缺失或为空数组");
  }

  if (!risks || typeof risks !== "object" || Array.isArray(risks)) {
    issues.push("risks 缺失或不是对象");
  }

  if (!Array.isArray(interviewQuestions) || interviewQuestions.length < 3) {
    issues.push("interview_questions 少于 3 项");
  }

  if (
    typeof recommendation !== "string" ||
    !RECOMMENDATION_VALUES.includes(
      recommendation as (typeof RECOMMENDATION_VALUES)[number],
    )
  ) {
    issues.push("recommendation 缺失或不在允许枚举内");
  }

  return issues;
}

function normalizeParsedAnalysis(parsed: unknown): NormalizationResult {
  const source = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  const candidateProfileSource =
    source.candidate_profile ?? source.candidateProfile ?? source.profile;
  const scoringSource =
    source.scoring && typeof source.scoring === "object"
      ? (source.scoring as Record<string, unknown>)
      : {};
  const overallScore = clampScore(
    scoringSource.overall_score ?? scoringSource.overallScore,
  );
  const strengths = coerceStringArray(source.strengths);
  const interviewQuestions = coerceStringArray(
    source.interview_questions ?? source.interviewQuestions,
  );

  return {
    normalized: {
      candidate_profile: normalizeCandidateProfile(candidateProfileSource),
      scoring: {
        overall_score: overallScore,
        match_level: normalizeMatchLevel(
          scoringSource.match_level ?? scoringSource.matchLevel,
        ),
        dimensions: normalizeDimensions(scoringSource.dimensions, overallScore),
      },
      summary:
        typeof source.summary === "string" && source.summary.trim()
          ? source.summary.trim()
          : "模型未返回完整总结，请结合原始输出继续复核。",
      strengths:
        strengths.length > 0
          ? strengths
          : ["模型未返回结构化亮点，建议结合原始输出人工复核。"],
      risks: normalizeRisks(source.risks),
      hard_reject_checks: normalizeCheckList(
        source.hard_reject_checks ?? source.hardRejectChecks,
      ),
      bonus_matches: normalizeCheckList(
        source.bonus_matches ?? source.bonusMatches,
      ),
      interview_questions:
        interviewQuestions.length >= 3
          ? interviewQuestions
          : [
              ...interviewQuestions,
              "请结合简历中最相关的一段经历，说明你与岗位要求最匹配的部分。",
              "请举例说明你在岗位核心能力上的实际产出与证据。",
              "如果入职，你准备如何在前两周内补齐当前最明显的能力缺口？",
            ].slice(0, 3),
      recommendation: normalizeRecommendation(source.recommendation),
    },
    repairIssues: collectRepairIssues(source),
  };
}

function buildValidationMessage(
  error: ZodError | Error,
  rawOutput: string,
  repairedOutput?: string,
  repairIssues?: string[],
) {
  const issues =
    error instanceof ZodError
      ? JSON.stringify(error.issues, null, 2)
      : error.message;
  const repairSection =
    repairIssues && repairIssues.length > 0
      ? `\nRepair triggers:\n${repairIssues.join("\n")}`
      : "";
  const rawSection = truncateForError(rawOutput);
  const repairedSection = repairedOutput
    ? `\nRepaired output:\n${truncateForError(repairedOutput)}`
    : "";

  return `Model output validation failed.
Issues:
${issues}${repairSection}
Raw output:
${rawSection}${repairedSection}`;
}

async function createStructuredResponse(
  client: OpenAI,
  model: string,
  instructions: string,
  input: string,
) {
  const response = await client.responses.create({
    model,
    instructions,
    input,
    text: {
      format: {
        type: "json_schema",
        name: "response",
        strict: true,
        schema: ANALYSIS_RESPONSE_SCHEMA,
      },
    },
  });

  const rawOutput = extractResponseText(response);

  if (!rawOutput) {
    throw new Error(
      `Responses API returned no output text.\nRaw response:\n${truncateForError(
        safeSerialize(response),
      )}`,
    );
  }

  return rawOutput;
}

async function createTextResponse(
  client: OpenAI,
  model: string,
  instructions: string,
  input: string,
) {
  const response = await client.responses.create({
    model,
    instructions,
    input,
  });

  const rawOutput = extractResponseText(response);

  if (!rawOutput) {
    throw new Error(
      `Responses API returned no output text.\nRaw response:\n${truncateForError(
        safeSerialize(response),
      )}`,
    );
  }

  return rawOutput;
}

async function repairModelOutput(
  client: OpenAI,
  model: string,
  rawOutput: string,
  validationError: Error,
) {
  return createTextResponse(
    client,
    model,
    [
      "You repair malformed model JSON into the exact target schema.",
      "Return raw JSON only. Do not wrap it in markdown.",
      "Preserve original meaning when possible, but fill missing fields with safe defaults.",
      "All final field values must be Chinese except email, phone, and dimension keys.",
      ANALYSIS_JSON_SPEC,
    ].join("\n"),
    [
      "Repair this malformed JSON so it matches the target schema exactly.",
      `Problems detected:\n${validationError.message}`,
      `Malformed output:\n${rawOutput}`,
    ].join("\n\n"),
  );
}

function validateNormalizedResult(
  result: NormalizationResult,
  rawOutput: string,
  repairedOutput?: string,
) {
  const parsed = resumeAnalysisSchema.safeParse(result.normalized);

  if (!parsed.success) {
    throw new ModelOutputValidationError(
      buildValidationMessage(
        parsed.error,
        rawOutput,
        repairedOutput,
        result.repairIssues,
      ),
      rawOutput,
      repairedOutput,
    );
  }

  if (result.repairIssues.length > 0) {
    throw new ModelOutputValidationError(
      buildValidationMessage(
        new Error("Structured fields were missing or malformed."),
        rawOutput,
        repairedOutput,
        result.repairIssues,
      ),
      rawOutput,
      repairedOutput,
    );
  }

  const normalized = normalizeResumeAnalysisOutput(parsed.data);

  return {
    ...normalized,
    recommendation: deriveRecommendation(
      normalized.scoring.overall_score,
      normalized.hard_reject_checks,
    ),
  };
}

async function parseModelOutputWithRecovery(
  client: OpenAI,
  model: string,
  rawOutput: string,
) {
  try {
    const initialResult = normalizeParsedAnalysis(parseJsonLoosely(rawOutput));
    return validateNormalizedResult(initialResult, rawOutput);
  } catch (error) {
    const seedError =
      error instanceof Error ? error : new Error("Unknown model output error.");
    const repairedOutput = await repairModelOutput(client, model, rawOutput, seedError);
    const repairedResult = normalizeParsedAnalysis(parseJsonLoosely(repairedOutput));
    return validateNormalizedResult(repairedResult, rawOutput, repairedOutput);
  }
}

export async function analyzeResumeAgainstJd(
  input: AnalyzeResumeInput,
): Promise<ResumeAnalysisOutput> {
  const { client, config } = await createOpenAIClient(input.runtimeConfig);
  const prompt = buildAnalysisPrompt(input);

  try {
    const rawOutput = await createStructuredResponse(
      client,
      config.model,
      MODEL_INSTRUCTION,
      prompt,
    );
    return parseModelOutputWithRecovery(client, config.model, rawOutput);
  } catch (structuredError) {
    if (isModelAccessError(structuredError)) {
      throw new Error(formatModelAccessError(structuredError));
    }

    const structuredMessage =
      structuredError instanceof Error
        ? structuredError.message
        : "Unknown structured output error.";

    try {
      const rawOutput = await createTextResponse(
        client,
        config.model,
        MODEL_INSTRUCTION,
        prompt,
      );
      return parseModelOutputWithRecovery(client, config.model, rawOutput);
    } catch (fallbackError) {
      if (isModelAccessError(fallbackError)) {
        throw new Error(formatModelAccessError(fallbackError));
      }

      if (fallbackError instanceof ModelOutputValidationError) {
        throw fallbackError;
      }

      const fallbackMessage =
        fallbackError instanceof Error ? fallbackError.message : "Unknown fallback error.";

      throw new ModelOutputValidationError(
        `${structuredMessage}\n\nText fallback also failed.\n${fallbackMessage}`,
        "",
      );
    }
  }
}
