"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "../lib/supabase-browser";

type LearningItem = {
  id: string;
  original_text: string;
  translated_text: string;
  source_language: string;
  target_language: string;
  review_state: string;
  created_at?: string;
};
type Example = { target: string; pronunciation_es: string; meaning_es: string };
type Exercise = {
  id: string;
  kind: "choice" | "free";
  question: string;
  options: string[];
  expected: string;
  hint: string;
  explanation_es: string;
};
type Lesson = {
  title: string;
  level: string;
  objective: string;
  grammar: { name: string; explanation_es: string; pattern: string; note: string };
  examples: Example[];
  exercises: Exercise[];
  tip: string;
};
type CheckResult = { correct: boolean; feedback_es: string; corrected: string; pronunciation_es: string };
type SpeechRecognitionResultLike = { 0: { transcript: string }; isFinal: boolean };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<SpeechRecognitionResultLike> }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
};
type SpeechWindow = Window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };

const localeFor = (code: string) => ({
  fr: "fr-FR", "es-US": "es-US", "es-ES": "es-ES", en: "en-US", cs: "cs-CZ",
  da: "da-DK", de: "de-DE", el: "el-GR", fi: "fi-FI", hu: "hu-HU", it: "it-IT",
  lt: "lt-LT", lv: "lv-LV", nl: "nl-NL", no: "no-NO", pl: "pl-PL",
  "pt-PT": "pt-PT", "pt-BR": "pt-BR", ro: "ro-RO", ru: "ru-RU", sk: "sk-SK",
  sv: "sv-SE", "zh-CN": "zh-CN", "zh-TW": "zh-TW", ja: "ja-JP", hi: "hi-IN",
  ko: "ko-KR", et: "et-EE", sl: "sl-SI", bg: "bg-BG", uk: "uk-UA", hr: "hr-HR",
  ar: "ar-SA", vi: "vi-VN", tr: "tr-TR", id: "id-ID", th: "th-TH",
} as Record<string, string>)[code] || code;

export function LearningTutor({ userId, sourceLanguage, targetLanguage, items }: {
  userId: string | null;
  sourceLanguage: string;
  targetLanguage: string;
  items: LearningItem[];
}) {
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, CheckResult>>({});
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState("");
  const [error, setError] = useState("");
  const [hintOpen, setHintOpen] = useState<Record<string, boolean>>({});
  const [micStatus, setMicStatus] = useState("");
  const [savedAt, setSavedAt] = useState("");
  const [readyKey, setReadyKey] = useState("");
  const autoRequestedKey = useRef("");
  const storageKey = useMemo(() => userId ? "vozbridge-tutor-v1:" + userId + ":" + targetLanguage : "", [userId, targetLanguage]);
  const relevantItems = useMemo(() => items.filter(item => item.target_language === targetLanguage).slice(0, 12), [items, targetLanguage]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) { setLesson(null); setAnswers({}); setResults({}); setSavedAt(""); setReadyKey(storageKey); return; }
      const saved = JSON.parse(raw);
      if (saved?.lesson?.title) {
        setLesson(saved.lesson);
        setAnswers(saved.answers || {});
        setResults(saved.results || {});
        setSavedAt(saved.savedAt || "");
      }
      setReadyKey(storageKey);
    } catch { setLesson(null); setReadyKey(storageKey); }
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey || readyKey !== storageKey || !lesson) return;
    try { localStorage.setItem(storageKey, JSON.stringify({ lesson, answers, results, savedAt })); } catch {}
  }, [storageKey, readyKey, lesson, answers, results, savedAt]);

  const generateLesson = useCallback(async () => {
    setBusy(true); setError(""); setMicStatus("");
    try {
      const { data: { session } } = await getSupabaseBrowserClient().auth.getSession();
      if (!session?.access_token) throw new Error("No hay una sesión activa. Abre tu perfil e inténtalo otra vez.");
      const response = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({
          mode: "lesson", source: sourceLanguage, target: targetLanguage,
          history: relevantItems.map(item => ({
            original: item.original_text, translated: item.translated_text,
            source: item.source_language, target: item.target_language,
          })),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo crear la lección.");
      const raw = data.result as Partial<Lesson>;
      if (!raw?.title || !raw.grammar?.explanation_es || !Array.isArray(raw.examples) || raw.examples.length < 2 || !Array.isArray(raw.exercises) || raw.exercises.length < 3) {
        throw new Error("La lección llegó incompleta. Inténtalo nuevamente.");
      }
      const next: Lesson = {
        title: raw.title,
        level: raw.level || "Adaptativo",
        objective: raw.objective || "Practicar una estructura útil del idioma.",
        grammar: { name: raw.grammar.name || "Estructura gramatical", explanation_es: raw.grammar.explanation_es, pattern: raw.grammar.pattern || "", note: raw.grammar.note || "" },
        examples: raw.examples.slice(0, 2).map(example => ({
          target: example.target || "", pronunciation_es: example.pronunciation_es || "", meaning_es: example.meaning_es || "",
        })).filter(example => example.target && example.meaning_es),
        exercises: raw.exercises.slice(0, 3).map((exercise, index) => ({
          id: exercise.id || "e" + (index + 1),
          kind: exercise.kind === "choice" && Array.isArray(exercise.options) && exercise.options.length >= 2 ? "choice" as const : "free" as const,
          question: exercise.question || "Escribe una frase natural en el idioma destino.",
          options: Array.isArray(exercise.options) ? exercise.options.filter(option => typeof option === "string").slice(0, 4) : [],
          expected: exercise.expected || "",
          hint: exercise.hint || "Piensa en el contexto y en la estructura de la lección.",
          explanation_es: exercise.explanation_es || "",
        })),
        tip: raw.tip || "Recuerda la estructura y crea una frase propia con ella.",
      };
      if (next.examples.length < 2 || next.exercises.some(exercise => !exercise.expected)) {
        throw new Error("La lección llegó incompleta. Inténtalo nuevamente.");
      }
      const now = new Date().toISOString();
      const savedLesson = { lesson: next, answers: {}, results: {}, savedAt: now };
      try {
        localStorage.setItem(storageKey, JSON.stringify(savedLesson));
      } catch {
        throw new Error("La lección se generó, pero el navegador no pudo guardarla. Revisa el espacio disponible y vuelve a intentarlo.");
      }
      setLesson(next); setAnswers({}); setResults({}); setHintOpen({});
      setSavedAt(now);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo crear la lección.");
    } finally { setBusy(false); }
  }, [userId, sourceLanguage, targetLanguage, relevantItems]);

  useEffect(() => {
    if (readyKey === storageKey && userId && !lesson && !busy && autoRequestedKey.current !== storageKey) {
      autoRequestedKey.current = storageKey;
      void generateLesson();
    }
  }, [readyKey, storageKey, userId, lesson, busy, generateLesson]);

  const checkAnswer = async (exercise: Exercise, answerOverride?: string) => {
    const answer = (answerOverride ?? answers[exercise.id] ?? "").trim();
    if (!answer || checking) return;
    setChecking(exercise.id); setError("");
    try {
      const { data: { session } } = await getSupabaseBrowserClient().auth.getSession();
      if (!session?.access_token) throw new Error("Tu sesión no está activa.");
      const response = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({
          mode: "check", source: sourceLanguage, target: targetLanguage,
          exercise: { question: exercise.question, expected: exercise.expected },
          answer,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo revisar la respuesta.");
      const result = data.result as CheckResult;
      if (typeof result?.correct !== "boolean" || !result.feedback_es) throw new Error("No se pudo interpretar la corrección.");
      setResults(current => ({ ...current, [exercise.id]: result }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo revisar la respuesta.");
    } finally { setChecking(""); }
  };

  const speak = (text: string) => {
    if (!text || typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = localeFor(targetLanguage);
    utterance.rate = 0.82;
    window.speechSynthesis.speak(utterance);
  };

  const speakAnswer = (exercise: Exercise) => {
    const answer = results[exercise.id]?.corrected || exercise.expected;
    speak(answer);
  };

  const startMic = (exercise: Exercise) => {
    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) { setMicStatus("Este navegador no permite reconocimiento de voz aquí. Puedes escribir la respuesta."); return; }
    const recognition = new Recognition();
    recognition.lang = localeFor(targetLanguage);
    recognition.interimResults = false;
    recognition.onresult = event => {
      const transcript = Array.from(event.results).map(result => result[0].transcript).join(" ").trim();
      if (transcript) {
        setAnswers(current => ({ ...current, [exercise.id]: transcript }));
        setMicStatus("Reconocido: " + transcript);
        void checkAnswer(exercise, transcript);
      }
    };
    recognition.onerror = () => setMicStatus("No se pudo reconocer la respuesta. Intenta de nuevo o escríbela.");
    setMicStatus("Escuchando… habla ahora.");
    try { recognition.start(); } catch { setMicStatus("No se pudo iniciar el micrófono."); }
  };

  return <section className="learning-tutor">
    <div className="learning-tutor-head">
      <div><small>VOZBRIDGE · TUTOR IA</small><h3>Aprende el idioma de destino</h3><p>Lecciones creadas con tus frases reales, no con ejemplos desconectados.</p></div>
      <span className="learning-level">{lesson?.level || "Adaptativo"}</span>
    </div>
    <div className="learning-tutor-context">
      <span>{relevantItems.length} frases tuyas disponibles para personalizar</span>
      <span>{targetLanguage.toUpperCase()} · explicación en español</span>
    </div>
    {!lesson ? <div className="learning-start">
      <p>Tu tutor analizará las expresiones recientes y preparará una lección corta con gramática, pronunciación y ejercicios interactivos.</p>
      <button type="button" onClick={()=>void generateLesson()} disabled={busy}>{busy ? "Preparando tu lección…" : "Crear mi primera lección"}</button>
    </div> : <>
      <div className="learning-lesson-title"><div><small>{lesson.level} · MICROSESIÓN</small><h4>{lesson.title}</h4><p>{lesson.objective}</p></div><button type="button" onClick={()=>void generateLesson()} disabled={busy}>{busy ? "…" : "Nueva lección"}</button></div>
      <article className="learning-grammar">
        <small>GRAMÁTICA REAL</small><h4>{lesson.grammar.name}</h4><p>{lesson.grammar.explanation_es}</p>
        <div className="learning-pattern">{lesson.grammar.pattern}</div>
        {lesson.grammar.note && <p className="learning-note">{lesson.grammar.note}</p>}
      </article>
      <div className="learning-examples"><div className="learning-section-label">ESCUCHA Y REPITE</div>
        {lesson.examples.map((example,index)=><article key={index}><div><strong>{example.target}</strong><p>{example.meaning_es}</p><small>Pronunciación aproximada: {example.pronunciation_es}</small></div><button type="button" onClick={()=>speak(example.target)} aria-label="Escuchar ejemplo">▶</button></article>)}
      </div>
      <div className="learning-exercises"><div className="learning-section-label">PRACTICA Y COMPRUEBA LO QUE SABES</div>
        {lesson.exercises.map((exercise,index)=>{
          const result=results[exercise.id];
          return <article className="learning-exercise" key={exercise.id}>
            <div className="learning-exercise-top"><small>EJERCICIO {index+1} / {lesson.exercises.length}</small><span>{exercise.kind==="choice"?"Selección":"Respuesta libre"}</span></div>
            <p>{exercise.question}</p>
            {exercise.kind==="choice" && <div className="learning-options">{exercise.options.map((option,i)=><button type="button" key={i} className={answers[exercise.id]===option?"selected":""} disabled={!!result} onClick={()=>setAnswers(current=>({...current,[exercise.id]:option}))}>{option}</button>)}</div>}
            {exercise.kind==="free" && <div className="learning-answer-row"><input value={answers[exercise.id]||""} disabled={!!result} onChange={event=>setAnswers(current=>({...current,[exercise.id]:event.target.value}))} placeholder="Escribe tu respuesta en el idioma destino"/><button type="button" onClick={()=>startMic(exercise)} disabled={!!result}>🎙</button></div>}
            {!result && <div className="learning-exercise-actions"><button type="button" className="learning-hint" onClick={()=>setHintOpen(current=>({...current,[exercise.id]:!current[exercise.id]}))}>{hintOpen[exercise.id]?"Ocultar pista":"Ver pista"}</button><button type="button" onClick={()=>void checkAnswer(exercise)} disabled={!answers[exercise.id]?.trim()||!!checking}>{checking===exercise.id?"Revisando…":"Comprobar respuesta"}</button></div>}
            {hintOpen[exercise.id] && !result && <p className="learning-hint-text">{exercise.hint}</p>}
            {result && <div className={"learning-feedback "+(result.correct?"is-correct":"needs-review")}><strong>{result.correct?"¡Muy bien!":"Vamos a corregirlo"}</strong><p>{result.feedback_es}</p><div>{result.corrected}</div>{result.pronunciation_es&&<small>Pronunciación aproximada: {result.pronunciation_es}</small>}<button type="button" onClick={()=>speakAnswer(exercise)}>▶ Escuchar respuesta correcta</button></div>}
          </article>;
        })}
      </div>
      <div className="learning-memory-tip"><strong>Una técnica para recordarlo</strong><p>{lesson.tip}</p><small>Haz el esfuerzo de recordar antes de mirar la respuesta: recuperar la información fortalece el aprendizaje.</small></div>
    </>}
    {micStatus&&<p className="learning-mic-status">{micStatus}</p>}
    {error&&<p className="learning-error">{error}</p>}
    <p className="learning-privacy-note">La lección se guarda en este dispositivo. Las frases utilizadas se limitan a tus últimas 12 traducciones del idioma seleccionado. La revisión por micrófono evalúa el texto reconocido; no mide con precisión el acento.</p>
  </section>;
}
