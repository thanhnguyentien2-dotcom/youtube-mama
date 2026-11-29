const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/** "3 giờ trước", "2 ngày trước"... */
export function relTime(t: string | number): string {
  const d = Date.now() - (typeof t === 'string' ? Date.parse(t) : t);
  if (d < MIN) return 'vừa xong';
  if (d < HOUR) return `${Math.floor(d / MIN)} phút trước`;
  if (d < DAY) return `${Math.floor(d / HOUR)} giờ trước`;
  if (d < 7 * DAY) return Math.floor(d / DAY) === 1 ? 'hôm qua' : `${Math.floor(d / DAY)} ngày trước`;
  if (d < 30 * DAY) return `${Math.floor(d / (7 * DAY))} tuần trước`;
  if (d < 365 * DAY) return `${Math.floor(d / (30 * DAY))} tháng trước`;
  return `${Math.floor(d / (365 * DAY))} năm trước`;
}

export function clock(t: number): string {
  return new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
}

export function channelAge(iso?: string): string {
  if (!iso) return '';
  const days = (Date.now() - Date.parse(iso)) / DAY;
  if (days < 30) return 'lập chưa tới 1 tháng';
  if (days < 365) return `lập ${Math.round(days / 30)} tháng`;
  return `lập ${Math.floor(days / 365)} năm`;
}
