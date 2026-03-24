import { NextResponse } from "next/server";
import { deleteScreeningJob, getScreeningById } from "@/lib/screenings";

export const dynamic = "force-dynamic";

type Context = {
  params: Promise<{ id: string }>;
};

export async function GET(_: Request, context: Context) {
  const { id } = await context.params;
  const screening = await getScreeningById(id);

  if (!screening) {
    return NextResponse.json({ error: "筛选任务不存在。" }, { status: 404 });
  }

  return NextResponse.json({ screening });
}

export async function DELETE(_: Request, context: Context) {
  try {
    const { id } = await context.params;
    await deleteScreeningJob(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "删除筛选任务失败。";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
