// Gửi thông báo đẩy (FCM Web Push) tới các máy của con.
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import * as logger from 'firebase-functions/logger';

export async function notifyChild(familyId: string, msg: { title: string; body: string; link: string }) {
  const db = getFirestore();
  const snap = await db.collection('families').doc(familyId).collection('tokens').get();
  const tokens = snap.docs.map((d) => d.get('token') as string).filter(Boolean);
  if (!tokens.length) return;
  try {
    const res = await getMessaging().sendEachForMulticast({
      tokens,
      // Chỉ gửi data: service worker của app tự hiển thị thông báo (chạy được cả trên iPhone).
      data: { title: msg.title, body: msg.body.slice(0, 200), link: msg.link },
      webpush: { headers: { Urgency: 'high', TTL: '86400' } },
    });
    const dead = res.responses
      .map((r, i) => (!r.success && /registration-token-not-registered|invalid-argument|invalid-registration-token/.test(r.error?.code ?? '') ? snap.docs[i].ref : null))
      .filter(Boolean);
    await Promise.all(dead.map((ref) => ref!.delete()));
  } catch (e) {
    logger.warn('push failed', { error: String(e) });
  }
}
