import { signal } from './signal.ts';
export const toastMsg = signal('');
let t: ReturnType<typeof setTimeout> | undefined;
export function toast(m: string) {
  toastMsg.set(m);
  clearTimeout(t);
  t = setTimeout(() => toastMsg.set(''), 4000);
}
