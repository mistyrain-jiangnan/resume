import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  deleteCosObjects,
  downloadCosObject,
  getDefaultCosBucketConfig,
  uploadCosObject,
} from "@/lib/cos";
import { analyzeResumeAgainstJd } from "@/lib/openai";
import { extractTextFromResume, assertSupportedResume } from "@/lib/file-parsers";
import { getActiveModelConfig } from "@/lib/model-service-config";
import {
  deriveScreeningTitle,
  isTerminalResumeStatus,
  safeFileName,
} from "@/lib/utils";

export type ScreeningJobStatus =
  | "PENDING"
  | "PROCESSING"
  | "COMPLETED"
  | "COMPLETED_WITH_ERRORS"
  | "FAILED";

export type ResumeParseStatus =
  | "UPLOADED"
  | "EXTRACTING"
  | "EXTRACTED"
  | "ANALYZING"
  | "ANALYZED"
  | "PARSE_FAILED"
  | "ANALYSIS_FAILED";

export type RiskCategoryGroup = {
  info_missing: string[];
  job_mismatch: string[];
  to_verify: string[];
};

export type RuleCheckItem = {
  item: string;
  conclusion: "\u547d\u4e2d" | "\u672a\u547d\u4e2d" | "\u5f85\u6838\u9a8c";
  reason: string;
};

export type ScreeningDimension = {
  id: string;
  resumeAnalysisId: string;
  dimensionKey: string;
  dimensionName: string;
  score: number;
  reason: string;
  createdAt: string;
};

export type ScreeningAnalysis = {
  id: string;
  resumeId: string;
  overallScore: number;
  matchLevel: string;
  summary: string;
  strengths: string[];
  risks: RiskCategoryGroup;
  hardRejectChecks: RuleCheckItem[];
  bonusMatches: RuleCheckItem[];
  interviewQuestions: string[];
  recommendation: string;
  candidateProfile: {
    name?: string;
    email?: string;
    phone?: string;
    education?: string;
    years_of_experience?: number;
    skills?: string[];
    [key: string]: unknown;
  };
  analysisModel: string;
  createdAt: string;
  updatedAt: string;
  dimensions: ScreeningDimension[];
};

export type ScreeningResume = {
  id: string;
  screeningJobId: string;
  fileName: string;
  storagePath: string;
  storageBucket: string | null;
  storageRegion: string | null;
  fileType: string;
  fileSize: number;
  rawText: string | null;
  parseStatus: ResumeParseStatus;
  candidateName: string | null;
  candidateEmail: string | null;
  candidatePhone: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  analysis: ScreeningAnalysis | null;
};

export type ScreeningJob = {
  id: string;
  title: string;
  jdText: string;
  hardRejectCriteria: string | null;
  bonusCriteria: string | null;
  status: ScreeningJobStatus;
  totalResumes: number;
  processedResumes: number;
  failedResumes: number;
  averageScore: number | null;
  highMatchCount: number;
  createdAt: string;
  updatedAt: string;
  resumes: ScreeningResume[];
};

type ScreeningJobRow = Omit<ScreeningJob, "resumes">;
type ScreeningResumeRow = Omit<ScreeningResume, "analysis">;
type ScreeningAnalysisRow = Omit<ScreeningAnalysis, "dimensions">;

type SerializedScreeningPayload = {
  version: 2;
  jdText: string;
  hardRejectCriteria: string | null;
  bonusCriteria: string | null;
};

const failedResumeStatuses: ResumeParseStatus[] = [
  "PARSE_FAILED",
  "ANALYSIS_FAILED",
];

const queuedResumeStatuses: ResumeParseStatus[] = ["UPLOADED"];

const activeResumeStatuses: ResumeParseStatus[] = [
  "EXTRACTING",
  "EXTRACTED",
  "ANALYZING",
];

const processableResumeStatuses: ResumeParseStatus[] = [
  ...queuedResumeStatuses,
  ...activeResumeStatuses,
];

const COS_DOWNLOAD_TIMEOUT_MS = 30_000;
const RESUME_EXTRACT_TIMEOUT_MS = 60_000;
const MODEL_ANALYSIS_TIMEOUT_MS = 300_000;

function getSupabase() {
  return createSupabaseAdminClient();
}

function canProcessResume(status: ResumeParseStatus) {
  return processableResumeStatuses.includes(status);
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
) {
  let timer: NodeJS.Timeout | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

function serializeScreeningPayload(input: {
  jdText: string;
  hardRejectCriteria?: string | null;
  bonusCriteria?: string | null;
}) {
  return JSON.stringify({
    version: 2,
    jdText: input.jdText.trim(),
    hardRejectCriteria: input.hardRejectCriteria?.trim() || null,
    bonusCriteria: input.bonusCriteria?.trim() || null,
  } satisfies SerializedScreeningPayload);
}

function parseScreeningPayload(value: string) {
  try {
    const parsed = JSON.parse(value) as Partial<SerializedScreeningPayload>;

    if (parsed.version === 2 && typeof parsed.jdText === "string") {
      return {
        jdText: parsed.jdText,
        hardRejectCriteria: parsed.hardRejectCriteria ?? null,
        bonusCriteria: parsed.bonusCriteria ?? null,
      };
    }
  } catch {
    // ignore and fall back to legacy plain-text JD
  }

  return {
    jdText: value,
    hardRejectCriteria: null,
    bonusCriteria: null,
  };
}

function normalizeRiskCategories(value: unknown): RiskCategoryGroup {
  if (Array.isArray(value)) {
    return {
      info_missing: [],
      job_mismatch: [],
      to_verify: value.filter((item): item is string => typeof item === "string"),
    };
  }

  if (value && typeof value === "object") {
    const objectValue = value as Record<string, unknown>;
    return {
      info_missing: Array.isArray(objectValue.info_missing)
        ? objectValue.info_missing.filter((item): item is string => typeof item === "string")
        : [],
      job_mismatch: Array.isArray(objectValue.job_mismatch)
        ? objectValue.job_mismatch.filter((item): item is string => typeof item === "string")
        : [],
      to_verify: Array.isArray(objectValue.to_verify)
        ? objectValue.to_verify.filter((item): item is string => typeof item === "string")
        : [],
    };
  }

  return {
    info_missing: [],
    job_mismatch: [],
    to_verify: [],
  };
}

function normalizeRuleChecks(value: unknown): RuleCheckItem[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((item) => ({
      item: typeof item.item === "string" ? item.item : "\u672a\u547d\u540d\u89c4\u5219",
      conclusion:
        item.conclusion === "\u547d\u4e2d" ||
        item.conclusion === "\u672a\u547d\u4e2d" ||
        item.conclusion === "\u5f85\u6838\u9a8c"
          ? item.conclusion
          : "\u5f85\u6838\u9a8c",
      reason: typeof item.reason === "string" ? item.reason : "\u672a\u63d0\u4f9b\u8bf4\u660e",
    }));
}

function normalizeCandidateProfile(value: unknown) {
  const baseProfile =
    value && typeof value === "object" ? { ...(value as Record<string, unknown>) } : {};
  const meta =
    baseProfile.__screeningMeta &&
    typeof baseProfile.__screeningMeta === "object"
      ? (baseProfile.__screeningMeta as Record<string, unknown>)
      : {};

  delete baseProfile.__screeningMeta;

  return {
    profile: baseProfile,
    hardRejectChecks: normalizeRuleChecks(meta.hardRejectChecks),
    bonusMatches: normalizeRuleChecks(meta.bonusMatches),
  };
}

function mapScreeningRows(
  screenings: ScreeningJobRow[],
  resumes: ScreeningResumeRow[],
  analyses: ScreeningAnalysisRow[],
  dimensions: ScreeningDimension[],
) {
  const dimensionsByAnalysisId = new Map<string, ScreeningDimension[]>();

  for (const dimension of dimensions) {
    const current = dimensionsByAnalysisId.get(dimension.resumeAnalysisId) ?? [];
    current.push(dimension);
    dimensionsByAnalysisId.set(dimension.resumeAnalysisId, current);
  }

  const analysesByResumeId = new Map<string, ScreeningAnalysis>();

  for (const analysis of analyses) {
    const normalizedProfile = normalizeCandidateProfile(analysis.candidateProfile);

    analysesByResumeId.set(analysis.resumeId, {
      ...analysis,
      strengths: Array.isArray(analysis.strengths) ? analysis.strengths : [],
      risks: normalizeRiskCategories(analysis.risks),
      hardRejectChecks: normalizedProfile.hardRejectChecks,
      bonusMatches: normalizedProfile.bonusMatches,
      interviewQuestions: Array.isArray(analysis.interviewQuestions)
        ? analysis.interviewQuestions
        : [],
      candidateProfile: normalizedProfile.profile,
      dimensions:
        dimensionsByAnalysisId.get(analysis.id)?.toSorted((a, b) =>
          a.dimensionKey.localeCompare(b.dimensionKey),
        ) ?? [],
    });
  }

  const resumesByScreeningId = new Map<string, ScreeningResume[]>();

  for (const resume of resumes) {
    const current = resumesByScreeningId.get(resume.screeningJobId) ?? [];
    current.push({
      ...resume,
      analysis: analysesByResumeId.get(resume.id) ?? null,
    });
    resumesByScreeningId.set(resume.screeningJobId, current);
  }

  return screenings.map((screening) => {
    const parsedPayload = parseScreeningPayload(screening.jdText);

    return {
      ...screening,
      jdText: parsedPayload.jdText,
      hardRejectCriteria: parsedPayload.hardRejectCriteria,
      bonusCriteria: parsedPayload.bonusCriteria,
      resumes:
        resumesByScreeningId
          .get(screening.id)
          ?.toSorted(
            (left, right) =>
              new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime(),
          ) ?? [],
    };
  });
}

async function loadRelatedData(screeningIds: string[]) {
  const supabase = getSupabase();

  if (screeningIds.length === 0) {
    return {
      resumes: [] as ScreeningResumeRow[],
      analyses: [] as ScreeningAnalysisRow[],
      dimensions: [] as ScreeningDimension[],
    };
  }

  const { data: resumes, error: resumesError } = await supabase
    .from("Resume")
    .select("*")
    .in("screeningJobId", screeningIds);

  if (resumesError) {
    throw new Error(resumesError.message);
  }

  const resumeIds = (resumes ?? []).map((resume) => resume.id);

  if (resumeIds.length === 0) {
    return {
      resumes: (resumes ?? []) as ScreeningResumeRow[],
      analyses: [] as ScreeningAnalysisRow[],
      dimensions: [] as ScreeningDimension[],
    };
  }

  const { data: analyses, error: analysesError } = await supabase
    .from("ResumeAnalysis")
    .select("*")
    .in("resumeId", resumeIds);

  if (analysesError) {
    throw new Error(analysesError.message);
  }

  const analysisIds = (analyses ?? []).map((analysis) => analysis.id);

  if (analysisIds.length === 0) {
    return {
      resumes: (resumes ?? []) as ScreeningResumeRow[],
      analyses: [] as ScreeningAnalysisRow[],
      dimensions: [] as ScreeningDimension[],
    };
  }

  const { data: dimensions, error: dimensionsError } = await supabase
    .from("AnalysisDimension")
    .select("*")
    .in("resumeAnalysisId", analysisIds);

  if (dimensionsError) {
    throw new Error(dimensionsError.message);
  }

  return {
    resumes: (resumes ?? []) as ScreeningResumeRow[],
    analyses: (analyses ?? []) as ScreeningAnalysisRow[],
    dimensions: (dimensions ?? []) as ScreeningDimension[],
  };
}

async function uploadResumeFiles(screeningJobId: string, files: File[]) {
  const supabase = getSupabase();
  const storageConfig = getDefaultCosBucketConfig();

  for (const file of files) {
    assertSupportedResume(file.name, file.type);

    const buffer = Buffer.from(await file.arrayBuffer());
    const storagePath = `${screeningJobId}/${crypto.randomUUID()}-${safeFileName(file.name)}`;

    try {
      await uploadCosObject({
        key: storagePath,
        body: buffer,
        contentType: file.type || "application/octet-stream",
        contentLength: buffer.length,
        bucket: storageConfig.bucket,
        region: storageConfig.region,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "unknown COS upload error";
      throw new Error(`Failed to upload ${file.name}: ${message}`);
    }

    const { error: resumeError } = await supabase.from("Resume").insert({
      screeningJobId,
      fileName: file.name,
      storagePath,
      storageBucket: storageConfig.bucket,
      storageRegion: storageConfig.region,
      fileType: file.type || "application/octet-stream",
      fileSize: file.size,
      parseStatus: "UPLOADED",
    });

    if (resumeError) {
      throw new Error(`闁告劖鐟ラ崣鍡欑不閳ь剟宕㈤崱姘煎敹鐟滅増娲栭妵鎴犳嫻閵夘垳绐?{resumeError.message}`);
    }
  }
}

export async function listScreenings() {
  const supabase = getSupabase();
  const { data: screenings, error } = await supabase
    .from("ScreeningJob")
    .select("*")
    .order("createdAt", { ascending: false })
    .limit(20);

  if (error) {
    throw new Error(error.message);
  }

  const rows = (screenings ?? []) as ScreeningJobRow[];
  const related = await loadRelatedData(rows.map((screening) => screening.id));

  return mapScreeningRows(rows, related.resumes, related.analyses, related.dimensions);
}

export async function getScreeningById(id: string) {
  const supabase = getSupabase();
  const { data: screening, error } = await supabase
    .from("ScreeningJob")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!screening) {
    return null;
  }

  const related = await loadRelatedData([id]);

  return mapScreeningRows(
    [screening as ScreeningJobRow],
    related.resumes,
    related.analyses,
    related.dimensions,
  )[0];
}

export async function deleteScreeningJob(screeningJobId: string) {
  const supabase = getSupabase();
  const screening = await getScreeningById(screeningJobId);

  if (!screening) {
    throw new Error("\u7b5b\u9009\u4efb\u52a1\u4e0d\u5b58\u5728\u3002");
  }

  const storageObjects = screening.resumes
    .filter((resume) => Boolean(resume.storagePath))
    .map((resume) => ({
      key: resume.storagePath,
      bucket: resume.storageBucket,
      region: resume.storageRegion,
    }));

  if (storageObjects.length > 0) {
    try {
      await deleteCosObjects(storageObjects);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "unknown COS delete error";
      throw new Error(`Failed to delete stored resume files: ${message}`);
    }
  }
  const { error: deleteError } = await supabase
    .from("ScreeningJob")
    .delete()
    .eq("id", screeningJobId);

  if (deleteError) {
    throw new Error(`闁告帞濞€濞呭海绮靛☉鈶╁亾婢跺宕查柛鏂衡偓鐐戒杭閻犳劑鍎荤槐?{deleteError.message}`);
  }
}

export async function createScreeningJob(input: {
  title?: string;
  jdText: string;
  hardRejectCriteria?: string;
  bonusCriteria?: string;
  files: File[];
}) {
  if (!input.jdText.trim()) {
    throw new Error("\u5c97\u4f4d JD \u4e0d\u80fd\u4e3a\u7a7a\u3002");
  }

  if (input.files.length === 0) {
    throw new Error(
      "\u8bf7\u81f3\u5c11\u4e0a\u4f20\u4e00\u4efd PDF \u6216 DOCX \u7b80\u5386\u3002",
    );
  }

  const supabase = getSupabase();
  const title = input.title?.trim() || deriveScreeningTitle(input.jdText);

  const { data: screening, error: screeningError } = await supabase
    .from("ScreeningJob")
    .insert({
      title,
      jdText: serializeScreeningPayload({
        jdText: input.jdText,
        hardRejectCriteria: input.hardRejectCriteria,
        bonusCriteria: input.bonusCriteria,
      }),
      status: "PENDING",
      totalResumes: input.files.length,
    })
    .select("*")
    .single();

  if (screeningError || !screening) {
    throw new Error(
      screeningError?.message ?? "\u521b\u5efa\u7b5b\u9009\u4efb\u52a1\u5931\u8d25\u3002",
    );
  }

  await uploadResumeFiles(screening.id, input.files);

  return screening as ScreeningJobRow;
}

export async function appendResumesToScreening(
  screeningJobId: string,
  files: File[],
) {
  if (files.length === 0) {
    throw new Error(
      "\u8bf7\u81f3\u5c11\u4e0a\u4f20\u4e00\u4efd PDF \u6216 DOCX \u7b80\u5386\u3002",
    );
  }

  const screening = await getScreeningById(screeningJobId);

  if (!screening) {
    throw new Error("\u7b5b\u9009\u4efb\u52a1\u4e0d\u5b58\u5728\u3002");
  }

  await uploadResumeFiles(screeningJobId, files);

  return syncScreeningStats(screeningJobId);
}

export async function retryFailedResumes(screeningJobId: string) {
  const screening = await getScreeningById(screeningJobId);

  if (!screening) {
    throw new Error("\u7b5b\u9009\u4efb\u52a1\u4e0d\u5b58\u5728\u3002");
  }

  const failedResumes = screening.resumes.filter((resume) =>
    failedResumeStatuses.includes(resume.parseStatus),
  );

  if (failedResumes.length === 0) {
    return syncScreeningStats(screeningJobId);
  }

  const supabase = getSupabase();
  const analysisIds = failedResumes
    .map((resume) => resume.analysis?.id)
    .filter((value): value is string => Boolean(value));

  if (analysisIds.length > 0) {
    const { error: deleteDimensionsError } = await supabase
      .from("AnalysisDimension")
      .delete()
      .in("resumeAnalysisId", analysisIds);

    if (deleteDimensionsError) {
      throw new Error(deleteDimensionsError.message);
    }

    const { error: deleteAnalysesError } = await supabase
      .from("ResumeAnalysis")
      .delete()
      .in("id", analysisIds);

    if (deleteAnalysesError) {
      throw new Error(deleteAnalysesError.message);
    }
  }

  for (const resume of failedResumes) {
    const nextStatus: ResumeParseStatus =
      resume.parseStatus === "ANALYSIS_FAILED" && resume.rawText
        ? "EXTRACTED"
        : "UPLOADED";

    const { error: resumeError } = await supabase
      .from("Resume")
      .update({
        parseStatus: nextStatus,
        errorMessage: null,
        candidateName: null,
        candidateEmail: null,
        candidatePhone: null,
      })
      .eq("id", resume.id);

    if (resumeError) {
      throw new Error(resumeError.message);
    }
  }

  return syncScreeningStats(screeningJobId);
}

export async function syncScreeningStats(screeningJobId: string) {
  const screening = await getScreeningById(screeningJobId);

  if (!screening) {
    throw new Error("\u7b5b\u9009\u4efb\u52a1\u4e0d\u5b58\u5728\u3002");
  }

  const analyzed = screening.resumes.filter(
    (resume) => resume.parseStatus === "ANALYZED" && resume.analysis,
  );
  const failed = screening.resumes.filter((resume) =>
    failedResumeStatuses.includes(resume.parseStatus),
  );
  const finished = screening.resumes.filter((resume) =>
    isTerminalResumeStatus(resume.parseStatus),
  );
  const queued = screening.resumes.filter((resume) =>
    queuedResumeStatuses.includes(resume.parseStatus),
  );
  const inProgress = screening.resumes.filter((resume) =>
    activeResumeStatuses.includes(resume.parseStatus),
  );

  const averageScore =
    analyzed.length > 0
      ? analyzed.reduce((sum, resume) => sum + (resume.analysis?.overallScore ?? 0), 0) /
        analyzed.length
      : null;
  const highMatchCount = analyzed.filter(
    (resume) => (resume.analysis?.overallScore ?? 0) >= 75,
  ).length;

  let status: ScreeningJobStatus = screening.status;

  if (screening.resumes.length > 0 && finished.length === screening.resumes.length) {
    if (analyzed.length === 0) {
      status = "FAILED";
    } else if (failed.length > 0) {
      status = "COMPLETED_WITH_ERRORS";
    } else {
      status = "COMPLETED";
    }
  } else if (inProgress.length > 0) {
    status = "PROCESSING";
  } else if (queued.length > 0) {
    status = "PENDING";
  }

  const supabase = getSupabase();
  const { error } = await supabase
    .from("ScreeningJob")
    .update({
      status,
      totalResumes: screening.resumes.length,
      processedResumes: analyzed.length,
      failedResumes: failed.length,
      averageScore,
      highMatchCount,
    })
    .eq("id", screeningJobId);

  if (error) {
    throw new Error(error.message);
  }

  return getScreeningById(screeningJobId);
}

export async function processScreeningJob(screeningJobId: string) {
  const screening = await getScreeningById(screeningJobId);

  if (!screening) {
    throw new Error("\u7b5b\u9009\u4efb\u52a1\u4e0d\u5b58\u5728\u3002");
  }

  const resumesToProcess = screening.resumes.filter((resume) =>
    canProcessResume(resume.parseStatus),
  );

  if (resumesToProcess.length === 0) {
    return syncScreeningStats(screeningJobId);
  }

  const modelConfig = await getActiveModelConfig();
  const supabase = getSupabase();
  await supabase
    .from("ScreeningJob")
    .update({ status: "PROCESSING" })
    .eq("id", screeningJobId);

  for (const resume of resumesToProcess) {
    let stage: "extract" | "analysis" = "extract";

    try {
      await supabase
        .from("Resume")
        .update({
          parseStatus: "EXTRACTING",
          errorMessage: null,
        })
        .eq("id", resume.id);

      const buffer = await withTimeout(
        downloadCosObject({
          key: resume.storagePath,
          bucket: resume.storageBucket,
          region: resume.storageRegion,
        }),
        COS_DOWNLOAD_TIMEOUT_MS,
        "Downloading the resume from Tencent COS timed out.",
      );
      const rawText = await withTimeout(
        extractTextFromResume({
          fileName: resume.fileName,
          mimeType: resume.fileType,
          buffer,
        }),
        RESUME_EXTRACT_TIMEOUT_MS,
        "Extracting text from the resume timed out.",
      );

      if (!rawText.trim()) {
        throw new Error(
          "\u672a\u80fd\u4ece\u7b80\u5386\u4e2d\u63d0\u53d6\u5230\u6709\u6548\u6587\u672c\u3002",
        );
      }

      await supabase
        .from("Resume")
        .update({
          rawText,
          parseStatus: "EXTRACTED",
          errorMessage: null,
        })
        .eq("id", resume.id);

      await supabase
        .from("Resume")
        .update({
          parseStatus: "ANALYZING",
        })
        .eq("id", resume.id);

      stage = "analysis";

      const analysis = await withTimeout(
        analyzeResumeAgainstJd({
          jdText: screening.jdText,
          resumeText: rawText,
          fileName: resume.fileName,
          hardRejectCriteria: screening.hardRejectCriteria,
          bonusCriteria: screening.bonusCriteria,
          runtimeConfig: modelConfig,
        }),
        MODEL_ANALYSIS_TIMEOUT_MS,
        "The AI analysis request timed out.",
      );

      const { data: analysisRow, error: analysisError } = await supabase
        .from("ResumeAnalysis")
        .upsert(
          {
            resumeId: resume.id,
            overallScore: analysis.scoring.overall_score,
            matchLevel: analysis.scoring.match_level,
            summary: analysis.summary,
            strengths: analysis.strengths,
            risks: analysis.risks,
            interviewQuestions: analysis.interview_questions,
            recommendation: analysis.recommendation,
            candidateProfile: {
              ...analysis.candidate_profile,
              __screeningMeta: {
                hardRejectChecks: analysis.hard_reject_checks,
                bonusMatches: analysis.bonus_matches,
              },
            },
            analysisModel: modelConfig.model,
          },
          {
            onConflict: "resumeId",
          },
        )
        .select("*")
        .single();

      if (analysisError || !analysisRow) {
        throw new Error(
          analysisError?.message ?? "Failed to save analysis result.",
        );
      }

      const { error: deleteDimensionsError } = await supabase
        .from("AnalysisDimension")
        .delete()
        .eq("resumeAnalysisId", analysisRow.id);

      if (deleteDimensionsError) {
        throw new Error(deleteDimensionsError.message);
      }

      const { error: dimensionError } = await supabase
        .from("AnalysisDimension")
        .insert(
          analysis.scoring.dimensions.map((dimension) => ({
            resumeAnalysisId: analysisRow.id,
            dimensionKey: dimension.key,
            dimensionName: dimension.name,
            score: dimension.score,
            reason: dimension.reason,
          })),
        );

      if (dimensionError) {
        throw new Error(dimensionError.message);
      }

      await supabase
        .from("Resume")
        .update({
          parseStatus: "ANALYZED",
          candidateName: analysis.candidate_profile.name || null,
          candidateEmail: analysis.candidate_profile.email || null,
          candidatePhone: analysis.candidate_profile.phone || null,
          errorMessage: null,
        })
        .eq("id", resume.id);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "\u7b80\u5386\u5206\u6790\u8fc7\u7a0b\u4e2d\u53d1\u751f\u672a\u77e5\u9519\u8bef\u3002";
      const failedStatus: ResumeParseStatus =
        stage === "extract" ? "PARSE_FAILED" : "ANALYSIS_FAILED";

      await supabase
        .from("Resume")
        .update({
          parseStatus: failedStatus,
          errorMessage: message,
        })
        .eq("id", resume.id);
    } finally {
      await syncScreeningStats(screeningJobId);
    }
  }

  return syncScreeningStats(screeningJobId);
}



