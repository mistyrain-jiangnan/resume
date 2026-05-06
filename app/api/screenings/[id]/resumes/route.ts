import { NextResponse } from "next/server";
import { appendResumesToScreening } from "@/lib/screenings";

export const dynamic = "force-dynamic";

type Context = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const formData = await request.formData();
    const files = formData
      .getAll("files")
      .filter((value): value is File => value instanceof File);

    const result = await appendResumesToScreening(id, files);
    return NextResponse.json(
      {
        screening: result.screening,
        uploadedCount: result.uploadedCount,
        duplicateCount: result.duplicateCount,
      },
      { status: 201 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "追加简历失败。";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
