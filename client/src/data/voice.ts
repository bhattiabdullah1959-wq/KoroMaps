/**
 * Spoken turn prompts through the browser's own speech synthesis.
 *
 * No audio files and no network: the device's English (Australian) voice reads
 * the line, which is also what makes it work offline. Every call is a safe
 * no-op where speech is missing (some in-app browsers), so guidance never
 * breaks because a voice is not available.
 */

const VOICE_KEY = 'michi.voice.muted';

export function voiceAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

export function loadVoiceMuted(): boolean {
  try {
    return window.localStorage.getItem(VOICE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveVoiceMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(VOICE_KEY, muted ? '1' : '0');
  } catch {
    /* private mode or a full store: the setting lasts for this drive only */
  }
}

/** Stops whatever is being said, so a newer prompt is never queued behind an old one. */
export function cancelSpeech(): void {
  try {
    if (voiceAvailable()) window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
}

function pickVoice(): SpeechSynthesisVoice | null {
  try {
    const voices = window.speechSynthesis.getVoices();
    return (
      voices.find((v) => v.lang === 'en-AU') ??
      voices.find((v) => v.lang.toLowerCase().startsWith('en-au')) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('en')) ??
      null
    );
  } catch {
    return null;
  }
}

/** Asks the browser for its voice list early; some browsers fill it in asynchronously. */
export function primeVoices(): void {
  try {
    if (voiceAvailable()) window.speechSynthesis.getVoices();
  } catch {
    /* ignore */
  }
}

/**
 * Speaks one line now, replacing anything still being said. Returns false when
 * the line was not spoken (muted, empty, or no speech engine on this device).
 */
export function speak(text: string, options: { muted?: boolean; rate?: number } = {}): boolean {
  if (!text || options.muted || !voiceAvailable()) return false;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-AU';
    const voice = pickVoice();
    if (voice) utterance.voice = voice;
    utterance.rate = options.rate ?? 1.05;
    utterance.pitch = 1;
    utterance.volume = 1;
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
