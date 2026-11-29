// Kiểm tra đầu-cuối với Firebase Emulator: firebase emulators:start --project demo-ytm  (rồi chạy file này)
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider, signInAnonymously } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, updateDoc, collection, getDocs, setDoc } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';
import assert from 'node:assert/strict';

function client(name) {
  const app = initializeApp({ apiKey: 'demo', projectId: 'demo-ytm', authDomain: 'localhost' }, name);
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const fns = getFunctions(app, 'asia-southeast1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  const api = (action, data = {}) => httpsCallable(fns, 'api')({ action, ...data }).then((r) => r.data);
  return { auth, db, api };
}
const denied = async (p) => { await assert.rejects(p, (e) => /permission|PERMISSION_DENIED/i.test(String(e.code || e.message))); };
const ok = (m) => console.log('✓', m);

const child = client('child');
const cred = GoogleAuthProvider.credential(JSON.stringify({ sub: 'child-' + Date.now(), email: 'con@example.com', email_verified: true, name: 'Nguyễn Văn Thanh' }));
const cu = (await signInWithCredential(child.auth, cred)).user;
const fam = await child.api('setupFamily');
assert.equal(fam.familyId, cu.uid); ok('con tạo gia đình');
const f = await getDoc(doc(child.db, 'families', cu.uid));
assert.equal(f.get('childName'), 'Thanh'); ok('con đọc được gia đình, tên = Thanh');

const { code } = await child.api('createLinkCode');
assert.match(code, /^\d{6}$/); ok('tạo mã ' + code);

const mom = client('mom');
const mu = (await signInAnonymously(mom.auth)).user;
await assert.rejects(mom.api('homeFeed')); ok('máy lạ chưa nối thì không gọi được');
await assert.rejects(mom.api('redeemLinkCode', { code: '000001' === code ? '000002' : '000001' })); ok('mã sai bị từ chối');
await mom.api('redeemLinkCode', { code, deviceName: 'iPhone test' }); ok('mẹ nối máy bằng mã');
await assert.rejects(mom.api('redeemLinkCode', { code })); ok('mã chỉ dùng một lần');

const feed = await mom.api('homeFeed');
assert.ok(feed.videos.length > 0 && feed.videos.every((v) => v.risk.level === 'TRUSTED')); ok(`trang chủ ${feed.videos.length} video, đều TRUSTED`);
const s = await mom.api('search', { q: 'huyết áp' });
assert.ok(s.hiddenCount >= 1); ok(`tìm "huyết áp": ${s.videos.length} hiện, ${s.hiddenCount} ẩn`);
const s2 = await mom.api('search', { q: 'mất ngủ' });
const warn = s2.videos.find((v) => v.risk.level === 'WARN'); assert.ok(warn); ok('có video WARN: ' + warn.risk.reasons.join(' | '));
const w = await mom.api('watch', { videoId: warn.id }); assert.equal(w.video.risk.level, 'WARN'); ok('mở video WARN');
await mom.api('ask', { videoId: warn.id }); ok('mẹ hỏi con');

// Rules
await denied(getDocs(collection(mom.db, 'families', cu.uid, 'history'))); ok('mẹ không đọc được lịch sử (chỉ con)');
await denied(updateDoc(doc(mom.db, 'families', cu.uid), { childName: 'x' })); ok('mẹ không sửa được cấu hình');
const stranger = client('stranger'); await signInAnonymously(stranger.auth);
await denied(getDoc(doc(stranger.db, 'families', cu.uid))); ok('người lạ không đọc được gia đình');
await denied(getDocs(collection(stranger.db, 'cache'))); ok('không ai đọc được cache');

const hist = await getDocs(collection(child.db, 'families', cu.uid, 'history'));
assert.equal(hist.size, 1); ok('con thấy lịch sử xem');
const qs = await getDocs(collection(child.db, 'families', cu.uid, 'questions'));
const q = qs.docs[0]; assert.equal(q.get('status'), 'pending'); ok('con thấy câu hỏi');
await child.api('answer', { questionId: q.id, verdict: 'unsafe', block: true }); ok('con trả lời Đừng tin + chặn');
const momQ = await getDoc(doc(mom.db, 'families', cu.uid, 'questions', q.id));
assert.equal(momQ.get('momUnseen'), true); ok('mẹ đọc được câu trả lời');
await mom.api('ackAnswer', { questionId: q.id });
const s3 = await mom.api('search', { q: 'mất ngủ' });
assert.ok(!s3.videos.some((v) => v.channelId === warn.channelId)); ok('kênh bị chặn đã ẩn khỏi kết quả');
await updateDoc(doc(child.db, 'families', cu.uid), { keywords: ['abc'] }); ok('con sửa được từ khoá');
await setDoc(doc(child.db, 'families', cu.uid, 'tokens', 'tok123'), { token: 'tok123', createdAt: Date.now() }); ok('con lưu được push token');
const p = await child.api('previewChannel', { input: '@meohaycuocsong' }); assert.equal(p.channel.id, 'demoZ'); ok('xem trước kênh theo @handle');
await child.api('unlinkDevice', { deviceId: mu.uid });
await assert.rejects(mom.api('homeFeed')); ok('ngắt kết nối thì máy mẹ mất quyền');

// Bảo mật: chống gửi dồn dập, dò mã, dữ liệu bậy
const exhausted = (e) => /resource-exhausted/i.test(String(e.code || e.message));
const flood = await Promise.allSettled(Array.from({ length: 30 }, () => stranger.api('homeFeed')));
assert.ok(flood.some((r) => r.status === 'rejected' && exhausted(r.reason))); ok('gửi dồn dập 30 yêu cầu cùng lúc bị chặn bớt');
const guesser = client('guesser'); await signInAnonymously(guesser.auth);
let blockedAfter = 0;
for (let i = 0; i < 12; i++) {
  try { await guesser.api('redeemLinkCode', { code: String(900000 + i) }); } catch (e) { if (exhausted(e)) { blockedAfter = i; break; } }
}
assert.equal(blockedAfter, 10); ok('dò mã: sau 10 lần sai thì bị khoá');
await assert.rejects(child.api('redeemLinkCode', { code: '123456' }), (e) => /failed-precondition/.test(String(e.code))); ok('tài khoản con không nối làm máy mẹ được');
await assert.rejects(child.api('block', { channelId: '../../x' }), (e) => /invalid-argument/.test(String(e.code))); ok('mã kênh bậy bị từ chối');
const c1 = await child.api('createLinkCode'); const c2 = await child.api('createLinkCode');
const late = client('late'); await signInAnonymously(late.auth);
await assert.rejects(late.api('redeemLinkCode', { code: c1.code })); ok('tạo mã mới thì mã cũ hết hiệu lực');
await late.api('redeemLinkCode', { code: c2.code }); ok('mã mới dùng được');

console.log('\nTẤT CẢ ĐỀU ĐẠT');
process.exit(0);
