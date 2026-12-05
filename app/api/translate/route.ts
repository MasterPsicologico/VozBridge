import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

type Pair = "es-us-en" | "en-fr" | "fr-en" | "en-es-us";

async function translateWithPair(text: string, pair: Pair, key: string, base: string, model: string, signal?: AbortSignal) {
  const response = await fetch(base + "/chat/completions", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 500,
      messages: [
        { role: "system", content: pair },
        { role: "user", content: text },
      ],
    }),
    signal,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("NVIDIA provider error:", response.status, detail.slice(0, 1000));
    throw new Error("Proveedor de traducción: " + response.status);
  }

  const data = await response.json();
  const result = data?.choices?.[0]?.message?.content?.trim();
  if (!result) throw new Error("El proveedor no devolvió traducción.");
  return result;
}

export async function POST(req: NextRequest) {
  try {
    const { text, source, target } = await req.json();

    if (typeof text !== "string" || !text.trim() || text.length > 5000) {
      return NextResponse.json({ error: "Texto vacío o demasiado largo." }, { status: 400 });
    }
    if (!["es", "fr"].includes(source) || !["es", "fr"].includes(target) || source === target) {
      return NextResponse.json({ error: "Dirección no válida." }, { status: 400 });
    }

    const key = process.env.NVIDIA_API_KEY;
    if (!key) {
      return NextResponse.json(
        { error: "Falta NVIDIA_API_KEY en las variables de entorno." },
        { status: 503 }
      );
    }

    const base = (process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1").replace(/\/$/, "");
    const model = process.env.NVIDIA_MODEL || "nvidia/riva-translate-4b-instruct-v2";

    // Riva Translate v2 explicitly supports translations to and from English.
    // Translate through English internally to support Spanish <-> French.
    const firstPair: Pair = source === "es" ? "es-us-en" : "fr-en";
    const secondPair: Pair = target === "fr" ? "en-fr" : "en-es-us";

    const intermediate = await translateWithPair(text.trim(), firstPair, key, base, model, req.signal);
    const translation = await translateWithPair(intermediate, secondPair, key, base, model, req.signal);

    return NextResponse.json({
      translation,
      model,
      provider: "NVIDIA Riva (two-step Spanish/French)",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo completar la traducción.";
    const status = message.startsWith("Proveedor de traducción:") ? 502 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
