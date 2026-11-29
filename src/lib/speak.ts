// Đọc to bằng giọng tiếng Việt của máy (iPhone có sẵn giọng "Linh"), đọc hơi chậm.
let voices: SpeechSynthesisVoice[] = [];
const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
if (synth) {
  const load = () => { voices = synth.getVoices(); };
  load();
  synth.addEventListener?.('voiceschanged', load);
}

export const canSpeak = () => !!synth;

export function speak(text: string, onEnd?: () => void): boolean {
  if (!synth) return false;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'vi-VN';
  u.rate = 0.85;
  const vi = voices.find((v) => v.lang.toLowerCase().replace('_', '-').startsWith('vi'));
  if (vi) u.voice = vi;
  u.onend = () => onEnd?.();
  u.onerror = () => onEnd?.();
  synth.speak(u);
  return true;
}

export const stopSpeaking = () => synth?.cancel();
export const hasVietnameseVoice = () => voices.some((v) => v.lang.toLowerCase().startsWith('vi'));
