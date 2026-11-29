// Ảnh thay thế cho video mẫu (chưa có ảnh thật từ YouTube).
export function placeholderThumb(seed: string): string {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h} 55% 45%)"/><stop offset="1" stop-color="hsl(${(h + 40) % 360} 60% 24%)"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/><circle cx="160" cy="90" r="30" fill="rgba(255,255,255,.92)"/><path d="M150 74 L176 90 L150 106Z" fill="hsl(${h} 55% 32%)"/></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
export const thumbOf = (v: { id: string; thumb?: string; channelTitle?: string }) => v.thumb || placeholderThumb(v.channelTitle || v.id);
