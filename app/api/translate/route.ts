import { NextRequest, NextResponse } from "next/server";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import path from "node:path";

export const runtime = "nodejs";

const NVIDIA_RIVA_MODEL = "megatronnmt_any_any_1b";


function googleLanguageCode(language: string) {
  if (language === "es-ES" || language === "es-US") return "es";
  if (language === "pt-PT" || language === "pt-BR") return "pt";
  return language;
}

function decodeGoogleText(value: string) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|#39);/gi, (entity, code) => {
    const key = String(code).toLowerCase();
    if (key === "amp") return "&";
    if (key === "lt") return "<";
    if (key === "gt") return ">";
    if (key === "quot") return '"';
    if (key === "apos" || key === "#39") return "'";
    const point = key.startsWith("#x") ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
    return Number.isFinite(point) && point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  });
}

async function translateWithGoogle(texts: string[], source: string, target: string, apiKey: string, signal?: AbortSignal) {
  const response = await fetch("https://translation.googleapis.com/language/translate/v2?key=" + encodeURIComponent(apiKey), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      q: texts,
      source: googleLanguageCode(source),
      target: googleLanguageCode(target),
      format: "text",
    }),
    cache: "no-store",
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const reason = data?.error?.message || ("HTTP " + response.status);
    throw new Error("Google Cloud Translation: " + reason);
  }
  const translations = data?.data?.translations;
  if (!Array.isArray(translations) || translations.length !== texts.length) {
    throw new Error("Google Cloud Translation no devolvió todas las traducciones.");
  }
  return translations.map((item: any) => decodeGoogleText(String(item?.translatedText || "").trim())).join(" ").trim();
}

const SUPPORTED_LANGUAGES = new Set([
  "en", "cs", "da", "de", "el", "es-US", "es-ES", "fi", "fr",
  "hu", "it", "lt", "lv", "nl", "no", "pl", "pt-PT", "pt-BR",
  "ro", "ru", "sk", "sv", "zh-CN", "zh-TW", "ja", "hi", "ko",
  "et", "sl", "bg", "uk", "hr", "ar", "vi", "tr", "id", "th"
]);

let client: any;

let cachedFunctionId: { id: string; expiresAt: number } | null = null;
let functionIdLookup: Promise<string> | null = null;

async function resolveFunctionId(key: string, signal?: AbortSignal): Promise<string> {
  const configured = process.env.NVIDIA_RIVA_FUNCTION_ID?.trim();
  if (configured) return configured;
  if (cachedFunctionId && cachedFunctionId.expiresAt > Date.now()) return cachedFunctionId.id;
  if (functionIdLookup) return functionIdLookup;
  functionIdLookup = (async () => {
    const response = await fetch("https://api.nvcf.nvidia.com/v2/nvcf/functions?visibility=public,authorized", {
      headers: { Authorization: "Bearer " + key, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) throw new Error("No se pudo consultar el catálogo de NVIDIA para localizar el servicio de traducción (HTTP " + response.status + ").");
    const data = await response.json();
    const functions = Array.isArray(data?.functions) ? data.functions : [];
    const match = functions.find((item: any) => {
      const name = String(item?.name || "").toLowerCase().replace(/^ai-/, "");
      return item?.status === "ACTIVE" && name === "riva-translate-1_6b";
    });
    if (!match?.id) throw new Error("NVIDIA no muestra una función activa de Riva Translate 1.6B para esta clave API.");
    cachedFunctionId = { id: String(match.id), expiresAt: Date.now() + 10 * 60 * 1000 };
    return cachedFunctionId.id;
  })();
  try { return await functionIdLookup; }
  finally { functionIdLookup = null; }
}

function getClient() {
  if (client) return client;
  const protoPath = path.join(process.cwd(), "app", "api", "translate", "riva-nmt.proto");
  const definition = protoLoader.loadSync(protoPath, {
    keepCase: false,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true,
  });
  const loaded = grpc.loadPackageDefinition(definition) as any;
  client = new loaded.nvidia.riva.nmt.RivaTranslation(
    "grpc.nvcf.nvidia.com:443",
    grpc.credentials.createSsl()
  );
  return client;
}

function splitText(text: string, maxLength = 480) {
  const chunks: string[] = [];
  let remaining = text.trim();

  while (remaining.length > maxLength) {
    let splitAt = remaining.lastIndexOf(" ", maxLength);
    if (splitAt < Math.floor(maxLength * 0.6)) splitAt = maxLength;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}

function translate(
  texts: string[],
  source: string,
  target: string,
  key: string,
  functionId: string,
  signal?: AbortSignal
) {
  return new Promise<string>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("ABORTED"));
      return;
    }

    const metadata = new grpc.Metadata();
    metadata.add("function-id", functionId);
    metadata.add("authorization", "Bearer " + key);
    // NVCF may need up to 30 seconds to attach a worker to a gRPC session.
    metadata.add("nvcf-poll-seconds", "35");

    const sourceLanguage = source === "es-ES" ? "es-US" : source;
    const targetLanguage = target === "es-ES" ? "es-US" : target;
    let settled = false;
    let call: grpc.ClientUnaryCall | undefined;

    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const onAbort = () => {
      call?.cancel();
      finish(() => reject(new Error("ABORTED")));
    };

    call = getClient().TranslateText(
      {
        texts,
        model: NVIDIA_RIVA_MODEL,
        sourceLanguage,
        targetLanguage,
      },
      metadata,
      { deadline: new Date(Date.now() + 45000) },
      (error: grpc.ServiceError | null, response: any) => {
        if (settled) return;
        if (error) {
          if (error.code === grpc.status.CANCELLED || signal?.aborted) {
            finish(() => reject(new Error("ABORTED")));
            return;
          }
          console.error("NVIDIA Riva gRPC error:", error.code, error.details);
          finish(() => reject(new Error("NVIDIA Riva: " + (error.details || error.message))));
          return;
        }
        const results = response?.translations?.map((item: any) => item?.text?.trim()).filter(Boolean);
        if (!results?.length) {
          finish(() => reject(new Error("NVIDIA Riva no devolvió una traducción.")));
          return;
        }
        finish(() => resolve(results.join(" ")));
      }
    );

    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
}


export async function POST(req: NextRequest) {
  try {
    const { text, source, target } = await req.json();

    if (typeof text !== "string" || !text.trim() || text.length > 5000) {
      return NextResponse.json(
        { error: "El texto debe contener entre 1 y 5000 caracteres." },
        { status: 400 }
      );
    }
    if (typeof source !== "string" || typeof target !== "string" || !SUPPORTED_LANGUAGES.has(source) || !SUPPORTED_LANGUAGES.has(target) || source === target) {
      return NextResponse.json({ error: "Dirección no válida." }, { status: 400 });
    }

    const chunks = splitText(text);
    const googleKey = process.env.GOOGLE_TRANSLATE_API_KEY;
    if (googleKey) {
      const translation = await translateWithGoogle(chunks, source, target, googleKey, req.signal);
      if (req.signal.aborted) return new Response(null, { status: 499 });
      return NextResponse.json({
        translation,
        model: "Google Cloud Translation NMT",
        provider: "Google Cloud Translation",
      });
    }

    const key = process.env.NVIDIA_API_KEY;
    if (!key) {
      return NextResponse.json(
        { error: "Configura GOOGLE_TRANSLATE_API_KEY o NVIDIA_API_KEY en las variables de entorno." },
        { status: 503 }
      );
    }

    const functionId = await resolveFunctionId(key, req.signal);
    const translation = await translate(chunks, source, target, key, functionId, req.signal);
    if (req.signal.aborted) return new Response(null, { status: 499 });
    return NextResponse.json({
      translation,
      model: NVIDIA_RIVA_MODEL,
      provider: "NVIDIA Riva Translate 1.6B",
    });
  } catch (error) {
    if (req.signal.aborted || (error instanceof Error && error.message === "ABORTED")) {
      return new Response(null, { status: 499 });
    }
    const message = error instanceof Error ? error.message : "No se pudo completar la traducción.";
    console.error("Translation route error:", message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
