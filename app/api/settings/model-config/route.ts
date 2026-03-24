import { NextResponse } from "next/server";
import {
  getModelConfigErrorMessage,
  getPublicModelConfig,
  saveModelConfig,
  testModelConfigConnection,
} from "@/lib/model-service-config";

export const dynamic = "force-dynamic";

export async function GET() {
  const config = await getPublicModelConfig();
  return NextResponse.json({ config });
}

export async function PUT(request: Request) {
  try {
    const payload = await request.json();
    await testModelConfigConnection(payload);
    const config = await saveModelConfig(payload);

    return NextResponse.json({ config });
  } catch (error) {
    return NextResponse.json(
      { error: getModelConfigErrorMessage(error) },
      { status: 400 },
    );
  }
}
