"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabaseBrowserClient } from "../lib/supabase-browser";
import {
  readVoicePreferences,
  writeLocalVoicePreferences,
  type LanguageVoicePreference,
  type VoicePreferences,
} from "../lib/voice-preferences";

type BrowserVoice = { name: string; lang: string };
type NeuralVoice = { name: string; languageCodes: string[]; ssmlGender: string };

async function voiceAuthHeaders() {
  const { data: { session } } = await getSupabaseBrowserClient().auth.getSession();
  if (!session?.access_token) throw new Error("No hay una sesión activa de VozBridge.");
  return { Authorization: `Bearer ${session.access_token}` };
}

export function VoiceSettings({
  languageCode,
  ttsLocale,
  userId,
  browserVoices,
  selectedLocalVoice,
  onLocalVoiceChange,
  rate,
}: {
  languageCode: string;
  ttsLocale: string;
  userId: string | null;
  browserVoices: BrowserVoice[];
  selectedLocalVoice: string;
  onLocalVoiceChange: (name: string) => void;
  rate: number;
}) {
  const [preferences, setPreferences] = useState<VoicePreferences>({});
  const [loaded, setLoaded] = useState(false);
  const [neuralVoices, setNeuralVoices] = useState<NeuralVoice[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const current = preferences[languageCode] || {
    engine: "local" as const,
    localVoiceName: selectedLocalVoice,
    neuralVoiceName: "",
  };
  const localOptions = useMemo(
    () => browserVoices.filter(voice => voice.lang.toLowerCase().startsWith(ttsLocale.toLowerCase().split("-")[0])),
    [browserVoices, ttsLocale]
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      let loadedPreferences = readVoicePreferences(userId);
      if (userId) {
        try {
          const client = getSupabaseBrowserClient();
          const { data, error } = await client.from("user_settings").select("preferences").eq("user_id", userId).maybeSingle();
          if (!error && data?.preferences && typeof data.preferences === "object") {
            const remote = (data.preferences as Record<string, unknown>).voice_preferences;
            if (remote && typeof remote === "object") loadedPreferences = remote as VoicePreferences;
          }
        } catch {}
      }
      if (cancelled) return;
      setPreferences(loadedPreferences);
      writeLocalVoicePreferences(userId, loadedPreferences);
      const saved = loadedPreferences[languageCode];
      onLocalVoiceChange(saved?.localVoiceName || "");
      setLoaded(true);
    };
    void load();
    return () => { cancelled = true; };
  }, [userId, languageCode, onLocalVoiceChange]);

  useEffect(() => {
    if (!loaded || !userId) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const client = getSupabaseBrowserClient();
        const { data } = await client.from("user_settings").select("preferences").eq("user_id", userId).maybeSingle();
        const existing = data?.preferences && typeof data.preferences === "object"
          ? data.preferences as Record<string, unknown>
          : {};
        const { error } = await client.from("user_settings").upsert({
          user_id: userId,
          preferences: { ...existing, voice_preferences: preferences },
          updated_at: new Date().toISOString(),
        }, { onConflict: "user_id" });
        if (!cancelled) setSaveMessage(error ? "Guardado en este dispositivo" : "Preferencias sincronizadas");
      } catch {
        if (!cancelled) setSaveMessage("Guardado en este dispositivo");
      }
    }, 500);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [preferences, loaded, userId]);

  useEffect(() => {
    let cancelled = false;
    setNeuralVoices([]);
    setCatalogError("");
    setCatalogLoading(true);
    void voiceAuthHeaders().then(headers => fetch(`/api/tts?languageCode=${encodeURIComponent(ttsLocale)}`, { cache: "no-store", headers }))
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "No se pudo cargar el catálogo neuronal.");
        return Array.isArray(data.voices) ? data.voices as NeuralVoice[] : [];
      })
      .then(voices => {
        if (!cancelled) {
          const available = Array.isArray(voices) ? voices : [];
          setNeuralVoices(available);
          setPreferences(previous => {
            const saved = previous[languageCode];
            if (!saved?.neuralVoiceName || available.some(voice => voice.name === saved.neuralVoiceName)) return previous;
            const next = {
              ...previous,
              [languageCode]: { ...saved, neuralVoiceName: "" },
            };
            writeLocalVoicePreferences(userId, next);
            return next;
          });
        }
      })
      .catch(error => {
        if (!cancelled) setCatalogError(error instanceof Error ? error.message : "Catálogo neuronal no disponible.");
      })
      .finally(() => { if (!cancelled) setCatalogLoading(false); });
    return () => { cancelled = true; };
  }, [ttsLocale, userId]);

  const updatePreference = useCallback((patch: Partial<LanguageVoicePreference>) => {
    setPreferences(previous => {
      const next = {
        ...previous,
        [languageCode]: {
          ...(previous[languageCode] || { engine: "local" as const, localVoiceName: selectedLocalVoice, neuralVoiceName: "" }),
          ...patch,
        },
      };
      writeLocalVoicePreferences(userId, next);
      return next;
    });
    if (patch.localVoiceName !== undefined) onLocalVoiceChange(patch.localVoiceName);
    setSaveMessage("Guardando…");
  }, [languageCode, onLocalVoiceChange, selectedLocalVoice, userId]);

  const previewNeural = async () => {
    if (!current.neuralVoiceName) return;
    setPreviewing(true);
    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...await voiceAuthHeaders() },
        body: JSON.stringify({
          text: languageCode === "fr" ? "Bonjour. Comment allez-vous aujourd'hui ?" : "Hola. ¿Cómo estás hoy?",
          languageCode: ttsLocale,
          voiceName: current.neuralVoiceName,
          speakingRate: rate,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo generar la muestra.");
      const audio = new Audio(`data:audio/wav;base64,${data.audioContent}`);
      await audio.play();
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : "No se pudo reproducir la muestra.");
    } finally {
      setPreviewing(false);
    }
  };

  const previewLocal = () => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(languageCode === "fr" ? "Bonjour. Comment allez-vous aujourd'hui ?" : "Hola. ¿Cómo estás hoy?");
    utterance.lang = ttsLocale;
    utterance.rate = rate;
    const selected = localOptions.find(item => item.name === current.localVoiceName);
    if (selected) utterance.voice = window.speechSynthesis.getVoices().find(item => item.name === selected.name) || null;
    window.speechSynthesis.speak(utterance);
  };

  return (
    <div className="voice-settings">
      <div className="voice-settings-title">
        <span>Motor de voz · {ttsLocale}</span>
        <small>{saveMessage || (loaded ? "Preferencias por idioma" : "Cargando preferencias…")}</small>
      </div>
      <label>Motor de reproducción
        <select value={current.engine} onChange={event => updatePreference({ engine: event.target.value as "local" | "neural" })}>
          <option value="local">Local inmediata · dispositivo</option>
          <option value="neural">Neuronal · mayor naturalidad</option>
        </select>
      </label>
      <label>Voz local de respaldo
        <select value={current.localVoiceName || selectedLocalVoice} onChange={event => updatePreference({ localVoiceName: event.target.value })}>
          <option value="">Automática del dispositivo</option>
          {localOptions.map(voice => <option key={voice.name} value={voice.name}>{voice.name} · {voice.lang}</option>)}
        </select>
      </label>
      {current.engine === "neural" && (
        <div className="neural-voice-picker">
          <label>Catálogo neuronal NVIDIA Magpie
            <select value={current.neuralVoiceName} onChange={event => updatePreference({ neuralVoiceName: event.target.value })} disabled={catalogLoading || neuralVoices.length === 0}>
              <option value="">{catalogLoading ? "Cargando voces…" : "Selecciona una voz neuronal"}</option>
              {neuralVoices.map(voice => <option key={voice.name} value={voice.name}>{voice.name.replace("Magpie-Multilingual.", "")} · Magpie</option>)}
            </select>
          </label>
          <button type="button" className="voice-preview" disabled={!current.neuralVoiceName || previewing} onClick={() => void previewNeural()}>
            {previewing ? "Generando muestra…" : "▶ Escuchar muestra neuronal"}
          </button>
          {catalogError && <p className="voice-settings-error">{catalogError}</p>}
          {!catalogLoading && !catalogError && neuralVoices.length === 0 && <p className="voice-settings-hint">NVIDIA no publica voces para este idioma en Magpie TTS.</p>}
        </div>
      )}
      {current.engine === "local" && <button type="button" className="voice-preview" onClick={previewLocal}>▶ Probar voz local</button>}
      <p className="voice-settings-hint">Si la voz neuronal falla, VozBridge vuelve a la voz local automáticamente. Las voces disponibles y su coste dependen del modelo elegido.</p>
    </div>
  );
}
