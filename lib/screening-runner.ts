import { getScreeningById, processScreeningJob } from "@/lib/screenings";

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
    .catch((error) => {
      console.error(`Background screening run failed for ${screeningId}:`, error);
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
