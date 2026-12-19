import { NextRequest, NextResponse } from "next/server";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import path from "node:path";

export const runtime = "nodejs";
export const maxDuration = 30;

const NVIDIA_RIVA_MODEL = "megatronnmt_any_any_1b";
const NVIDIA_4B_MODEL = "nvidia/riva-translate-4b-instruct-v2";
const NVIDIA_4B_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const NVIDIA_NVCF_FUNCTIONS_URL =
  "https://api.nvcf.nvidia.com/v2/nvcf/functions?visibility=public,authorized";
const NVIDIA_FUNCTION_CACHE_MS = 5 * 60 * 1000;

let cachedNvidiaFunctionId: string | null = null;
let cachedNvidiaFunctionIdAt = 0;

async function resolveNvidiaRivaFunctionId(apiKey: string): Promise<string> {
  if (
    cachedNvidiaFunctionId &&
    Date.now() - cachedNvidiaFunctionIdAt < NVIDIA_FUNCTION_CACHE_MS
  ) {
    return cachedNvidiaFunctionId;
  }

  const response = await fetch(NVIDIA_NVCF_FUNCTIONS_URL, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("NVIDIA NVCF function discovery failed:", {
      status: response.status,
      detail: detail.slice(0, 500),
    });
    throw new Error(
      response.status === 401 || response.status === 403
        ? "NVIDIA rechazó la clave API al consultar las funciones activas. Revisa NVIDIA_API_KEY."
        : `No se pudo consultar el catálogo de funciones NVIDIA (HTTP ${response.status}).`
    );
  }

  const payload = (await response.json()) as {
    functions?: Array<{ id?: string; name?: string; status?: string }>;
  };

  const activeFunction = payload.functions?.find((item) => {
    const normalizedName = (item.name || "").replace(/^ai-/, "");
    return (
      item.status === "ACTIVE" &&
      normalizedName === "riva-translate-1_6b" &&
      typeof item.id === "string" &&
      item.id.length > 0
    );
  });

  if (!activeFunction?.id) {
    console.error("No active NVIDIA Riva Translate function was found.");
    throw new Error(
      "NVIDIA no muestra una función Riva Translate 1.6B activa para esta clave API."
    );
  }

  cachedNvidiaFunctionId = activeFunction.id;
  cachedNvidiaFunctionIdAt = Date.now();
  console.info("Resolved active NVIDIA Riva function:", {
    functionName: activeFunction.name,
    resolvedAt: new Date(cachedNvidiaFunctionIdAt).toISOString(),
  });

  return activeFunction.id;
}

const SUPPORTED_LANGUAGES = new Set([
  "en", "cs", "da", "de", "el", "es-US", "es-ES", "fi", "fr",
  "hu", "it", "lt", "lv", "nl", "no", "pl", "pt-PT", "pt-BR",
  "ro", "ru", "sk", "sv", "zh-CN", "zh-TW", "ja", "hi", "ko",
  "et", "sl", "bg", "uk", "hr", "ar", "vi", "tr", "id", "th"
]);

const NVIDIA_4B_LANGUAGE_CODES: Record<string, string> = {
  en: "en", cs: "cs", da: "da", de: "de", el: "el", "es-US": "es-us",
  "es-ES": "es-es", fi: "fi", fr: "fr", hu: "hu", it: "it", lt: "lt",
  lv: "lv", nl: "nl", no: "no", pl: "pl", "pt-PT": "pt-pt",
  "pt-BR": "pt-br", ro: "ro", ru: "ru", sk: "sk", sv: "sv",
  "zh-CN": "zh-cn", "zh-TW": "zh-tw", ja: "ja", hi: "hi", ko: "ko",
  et: "et", sl: "sl", bg: "bg", uk: "uk", hr: "hr", ar: "ar",
  vi: "vi", tr: "tr", id: "id", th: "th"
};

function get4bPairTag(source: string, target: string): string {
  const sourceCode = NVIDIA_4B_LANGUAGE_CODES[source];
  const targetCode = NVIDIA_4B_LANGUAGE_CODES[target];
  if (!sourceCode || !targetCode) {
    throw new Error("El modelo 4B no admite este idioma.");
  }
  return source === "en"
    ? `en-${targetCode}`
    : `${sourceCode}-en`;
}

async function translateWith4B(
  text: string,
  source: string,
  target: string,
  apiKey: string,
  signal: AbortSignal
): Promise<string> {
  const requestPair = async (input: string, from: string, to: string) => {
    const pairTag = get4bPairTag(from, to);
    const response = await fetch(NVIDIA_4B_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        model: NVIDIA_4B_MODEL,
        messages: [
          { role: "system", content: pairTag },
          { role: "user", content: input },
        ],
        temperature: 0,
        max_tokens: 4096,
        stream: false,
      }),
      cache: "no-store",
      signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("NVIDIA Riva 4B API error:", {
        status: response.status,
        detail: detail.slice(0, 700),
        pair: pairTag,
      });
      if (response.status === 401 || response.status === 403) {
        throw new Error("NVIDIA rechazó la clave API para el modelo Riva 4B.");
      }
      if (response.status === 429) {
        throw new Error("NVIDIA alcanzó el límite temporal de solicitudes del modelo 4B. Inténtalo de nuevo.");
      }
      throw new Error(`NVIDIA Riva 4B respondió HTTP ${response.status}.`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const result = data.choices?.[0]?.message?.content?.trim();
    if (!result) {
      throw new Error("NVIDIA Riva 4B no devolvió una traducción.");
    }
    return result;
  };

  // The published 4B prompt template exposes language pairs to/from English.
  // For non-English pairs, use English as a pivot while keeping one 12s budget.
  if (source === "en") return requestPair(text, source, target);
  if (target === "en") return requestPair(text, source, target);

  const english = await requestPair(text, source, "en");
  return requestPair(english, "en", target);
}

let client: any;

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
      { deadline: new Date(Date.now() + 12000) },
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
    const { text, source, target, model } = await req.json();

    if (typeof text !== "string" || !text.trim() || text.length > 5000) {
      return NextResponse.json(
        { error: "El texto debe contener entre 1 y 5000 caracteres." },
        { status: 400 }
      );
    }
    if (typeof source !== "string" || typeof target !== "string" || !SUPPORTED_LANGUAGES.has(source) || !SUPPORTED_LANGUAGES.has(target) || source === target) {
      return NextResponse.json({ error: "Dirección no válida." }, { status: 400 });
    }

    const key = process.env.NVIDIA_API_KEY;
    if (!key) {
      return NextResponse.json(
        { error: "Falta NVIDIA_API_KEY en las variables de entorno." },
        { status: 503 }
      );
    }

    const selectedModel = model === "riva-4b" ? "riva-4b" : "riva-1.6b";
    let translation: string;
    let provider: string;

    if (selectedModel === "riva-4b") {
      const modelSignal = AbortSignal.any([
        req.signal,
        AbortSignal.timeout(12000),
      ]);
      translation = await translateWith4B(
        text.trim(),
        source,
        target,
        key,
        modelSignal
      );
      provider = "NVIDIA Riva Translate 4B Instruct v2";
    } else {
      const functionId = await resolveNvidiaRivaFunctionId(key);
      const chunks = splitText(text);
      translation = await translate(chunks, source, target, key, functionId, req.signal);
      provider = "NVIDIA Riva Translate 1.6B";
    }

    if (req.signal.aborted) return new Response(null, { status: 499 });
    return NextResponse.json({
      translation,
      model: selectedModel,
      provider,
    });
  } catch (error) {
    if (req.signal.aborted || (error instanceof Error && (error.message === "ABORTED" || error.name === "AbortError"))) {
      return new Response(null, { status: 499 });
    }
    const message = error instanceof Error ? error.message : "No se pudo completar la traducción.";
    console.error("Translation route error:", message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
