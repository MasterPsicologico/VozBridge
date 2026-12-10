import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const SUPPORTED_LANGUAGES = new Set([
  "en", "cs", "da", "de", "el", "es-US", "es-ES", "fi", "fr",
  "hu", "it", "lt", "lv", "nl", "no", "pl", "pt-PT", "pt-BR",
  "ro", "ru", "sk", "sv", "zh-CN", "zh-TW", "ja", "hi", "ko",
  "et", "sl", "bg", "uk", "hr", "ar", "vi", "tr", "id", "th"
]);

type HistoryItem = {
  original: string;
  translated: string;
  source: string;
  target: string;
};

function clean(value: unknown, max = 500) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function extractAssistantText(data: any): string {
  const message = data?.choices?.[0]?.message;
  const candidates = [message?.content, data?.output_text, data?.choices?.[0]?.text];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    if (Array.isArray(candidate)) {
      const joined = candidate.map((part: any) => typeof part === "string" ? part : typeof part?.text === "string" ? part.text : "").filter(Boolean).join("\\n").trim();
      if (joined) return joined;
    }
    if (candidate && typeof candidate === "object" && typeof candidate.text === "string" && candidate.text.trim()) return candidate.text.trim();
  }
  return "";
}
function parseModelJson(content: string) {
  const cleaned = content.trim().replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("El tutor devolvió un formato que no se pudo interpretar.");
  return JSON.parse(cleaned.slice(start, end + 1));
}

async function verifyUser(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key) return null;
  const response = await fetch(url.replace(/\/$/, "") + "/auth/v1/user", {
    headers: { apikey: key, Authorization: "Bearer " + token },
    cache: "no-store",
  });
  if (!response.ok) return null;
  const user = await response.json();
  return typeof user?.id === "string" ? user.id as string : null;
}

const requestWindows = new Map<string, { startedAt: number; count: number }>();
function withinLimit(userId: string) {
  const now = Date.now();
  const current = requestWindows.get(userId);
  if (!current || now - current.startedAt > 60_000) {
    requestWindows.set(userId, { startedAt: now, count: 1 });
    return true;
  }
  if (current.count >= 10) return false;
  current.count += 1;
  return true;
}

export async function POST(req: NextRequest) {
  try {
    const userId = await verifyUser(req);
    if (!userId) return NextResponse.json({ error: "Tu sesión no está activa. Vuelve a abrir tu perfil e inténtalo otra vez." }, { status: 401 });
    if (!withinLimit(userId)) return NextResponse.json({ error: "Has realizado varias prácticas seguidas. Espera un minuto para continuar." }, { status: 429 });

    const body = await req.json();
    const source = clean(body.source, 12);
    const target = clean(body.target, 12);
    const mode = body.mode === "check" ? "check" : "lesson";
    if (!SUPPORTED_LANGUAGES.has(source) || !SUPPORTED_LANGUAGES.has(target) || source === target) {
      return NextResponse.json({ error: "La combinación de idiomas no es válida." }, { status: 400 });
    }

    const history: HistoryItem[] = Array.isArray(body.history)
      ? body.history.slice(0, 12).map((item: any) => ({
          original: clean(item?.original, 220),
          translated: clean(item?.translated, 220),
          source: clean(item?.source, 12),
          target: clean(item?.target, 12),
        })).filter((item: HistoryItem) => item.original && item.translated && item.target === target)
      : [];

    const apiKey = process.env.NVIDIA_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Falta NVIDIA_API_KEY en las variables de entorno." }, { status: 503 });

    const model = process.env.NVIDIA_TUTOR_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b";
    const system = `Eres un profesor experto de idiomas y entrenador de adquisición lingüística. Enseñas el idioma destino ${target} a una persona cuya lengua de apoyo es español. Responde siempre con explicaciones en español claro y ejemplos auténticos en el idioma destino. No inventes reglas gramaticales: explica solo reglas estándar verificables, incluye excepciones importantes cuando sean relevantes y señala variación regional cuando exista. Prioriza lenguaje natural y útil, no traducciones palabra por palabra. Adapta la dificultad gradualmente a partir de los ejemplos del historial; si no hay historial, empieza desde fundamentos prácticos. Incluye una guía de pronunciación aproximada para hispanohablantes, aclarando que es aproximada y no sustituye el sonido real. Devuelve únicamente JSON válido, sin Markdown ni texto fuera del JSON.`;

    let userPrompt = "";
    if (mode === "check") {
      const exercise = body.exercise && typeof body.exercise === "object" ? body.exercise : {};
      const question = clean(exercise.question, 500);
      const expected = clean(exercise.expected, 300);
      const answer = clean(body.answer, 300);
      if (!question || !expected || !answer) return NextResponse.json({ error: "Falta el ejercicio o tu respuesta." }, { status: 400 });
      userPrompt = `Evalúa la respuesta de este estudiante. Idioma destino: ${target}. Enunciado: ${question}. Respuesta esperada orientativa: ${expected}. Respuesta del estudiante: ${answer}. Acepta variantes naturales correctas aunque no sean idénticas. Si hay un error, identifica solo los puntos concretos y muestra una corrección natural. Devuelve JSON con esta forma exacta: {"correct":boolean,"feedback_es":"explicación breve en español","corrected":"respuesta natural correcta en idioma destino","pronunciation_es":"pronunciación aproximada para hispanohablantes"}.`;
    } else {
      userPrompt = `Crea una microlección personalizada de idioma destino ${target}, con apoyo en español. Idioma de origen de las conversaciones: ${source}. Historial reciente de frases traducidas (puede estar vacío): ${JSON.stringify(history)}. Usa los ejemplos para detectar vocabulario, estructuras o errores probables; no supongas errores que el historial no demuestre. Diseña una lección de 5 a 8 minutos con una sola meta clara, explicación gramatical breve y correcta, dos ejemplos cotidianos, pronunciación aproximada y tres ejercicios variados. Al menos un ejercicio debe permitir respuesta libre y otro debe ser de selección. No reveles la respuesta dentro del enunciado. Devuelve JSON con esta forma: {"title":"título corto","level":"nivel aproximado CEFR, o inicial si no hay evidencia","objective":"objetivo práctico","grammar":{"name":"nombre de la regla","explanation_es":"explicación en español","pattern":"estructura o patrón","note":"excepción o advertencia breve, o cadena vacía"},"examples":[{"target":"frase correcta","pronunciation_es":"aproximación para hispanohablantes","meaning_es":"significado natural en español"}],"exercises":[{"id":"e1","kind":"choice o free","question":"instrucción en español con contexto suficiente","options":["opción 1","opción 2","opción 3","opción 4"],"expected":"respuesta correcta o respuesta modelo","hint":"pista que no revele la respuesta","explanation_es":"explicación de por qué la respuesta funciona"}],"tip":"consejo breve para recordar y usar lo aprendido"}. Incluye exactamente dos ejemplos y tres ejercicios. Para ejercicios libres, options debe ser [].`;
    }

    const response = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: system }, { role: "user", content: userPrompt }],
        temperature: 0.2,
        top_p: 0.85,
        max_tokens: mode === "check" ? 700 : 2200,
        response_format: { type: "json_object" },
        chat_template_kwargs: { enable_thinking: false },
        stream: false,
      }),
      signal: AbortSignal.timeout(45_000),
      cache: "no-store",
    });

    const data = await response.json();
    if (!response.ok) {
      console.error("NVIDIA tutor error:", response.status, data?.detail || data?.message || "unknown");
      return NextResponse.json({ error: "El tutor no pudo generar la lección en este momento. Inténtalo de nuevo." }, { status: 502 });
    }
    const content = extractAssistantText(data);
    if (!content) {
      const finishReason = data?.choices?.[0]?.finish_reason || "desconocido";
      const responseId = typeof data?.id === "string" ? data.id : "sin-id";
      console.error("NVIDIA tutor empty response:", { model, finishReason, responseId, choiceCount: Array.isArray(data?.choices) ? data.choices.length : 0, messageKeys: Object.keys(data?.choices?.[0]?.message || {}) });
      return NextResponse.json({ error: "El modelo respondió sin incluir la lección. Pulsa «Crear mi primera lección» para reintentarlo.", code: "EMPTY_MODEL_RESPONSE" }, { status: 502 });
    }
    let result: any;
    try { result = parseModelJson(content); }
    catch {
      console.error("NVIDIA tutor invalid JSON:", { model, finishReason: data?.choices?.[0]?.finish_reason || "desconocido", responseId: data?.id || "sin-id", contentPreview: content.slice(0, 500) });
      return NextResponse.json({ error: "El tutor recibió una respuesta incompleta o con formato incorrecto. Inténtalo otra vez.", code: "INVALID_MODEL_RESPONSE" }, { status: 502 });
    }
    return NextResponse.json({ result, model });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo completar la práctica.";
    console.error("Tutor route error:", message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
