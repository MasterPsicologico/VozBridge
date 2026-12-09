import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const GOOGLE_TTS_BASE = "https://texttospeech.googleapis.com/v1";
const requestWindows = new Map<string, { startedAt: number; count: number }>();

function apiKey() {
  return process.env.GOOGLE_CLOUD_TTS_API_KEY || "";
}

async function authorizedUser(req: NextRequest) {
  const authorization = req.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key) return null;
  try {
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.auth.getUser(token);
    return error ? null : data.user;
  } catch {
    return null;
  }
}

function withinRateLimit(userId: string, limit: number) {
  const now = Date.now();
  const current = requestWindows.get(userId);
  if (!current || now - current.startedAt >= 60_000) {
    requestWindows.set(userId, { startedAt: now, count: 1 });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}

export async function GET(req: NextRequest) {
  const user = await authorizedUser(req);
  if (!user) return NextResponse.json({ error: "Debes tener una sesión activa para consultar las voces." }, { status: 401 });
  if (!withinRateLimit(user.id, 60)) return NextResponse.json({ error: "Demasiadas consultas al catálogo. Espera un minuto." }, { status: 429 });
  const key = apiKey();
  if (!key) {
    return NextResponse.json(
      { error: "Falta GOOGLE_CLOUD_TTS_API_KEY en las variables de entorno de Vercel." },
      { status: 503 }
    );
  }
  const languageCode = req.nextUrl.searchParams.get("languageCode") || "";
  if (!/^[a-z]{2,3}-[A-Z]{2,4}$/.test(languageCode)) {
    return NextResponse.json({ error: "Código de idioma no válido." }, { status: 400 });
  }
  try {
    const response = await fetch(
      `${GOOGLE_TTS_BASE}/voices?languageCode=${encodeURIComponent(languageCode)}&key=${encodeURIComponent(key)}`,
      { cache: "no-store", signal: AbortSignal.timeout(10000) }
    );
    const data = await response.json();
    if (!response.ok) {
      console.error("Google TTS voices error:", data?.error?.message || response.status);
      return NextResponse.json(
        { error: data?.error?.message || "No se pudo consultar el catálogo de voces." },
        { status: response.status === 401 || response.status === 403 ? 503 : 502 }
      );
    }
    const voices = Array.isArray(data.voices) ? data.voices.map((voice: any) => ({
      name: voice.name,
      languageCodes: voice.languageCodes,
      ssmlGender: voice.ssmlGender || "NEUTRAL",
      naturalSampleRateHertz: voice.naturalSampleRateHertz,
    })) : [];
    return NextResponse.json({ voices, provider: "Google Cloud Text-to-Speech" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error consultando las voces.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const user = await authorizedUser(req);
  if (!user) return NextResponse.json({ error: "Debes tener una sesión activa para generar audio." }, { status: 401 });
  if (!withinRateLimit(user.id, 18)) return NextResponse.json({ error: "Has alcanzado el límite temporal de voces. Espera un minuto." }, { status: 429 });
  const key = apiKey();
  if (!key) {
    return NextResponse.json(
      { error: "Falta GOOGLE_CLOUD_TTS_API_KEY en las variables de entorno de Vercel." },
      { status: 503 }
    );
  }
  try {
    const body = await req.json();
    const text = typeof body.text === "string" ? body.text.trim() : "";
    const languageCode = typeof body.languageCode === "string" ? body.languageCode : "";
    const voiceName = typeof body.voiceName === "string" ? body.voiceName : "";
    const speakingRate = Number(body.speakingRate);
    if (!text || text.length > 1800) {
      return NextResponse.json({ error: "El texto de voz debe tener entre 1 y 1800 caracteres." }, { status: 400 });
    }
    if (!/^[a-z]{2,3}-[A-Z]{2,4}$/.test(languageCode) || !voiceName || voiceName.length > 100) {
      return NextResponse.json({ error: "La voz o el idioma seleccionado no son válidos." }, { status: 400 });
    }
    const response = await fetch(
      `${GOOGLE_TTS_BASE}/text:synthesize?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          input: { text },
          voice: { languageCode, name: voiceName },
          audioConfig: {
            audioEncoding: "MP3",
            speakingRate: Number.isFinite(speakingRate) ? Math.min(1.2, Math.max(0.7, speakingRate)) : 1,
          },
        }),
      }
    );
    const data = await response.json();
    if (!response.ok || typeof data.audioContent !== "string") {
      console.error("Google TTS synthesis error:", data?.error?.message || response.status);
      return NextResponse.json(
        { error: data?.error?.message || "Google no pudo generar el audio." },
        { status: response.status === 401 || response.status === 403 ? 503 : 502 }
      );
    }
    return NextResponse.json({ audioContent: data.audioContent, audioEncoding: "MP3", provider: "Google Cloud Text-to-Speech" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo generar el audio neuronal.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
