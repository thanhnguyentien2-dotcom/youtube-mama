import type { Question } from '../../shared/types.ts';
import { useApp, useLive } from '../lib/ctx.ts';
import { navigate } from '../lib/router.ts';
import { Dashboard } from './Dashboard.tsx';
import { History } from './History.tsx';
import { Channels } from './Channels.tsx';
import { Blocked } from './Blocked.tsx';
import { Settings } from './Settings.tsx';

// Biểu tượng đơn giản (nét vẽ), dùng cho thanh mục ở dưới màn hình điện thoại
const ICONS: Record<string, string> = {
  '': 'M4 11.5 12 5l8 6.5 M6.5 10v9h11v-9 M10 19v-5h4v5',
  'lich-su': 'M12 7v5l3 2 M3.5 12a8.5 8.5 0 1 0 2.5-6 M3 4v4h4',
  kenh: 'M3 6h18v12H3z M10 9.5l4.5 2.5L10 14.5z',
  chan: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17z M6 6l12 12',
  'cai-dat': 'M4 7h10 M18 7h2 M16 5v4 M4 17h4 M12 17h8 M10 15v4 M4 12h16',
};

const TABS = [
  ['', 'Tổng quan'],
  ['lich-su', 'Lịch sử'],
  ['kenh', 'Kênh'],
  ['chan', 'Chặn'],
  ['cai-dat', 'Cài đặt'],
] as const;

const TITLES: Record<string, string> = {
  '': 'Tổng quan', 'lich-su': 'Lịch sử xem', kenh: 'Kênh tin cậy', chan: 'Chặn & từ khoá', 'cai-dat': 'Cài đặt',
};

export function ChildApp({ tab }: { tab: string }) {
  const { api } = useApp();
  const questions = useLive<Question[]>((cb) => api.onQuestions(cb));
  const pending = questions?.filter((q) => q.status === 'pending').length ?? 0;
  const current = tab in TITLES ? tab : '';
  return (
    <div class="admin">
      <header class="atop">
        <div class="atop-row">
          <strong><span class="brand">YouTube Mama · </span>{TITLES[current]}</strong>
          <button class="ghost" onClick={() => navigate('/')} aria-label="Xem thử màn hình của người xem">Xem thử →</button>
        </div>
      </header>
      <nav class="tabs" aria-label="Mục quản lý">
        {TABS.map(([k, label]) => (
          <a key={k} href={'#/con' + (k ? '/' + k : '')} aria-current={current === k ? 'page' : undefined}>
            <span class="ti">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[k]} /></svg>
              {k === '' && pending > 0 && <span class="count" aria-label={`${pending} câu hỏi chờ trả lời`}>{pending}</span>}
            </span>
            <span class="tl">{label}</span>
          </a>
        ))}
      </nav>
      <main class="awrap">
        {current === '' && <Dashboard questions={questions} />}
        {current === 'lich-su' && <History />}
        {current === 'kenh' && <Channels />}
        {current === 'chan' && <Blocked />}
        {current === 'cai-dat' && <Settings />}
      </main>
    </div>
  );
}
