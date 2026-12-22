import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const DEFAULT_NVIDIA_MODEL = "nvidia/riva-translate-4b-instruct-v2";
const DEFAULT_NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";

const SUPPORTED_LANGUAGES = new Set([
  "en", "cs", "da", "de", "el", "es-US", "es-ES", "fi", "fr",
  "hu", "it", "lt", "lv", "nl", "no", "pl", "pt-PT", "pt-BR",
  "ro", "ru", "sk", "sv", "zh-CN", "zh-TW", "ja", "hi", "ko",
  "et", "sl", "bg", "uk", "hr", "ar", "vi", "tr", "id", "th",
]);

function nvidiaLanguageCode(language: string) {
  // Colombia and the rest of Latin America use NVIDIA's es-us variant.
  if (language === "es-ES" || language === "es-US" || language === "es") return "es-us";
  return language.toLowerCase();
}

function extractMessage(data: any) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part: any) => typeof part?.text === "string" ? part.text : "")
      .join("")
      .trim();
  }
  return "";
}

async function translateWithNvidia(
  text: string,
  source: string,
  target: string,
  apiKey: string,
  signal?: AbortSignal,
) {
  const baseUrl = (process.env.NVIDIA_BASE_URL || DEFAULT_NVIDIA_BASE_URL).replace(/\/+$/, "");
  const model = process.env.NVIDIA_TRANSLATE_MODEL || DEFAULT_NVIDIA_MODEL;
  const direction = nvidiaLanguageCode(source) + "-" + nvidiaLanguageCode(target);

  const response = await fetch(baseUrl + "/chat/completions", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: direction },
        { role: "user", content: text },
      ],
      temperature: 0,
      top_p: 0.9,
      max_tokens: 2048,
      stream: false,
    }),
    cache: "no-store",
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
      : AbortSignal.timeout(20000),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const reason = data?.detail || data?.error?.message || data?.message || ("HTTP " + response.status);
    throw new Error("NVIDIA NIM (" + model + "): " + String(reason).slice(0, 500));
  }

  const translation = extractMessage(data);
  if (!translation) {
    throw new Error("NVIDIA NIM no devolvió texto traducido.");
  }
  return { translation, model };
}

export async function POST(req: NextRequest) {
  try {
    const { text, source, target } = await req.json();

    if (typeof text !== "string" || !text.trim() || text.length > 5000) {
      return NextResponse.json(
        { error: "El texto debe contener entre 1 y 5000 caracteres." },
        { status: 400 },
      );
    }

    if (
      typeof source !== "string" ||
      typeof target !== "string" ||
      !SUPPORTED_LANGUAGES.has(source) ||
      !SUPPORTED_LANGUAGES.has(target) ||
      source === target
    ) {
      return NextResponse.json({ error: "Dirección no válida." }, { status: 400 });
    }

    const apiKey = process.env.NVIDIA_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Falta configurar NVIDIA_API_KEY en las variables de entorno de Vercel." },
        { status: 503 },
      );
    }

    const result = await translateWithNvidia(text.trim(), source, target, apiKey, req.signal);
    if (req.signal.aborted) return new Response(null, { status: 499 });

    return NextResponse.json({
      translation: result.translation,
      model: result.model,
      provider: "NVIDIA NIM",
    });
  } catch (error) {
    if (req.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
      return new Response(null, { status: 499 });
    }
    const message = error instanceof Error ? error.message : "No se pudo completar la traducción con NVIDIA.";
    console.error("Translation route error:", message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
