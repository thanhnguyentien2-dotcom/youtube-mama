import { MAX_CATEGORIES_PER_CHANNEL } from '../../shared/types.ts';
import { toast } from '../lib/toast.ts';

/** Chọn nhiều chủ đề cho một kênh: bấm để bật / tắt. */
export function TopicPicker({ all, value, onChange, label }: {
  all: string[]; value: string[]; onChange: (v: string[]) => void; label: string;
}) {
  // Giữ cả chủ đề cũ đã bị xoá khỏi danh sách chung, để con thấy và bỏ được
  const options = [...new Set([...all, ...value])];
  const toggle = (c: string) => {
    if (value.includes(c)) return onChange(value.filter((x) => x !== c));
    if (value.length >= MAX_CATEGORIES_PER_CHANNEL) return toast(`Mỗi kênh tối đa ${MAX_CATEGORIES_PER_CHANNEL} chủ đề.`);
    onChange(options.filter((x) => x === c || value.includes(x)));
  };
  return (
    <div class="topics" role="group" aria-label={label}>
      {options.map((c) => (
        <button key={c} type="button" class={'topic' + (all.includes(c) ? '' : ' stale')} aria-pressed={value.includes(c)} onClick={() => toggle(c)}>
          {value.includes(c) && <span aria-hidden="true">✓ </span>}{c}
        </button>
      ))}
      {!options.length && <span class="muted">Chưa có chủ đề. Thêm trong Cài đặt.</span>}
    </div>
  );
}
