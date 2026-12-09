import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NVIDIA_TTS_BASE = "https://877104f7-e885-42b9-8de8-f6e4c6303969.invocation.api.nvcf.nvidia.com/v1/audio";
const requestWindows = new Map<string, { startedAt: number; count: number }>();

function apiKey() {
  return process.env.NVIDIA_API_KEY || "";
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

async function fetchNvidiaVoiceCatalog(key: string) {
  const response = await fetch(`${NVIDIA_TTS_BASE}/list_voices`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data?.detail || data?.message || data?.error || `HTTP ${response.status}`;
    throw new Error(typeof detail === "string" ? detail : "NVIDIA no pudo entregar el catálogo de voces.");
  }
  return data as Record<string, { voices?: string[] }>;
}

function providerErrorMessage(data: any, status: number) {
  const detail = data?.detail || data?.message || data?.error || `NVIDIA TTS respondió con HTTP ${status}.`;
  return typeof detail === "string" ? detail : "NVIDIA no pudo completar la síntesis de voz.";
}

export async function GET(req: NextRequest) {
  const user = await authorizedUser(req);
  if (!user) return NextResponse.json({ error: "Debes tener una sesión activa para consultar las voces." }, { status: 401 });
  if (!withinRateLimit(user.id, 60)) return NextResponse.json({ error: "Demasiadas consultas al catálogo. Espera un minuto." }, { status: 429 });

  const key = apiKey();
  if (!key) return NextResponse.json({ error: "Falta NVIDIA_API_KEY en las variables de entorno de Vercel." }, { status: 503 });

  const languageCode = req.nextUrl.searchParams.get("languageCode") || "";
  if (!/^[a-z]{2,3}-[A-Z]{2,4}$/.test(languageCode)) {
    return NextResponse.json({ error: "Código de idioma no válido." }, { status: 400 });
  }

  try {
    const catalog = await fetchNvidiaVoiceCatalog(key);
    const locale = languageCode.toUpperCase();
    const allVoices = Object.values(catalog).flatMap(entry => Array.isArray(entry?.voices) ? entry.voices : []);
    const voices = [...new Set(allVoices)]
      .filter(name => name.toUpperCase().includes(`.${locale}.`))
      .map(name => ({
        name,
        languageCodes: [languageCode],
        ssmlGender: "NEUTRAL",
      }));

    return NextResponse.json({
      voices,
      provider: "NVIDIA Magpie TTS Multilingual",
      languageCode,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error consultando el catálogo NVIDIA.";
    console.error("NVIDIA TTS voice catalog error:", message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const user = await authorizedUser(req);
  if (!user) return NextResponse.json({ error: "Debes tener una sesión activa para generar audio." }, { status: 401 });
  if (!withinRateLimit(user.id, 18)) return NextResponse.json({ error: "Has alcanzado el límite temporal de voces. Espera un minuto." }, { status: 429 });

  const key = apiKey();
  if (!key) return NextResponse.json({ error: "Falta NVIDIA_API_KEY en las variables de entorno de Vercel." }, { status: 503 });

  try {
    const body = await req.json();
    const text = typeof body.text === "string" ? body.text.trim() : "";
    const languageCode = typeof body.languageCode === "string" ? body.languageCode : "";
    const voiceName = typeof body.voiceName === "string" ? body.voiceName : "";

    if (!text || text.length > 1800) {
      return NextResponse.json({ error: "El texto de voz debe tener entre 1 y 1800 caracteres." }, { status: 400 });
    }
    if (!/^[a-z]{2,3}-[A-Z]{2,4}$/.test(languageCode) || !voiceName || voiceName.length > 160) {
      return NextResponse.json({ error: "La voz o el idioma seleccionado no son válidos." }, { status: 400 });
    }
    if (!voiceName.toUpperCase().includes(`.${languageCode.toUpperCase()}.`)) {
      return NextResponse.json({ error: "La voz seleccionada no corresponde al idioma solicitado." }, { status: 400 });
    }

    const form = new FormData();
    form.set("text", text);
    form.set("language", languageCode);
    form.set("voice", voiceName);
    form.set("encoding", "LINEAR_PCM");
    form.set("sample_rate_hz", "44100");

    const response = await fetch(`${NVIDIA_TTS_BASE}/synthesize`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });

    if (!response.ok) {
      const errorText = await response.text();
      let errorData: any = null;
      try { errorData = JSON.parse(errorText); } catch {}
      const message = providerErrorMessage(errorData, response.status);
      console.error("NVIDIA TTS synthesis error:", message);
      return NextResponse.json(
        { error: response.status === 401 || response.status === 403
          ? "NVIDIA rechazó la clave o todavía no tiene acceso a Magpie TTS. Comprueba el acceso al modelo en NVIDIA."
          : message },
        { status: response.status === 401 || response.status === 403 ? 503 : 502 }
      );
    }

    const audioBuffer = Buffer.from(await response.arrayBuffer());
    if (!audioBuffer.length) {
      return NextResponse.json({ error: "NVIDIA devolvió un audio vacío." }, { status: 502 });
    }

    return NextResponse.json({
      audioContent: audioBuffer.toString("base64"),
      audioEncoding: "WAV",
      provider: "NVIDIA Magpie TTS Multilingual",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo generar el audio neuronal.";
    console.error("NVIDIA TTS request error:", message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
