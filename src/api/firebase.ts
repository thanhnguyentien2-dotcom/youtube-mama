// Kết nối thật tới Firebase: Auth, Firestore (chỉ đọc theo thời gian thực), Functions, Messaging.
import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { friendlyError, OFFLINE_MSG } from '../lib/net.ts';
import {
  browserLocalPersistence, browserPopupRedirectResolver, GoogleAuthProvider, indexedDBLocalPersistence,
  initializeAuth, onAuthStateChanged, signInAnonymously, signInWithPopup, signInWithRedirect,
  getRedirectResult, signOut, type User,
} from 'firebase/auth';
import {
  collection, deleteDoc, deleteField, doc, getDoc, getFirestore, limit, onSnapshot, orderBy, query, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { connectAuthEmulator } from 'firebase/auth';
import { connectFirestoreEmulator } from 'firebase/firestore';
import {
  channelCategories, MAX_CATEGORIES_PER_CHANNEL,
  type Family, type HistoryEntry, type LinkedDevice, type Question, type TrustedChannel, type BlockedChannel,
} from '../../shared/types.ts';
import type { Api, PushState, Session } from './types.ts';
import { isIOS, isStandalone } from '../lib/device.ts';

const REGION = 'asia-southeast1';

export function firebaseApi(config: FirebaseOptions): Api {
  const app = initializeApp(config);
  const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    // Không gắn popupRedirectResolver ở đây: máy của mẹ khỏi phải tải thêm script Google khi mở app.
  });
  const db = getFirestore(app);
  const fns = getFunctions(app, REGION);
  // Chạy trên máy với Firebase Emulator (project tên "demo-...")
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && String(config.projectId).startsWith('demo-')) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    connectFunctionsEmulator(fns, "127.0.0.1", 5001);
  }
  const callable = httpsCallable(fns, 'api', { timeout: 60_000 });
  const call = async <T,>(action: string, data: Record<string, unknown> = {}): Promise<T> => {
    try {
      return (await callable({ action, ...data })).data as T;
    } catch (e: any) {
      throw new Error(e?.message && !/^internal$/i.test(e.message) ? friendlyError(e) : (navigator.onLine === false ? OFFLINE_MSG : 'Có lỗi kết nối, thử lại sau nhé.'));
    }
  };

  let familyId = '';
  const ready = new Promise<User | null>((res) => {
    const off = onAuthStateChanged(auth, (u) => { off(); res(u); });
  });
  const REDIRECT_FLAG = 'ytm-google-redirect';
  if (sessionStorage.getItem(REDIRECT_FLAG)) {
    sessionStorage.removeItem(REDIRECT_FLAG);
    getRedirectResult(auth, browserPopupRedirectResolver).catch(() => {});
  }

  async function readSession(u: User | null): Promise<Session> {
    if (!u) { forgetSession(); return { role: 'none' }; }
    const known = knownSession(u.uid);
    // Đã biết máy này của ai: mất mạng thì khỏi chờ, mạng chậm thì chờ tối đa vài giây
    const m = known && navigator.onLine === false ? null : await Promise.race([
      getDoc(doc(db, 'members', u.uid)).catch(() => null),
      ...(known ? [new Promise<null>((r) => setTimeout(() => r(null), 5_000))] : []),
    ]);
    if (m?.exists()) {
      familyId = m.get('familyId');
      rememberSession(u.uid, m.get('role'), familyId);
      return { role: m.get('role'), familyId, displayName: u.displayName ?? undefined, email: u.email ?? undefined };
    }
    // Mất mạng lúc mở app: dùng vai trò đã nhớ của đúng tài khoản này để vẫn vào được trang chủ đã lưu
    if (!m && known) {
      familyId = known.familyId;
      return { role: known.role, familyId, displayName: u.displayName ?? undefined, email: u.email ?? undefined };
    }
    forgetSession(); // máy đã bị gỡ khỏi gia đình
    if (!u.isAnonymous) {
      // Con đăng nhập lần đầu: tạo gia đình
      const r = await call<{ familyId: string }>('setupFamily');
      familyId = r.familyId;
      rememberSession(u.uid, 'child', familyId);
      return { role: 'child', familyId, displayName: u.displayName ?? undefined, email: u.email ?? undefined };
    }
    return { role: 'none' };
  }

  const fam = (...p: string[]) => [db, 'families', familyId, ...p] as const;
  const list = <T,>(snap: { docs: { id: string; data(): any }[] }) => snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);

  let swReg: Promise<ServiceWorkerRegistration | undefined> | null = null;
  const getReg = () => (swReg ??= navigator.serviceWorker?.getRegistration() ?? Promise.resolve(undefined));

  return {
    demo: false,
    session: async () => readSession(await ready),

    async signInChild() {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        const cred = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
        return readSession(cred.user);
      } catch (e: any) {
        if (/popup-blocked|operation-not-supported|popup-closed-by-user|web-storage/.test(e?.code ?? '') && e.code !== 'auth/popup-closed-by-user') {
          sessionStorage.setItem(REDIRECT_FLAG, '1');
          await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
        }
        throw new Error(e?.code === 'auth/popup-closed-by-user' ? 'Chưa đăng nhập xong.' : 'Không đăng nhập được Google. Thử lại nhé.');
      }
    },

    async linkMom(code) {
      const u = auth.currentUser ?? (await signInAnonymously(auth)).user;
      const r = await call<{ familyId: string }>('redeemLinkCode', { code, deviceName: deviceName() });
      familyId = r.familyId;
      await u.getIdToken(true);
      return { role: 'mom', familyId };
    },

    signOut: async () => { forgetSession(); await signOut(auth); },

    homeFeed: (round) => call('homeFeed', { seed: round?.seed, recent: round?.recent, v: __BUILD_ID__ }),
    search: (q) => call('search', { q }),
    watch: (videoId) => call('watch', { videoId }),
    kidTick: (sec) => call('kidTick', { sec }),
    ask: async (videoId) => { await call('ask', { videoId }); },
    onAnswers(cb) {
      return onSnapshot(query(collection(...fam('questions')), where('momUnseen', '==', true)),
        (s) => cb(list<Question>(s).sort((a, b) => (b.answeredAt ?? 0) - (a.answeredAt ?? 0))), () => cb([]));
    },
    ackAnswer: async (questionId) => { await call('ackAnswer', { questionId }); },

    onFamily: (cb) => onSnapshot(doc(...fam()), (s) => s.exists() && cb({ id: s.id, ...s.data() } as Family)),
    onQuestions: (cb) => onSnapshot(query(collection(...fam('questions')), orderBy('createdAt', 'desc'), limit(60)), (s) => cb(list<Question>(s))),
    onHistory: (cb) => onSnapshot(query(collection(...fam('history')), orderBy('watchedAt', 'desc'), limit(150)), (s) => cb(list<HistoryEntry>(s))),
    onTrusted: (cb) => onSnapshot(collection(...fam('trusted')), (s) => cb(list<TrustedChannel>(s).map((t) => ({ ...t, categories: channelCategories(t) })).sort((a, b) => a.title.localeCompare(b.title, 'vi')))),
    onBlocked: (cb) => onSnapshot(collection(...fam('blocked')), (s) => cb(list<BlockedChannel>(s).sort((a, b) => b.blockedAt - a.blockedAt))),
    onDevices: (cb) => onSnapshot(collection(...fam('devices')), (s) => cb(list<LinkedDevice>(s))),
    answer: async (questionId, verdict, block, trust = false) => { await call('answer', { questionId, verdict, block, trust }); },
    previewChannel: (input) => call('previewChannel', { input }),
    channelPage: (channelId) => call('channelPage', { channelId }),
    addTrusted: async (channelId, categories) => { await call('addTrusted', { channelId, categories }); },
    setTrustedCategories: (id, categories) =>
      updateDoc(doc(...fam('trusted', id)), { categories: categories.slice(0, MAX_CATEGORIES_PER_CHANNEL), category: deleteField() }),
    removeTrusted: (id) => deleteDoc(doc(...fam('trusted', id))),
    block: async (channelId) => { await call('block', { channelId }); },
    unblock: async (channelId) => { await call('unblock', { channelId }); },
    updateFamily: (patch) => updateDoc(doc(...fam()), patch as any),
    createLinkCode: (profile) => call('createLinkCode', { profile }),
    setDeviceProfile: async (deviceId, patch) => { await call('setDeviceProfile', { deviceId, ...patch }); },
    unlinkDevice: async (deviceId) => { await call('unlinkDevice', { deviceId }); },

    async pushState(): Promise<PushState> {
      if (isIOS() && !isStandalone()) return 'need-install';
      if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
      if (Notification.permission === 'denied') return 'denied';
      if (Notification.permission !== 'granted') return 'off';
      const reg = await getReg();
      const sub = await reg?.pushManager.getSubscription();
      return sub ? 'on' : 'off';
    },

    async enablePush(): Promise<PushState> {
      if (isIOS() && !isStandalone()) return 'need-install';
      const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
      if (!(await isSupported())) return 'unsupported';
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
      const reg = await getReg();
      if (!reg) return 'unsupported';
      const token = await getToken(getMessaging(app), { serviceWorkerRegistration: reg });
      await setDoc(doc(...fam('tokens', token)), { token, createdAt: Date.now(), userAgent: navigator.userAgent.slice(0, 200) });
      return 'on';
    },
  };
}

function deviceName() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone của mẹ';
  if (/iPad/.test(ua)) return 'iPad của mẹ';
  if (/Android/.test(ua)) return 'Điện thoại Android của mẹ';
  return 'Máy của mẹ';
}

// Vai trò của máy này (mẹ/bé hay con) và mã gia đình, để mở app lúc mất mạng. Không lưu mã đăng nhập.
const SESSION_KEY = 'ytm-session';
function rememberSession(uid: string, role: 'mom' | 'child', familyId: string) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify({ uid, role, familyId })); } catch { /* bỏ qua */ }
}
function knownSession(uid: string): { role: 'mom' | 'child'; familyId: string } | null {
  try {
    const k = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    return k?.uid === uid && (k.role === 'mom' || k.role === 'child') && typeof k.familyId === 'string' && k.familyId ? k : null;
  } catch { return null; }
}
function forgetSession() {
  try { localStorage.removeItem(SESSION_KEY); } catch { /* bỏ qua */ }
}
