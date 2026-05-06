import {
  failActiveScreeningRun,
  getScreeningById,
  processScreeningJob,
} from "@/lib/screenings";

const activeRuns = new Map<string, Promise<void>>();
const queuedRuns = new Set<string>();

export function isScreeningRunActive(screeningId: string) {
  return activeRuns.has(screeningId);
}

export function startScreeningRunInBackground(screeningId: string) {
  if (activeRuns.has(screeningId)) {
    queuedRuns.add(screeningId);
    return {
      started: false,
      queued: true,
    };
  }

  const task = Promise.resolve()
    .then(async () => {
      while (true) {
        queuedRuns.delete(screeningId);
        await processScreeningJob(screeningId);

        if (!queuedRuns.has(screeningId)) {
          break;
        }
      }
    })
    .catch(async (error) => {
      const message =
        error instanceof Error
          ? error.message
          : "简历分析任务启动失败。";

      console.error(`Background screening run failed for ${screeningId}:`, error);

      try {
        await failActiveScreeningRun(screeningId, message);
      } catch (syncError) {
        console.error(
          `Failed to persist screening run failure for ${screeningId}:`,
          syncError,
        );
      }
    })
    .finally(() => {
      queuedRuns.delete(screeningId);
      activeRuns.delete(screeningId);
    });

  activeRuns.set(screeningId, task);
  return {
    started: true,
    queued: false,
  };
}

export async function getScreeningForRunResponse(screeningId: string) {
  return getScreeningById(screeningId);
}
