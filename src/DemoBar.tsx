import { useApp } from './lib/ctx.ts';
import { navigate } from './lib/router.ts';

/** Thanh nhỏ ở chế độ dùng thử để đổi vai mẹ / con. */
export function DemoBar() {
  const { api, session, setSession } = useApp();
  const switchTo = async (role: 'mom' | 'child') => {
    const s = role === 'child' ? await api.signInChild() : await api.linkMom('000000').catch(async () => {
      const { code } = await api.createLinkCode();
      return api.linkMom(code);
    });
    setSession(s);
    navigate(role === 'child' ? '/con' : '/');
  };
  return (
    <div class="demobar">
      <span>Dùng thử · dữ liệu mẫu</span>
      {session.role !== 'mom' && <button onClick={() => switchTo('mom')}>Xem vai Mẹ</button>}
      {session.role !== 'child' && <button onClick={() => switchTo('child')}>Xem vai Con</button>}
    </div>
  );
}
