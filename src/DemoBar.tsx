import { feedCache, useApp } from './lib/ctx.ts';
import { navigate } from './lib/router.ts';
import { isKid, momPrefs, setMomPrefs } from './lib/momPrefs.ts';
import { DEFAULT_KID_MINUTES, type ViewerProfile } from '../shared/types.ts';

type Role = 'mom' | 'kid' | 'child';

/** Thanh nhỏ ở chế độ dùng thử để đổi vai mẹ / bé / con. */
export function DemoBar() {
  const { api, session, setSession } = useApp();
  const prefs = momPrefs.use();
  const current: Role = session.role === 'child' ? 'child' : session.role === 'mom' ? (isKid(prefs) ? 'kid' : 'mom') : 'child';
  const switchTo = async (role: Role) => {
    let s;
    if (role === 'child') s = await api.signInChild();
    else {
      const profile: ViewerProfile = role === 'kid' ? { mode: 'kid', minutesPerDay: DEFAULT_KID_MINUTES } : { mode: 'senior' };
      const { code } = await api.createLinkCode(profile);
      s = await api.linkMom(code);
      setMomPrefs({ viewer: profile });
    }
    feedCache.feed = null; feedCache.at = 0;
    setSession(s);
    navigate(role === 'child' ? '/con' : '/');
  };
  const btn = (role: Role, label: string) => session.role !== 'none' && current === role ? null
    : <button onClick={() => switchTo(role)}>{label}</button>;
  return (
    <div class="demobar">
      <span>Dùng thử · dữ liệu mẫu</span>
      {btn('mom', 'Vai Mẹ')}
      {btn('kid', 'Vai Bé')}
      {btn('child', 'Vai Con')}
    </div>
  );
}
