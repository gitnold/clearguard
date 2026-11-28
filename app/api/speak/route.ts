import { NextResponse } from "next/server";

/** ElevenLabs Flash v2.5 -> MP3. Add POST /api/speak tests in Phase 1 Spike C. */
export async function POST(request: Request) {
  const { text } = (await request.json()) as { text: string };
  const apiKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;

  if (!apiKey || !voiceId) {
    return NextResponse.json(
      { error: "ElevenLabs is not configured" },
      { status: 503 },
    );
  }

  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/stream`,
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text,
        model_id: "eleven_flash_v2_5",
        voice_settings: { stability: 0.4, similarity_boost: 0.8 },
      }),
    },
  );

  if (!response.ok) {
    return NextResponse.json({ error: "TTS request failed" }, { status: 502 });
  }

  return new NextResponse(await response.arrayBuffer(), {
    headers: { "Content-Type": "audio/mpeg" },
  });
}
