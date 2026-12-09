/**
 * 純文字的格式化：時間、日期、距離、評分、人數。不碰 DOM，node --test 直接測。
 *
 * ★ 日期一律用「本地的年月日字面值」處理（YYYY-MM-DD 字串），不經過時區換算：
 *   密室在台灣、使用者也在台灣，new Date('2026-12-20') 那種會被當成 UTC 午夜的
 *   寫法反而會在某些時區跳到前一天。
 */

export const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export const pad2 = (n) => String(n).padStart(2, '0');

export function minutesText(min) {
  if (typeof min !== 'number' || Number.isNaN(min)) return '';
  const total = Math.max(0, Math.round(min));
  if (total < 60) return `${total} 分`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${hours} 小時 ${rest} 分` : `${hours} 小時`;
}

export function distanceText(meters) {
  if (typeof meters !== 'number' || Number.isNaN(meters)) return '';
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} 公尺`;
  return `${(meters / 1000).toFixed(1)} 公里`;
}

export function countText(n) {
  return Number(n || 0).toLocaleString('zh-TW');
}

export function ratingText(rating, count) {
  if (typeof rating !== 'number') return '還沒有評分';
  return `★ ${rating.toFixed(1)}（${countText(count)} 則）`;
}

export function playersText(min, max) {
  if (min && max) return min === max ? `${min} 人` : `${min}–${max} 人`;
  if (min) return `${min} 人以上`;
  if (max) return `最多 ${max} 人`;
  return '人數未標示';
}

export function roomDurationText(min) {
  return typeof min === 'number' && min > 0 ? `${min} 分鐘` : '時數未標示';
}

export function priceText(price) {
  return typeof price === 'number' ? `${countText(price)} 元起` : '價格未標示';
}

export function isoDate(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function todayIso(now = new Date()) {
  return isoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** 'YYYY-MM-DD' → { year, month, day, weekday }；格式錯或沒有這一天（2/30）回 null。 */
export function parseIsoDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return { year, month, day, weekday: date.getDay() };
}

/** 年月日三個欄位（字串或數字）→ 'YYYY-MM-DD'；不是一個存在的日子就回空字串。 */
export function dateFromParts(year, month, day) {
  if ([year, month, day].some((v) => v === '' || v === null || v === undefined)) return '';
  const iso = isoDate(Number(year), Number(month), Number(day));
  return Number(year) >= 1000 && parseIsoDate(iso) ? iso : '';
}

export function dateText(iso) {
  const p = parseIsoDate(iso);
  return p ? `${p.year}/${p.month}/${p.day}（${WEEKDAYS[p.weekday]}）` : '';
}

export function daysBetween(fromIso, toIso) {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  if (!a || !b) return null;
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86400000);
}

export function isHhmm(text) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text || '');
}

/** 時、分兩個欄位 → 'HH:MM'；空的或不合理就回空字串。 */
export function timeFromParts(hh, mm) {
  if ([hh, mm].some((v) => v === '' || v === null || v === undefined)) return '';
  const h = Number(hh);
  const m = Number(mm);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return '';
  return `${pad2(h)}:${pad2(m)}`;
}

export function toMinutes(hhmm) {
  if (!isHhmm(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** 'HH:MM' 加幾分鐘。過了午夜的寫成「隔天 00:30」。 */
export function addMinutes(hhmm, minutes) {
  const start = toMinutes(hhmm);
  if (start === null || typeof minutes !== 'number') return '';
  const total = start + minutes;
  const text = `${pad2(Math.floor((total % 1440) / 60))}:${pad2(total % 60)}`;
  return total >= 1440 ? `隔天 ${text}` : text;
}

/** 後端的 ISO 時間（含時區）→「12/8 10:00」，用台灣時間顯示。 */
export function stampText(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const tw = new Date(date.getTime() + 8 * 3600 * 1000);
  return `${tw.getUTCMonth() + 1}/${tw.getUTCDate()} ${pad2(tw.getUTCHours())}:${pad2(tw.getUTCMinutes())}`;
}
