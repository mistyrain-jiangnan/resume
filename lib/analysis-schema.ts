import { z } from "zod";

function truncateArray<T>(value: T[] | undefined, max: number) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.slice(0, max);
}

const riskCategorySchema = z.object({
  info_missing: z.array(z.string()).default([]),
  job_mismatch: z.array(z.string()).default([]),
  to_verify: z.array(z.string()).default([]),
});

const checkItemSchema = z.object({
  item: z.string().min(1),
  conclusion: z.enum([
    "\u547d\u4e2d",
    "\u672a\u547d\u4e2d",
    "\u5f85\u6838\u9a8c",
  ]),
  reason: z.string().min(1),
});

export const resumeAnalysisSchema = z.object({
  candidate_profile: z.object({
    name: z.string().min(1),
    email: z.string().email().or(z.literal("")).default(""),
    phone: z.string().default(""),
    years_of_experience: z.number().min(0).max(60),
    education: z.string().default("\u672a\u660e\u786e"),
    skills: z.array(z.string()).default([]),
  }),
  scoring: z.object({
    overall_score: z.number().int().min(0).max(100),
    match_level: z.enum([
      "\u9ad8\u5339\u914d",
      "\u8f83\u9ad8\u5339\u914d",
      "\u4e00\u822c\u5339\u914d",
      "\u4f4e\u5339\u914d",
    ]),
    dimensions: z
      .array(
        z.object({
          key: z.string().min(1),
          name: z.string().min(1),
          score: z.number().int().min(0).max(100),
          reason: z.string().min(1),
        }),
      )
      .min(3),
  }),
  summary: z.string().min(1),
  strengths: z.array(z.string()).min(1),
  risks: riskCategorySchema,
  hard_reject_checks: z.array(checkItemSchema).default([]),
  bonus_matches: z.array(checkItemSchema).default([]),
  interview_questions: z.array(z.string()).min(3),
  recommendation: z.enum([
    "\u5efa\u8bae\u4f18\u5148\u9762\u8bd5",
    "\u5efa\u8bae\u8fdb\u5165\u4e00\u9762",
    "\u5efa\u8bae\u4fdd\u7559\u89c2\u5bdf",
    "\u5efa\u8bae\u6dd8\u6c70",
  ]),
});

export type ResumeAnalysisOutput = z.infer<typeof resumeAnalysisSchema>;

export function normalizeResumeAnalysisOutput(
  analysis: ResumeAnalysisOutput,
): ResumeAnalysisOutput {
  return {
    ...analysis,
    candidate_profile: {
      ...analysis.candidate_profile,
      skills: truncateArray(analysis.candidate_profile.skills, 12),
    },
    scoring: {
      ...analysis.scoring,
      dimensions: truncateArray(analysis.scoring.dimensions, 6),
    },
    strengths: truncateArray(analysis.strengths, 6),
    risks: {
      info_missing: truncateArray(analysis.risks.info_missing, 6),
      job_mismatch: truncateArray(analysis.risks.job_mismatch, 6),
      to_verify: truncateArray(analysis.risks.to_verify, 6),
    },
    hard_reject_checks: truncateArray(analysis.hard_reject_checks, 8),
    bonus_matches: truncateArray(analysis.bonus_matches, 8),
    interview_questions: truncateArray(analysis.interview_questions, 8),
  };
}
