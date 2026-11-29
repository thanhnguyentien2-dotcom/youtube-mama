import { useEffect, useState } from 'preact/hooks';
// Một "signal" tối giản để chia sẻ trạng thái nhỏ giữa các màn hình.
export function signal<T>(initial: T) {
  let v = initial;
  const subs = new Set<(v: T) => void>();
  return {
    get: () => v,
    set: (n: T) => { v = n; subs.forEach((f) => f(n)); },
    use(): T {
      const [, setX] = useState(0);
      useEffect(() => { const f = () => setX((x) => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
      return v;
    },
  };
}
