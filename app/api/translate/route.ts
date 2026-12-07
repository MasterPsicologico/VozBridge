import { NextRequest, NextResponse } from "next/server";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import path from "node:path";

export const runtime = "nodejs";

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


type TranslationContext = "general" | "work" | "travel" | "everyday" | "interview" | "professional";

function applyContextPhrases(translation: string, text: string, source: string, target: string, context: TranslationContext) {
  const normalized = text.trim().toLocaleLowerCase();
  const spanishToFrench = source.startsWith("es") && target === "fr";
  const frenchToSpanish = source === "fr" && target.startsWith("es");
  if (spanishToFrench) {
    const exact: Record<string, Partial<Record<TranslationContext, string>>> = {
      "¿dónde está el baño?": { travel: "Où sont les toilettes ?" },
      "donde esta el baño": { travel: "Où sont les toilettes ?" },
      "¿cómo estás?": { everyday: "Comment ça va ?", professional: "Comment allez-vous ?" },
      "como estas": { everyday: "Comment ça va ?", professional: "Comment allez-vous ?" },
      "¿cómo está usted?": { professional: "Comment allez-vous ?" },
      "como esta usted": { professional: "Comment allez-vous ?" },
      "entrevista de trabajo": { interview: "entretien d'embauche" },
      "hoja de vida": { work: "CV" },
    };
    const exactMatch = exact[normalized]?.[context];
    if (exactMatch) return exactMatch;
    let result = translation;
    if (context === "work" && /hoja de vida|curr[ií]culum/i.test(text)) {
      result = result.replace(/curriculum vitae/ig, "CV");
    }
    if (context === "interview" && /entrevista de trabajo/i.test(text)) {
      result = result.replace(/entretien(?: professionnel)?/ig, "entretien d'embauche");
    }
    if (context === "professional" && /usted|señor|señora/i.test(text)) {
      result = result.replace(/\\btu\\b/ig, "vous").replace(/\\bton\\b/ig, "votre");
    }
    return result;
  }
  if (frenchToSpanish) {
    const exact: Record<string, Partial<Record<TranslationContext, string>>> = {
      "où sont les toilettes ?": { travel: "¿Dónde están los baños?" },
      "comment ça va ?": { everyday: "¿Cómo estás?" },
      "comment allez-vous ?": { professional: "¿Cómo está usted?" },
      "entretien d'embauche": { interview: "entrevista de trabajo" },
      "cv": { work: "hoja de vida" },
    };
    return exact[normalized]?.[context] || translation;
  }
  return translation;
}

export async function POST(req: NextRequest) {
  try {
    const { text, source, target, context: requestedContext = "general" } = await req.json();
    const allowedContexts = new Set(["general", "work", "travel", "everyday", "interview", "professional"]);
    const context: TranslationContext = allowedContexts.has(requestedContext) ? requestedContext : "general";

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
    const rawTranslation = await translate(chunks, source, target, key, req.signal);
    const translation = applyContextPhrases(rawTranslation, text, source, target, context);
    if (req.signal.aborted) return new Response(null, { status: 499 });
    return NextResponse.json({
      translation,
      model: NVIDIA_RIVA_MODEL,
      provider: "NVIDIA Riva Translate 1.6B",
      context,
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
