import { NextResponse } from "next/server";
import { createScreeningJob, listScreenings } from "@/lib/screenings";

export const dynamic = "force-dynamic";

export async function GET() {
  const screenings = await listScreenings();
  return NextResponse.json({ screenings });
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const title = String(formData.get("title") ?? "");
    const jdText = String(formData.get("jdText") ?? "");
    const hardRejectCriteria = String(formData.get("hardRejectCriteria") ?? "");
    const bonusCriteria = String(formData.get("bonusCriteria") ?? "");
    const files = formData
      .getAll("files")
      .filter((value): value is File => value instanceof File);

    const screening = await createScreeningJob({
      title,
      jdText,
      hardRejectCriteria,
      bonusCriteria,
      files,
    });

    return NextResponse.json({ screeningId: screening.id }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "创建筛选任务失败。";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
