import { NextRequest, NextResponse } from "next/server";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import path from "node:path";

export const runtime = "nodejs";
// Give NVIDIA enough time for occasional cold starts while keeping the route bounded.
export const maxDuration = 30;
const NVIDIA_RIVA_DEADLINE_MS = 25000;

const NVIDIA_RIVA_FUNCTION_ID = "0778f2eb-b64d-45e7-acae-7dd9b9b35b4d";
const NVIDIA_RIVA_MODEL = "megatronnmt_any_any_1b";

const SUPPORTED_LANGUAGES = new Set([
  "en", "cs", "da", "de", "el", "es-US", "es-ES", "fi", "fr",
  "hu", "it", "lt", "lv", "nl", "no", "pl", "pt-PT", "pt-BR",
  "ro", "ru", "sk", "sv", "zh-CN", "zh-TW", "ja", "hi", "ko",
  "et", "sl", "bg", "uk", "hr", "ar", "vi", "tr", "id", "th"
]);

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
  signal?: AbortSignal
) {
  return new Promise<string>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("ABORTED"));
      return;
    }

    const metadata = new grpc.Metadata();
    metadata.add("function-id", NVIDIA_RIVA_FUNCTION_ID);
    metadata.add("authorization", "Bearer " + key);

    const sourceLanguage = source === "es-ES" ? "es-US" : source;
    const targetLanguage = target === "es-ES" ? "es-US" : target;
    let settled = false;
    let call: grpc.ClientUnaryCall | undefined;
    const startedAt = Date.now();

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
      { deadline: new Date(Date.now() + NVIDIA_RIVA_DEADLINE_MS) },
      (error: grpc.ServiceError | null, response: any) => {
        if (settled) return;
        if (error) {
          if (error.code === grpc.status.CANCELLED || signal?.aborted) {
            finish(() => reject(new Error("ABORTED")));
            return;
          }
          console.error("NVIDIA Riva gRPC error:", {
            code: error.code,
            details: error.details,
            durationMs: Date.now() - startedAt,
            sourceLanguage,
            targetLanguage,
            textCount: texts.length,
          });
          finish(() => reject(new Error("NVIDIA Riva: " + (error.details || error.message))));
          return;
        }
        const results = response?.translations?.map((item: any) => item?.text?.trim()).filter(Boolean);
        if (!results?.length) {
          finish(() => reject(new Error("NVIDIA Riva no devolvió una traducción.")));
          return;
        }
        console.info("NVIDIA Riva gRPC completed:", {
          durationMs: Date.now() - startedAt,
          sourceLanguage,
          targetLanguage,
          textCount: texts.length,
        });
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

    const key = process.env.NVIDIA_API_KEY;
    if (!key) {
      return NextResponse.json(
        { error: "Falta NVIDIA_API_KEY en las variables de entorno." },
        { status: 503 }
      );
    }

    const chunks = splitText(text);
    const translation = await translate(chunks, source, target, key, req.signal);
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
