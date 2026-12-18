/**
 * Reading a reply aloud with the browser's speech synthesis, in French.
 *
 * Everything is guarded for the server render and for browsers without
 * `speechSynthesis`: there, `speechSupported()` is false and `speak` is a no-op.
 */

export const FRENCH_VOICE_LANG = "fr-FR";

let cachedVoices: SpeechSynthesisVoice[] = [];

const speechSynthesis = (): SpeechSynthesis | null => {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  return window.speechSynthesis;
};

export const speechSupported = (): boolean => speechSynthesis() !== null;

const loadVoices = (): SpeechSynthesisVoice[] => {
  const synth = speechSynthesis();
  if (synth === null) {
    return [];
  }
  const voices = synth.getVoices();
  if (voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices;
};

export const frenchVoice = (): SpeechSynthesisVoice | undefined => {
  const voices = loadVoices();
  return (
    voices.find((voice) => voice.lang?.toLowerCase() === FRENCH_VOICE_LANG) ??
    voices.find((voice) => voice.lang?.toLowerCase().startsWith("fr"))
  );
};

/** Calls back once the browser has loaded its voices; returns the unsubscriber. */
export const onVoicesReady = (callback: () => void): (() => void) => {
  const synth = speechSynthesis();
  if (synth === null) {
    return () => {};
  }
  const handler = () => {
    loadVoices();
    callback();
  };
  synth.addEventListener("voiceschanged", handler);
  return () => synth.removeEventListener("voiceschanged", handler);
};

/**
 * What a reply reads as aloud: the source URLs an agent cites are unpronounceable,
 * and so are markdown symbols.
 */
export const speakableText = (text: string): string =>
  text
    .replace(/https?:\/\/[^\s)\]}]+/gu, "lien en description")
    .replace(/[*_#>`]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();

export const stopSpeaking = (): void => {
  speechSynthesis()?.cancel();
};

export const speak = (text: string): void => {
  const synth = speechSynthesis();
  const readable = speakableText(text);
  if (synth === null || readable === "") {
    return;
  }
  stopSpeaking();
  const utterance = new SpeechSynthesisUtterance(readable);
  utterance.lang = FRENCH_VOICE_LANG;
  const voice = frenchVoice();
  if (voice !== undefined) {
    utterance.voice = voice;
  }
  synth.speak(utterance);
};
