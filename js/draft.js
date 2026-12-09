/**
 * 行程草稿：「排行程」畫面正在編的那一份。存在瀏覽器（localStorage），換畫面、
 * 重新整理都還在；按「儲存」才存到後端。
 *
 * ★ 草稿只存使用者自己打的字、密室編號與 Google 的 place_id（跟後端 trips 表同一個
 *   原則）：Google 回來的地名、地址只能當下顯示，不能存。
 * ★ 上半部是純函式（node --test 直接測），下半部才碰 localStorage。
 */

import { isHhmm, parseIsoDate } from './format.js';

export const DEFAULT_ARRIVE_EARLY = 15;
export const DEFAULT_MAX_BOOKINGS = 8;
export const TRANSIT_MODES = ['mrt', 'bus', 'tra', 'hsr'];

let counter = 0;

export function newKey() {
  counter += 1;
  return `b${Date.now().toString(36)}${counter}`;
}

export function emptyDraft() {
  return {
    tripId: null,
    title: '',
    county: '',
    date: '',
    party: null,
    arriveEarlyMin: DEFAULT_ARRIVE_EARLY,
    origin: { label: '', address: '', placeId: null, departAt: '' },
    end: { label: '', address: '', placeId: null },
    bookings: [],
    modes: null, // null＝全部
    dirty: false,
  };
}

/**
 * 一場密室。key 只給畫面用（哪一列是哪一場），不送後端。
 * roomLabel、roomName、roomPlaceId、roomDuration 是從密室清單抄來的（我們自己的資料），
 * 用來顯示名稱、查公休日；roomDuration 是 undefined 代表還不知道那間有沒有時數。
 */
export function emptyBooking(fields = {}) {
  return {
    key: newKey(),
    roomId: null,
    roomLabel: '',
    roomName: '',
    roomPlaceId: null,
    roomDuration: undefined,
    label: '',
    address: '',
    placeId: null,
    start: '',
    durationMin: null,
    ...fields,
  };
}

export function roomFields(room) {
  return {
    roomId: room.id,
    roomLabel: `${room.studioName}・${room.name}`,
    roomName: room.name,
    roomPlaceId: room.placeId || null,
    roomDuration: room.durationMin ?? null,
  };
}

export function bookingFromRoom(room) {
  return emptyBooking({ ...roomFields(room), durationMin: room.durationMin ?? null });
}

export const hasEndpoint = (point) => Boolean(point && (point.address.trim() || point.placeId));

/** 草稿 → POST /api/plan、/api/trips 的 body（格式見後端 plan_utils/trip_input.py）。 */
export function draftToTrip(draft, allModes) {
  const trip = {
    title: draft.title.trim(),
    date: draft.date,
    county: draft.county,
    party: draft.party ?? null,
    arriveEarlyMin: draft.arriveEarlyMin ?? DEFAULT_ARRIVE_EARLY,
    origin: hasEndpoint(draft.origin) ? {
      label: draft.origin.label.trim(),
      address: draft.origin.address.trim(),
      placeId: draft.origin.placeId || null,
      departAt: draft.origin.departAt,
    } : null,
    end: hasEndpoint(draft.end) ? {
      label: draft.end.label.trim(),
      address: draft.end.address.trim(),
      placeId: draft.end.placeId || null,
    } : null,
    bookings: draft.bookings.map((b) => (b.roomId
      ? { roomId: b.roomId, start: b.start, durationMin: b.durationMin ?? null }
      : {
        label: b.label.trim(),
        address: b.address.trim(),
        placeId: b.placeId || null,
        start: b.start,
        durationMin: b.durationMin ?? null,
      })),
  };
  const modes = draft.modes ?? allModes;
  if (modes) trip.modes = [...modes];
  return trip;
}

/** 存好的行程（GET /api/trips）→ 草稿。roomsById 用來補密室的名稱與時數。 */
export function tripToDraft(trip, roomsById = new Map(), allModes = null) {
  const base = emptyDraft();
  const endpoint = (point, empty) => (point ? {
    ...empty,
    label: point.label || '',
    address: point.address || '',
    placeId: point.placeId || null,
    ...(point.departAt !== undefined ? { departAt: point.departAt || '' } : {}),
  } : empty);
  const modes = trip.modes && !(allModes && allModes.every((key) => trip.modes.includes(key))) ? [...trip.modes] : null;
  return {
    ...base,
    tripId: trip.id,
    title: trip.title || '',
    county: trip.county,
    date: trip.date,
    party: trip.party ?? null,
    arriveEarlyMin: trip.arriveEarlyMin ?? DEFAULT_ARRIVE_EARLY,
    origin: endpoint(trip.origin, base.origin),
    end: endpoint(trip.end, base.end),
    bookings: (trip.bookings || []).map((b) => {
      const room = b.roomId ? roomsById.get(b.roomId) : null;
      return emptyBooking({
        ...(room ? roomFields(room) : { roomId: b.roomId ?? null, roomLabel: b.roomId ? `密室 #${b.roomId}` : '' }),
        label: b.label || '',
        address: b.address || '',
        placeId: b.placeId || null,
        start: b.start || '',
        durationMin: b.durationMin ?? room?.durationMin ?? null,
      });
    }),
    modes,
    dirty: false,
  };
}

/** 送出前先在前端檢查一次，問題一次列出來。最後的把關仍然是後端。 */
export function validateDraft(draft, { maxBookings = DEFAULT_MAX_BOOKINGS } = {}) {
  const problems = [];
  if (!draft.county) problems.push('請選擇縣市。');
  if (!parseIsoDate(draft.date)) problems.push('請選日期（年、月、日三格都要填，而且是存在的日子）。');
  if (hasEndpoint(draft.origin) && !isHhmm(draft.origin.departAt)) problems.push('填了出發地，也要填出發時間。');
  if (!draft.bookings.length) problems.push('至少要排一場密室。');
  if (draft.bookings.length > maxBookings) problems.push(`一天最多排 ${maxBookings} 場。`);
  draft.bookings.forEach((b, i) => {
    const tag = `第 ${i + 1} 場`;
    if (!b.roomId && !b.address.trim() && !b.placeId) problems.push(`${tag}：請從清單選密室，或輸入地址。`);
    if (!isHhmm(b.start)) problems.push(`${tag}：請填開始時間。`);
    const known = b.durationMin || (b.roomId && b.roomDuration !== null);
    if (!known) problems.push(`${tag}：請填要玩多久（分鐘）。`);
    if (b.durationMin && (b.durationMin < 20 || b.durationMin > 300)) problems.push(`${tag}：時數要介於 20 到 300 分鐘。`);
  });
  if (draft.modes && !draft.modes.length) problems.push('至少要選一種交通方式。');
  return problems;
}

/** 一次規劃大約要用幾次 Google 查詢（後端 itinerary.py 的算法，美食與住宿取一般情況）。 */
export function estimateCalls(draft, allModes) {
  const modes = new Set(draft.modes ?? allModes ?? []);
  const stops = draft.bookings.length + (hasEndpoint(draft.origin) ? 1 : 0) + (hasEndpoint(draft.end) ? 1 : 0);
  const legs = Math.max(0, stops - 1);
  let perLeg = 1 + 2; // 開車（沿路美食要用它的路線）＋沿路美食「美食」「小吃」
  if (modes.has('scooter') || modes.has('shared-scooter')) perLeg += 1;
  if (modes.has('walk')) perLeg += 1;
  if (TRANSIT_MODES.some((key) => modes.has(key))) {
    perLeg += 1 + (modes.has('mrt') ? 1 : 0) + (modes.has('bus') ? 1 : 0) + (modes.has('tra') || modes.has('hsr') ? 1 : 0);
  }
  return legs * perLeg + (draft.bookings.length ? 1 : 0);
}

export function addBooking(draft, room, { maxBookings = DEFAULT_MAX_BOOKINGS } = {}) {
  if (draft.bookings.length >= maxBookings) return { draft, error: `一天最多排 ${maxBookings} 場。` };
  return {
    draft: { ...draft, county: draft.county || room.county, bookings: [...draft.bookings, bookingFromRoom(room)] },
    error: '',
    otherCounty: Boolean(draft.county) && draft.county !== room.county,
  };
}

/** localStorage 讀回來的東西可能是舊版的格式：缺的欄位補上預設值。 */
export function normalizeDraft(raw) {
  const base = emptyDraft();
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    origin: { ...base.origin, ...(raw.origin || {}) },
    end: { ...base.end, ...(raw.end || {}) },
    bookings: Array.isArray(raw.bookings) ? raw.bookings.map((b) => emptyBooking({ ...b, key: newKey() })) : [],
  };
}

// ---------------------------------------------------------------- 存在瀏覽器裡的那一份

export const STORAGE_KEY = 'escape-day.draft';
let current = null;

/** 別的分頁改了草稿（storage 事件）：下次 getDraft() 重新從 localStorage 讀。 */
export function reloadDraft() {
  current = null;
}

export function getDraft() {
  if (!current) {
    try {
      current = normalizeDraft(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'));
    } catch {
      current = emptyDraft();
    }
  }
  return current;
}

export function setDraft(next, { dirty = true } = {}) {
  current = { ...next, dirty };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // 存不了（無痕模式、空間滿了）：這一頁照樣能用，只是重新整理後草稿會不見。
  }
  globalThis.dispatchEvent?.(new Event('draftchange')); // 導覽列的場次數（main.js）
  return current;
}

export function updateDraft(patch) {
  return setDraft({ ...getDraft(), ...patch });
}

export function updateBooking(key, patch) {
  const draft = getDraft();
  return setDraft({ ...draft, bookings: draft.bookings.map((b) => (b.key === key ? { ...b, ...patch } : b)) });
}

export function addRoomToDraft(room, options) {
  const result = addBooking(getDraft(), room, options);
  if (!result.error) setDraft(result.draft);
  return result;
}
