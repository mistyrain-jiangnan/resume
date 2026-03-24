import { NextResponse } from "next/server";
import {
  getModelConfigErrorMessage,
  testModelConfigConnection,
} from "@/lib/model-service-config";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const result = await testModelConfigConnection(payload);

    return NextResponse.json({
      ok: true,
      provider: result.provider,
      model: result.model,
      apiKeyHint: result.apiKeyHint,
    });
  } catch (error) {
    return NextResponse.json(
      { error: getModelConfigErrorMessage(error) },
      { status: 400 },
    );
  }
}
