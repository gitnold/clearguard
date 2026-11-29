/**
 * ElevenLabs text-to-speech request. Kept separate from the route so it can be
 * unit tested without booting Next.js. API keys are read only on the server.
 */
export async function synthesizeSpeech(text: string): Promise<{
  ok: boolean;
  status: number;
  audio?: ArrayBuffer;
  error?: string;
}> {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, status: 400, error: "Text is required" };
  if (trimmed.length > 1_000) {
    return { ok: false, status: 400, error: "Text must be 1000 characters or fewer" };
  }

  const apiKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  if (!apiKey || !voiceId) {
    return { ok: false, status: 503, error: "ElevenLabs is not configured" };
  }

  try {
    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: trimmed,
          model_id: "eleven_flash_v2_5",
          voice_settings: { stability: 0.4, similarity_boost: 0.8 },
        }),
      },
    );
    if (!response.ok) return { ok: false, status: 502, error: "TTS request failed" };
    return { ok: true, status: 200, audio: await response.arrayBuffer() };
  } catch {
    return { ok: false, status: 502, error: "TTS request failed" };
  }
}
