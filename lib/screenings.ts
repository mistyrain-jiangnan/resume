import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  deleteCosObjects,
  downloadCosObject,
  getDefaultCosBucketConfig,
  uploadCosObject,
} from "@/lib/cos";
import { analyzeResumeAgainstJd } from "@/lib/openai";
import { assertSupportedResume, extractTextFromResume } from "@/lib/file-parsers";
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
  | "ANALYSIS_FAILED"
  | "DUPLICATE_SKIPPED";

export type RiskCategoryGroup = {
  info_missing: string[];
  job_mismatch: string[];
  to_verify: string[];
};

export type RuleCheckItem = {
  item: string;
  conclusion: "命中" | "未命中" | "待核验";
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
  fileHash: string | null;
  duplicateOfResumeId: string | null;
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

const screeningInclude = {
  resumes: {
    orderBy: {
      createdAt: "asc" as const,
    },
    include: {
      analysis: {
        include: {
          dimensions: {
            orderBy: {
              dimensionKey: "asc" as const,
            },
          },
        },
      },
    },
  },
};

async function getScreeningRecordById(screeningJobId: string) {
  return prisma.screeningJob.findUnique({
    where: { id: screeningJobId },
    include: screeningInclude,
  });
}

async function listScreeningRecords() {
  return prisma.screeningJob.findMany({
    orderBy: { createdAt: "desc" },
    take: 20,
    include: screeningInclude,
  });
}

type ScreeningRecord = NonNullable<
  Awaited<ReturnType<typeof getScreeningRecordById>>
>;
type ScreeningRecordResume = ScreeningRecord["resumes"][number];
type ScreeningRecordAnalysis = NonNullable<ScreeningRecordResume["analysis"]>;
type ScreeningRecordDimension = ScreeningRecordAnalysis["dimensions"][number];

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

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string");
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
      info_missing: normalizeStringArray(objectValue.info_missing),
      job_mismatch: normalizeStringArray(objectValue.job_mismatch),
      to_verify: normalizeStringArray(objectValue.to_verify),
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
      item: typeof item.item === "string" ? item.item : "未命名规则",
      conclusion:
        item.conclusion === "命中" ||
        item.conclusion === "未命中" ||
        item.conclusion === "待核验"
          ? item.conclusion
          : "待核验",
      reason: typeof item.reason === "string" ? item.reason : "未提供说明",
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

function mapDimension(dimension: ScreeningRecordDimension): ScreeningDimension {
  return {
    id: dimension.id,
    resumeAnalysisId: dimension.resumeAnalysisId,
    dimensionKey: dimension.dimensionKey,
    dimensionName: dimension.dimensionName,
    score: dimension.score,
    reason: dimension.reason,
    createdAt: dimension.createdAt.toISOString(),
  };
}

function mapAnalysis(analysis: ScreeningRecordAnalysis): ScreeningAnalysis {
  const normalizedProfile = normalizeCandidateProfile(analysis.candidateProfile);

  return {
    id: analysis.id,
    resumeId: analysis.resumeId,
    overallScore: analysis.overallScore,
    matchLevel: analysis.matchLevel,
    summary: analysis.summary,
    strengths: normalizeStringArray(analysis.strengths),
    risks: normalizeRiskCategories(analysis.risks),
    hardRejectChecks: normalizedProfile.hardRejectChecks,
    bonusMatches: normalizedProfile.bonusMatches,
    interviewQuestions: normalizeStringArray(analysis.interviewQuestions),
    recommendation: analysis.recommendation,
    candidateProfile: normalizedProfile.profile,
    analysisModel: analysis.analysisModel,
    createdAt: analysis.createdAt.toISOString(),
    updatedAt: analysis.updatedAt.toISOString(),
    dimensions: analysis.dimensions.map(mapDimension),
  };
}

function mapResume(resume: ScreeningRecordResume): ScreeningResume {
  return {
    id: resume.id,
    screeningJobId: resume.screeningJobId,
    fileHash: resume.fileHash,
    duplicateOfResumeId: resume.duplicateOfResumeId,
    fileName: resume.fileName,
    storagePath: resume.storagePath,
    storageBucket: resume.storageBucket,
    storageRegion: resume.storageRegion,
    fileType: resume.fileType,
    fileSize: resume.fileSize,
    rawText: resume.rawText,
    parseStatus: resume.parseStatus as ResumeParseStatus,
    candidateName: resume.candidateName,
    candidateEmail: resume.candidateEmail,
    candidatePhone: resume.candidatePhone,
    errorMessage: resume.errorMessage,
    createdAt: resume.createdAt.toISOString(),
    updatedAt: resume.updatedAt.toISOString(),
    analysis: resume.analysis ? mapAnalysis(resume.analysis) : null,
  };
}

function mapScreeningRecord(screening: ScreeningRecord): ScreeningJob {
  return {
    id: screening.id,
    title: screening.title,
    jdText: screening.jdText,
    hardRejectCriteria: screening.hardRejectCriteria,
    bonusCriteria: screening.bonusCriteria,
    status: screening.status as ScreeningJobStatus,
    totalResumes: screening.totalResumes,
    processedResumes: screening.processedResumes,
    failedResumes: screening.failedResumes,
    averageScore: screening.averageScore,
    highMatchCount: screening.highMatchCount,
    createdAt: screening.createdAt.toISOString(),
    updatedAt: screening.updatedAt.toISOString(),
    resumes: screening.resumes.map(mapResume),
  };
}

function buildFileHash(buffer: Buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

async function findExistingResumeByHash(
  screeningJobId: string,
  fileHash: string,
) {
  return prisma.resume.findFirst({
    where: {
      screeningJobId,
      fileHash,
      NOT: {
        parseStatus: "DUPLICATE_SKIPPED",
      },
    },
    orderBy: {
      createdAt: "asc",
    },
  });
}

async function uploadResumeFiles(screeningJobId: string, files: File[]) {
  const storageConfig = getDefaultCosBucketConfig();
  let uploadedCount = 0;
  let duplicateCount = 0;

  for (const file of files) {
    assertSupportedResume(file.name, file.type);

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileHash = buildFileHash(buffer);
    const duplicateResume = await findExistingResumeByHash(screeningJobId, fileHash);

    if (duplicateResume) {
      duplicateCount += 1;

      await prisma.resume.create({
        data: {
          screeningJobId,
          fileHash,
          duplicateOfResumeId: duplicateResume.id,
          fileName: file.name,
          storagePath: "",
          storageBucket: null,
          storageRegion: null,
          fileType: file.type || "application/octet-stream",
          fileSize: file.size,
          parseStatus: "DUPLICATE_SKIPPED",
          errorMessage: `重复件：与“${duplicateResume.fileName}”内容一致，已跳过分析。`,
        },
      });
      continue;
    }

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

    await prisma.resume.create({
      data: {
        screeningJobId,
        fileHash,
        fileName: file.name,
        storagePath,
        storageBucket: storageConfig.bucket,
        storageRegion: storageConfig.region,
        fileType: file.type || "application/octet-stream",
        fileSize: file.size,
        parseStatus: "UPLOADED",
      },
    });

    uploadedCount += 1;
  }

  return {
    uploadedCount,
    duplicateCount,
  };
}

export async function listScreenings() {
  const screenings = await listScreeningRecords();
  return screenings.map(mapScreeningRecord);
}

export async function getScreeningById(id: string) {
  const screening = await getScreeningRecordById(id);
  return screening ? mapScreeningRecord(screening) : null;
}

export async function deleteScreeningJob(screeningJobId: string) {
  const screening = await getScreeningById(screeningJobId);

  if (!screening) {
    throw new Error("筛选任务不存在。");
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

  await prisma.screeningJob.delete({
    where: { id: screeningJobId },
  });
}

export type ScreeningUploadResult = {
  screening: ScreeningJob;
  uploadedCount: number;
  duplicateCount: number;
};

export async function createScreeningJob(input: {
  title?: string;
  jdText: string;
  hardRejectCriteria?: string;
  bonusCriteria?: string;
  files: File[];
}): Promise<ScreeningUploadResult> {
  if (!input.jdText.trim()) {
    throw new Error("岗位 JD 不能为空。");
  }

  if (input.files.length === 0) {
    throw new Error("请至少上传一份 PDF 或 DOCX 简历。");
  }

  const title = input.title?.trim() || deriveScreeningTitle(input.jdText);
  const screening = await prisma.screeningJob.create({
    data: {
      title,
      jdText: input.jdText.trim(),
      hardRejectCriteria: input.hardRejectCriteria?.trim() || null,
      bonusCriteria: input.bonusCriteria?.trim() || null,
      status: "PENDING",
      totalResumes: input.files.length,
    },
  });

  const uploadSummary = await uploadResumeFiles(screening.id, input.files);
  const syncedScreening = await syncScreeningStats(screening.id);

  if (!syncedScreening) {
    throw new Error("创建筛选任务后未能重新加载任务数据。");
  }

  return {
    screening: syncedScreening,
    ...uploadSummary,
  };
}

export async function appendResumesToScreening(
  screeningJobId: string,
  files: File[],
): Promise<ScreeningUploadResult> {
  if (files.length === 0) {
    throw new Error("请至少上传一份 PDF 或 DOCX 简历。");
  }

  const screening = await getScreeningById(screeningJobId);

  if (!screening) {
    throw new Error("筛选任务不存在。");
  }

  const uploadSummary = await uploadResumeFiles(screeningJobId, files);
  const syncedScreening = await syncScreeningStats(screeningJobId);

  if (!syncedScreening) {
    throw new Error("追加简历后未能重新加载任务数据。");
  }

  return {
    screening: syncedScreening,
    ...uploadSummary,
  };
}

export async function retryFailedResumes(screeningJobId: string) {
  const screening = await getScreeningById(screeningJobId);

  if (!screening) {
    throw new Error("筛选任务不存在。");
  }

  const failedResumes = screening.resumes.filter((resume) =>
    failedResumeStatuses.includes(resume.parseStatus),
  );

  if (failedResumes.length === 0) {
    return syncScreeningStats(screeningJobId);
  }

  const analysisIds = failedResumes
    .map((resume) => resume.analysis?.id)
    .filter((value): value is string => Boolean(value));

  if (analysisIds.length > 0) {
    await prisma.analysisDimension.deleteMany({
      where: {
        resumeAnalysisId: {
          in: analysisIds,
        },
      },
    });

    await prisma.resumeAnalysis.deleteMany({
      where: {
        id: {
          in: analysisIds,
        },
      },
    });
  }

  for (const resume of failedResumes) {
    const nextStatus: ResumeParseStatus =
      resume.parseStatus === "ANALYSIS_FAILED" && resume.rawText
        ? "EXTRACTED"
        : "UPLOADED";

    await prisma.resume.update({
      where: { id: resume.id },
      data: {
        parseStatus: nextStatus,
        errorMessage: null,
        candidateName: null,
        candidateEmail: null,
        candidatePhone: null,
      },
    });
  }

  return syncScreeningStats(screeningJobId);
}

export async function syncScreeningStats(screeningJobId: string) {
  const screening = await getScreeningById(screeningJobId);

  if (!screening) {
    throw new Error("筛选任务不存在。");
  }

  const analyzed = screening.resumes.filter(
    (resume) => resume.parseStatus === "ANALYZED" && resume.analysis,
  );
  const failed = screening.resumes.filter((resume) =>
    failedResumeStatuses.includes(resume.parseStatus),
  );
  const duplicateSkipped = screening.resumes.filter(
    (resume) => resume.parseStatus === "DUPLICATE_SKIPPED",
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
    if (
      analyzed.length === 0 &&
      duplicateSkipped.length > 0 &&
      duplicateSkipped.length === screening.resumes.length
    ) {
      status = "COMPLETED";
    } else if (analyzed.length === 0) {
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

  await prisma.screeningJob.update({
    where: { id: screeningJobId },
    data: {
      status,
      totalResumes: screening.resumes.length,
      processedResumes: analyzed.length,
      failedResumes: failed.length,
      averageScore,
      highMatchCount,
    },
  });

  return getScreeningById(screeningJobId);
}

export async function processScreeningJob(screeningJobId: string) {
  const screening = await getScreeningById(screeningJobId);

  if (!screening) {
    throw new Error("筛选任务不存在。");
  }

  const resumesToProcess = screening.resumes.filter((resume) =>
    canProcessResume(resume.parseStatus),
  );

  if (resumesToProcess.length === 0) {
    return syncScreeningStats(screeningJobId);
  }

  const modelConfig = await getActiveModelConfig();

  await prisma.screeningJob.update({
    where: { id: screeningJobId },
    data: { status: "PROCESSING" },
  });

  for (const resume of resumesToProcess) {
    let stage: "extract" | "analysis" = "extract";

    try {
      await prisma.resume.update({
        where: { id: resume.id },
        data: {
          parseStatus: "EXTRACTING",
          errorMessage: null,
        },
      });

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
        throw new Error("未能从简历中提取到有效文本。");
      }

      await prisma.resume.update({
        where: { id: resume.id },
        data: {
          rawText,
          parseStatus: "EXTRACTED",
          errorMessage: null,
        },
      });

      await prisma.resume.update({
        where: { id: resume.id },
        data: {
          parseStatus: "ANALYZING",
        },
      });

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

      const analysisRow = await prisma.resumeAnalysis.upsert({
        where: {
          resumeId: resume.id,
        },
        update: {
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
        create: {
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
      });

      await prisma.analysisDimension.deleteMany({
        where: {
          resumeAnalysisId: analysisRow.id,
        },
      });

      if (analysis.scoring.dimensions.length > 0) {
        await prisma.$transaction(
          analysis.scoring.dimensions.map((dimension) =>
            prisma.analysisDimension.create({
              data: {
                resumeAnalysisId: analysisRow.id,
                dimensionKey: dimension.key,
                dimensionName: dimension.name,
                score: dimension.score,
                reason: dimension.reason,
              },
            }),
          ),
        );
      }

      await prisma.resume.update({
        where: { id: resume.id },
        data: {
          parseStatus: "ANALYZED",
          candidateName: analysis.candidate_profile.name || null,
          candidateEmail: analysis.candidate_profile.email || null,
          candidatePhone: analysis.candidate_profile.phone || null,
          errorMessage: null,
        },
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "简历分析过程中发生未知错误。";
      const failedStatus: ResumeParseStatus =
        stage === "extract" ? "PARSE_FAILED" : "ANALYSIS_FAILED";

      await prisma.resume.update({
        where: { id: resume.id },
        data: {
          parseStatus: failedStatus,
          errorMessage: message,
        },
      });
    } finally {
      await syncScreeningStats(screeningJobId);
    }
  }

  return syncScreeningStats(screeningJobId);
}

export async function failActiveScreeningRun(
  screeningJobId: string,
  errorMessage: string,
) {
  const screening = await getScreeningById(screeningJobId);

  if (!screening) {
    throw new Error("筛选任务不存在。");
  }

  const resumesToFail = screening.resumes.filter((resume) =>
    canProcessResume(resume.parseStatus),
  );

  if (resumesToFail.length === 0) {
    await prisma.screeningJob.update({
      where: { id: screeningJobId },
      data: { status: "FAILED" },
    });

    return syncScreeningStats(screeningJobId);
  }

  await prisma.$transaction(
    resumesToFail.map((resume) =>
      prisma.resume.update({
        where: { id: resume.id },
        data: {
          parseStatus: "ANALYSIS_FAILED",
          errorMessage,
        },
      }),
    ),
  );

  return syncScreeningStats(screeningJobId);
}
