import type { Question } from '../../shared/types.ts';
import { useApp, useLive } from '../lib/ctx.ts';
import { navigate } from '../lib/router.ts';
import { Dashboard } from './Dashboard.tsx';
import { History } from './History.tsx';
import { Channels } from './Channels.tsx';
import { Blocked } from './Blocked.tsx';
import { Settings } from './Settings.tsx';

const TABS = [
  ['', 'Câu hỏi'],
  ['lich-su', 'Lịch sử xem'],
  ['kenh', 'Kênh tin cậy'],
  ['chan', 'Chặn & từ khoá'],
  ['cai-dat', 'Cài đặt'],
] as const;

export function ChildApp({ tab }: { tab: string }) {
  const { api } = useApp();
  const questions = useLive<Question[]>((cb) => api.onQuestions(cb));
  const pending = questions?.filter((q) => q.status === 'pending').length ?? 0;
  return (
    <div class="admin">
      <header class="atop">
        <div class="atop-row">
          <strong>YouTube của Mẹ · <span>Quản lý</span></strong>
          <button class="ghost" onClick={() => navigate('/')}>Xem như mẹ →</button>
        </div>
        <nav class="tabs" aria-label="Mục quản lý">
          {TABS.map(([k, label]) => (
            <a key={k} href={'#/con' + (k ? '/' + k : '')} aria-current={tab === k ? 'page' : undefined}>
              {label}{k === '' && pending > 0 && <span class="count">{pending}</span>}
            </a>
          ))}
        </nav>
      </header>
      <main class="awrap">
        {tab === '' && <Dashboard questions={questions} />}
        {tab === 'lich-su' && <History />}
        {tab === 'kenh' && <Channels />}
        {tab === 'chan' && <Blocked />}
        {tab === 'cai-dat' && <Settings />}
      </main>
    </div>
  );
}
