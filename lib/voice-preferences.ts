export type VoiceEngine = "local" | "neural";
export type LanguageVoicePreference = {
  engine: VoiceEngine;
  localVoiceName: string;
  neuralVoiceName: string;
};
export type VoicePreferences = Record<string, LanguageVoicePreference>;
const STORAGE_PREFIX = "vozbridge-voice-preferences-v1:";
export function voiceStorageKey(userId?: string | null) {
  return STORAGE_PREFIX + (userId || "local-device");
}
export function readVoicePreferences(userId?: string | null): VoicePreferences {
  if (typeof window === "undefined") return {};
  try {
    const value = localStorage.getItem(voiceStorageKey(userId));
    return value ? JSON.parse(value) as VoicePreferences : {};
  } catch {
    return {};
  }
}
export function readVoicePreference(userId: string | null | undefined, languageCode: string): LanguageVoicePreference {
  return readVoicePreferences(userId)[languageCode] || {
    engine: "local",
    localVoiceName: "",
    neuralVoiceName: "",
  };
}
export function writeLocalVoicePreferences(userId: string | null | undefined, preferences: VoicePreferences) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(voiceStorageKey(userId), JSON.stringify(preferences));
  } catch {}
}
