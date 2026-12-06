// Nói để tìm: dùng nhận giọng nói có sẵn của trình duyệt (Chrome, Safari iPhone 14.5+), tiếng Việt.
// Máy không có thì không hiện nút micro.
const Rec: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined;

export const canListen = () => !!Rec;

export type ListenError = 'denied' | 'nothing' | 'failed';

/** Nghe một câu. Trả về hàm dừng nghe. */
export function listen(onText: (text: string) => void, onEnd: (err?: ListenError) => void): () => void {
  let done = false;
  const finish = (err?: ListenError) => { if (!done) { done = true; onEnd(err); } };
  let rec: any;
  try {
    rec = new Rec();
    rec.lang = 'vi-VN';
    rec.interimResults = false;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e: any) => {
      const text = String(e.results?.[0]?.[0]?.transcript ?? '').trim();
      if (text) { done = true; onText(text); onEnd(); } else finish('nothing');
    };
    rec.onerror = (e: any) => finish(e?.error === 'not-allowed' || e?.error === 'service-not-allowed' ? 'denied' : e?.error === 'no-speech' || e?.error === 'aborted' ? 'nothing' : 'failed');
    rec.onend = () => finish('nothing');
    rec.start();
  } catch { finish('failed'); }
  return () => { try { rec?.abort(); } catch { /* */ } finish(); };
}
