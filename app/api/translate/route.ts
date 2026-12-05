import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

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
    const languagePair = source === "es" ? "es-US-fr" : "fr-es-US";

    const upstream = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        top_p: 0.9,
        max_tokens: 700,
        messages: [
          { role: "system", content: languagePair },
          { role: "user", content: text },
        ],
      }),
    });

    if (!upstream.ok) {
      const providerDetail = await upstream.text().catch(() => "");
      console.error("NVIDIA provider error:", upstream.status, providerDetail.slice(0, 1000));
      return NextResponse.json(
        { error: "Proveedor de traducción: " + upstream.status },
        { status: 502 }
      );
    }

    const data = await upstream.json();
    const translation = data?.choices?.[0]?.message?.content?.trim();

    if (!translation) {
      return NextResponse.json(
        { error: "El proveedor no devolvió traducción." },
        { status: 502 }
      );
    }

    return NextResponse.json({ translation, model, provider: "NVIDIA Riva" });
  } catch {
    return NextResponse.json(
      { error: "No se pudo completar la traducción." },
      { status: 500 }
    );
  }
}
