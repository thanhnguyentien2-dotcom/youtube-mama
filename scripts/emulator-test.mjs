// Kiểm tra đầu-cuối với Firebase Emulator: firebase emulators:start --project demo-ytm  (rồi chạy file này)
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider, signInAnonymously } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, updateDoc, collection, getDocs, setDoc, deleteDoc } from 'firebase/firestore';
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
const code_of = (e) => String(e.code || e.message);
const rejectsWith = (p, re) => assert.rejects(p, (e) => re.test(code_of(e)));
// Bất kỳ lỗi không bắt được nào cũng làm script thoát với mã khác 0 (để CI đỏ)
process.on('unhandledRejection', (e) => { console.error('✗ LỖI:', e); process.exit(1); });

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
// ===== Cách ly giữa các gia đình: gia đình B không đụng được vào dữ liệu gia đình A =====
// (đặt trước phần dò mã vì mỗi IP chỉ được nối máy 20 lần/giờ)
const q2 = await mom.api('ask', { videoId: 'demo01' }); ok('mẹ hỏi thêm một video (câu hỏi thứ hai)');
const famB = client('famB');
const credB = GoogleAuthProvider.credential(JSON.stringify({ sub: 'childB-' + Date.now(), email: 'conB@example.com', email_verified: true, name: 'Trần Văn Bình' }));
const bu = (await signInWithCredential(famB.auth, credB)).user;
assert.notEqual(bu.uid, cu.uid);
await famB.api('setupFamily'); ok('gia đình B được tạo');
const aFam = (...p) => [famB.db, 'families', cu.uid, ...p];
await denied(getDoc(doc(...aFam()))); ok('B không đọc được gia đình A');
for (const sub of ['trusted', 'blocked', 'questions', 'history', 'devices', 'tokens', 'usage']) {
  await denied(getDocs(collection(...aFam(sub)))); ok(`B không liệt kê được ${sub} của A`);
}
await denied(getDoc(doc(...aFam('questions', q2.questionId)))); ok('B không đọc được câu hỏi của A');
await denied(getDoc(doc(...aFam('devices', mu.uid)))); ok('B không đọc được máy của A');
await denied(getDoc(doc(famB.db, 'members', cu.uid))); ok('B không đọc được hồ sơ thành viên của A');
await denied(updateDoc(doc(...aFam()), { childName: 'hack' })); ok('B không sửa được cấu hình gia đình A');
await denied(setDoc(doc(...aFam('tokens', 'tokB')), { token: 'tokB', createdAt: Date.now() })); ok('B không ghi được push token vào A');
await denied(setDoc(doc(...aFam('trusted', 'demoX')), { categories: [] })); ok('B không thêm được kênh tin cậy vào A');
await denied(deleteDoc(doc(...aFam('trusted', 'demoA')))); ok('B không xoá được kênh tin cậy của A');
await denied(setDoc(doc(famB.db, 'members', bu.uid), { familyId: cu.uid, role: 'child' })); ok('B không tự gán mình vào gia đình A');
await setDoc(doc(famB.db, 'families', bu.uid, 'tokens', 'tokB'), { token: 'tokB', createdAt: Date.now() }); ok('B ghi được push token của chính mình');
await denied(getDoc(doc(child.db, 'families', bu.uid))); ok('A không đọc được gia đình B');
await denied(setDoc(doc(child.db, 'families', bu.uid, 'tokens', 'tokA'), { token: 'tokA', createdAt: Date.now() })); ok('A không ghi được push token vào B');

// Callable: dùng mã của A từ tài khoản B
await rejectsWith(famB.api('answer', { questionId: q2.questionId, verdict: 'safe' }), /not-found|permission/i); ok('B không trả lời được câu hỏi của A');
await assert.rejects(famB.api('ackAnswer', { questionId: q2.questionId })); ok('B không đánh dấu đã xem câu trả lời của A'); // hiện trả INTERNAL (update() lỗi NOT_FOUND không bọc HttpsError), chỉ cần bị từ chối
assert.equal((await getDoc(doc(child.db, 'families', cu.uid, 'questions', q2.questionId))).get('status'), 'pending'); ok('câu hỏi của A vẫn đang chờ');
await child.api('answer', { questionId: q2.questionId, verdict: 'safe' });
await assert.rejects(famB.api('ackAnswer', { questionId: q2.questionId })); // hiện trả INTERNAL (update() lỗi NOT_FOUND không bọc HttpsError), chỉ cần bị từ chối
assert.equal((await getDoc(doc(mom.db, 'families', cu.uid, 'questions', q2.questionId))).get('momUnseen'), true); ok('B không tắt được thông báo của mẹ nhà A');
await rejectsWith(mom.api('answer', { questionId: q2.questionId, verdict: 'unsafe' }), /permission-denied/); ok('máy của mẹ không trả lời thay con được');
const devBefore = (await getDoc(doc(child.db, 'families', cu.uid, 'devices', mu.uid))).data();
assert.ok(devBefore);
await rejectsWith(famB.api('setDeviceProfile', { deviceId: mu.uid, profile: { mode: 'kid', minutesPerDay: 30 }, name: 'hack' }), /not-found|permission/i); ok('B không đổi được hồ sơ máy của A');
await famB.api('unlinkDevice', { deviceId: mu.uid }).catch(() => {});
assert.deepEqual((await getDoc(doc(child.db, 'families', cu.uid, 'devices', mu.uid))).data(), devBefore); ok('máy của A còn nguyên sau khi B thử ngắt');
const mf = await mom.api('homeFeed'); assert.ok(mf.videos.length > 0); ok('máy mẹ nhà A vẫn dùng được');
const bs = await famB.api('search', { q: 'mất ngủ' });
assert.ok(bs.videos.some((v) => v.channelId === warn.channelId)); ok('A chặn một kênh thì kênh đó vẫn hiện bên B');

// ===== Máy của bé (chế độ Trẻ em) =====
const kc = await child.api('createLinkCode', { profile: { mode: 'kid', minutesPerDay: 30 } });
assert.match(kc.code, /^\d{6}$/);
const kid = client('kid');
const ku = (await signInAnonymously(kid.auth)).user;
await kid.api('redeemLinkCode', { code: kc.code, deviceName: 'iPad của bé' }); ok('nối máy của bé bằng mã');
const kd = (await getDoc(doc(child.db, 'families', cu.uid, 'devices', ku.uid))).data();
assert.equal(kd.profile.mode, 'kid'); assert.equal(kd.name, 'Máy của bé'); ok('máy của bé có hồ sơ Trẻ em');
// Cách gọi người xem (xưng hô)
const oc = await child.api('createLinkCode', { profile: { mode: 'senior', call: 'ông' } });
const ongc = client('ongcall'); const ou = (await signInAnonymously(ongc.auth)).user;
await ongc.api('redeemLinkCode', { code: oc.code, deviceName: 'Máy ông' });
assert.equal((await getDoc(doc(child.db, 'families', cu.uid, 'devices', ou.uid))).get('profile.call'), 'ông'); ok('máy người xem có profile.call = ông');
assert.equal((await ongc.api('homeFeed')).viewer.call, 'ông'); ok('homeFeed trả về cách gọi');
const bc = await child.api('createLinkCode', { profile: { mode: 'senior', call: 'chú' } });
const badc = client('badcall'); const xu = (await signInAnonymously(badc.auth)).user;
await badc.api('redeemLinkCode', { code: bc.code, deviceName: 'Máy lạ' });
assert.equal((await getDoc(doc(child.db, 'families', cu.uid, 'devices', xu.uid))).get('profile.call'), undefined); ok('cách gọi không hợp lệ bị bỏ');
const KID_CHANNELS = ['demoK', 'demoH'];
const kfeed = await kid.api('homeFeed');
assert.equal(kfeed.viewer.mode, 'kid');
assert.ok(kfeed.videos.length > 0 && kfeed.videos.every((v) => KID_CHANNELS.includes(v.channelId) && v.categories?.includes('Thiếu nhi'))); ok(`trang chủ của bé ${kfeed.videos.length} video, chỉ kênh Thiếu nhi`);
const ks = await kid.api('search', { q: 'thiếu nhi' });
assert.ok(ks.videos.length > 0 && ks.videos.every((v) => KID_CHANNELS.includes(v.channelId))); ok('bé tìm kiếm chỉ ra video Thiếu nhi');
const ks2 = await kid.api('search', { q: 'huyết áp' });
assert.ok(ks2.videos.every((v) => KID_CHANNELS.includes(v.channelId))); ok('bé tìm "huyết áp" không ra video người lớn');
for (const id of ['demo02', 'demo11']) { // kênh đã duyệt cho người lớn / kênh lạ
  const kw = await kid.api('watch', { videoId: id });
  assert.equal(kw.video?.risk.level, 'HIDE'); assert.equal(kw.video.risk.kid, true);
}
ok('bé mở video ngoài danh sách Thiếu nhi thì bị khoá');
const kw2 = await kid.api('watch', { videoId: 'demo20' });
assert.notEqual(kw2.video.risk.level, 'HIDE'); ok('bé mở được video Thiếu nhi');
const kcp = await kid.api('channelPage', { channelId: 'demoB' }); assert.equal(kcp.locked, true); assert.equal(kcp.videos.length, 0); ok('bé không mở được trang kênh người lớn');
await rejectsWith(kid.api('ask', { videoId: 'demo20' }), /permission-denied/); ok('máy của bé không hỏi con được');
for (const [action, data] of [['createLinkCode', {}], ['answer', { questionId: q2.questionId, verdict: 'safe' }], ['block', { channelId: 'demoK' }], ['addTrusted', { channelId: 'demoZ' }], ['unlinkDevice', { deviceId: mu.uid }], ['setDeviceProfile', { deviceId: ku.uid, profile: { mode: 'senior' } }]]) {
  await rejectsWith(kid.api(action, data), /permission-denied/);
}
ok('máy của bé không dùng được các thao tác của người con');
await denied(getDocs(collection(kid.db, 'families', cu.uid, 'history'))); ok('bé không đọc được lịch sử');
await denied(getDocs(collection(kid.db, 'families', cu.uid, 'devices'))); ok('bé không đọc được danh sách máy');
await denied(getDoc(doc(kid.db, 'families', cu.uid, 'devices', ku.uid))); ok('bé không đọc được hồ sơ máy của mình');
await denied(updateDoc(doc(kid.db, 'families', cu.uid), { childName: 'x' })); ok('bé không sửa được cấu hình');
await denied(setDoc(doc(kid.db, 'families', cu.uid, 'tokens', 'tokK'), { token: 'tokK', createdAt: Date.now() })); ok('bé không ghi được push token');
await denied(getDoc(doc(famB.db, 'families', cu.uid, 'devices', ku.uid))); ok('B không đọc được máy của bé nhà A');
await rejectsWith(famB.api('setDeviceProfile', { deviceId: ku.uid, profile: { mode: 'senior' } }), /not-found|permission/i);
assert.equal((await getDoc(doc(child.db, 'families', cu.uid, 'devices', ku.uid))).get('profile.mode'), 'kid'); ok('B không gỡ được chế độ Trẻ em của máy bé nhà A');
// Giờ xem của bé tính trên máy chủ
await rejectsWith(mom.api('kidTick', { sec: 10 }), /permission-denied/); ok('máy người lớn tuổi không báo giờ xem được');
await rejectsWith(child.api('kidTick', { sec: 10 }), /permission-denied/); ok('tài khoản người con không báo giờ xem được');
const t1 = await kid.api('kidTick', { sec: 9999 });
assert.ok(t1.usedSec > 0 && t1.usedSec <= 40); assert.match(t1.day, /^\d{4}-\d{2}-\d{2}$/); ok(`báo 9999 giây chỉ được cộng ${t1.usedSec} giây (lần đầu tối đa 40)`);
const tf = await kid.api('homeFeed');
assert.equal(tf.kidUsedSec, t1.usedSec); assert.equal(tf.kidDay, t1.day); ok('trang chủ của bé trả đúng giờ đã xem và ngày');
// Không kiểm tra được "hết giờ" qua emulator: giới hạn thấp nhất là 30 phút và máy chủ chỉ cộng ≤ ~2 phút mỗi lần (tối đa 12 lần/phút),
// còn client không ghi được kidWatch. Phần hết giờ (timeUp, không ghi lịch sử) do bài test đơn vị / chạy tay phụ trách.
await child.api('unlinkDevice', { deviceId: ku.uid });
await rejectsWith(kid.api('homeFeed'), /permission-denied/); ok('ngắt máy của bé thì mất quyền');

await child.api('unlinkDevice', { deviceId: mu.uid });
await assert.rejects(mom.api('homeFeed')); ok('ngắt kết nối thì máy mẹ mất quyền');

// Bảo mật: chống gửi dồn dập, dò mã, dữ liệu bậy
const exhausted = (e) => /resource-exhausted/i.test(String(e.code || e.message));
const flood = await Promise.allSettled(Array.from({ length: 100 }, () => stranger.api('homeFeed')));
assert.ok(flood.some((r) => r.status === 'rejected' && exhausted(r.reason))); ok('gửi dồn dập 100 yêu cầu cùng lúc bị chặn bớt');
// (Trình giả lập đã nới giới hạn theo IP trong RAM nên không cần đợi hết cửa sổ 10 giây)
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
