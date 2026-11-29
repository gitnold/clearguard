import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../../api/speak/route";

const original = {
  key: process.env.ELEVENLABS_API_KEY,
  voice: process.env.ELEVENLABS_VOICE_ID,
};

function speakRequest(body: unknown): Request {
  return new Request("http://localhost/api/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/speak", () => {
  beforeEach(() => {
    process.env.ELEVENLABS_API_KEY = "test-key";
    process.env.ELEVENLABS_VOICE_ID = "test-voice";
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (original.key === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = original.key;
    if (original.voice === undefined) delete process.env.ELEVENLABS_VOICE_ID;
    else process.env.ELEVENLABS_VOICE_ID = original.voice;
  });

  it("validates text and JSON input", async () => {
    expect((await POST(speakRequest({}))).status).toBe(400);
    expect((await POST(speakRequest({ text: "   " }))).status).toBe(400);
  });

  it("returns 503 when ElevenLabs is not configured", async () => {
    delete process.env.ELEVENLABS_API_KEY;
    const response = await POST(speakRequest({ text: "Warning" }));
    expect(response.status).toBe(503);
    expect((await response.json()).error).toBe("ElevenLabs is not configured");
  });

  it("returns MP3 audio from ElevenLabs", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => new Uint8Array([73, 68, 51]).buffer,
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(speakRequest({ text: "Warning: the recipient is unknown." }));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("audio/mpeg");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array([73, 68, 51]),
    );

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/v1/text-to-speech/test-voice/stream");
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe("test-key");
  });

  it("does not leak upstream errors to clients", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 401 }),
    );
    const response = await POST(speakRequest({ text: "Warning" }));
    expect(response.status).toBe(502);
    expect(JSON.stringify(await response.json())).not.toContain("test-key");
  });
});
