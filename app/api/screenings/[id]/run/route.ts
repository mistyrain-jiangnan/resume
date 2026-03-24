import { NextResponse } from "next/server";
import {
  getScreeningForRunResponse,
  startScreeningRunInBackground,
} from "@/lib/screening-runner";

export const dynamic = "force-dynamic";

type Context = {
  params: Promise<{ id: string }>;
};

export async function POST(_: Request, context: Context) {
  try {
    const { id } = await context.params;
    const runState = startScreeningRunInBackground(id);

    const screening = await getScreeningForRunResponse(id);

    return NextResponse.json(
      {
        screening,
        started: runState.started,
        queued: runState.queued,
      },
      { status: 202 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "启动分析任务失败。";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
