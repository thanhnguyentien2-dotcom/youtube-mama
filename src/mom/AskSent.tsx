import { navigate, goBack } from '../lib/router.ts';
import { SpeakButton } from '../components.tsx';

export function AskSent() {
  const text = 'Đã gửi cho con, con sẽ trả lời sớm.';
  return (
    <div class="mom">
      <header class="top slim" />
      <main class="wrap center sent">
        <div class="bigcheck" aria-hidden="true">✓</div>
        <h2>{text}</h2>
        <p class="meta">Khi con trả lời, mẹ sẽ thấy ở trang chủ.</p>
        <div class="stack">
          <button class="big pri" onClick={() => navigate('/')}>Về trang chủ</button>
          <button class="big sec" onClick={() => goBack('/')}>Xem tiếp video</button>
        </div>
        <SpeakButton class="linkish dark" text={text} />
      </main>
    </div>
  );
}
