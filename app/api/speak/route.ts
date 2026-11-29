import { NextResponse } from "next/server";
import { synthesizeSpeech } from "@/app/lib/speech";

export const runtime = "nodejs";

/** ElevenLabs Flash v2.5 -> MP3. Used automatically by the risk modal. */
export async function POST(request: Request) {
  let text: unknown;
  try {
    ({ text } = (await request.json()) as { text?: unknown });
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }
  if (typeof text !== "string") {
    return NextResponse.json({ error: "Text must be a string" }, { status: 400 });
  }

  const result = await synthesizeSpeech(text);
  if (!result.ok || !result.audio) {
    return NextResponse.json({ error: result.error ?? "TTS request failed" }, {
      status: result.status,
    });
  }
  return new NextResponse(result.audio, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
  });
}
