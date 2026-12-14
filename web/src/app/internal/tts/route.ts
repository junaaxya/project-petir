import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const ELEVENLABS_BASE = "https://api.elevenlabs.io/v1";
const VOICES = {
  sarah: "EXAVITQu4vr4xnSDxMaL",
  matilda: "XrExE9yKIg1WjnnlVkGX",
  alice: "Xb7hH8MSUJpSbSDYk0k2",
  bella: "hpp4J3VqNfWAUOO0d1Us",
} as const;
type VoiceKey = keyof typeof VOICES;
const MAX_TEXT_LENGTH = 1000;
const MODEL_ID = "eleven_v4";
const STABILITY = { expressive: 0.3, natural: 0.5, steady: 0.8 } as const;

function voiceId(choice: unknown): string {
  if (choice === "custom" && process.env.ELEVENLABS_VOICE_ID) return process.env.ELEVENLABS_VOICE_ID;
  if (typeof choice === "string" && choice in VOICES) return VOICES[choice as VoiceKey];
  return process.env.ELEVENLABS_VOICE_ID || VOICES.sarah;
}

// Generation spends the station's ElevenLabs credits, so it is admin-only. Outside
// development the caller's X-API-Key must be accepted by the backend's operator endpoint.
async function isAdmin(request: NextRequest): Promise<boolean> {
  if (process.env.NODE_ENV === "development") return true;
  const key = request.headers.get("x-api-key");
  if (!key) return false;
  const target = process.env.API_PROXY_TARGET || "http://server:8000";
  try {
    const res = await fetch(`${target}/api/system/summary`, { headers: { "X-API-Key": key }, cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  return NextResponse.json({ configured: Boolean(process.env.ELEVENLABS_API_KEY), customVoice: Boolean(process.env.ELEVENLABS_VOICE_ID) });
}

export async function POST(request: NextRequest) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "TTS_NOT_CONFIGURED" }, { status: 503 });

  const body = (await request.json().catch(() => null)) as { text?: unknown; delivery?: unknown; voice?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return NextResponse.json({ error: "TEXT_REQUIRED" }, { status: 400 });
  if (text.length > MAX_TEXT_LENGTH) return NextResponse.json({ error: "TEXT_TOO_LONG" }, { status: 400 });
  const delivery = typeof body?.delivery === "string" && body.delivery in STABILITY ? (body.delivery as keyof typeof STABILITY) : "natural";

  const upstream = await fetch(`${ELEVENLABS_BASE}/text-to-speech/${voiceId(body?.voice)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({
      text,
      model_id: MODEL_ID,
      voice_settings: { stability: STABILITY[delivery], similarity_boost: 0.8 },
    }),
  });
  if (!upstream.ok) {
    const detail = (await upstream.json().catch(() => null)) as { detail?: { status?: string; code?: string } } | null;
    const upstreamCode = detail?.detail?.status ?? detail?.detail?.code ?? null;
    return NextResponse.json({ error: "TTS_UPSTREAM_ERROR", upstreamStatus: upstream.status, upstreamCode }, { status: 502 });
  }
  return new NextResponse(upstream.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
}
