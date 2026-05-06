# Resume Data Layer Migration And Issue Notes

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Assess where Supabase is used in this repository, document the root causes of the current resume-analysis issues, and provide a practical migration plan for moving to a domestic PostgreSQL deployment.

**Architecture:** The current app already uses Prisma for `ModelServiceConfig`, Tencent COS for file storage, and Supabase only as a server-side PostgREST client for screening data. The lowest-risk migration is to keep Prisma as the single ORM, move screening reads/writes from Supabase Admin Client to Prisma, and deploy PostgreSQL in mainland China or a nearby low-latency region.

**Tech Stack:** Next.js 16, React 19, Prisma, PostgreSQL, Supabase JS, Tencent COS, OpenAI-compatible Responses API, `mammoth`, `pdf-parse`

---

## 1. Current Supabase Usage Assessment

### 1.1 Where Supabase is used

Supabase is used only on the server side in this repository.

- `lib/supabase/admin.ts`
  Creates the admin client with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
- `lib/screenings.ts`
  This is the core dependency point. It uses `supabase.from(...).select/insert/update/delete` for:
  - `ScreeningJob`
  - `Resume`
  - `ResumeAnalysis`
  - `AnalysisDimension`
- `lib/env.ts`
  Defines Supabase env vars and required env accessors.
- `app/settings/page.tsx`
  Displays Supabase configuration status in the settings UI.
- `package.json`
  Depends on `@supabase/supabase-js`.

### 1.2 Where Supabase is not used

- File storage is already on Tencent COS, not Supabase Storage.
- Authentication is not implemented with Supabase Auth.
- Realtime is not used.
- Edge Functions are not used.
- `ModelServiceConfig` already uses Prisma directly through `lib/model-service-config.ts`.

### 1.3 What this means

This project is not deeply coupled to the Supabase platform. It is mainly using Supabase as a hosted PostgreSQL access layer plus convenience SDK. That makes migration materially easier than a project that depends on Auth, Realtime, or Storage.

## 2. Existing Data Model And Migration Readiness

The Prisma schema already contains the screening tables and enums:

- `ScreeningJob`
- `Resume`
- `ResumeAnalysis`
- `AnalysisDimension`
- `ModelServiceConfig`
- `ScreeningJobStatus`
- `ResumeParseStatus`
- `ModelConfigConnectionStatus`

This is important because the target data model for a Prisma-only implementation already exists in [prisma/schema.prisma](/Users/yanyu/Project/resume/prisma/schema.prisma). The migration is mostly an access-layer refactor, not a schema redesign.

## 3. Current Issues Already Found

### 3.1 DOCX parsing error

Observed error:

```text
Can't find end of central directory : is this a zip file ?
```

Root cause:

- The app treats files as DOCX when the MIME type or filename extension matches `.docx`.
- DOCX parsing uses `mammoth.extractRawText({ buffer })`.
- DOCX is a ZIP-based format. This error means the uploaded file is not a valid DOCX package, even if its filename ends with `.docx`.

Most likely scenarios:

- The file is actually `.doc`, not `.docx`.
- The file is actually a PDF renamed to `.docx`.
- The file is damaged or incompletely uploaded.
- The source tool exported a malformed DOCX.

Relevant code:

- [lib/file-parsers.ts](/Users/yanyu/Project/resume/lib/file-parsers.ts)

Recommended fix:

- Validate DOCX file signatures before parsing.
- Catch and map `mammoth` / JSZip errors to a clear business error.
- Show a user-facing message like: `该文件不是合法 DOCX，请重新另存为 .docx 后上传。`

### 3.2 PDF parsing error: `DOMMatrix is not defined`

Observed error:

```text
DOMMatrix is not defined
```

Root cause:

- The app parses PDF in Node.js using `pdf-parse@2.4.5`.
- The current integration calls `new PDFParse(...)` directly.
- In Node environments, this stack can require extra canvas-related setup; otherwise `pdf.js` may throw `DOMMatrix is not defined`.

Relevant code:

- [lib/file-parsers.ts](/Users/yanyu/Project/resume/lib/file-parsers.ts)
- [package.json](/Users/yanyu/Project/resume/package.json)

Recommended fix:

- Update the PDF parser integration to the library's Node-compatible setup.
- If the current library remains unstable in this environment, replace it with a server-safe extractor.

### 3.3 Clicking “开始分析” multiple times before analysis really starts

Observed behavior:

- The button shows `正在启动...`
- The task appears to remain in startup state
- Repeated clicks are often needed before the UI enters active analysis

Root cause:

- `/api/screenings/[id]/run` starts the background task and immediately fetches the screening record.
- `processScreeningJob()` only updates the job status to `PROCESSING` after that.
- The front end only starts polling when `screening.status === "PROCESSING"`.

So the first click may actually start the job successfully, but the returned payload still contains `PENDING`, which prevents the UI from polling.

Relevant code:

- [app/api/screenings/[id]/run/route.ts](/Users/yanyu/Project/resume/app/api/screenings/%5Bid%5D/run/route.ts)
- [lib/screening-runner.ts](/Users/yanyu/Project/resume/lib/screening-runner.ts)
- [lib/screenings.ts](/Users/yanyu/Project/resume/lib/screenings.ts)
- [components/screening-live-view.tsx](/Users/yanyu/Project/resume/components/screening-live-view.tsx)

Recommended fix:

- Return a forced `PROCESSING` state after a successful start, or
- Trigger immediate refresh/polling on the client after the run request succeeds

### 3.4 Resume text extraction is fragile even when analysis succeeds

Root cause:

- The app always analyzes raw extracted text, not the original file.
- PDF extraction uses `pageJoiner: ""`, which can glue multiple pages together without separators.
- The system does not support OCR fallback for scanned/image PDFs.
- The UI does not expose `rawText`, so extraction failures are hard to inspect.

Relevant code:

- [lib/file-parsers.ts](/Users/yanyu/Project/resume/lib/file-parsers.ts)
- [lib/screenings.ts](/Users/yanyu/Project/resume/lib/screenings.ts)
- [components/screening-live-view.tsx](/Users/yanyu/Project/resume/components/screening-live-view.tsx)

Recommended fix:

- Preserve page boundaries in extracted PDF text.
- Add OCR fallback for scanned PDFs.
- Add a debug panel or expandable section to show `rawText`.

### 3.5 Supabase overseas latency and availability risk for mainland China users

Root cause:

- The current project depends on a Supabase project hosted outside mainland China.
- The settings page exposes the Supabase URL as a critical dependency.
- Screening workflows involve many sequential DB writes and reads; higher latency makes the startup race and job processing UX worse.

Relevant code:

- [app/settings/page.tsx](/Users/yanyu/Project/resume/app/settings/page.tsx)
- [lib/env.ts](/Users/yanyu/Project/resume/lib/env.ts)
- [lib/screenings.ts](/Users/yanyu/Project/resume/lib/screenings.ts)

## 4. Recommendation: Remove Supabase From Runtime Path

### 4.1 Recommended target architecture

Keep:

- Next.js app
- Prisma
- Tencent COS
- OpenAI-compatible model gateway

Replace:

- Supabase-hosted PostgREST access

With:

- Domestic PostgreSQL accessed through Prisma

### 4.2 Why this is the best fit for this repository

- The app already has Prisma.
- The Prisma schema already models the needed screening tables.
- Supabase platform features are not materially used.
- COS is already domestic and can stay unchanged.
- This reduces both latency and moving parts.

## 5. Deployment Options

### Option A: Short-term mitigation

Move the hosted database and app to a nearby non-mainland region such as Singapore, Tokyo, or Seoul.

Pros:

- Fastest to execute
- Minimal code changes

Cons:

- Still cross-border
- Still subject to overseas connectivity instability
- Does not remove Supabase dependency

### Option B: Recommended long-term path

Move the runtime data layer to domestic PostgreSQL and Prisma only.

Pros:

- Better fit for mainland users
- Lower operational complexity than self-hosted Supabase
- Removes unused platform coupling

Cons:

- Requires a small access-layer refactor
- Requires data migration

### Option C: Self-hosted Supabase in China

Pros:

- Preserves the Supabase operating model

Cons:

- More components to run and maintain
- Higher ops complexity than Prisma + PostgreSQL
- Not justified by current feature usage

## 6. Migration Plan

### Task 1: Inventory and isolate Supabase access

**Files:**
- Modify: `lib/screenings.ts`
- Create: `lib/screenings-repository.ts` or `lib/screenings-store.ts`

- [ ] Extract all database operations in `lib/screenings.ts` behind a repository interface.
- [ ] Separate business logic from transport-specific calls.
- [ ] Keep function signatures for route handlers unchanged.

Expected outcome:

- The rest of the app calls a local repository abstraction instead of directly calling `supabase.from(...)`.

### Task 2: Implement Prisma-backed screening repository

**Files:**
- Create: `lib/screenings-repository-prisma.ts`
- Modify: `lib/screenings.ts`
- Reuse: `lib/prisma.ts`
- Reuse: [prisma/schema.prisma](/Users/yanyu/Project/resume/prisma/schema.prisma)

- [ ] Implement Prisma reads for screening list/detail loading.
- [ ] Implement Prisma writes for creating jobs, appending resumes, updating parse status, saving analyses, deleting analyses, and syncing stats.
- [ ] Keep payload normalization behavior identical where possible.

Expected outcome:

- Runtime screening features no longer depend on Supabase JS.

### Task 3: Migrate existing data to domestic PostgreSQL

**Infra scope:**
- Source: current Supabase PostgreSQL
- Target: domestic PostgreSQL service

- [ ] Export schema and data from the current database.
- [ ] Create the target domestic PostgreSQL instance.
- [ ] Apply Prisma schema or SQL migrations to the target.
- [ ] Import data.
- [ ] Verify row counts for all five tables.

Expected outcome:

- Existing screening history and model configuration are preserved.

### Task 4: Switch environment configuration

**Files:**
- Modify: `lib/env.ts`
- Modify: `app/settings/page.tsx`
- Modify: deployment env configuration
- Remove dependency: `@supabase/supabase-js`

- [ ] Remove required Supabase env vars from runtime path.
- [ ] Replace settings-page dependency checks with PostgreSQL / Prisma connectivity checks.
- [ ] Remove Supabase status cards from the UI or relabel them as database status.

Expected outcome:

- The app no longer requires `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, or `SUPABASE_SERVICE_ROLE_KEY`.

### Task 5: Fix the known analysis pipeline issues during the migration

**Files:**
- Modify: `lib/file-parsers.ts`
- Modify: `components/screening-live-view.tsx`
- Modify: `app/api/screenings/[id]/run/route.ts`

- [ ] Add DOCX signature validation and better error mapping.
- [ ] Fix the PDF parser integration for Node runtime.
- [ ] Preserve PDF page separators.
- [ ] Add `rawText` visibility for debugging.
- [ ] Fix the run-start polling race.

Expected outcome:

- The major known parsing and startup issues are removed as part of the same stabilization effort.

## 7. Suggested Implementation Order

1. Fix the run-start race and parser error handling first.
2. Expose `rawText` in the UI for debugging.
3. Introduce a Prisma repository without changing external API routes.
4. Run migration against a domestic PostgreSQL instance.
5. Remove Supabase-specific env vars and dependency checks.
6. Remove `@supabase/supabase-js` from dependencies.

## 8. Risk Notes

- `lib/screenings.ts` currently mixes orchestration logic and persistence logic in one file. Refactoring this carefully will reduce migration risk.
- Some historical data may rely on the current JSON layout inside `candidateProfile.__screeningMeta`. Preserve that format unless a separate data migration is planned.
- The current background runner is in-memory only. If deployment changes during migration, job continuity across restarts is still a separate reliability gap.

## 9. External Platform Notes

As of 2026-03-25, Supabase official documentation provides regional deployment guidance and self-hosting guidance, but this project should assume no mainland-China managed-region option and plan accordingly.

References:

- Supabase regions: https://supabase.com/docs/guides/platform/regions
- Supabase self-hosting: https://supabase.com/docs/guides/self-hosting

## 10. Bottom-Line Recommendation

For this repository, the pragmatic path is:

1. Stop using Supabase as a runtime dependency.
2. Keep Prisma as the only database access layer.
3. Move PostgreSQL to mainland China or a nearby low-latency region.
4. Fix the parser and startup issues in the same iteration.

This gives the best balance of latency, maintainability, and implementation risk.
