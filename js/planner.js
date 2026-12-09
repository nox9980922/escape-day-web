/**
 * 排行程：縣市、日期、出發地、各場密室與預約時間、終點、交通方式 → 規劃。
 *
 * ★ 骨架只建一次，之後只同步值（朋友 repo 的規則）：重建輸入欄位會吃掉游標和輸入法
 *   正在組的字。各場密室一列一個元件，用 key 對應：新增、刪除只動那一列。
 * ★ 每改一格就存進草稿（draft.js，存在這個瀏覽器）；按「儲存」才存到伺服器。
 * ★ 日期以年、月、日三格為準，日曆只是幫你填（calendar.js）；時間以 hh、mm 兩格為準，
 *   下拉只是捷徑（time-field.js）。
 * ★ Google 找地點只記 place_id；欄位裡永遠是你自己打的字（place-picker.js）。
 */

import { api, placeDetails } from './api.js';
import { createCalendar } from './calendar.js';
import {
  DEFAULT_ARRIVE_EARLY, draftToTrip, emptyBooking, emptyDraft, estimateCalls, getDraft,
  roomFields, setDraft, updateBooking, updateDraft, validateDraft,
} from './draft.js';
import { addMinutes, countText, dateFromParts, dateText, daysBetween, parseIsoDate, roomDurationText, todayIso } from './format.js';
import { renderItinerary } from './itinerary.js';
import { pickPlace } from './place-picker.js';
import { loadCounties, loadRooms } from './store.js';
import { createTimeField } from './time-field.js';
import { clear, confirmDialog, el, field, notice, spinner, toast } from './ui.js';

// 這次瀏覽最後一次規劃的結果：換到別的畫面再回來還看得到。只放記憶體（裡面有 Google 的資料）。
let lastResult = null;

// 規劃（5–20 秒）與儲存「進行中」記在這裡，不記在按鈕上：途中切到別頁再回來，這一頁是
// 整個重建的，狀態只在按鈕上的話，新的按鈕會是可以按的。再按一次規劃就再花一次 Google
// 額度，再按一次儲存可能存出兩筆一樣的行程。做完時也要畫在「現在」這一頁（activeView），
// 不是按下去時那一頁（可能已經不在畫面上了）。
let planning = false;
let planSeq = 0;        // 按了「清空」或登出：還在路上的那次規劃，結果就不要了
let planError = null;   // 規劃失敗時人在別頁：回來要看得到原因
let saving = false;
let activeView = null;  // 最近建立的排行程頁：{ node, sync, showPlan }

export function clearLastResult() {
  lastResult = null;
  planError = null;
  planning = false;
  planSeq += 1;
}

/** 輸入框正在用（有焦點）時不去改它的值，免得吃掉正在打的字。 */
function setValue(input, value) {
  const text = value === null || value === undefined ? '' : String(value);
  if (document.activeElement !== input && input.value !== text) input.value = text;
}

const toInt = (text) => (String(text).trim() === '' ? null : Number(text));

/** 一場密室在下拉選單裡要選哪一個：密室編號、'manual'（自己輸入）、''（還沒選）。 */
export function bookingChoice(booking) {
  if (booking.roomId) return String(booking.roomId);
  if (booking.manual || booking.label || booking.address || booking.placeId) return 'manual';
  return '';
}

// ---------------------------------------------------------------- 出發地、終點

function createEndpoint({ which, withTime, onChange, county }) {
  const isOrigin = which === 'origin';
  let reference = null; // Google 回來的名稱、地址：只顯示，不存

  const label = el('input', {
    type: 'text', maxlength: 80,
    placeholder: isOrigin ? '名稱（選填），例如：家' : '名稱（選填），例如：今晚住的地方',
    'aria-label': isOrigin ? '出發地名稱' : '終點名稱',
    onInput: () => onChange({ label: label.value }),
  });
  const address = el('input', {
    type: 'text', maxlength: 200,
    placeholder: isOrigin ? '地址或地名，例如：台北車站' : '地址或地名（選填）',
    'aria-label': isOrigin ? '出發地地址' : '終點地址',
    onInput: () => {
      // 改了地址，之前連到的 Google 地點就不一定對了：取消連結。
      if (getDraft()[which].placeId) {
        reference = null;
        onChange({ address: address.value, placeId: null });
      } else {
        onChange({ address: address.value });
      }
    },
  });
  const linkInfo = el('span', { class: 'small muted' });
  const unlink = el('button', {
    type: 'button', class: 'btn btn--small btn--ghost', hidden: true,
    onClick: () => {
      reference = null;
      onChange({ placeId: null });
    },
  }, '取消連結');
  const find = el('button', {
    type: 'button', class: 'btn btn--small',
    onClick: async () => {
      const point = getDraft()[which];
      const picked = await pickPlace({ query: point.address || point.label, county: county(), title: isOrigin ? '用 Google 找出發地' : '用 Google 找終點' });
      if (!picked) return;
      reference = picked;
      // 地址欄位空的話，填你在搜尋框打的字（你自己的字，不是 Google 的）。
      onChange({ placeId: picked.placeId, ...(point.address.trim() ? {} : { address: picked.query }) });
    },
  }, '用 Google 找');

  const time = withTime ? createTimeField({ label: '出發時間', onChange: (hhmm) => onChange({ departAt: hhmm }) }) : null;

  const node = el('div', { class: 'endpoint' }, [
    el('div', { class: 'endpoint__row' }, [address, find]),
    el('div', { class: 'endpoint__row' }, [label]),
    el('div', { class: 'endpoint__row' }, [linkInfo, unlink]),
    time ? field('出發時間', time.node) : null,
  ]);

  function sync(point) {
    setValue(label, point.label);
    setValue(address, point.address);
    if (point.placeId) {
      linkInfo.textContent = reference ? `已連到 Google：${reference.name}（${reference.address}）` : '已連到 Google 地點';
    } else {
      linkInfo.textContent = '沒連 Google 地點也可以：會用你打的地址找。';
    }
    unlink.hidden = !point.placeId;
    if (time && time.value() !== point.departAt) time.setValue(point.departAt);
  }

  return { node, sync };
}

// ---------------------------------------------------------------- 一場密室

function createBookingRow(key, { onChange, onRemove, county }) {
  let reference = null;
  let rooms = [];
  let loaded = false; // 縣市的密室清單載入了沒（還沒載入時，不說「不在清單裡」）

  const roomSelect = el('select', {
    class: 'booking__room',
    'aria-label': '密室',
    onChange: () => {
      const value = roomSelect.value;
      if (value === 'manual') {
        onChange({ roomId: null, roomLabel: '', roomName: '', roomPlaceId: null, roomDuration: undefined, manual: true });
      } else if (value === '') {
        onChange({ roomId: null, roomLabel: '', roomName: '', roomPlaceId: null, roomDuration: undefined, manual: false });
      } else {
        const room = rooms.find((r) => String(r.id) === value);
        if (!room) return;
        const current = getDraft().bookings.find((b) => b.key === key);
        onChange({ ...roomFields(room), manual: false, durationMin: room.durationMin ?? current?.durationMin ?? null });
      }
    },
  });

  const label = el('input', {
    type: 'text', maxlength: 80, placeholder: '名稱，例如：朋友推薦的那間', 'aria-label': '密室名稱',
    onInput: () => onChange({ label: label.value }),
  });
  const address = el('input', {
    type: 'text', maxlength: 200, placeholder: '地址', 'aria-label': '密室地址',
    onInput: () => {
      const booking = getDraft().bookings.find((b) => b.key === key);
      if (booking?.placeId) {
        reference = null;
        onChange({ address: address.value, placeId: null });
      } else {
        onChange({ address: address.value });
      }
    },
  });
  const linkInfo = el('span', { class: 'small muted' });
  const find = el('button', {
    type: 'button', class: 'btn btn--small',
    onClick: async () => {
      const booking = getDraft().bookings.find((b) => b.key === key);
      const picked = await pickPlace({ query: booking?.address || booking?.label || '', county: county(), title: '用 Google 找這間密室' });
      if (!picked) return;
      reference = picked;
      onChange({ placeId: picked.placeId, ...(booking?.address.trim() ? {} : { address: picked.query }) });
    },
  }, '用 Google 找');
  const manualBox = el('div', { class: 'booking__manual' }, [
    el('div', { class: 'endpoint__row' }, [address, find]),
    el('div', { class: 'endpoint__row' }, [label]),
    linkInfo,
  ]);

  const time = createTimeField({ label: '開始時間', onChange: (hhmm) => onChange({ start: hhmm }) });
  const duration = el('input', {
    type: 'number', min: 20, max: 300, step: 5, inputmode: 'numeric', class: 'num num--3', 'aria-label': '要玩多久（分鐘）',
    onInput: () => onChange({ durationMin: toInt(duration.value) }),
  });
  const span = el('span', { class: 'booking__span small' });
  const number = el('span', { class: 'booking__no' });

  const node = el('li', { class: 'booking card' }, [
    el('div', { class: 'booking__head' }, [
      number,
      roomSelect,
      el('button', { type: 'button', class: 'btn btn--small btn--ghost btn--danger', onClick: () => onRemove(key) }, '移除'),
    ]),
    manualBox,
    el('div', { class: 'booking__times' }, [
      field('預約時間', time.node),
      field('要玩多久', el('span', { class: 'inline' }, [duration, el('span', {}, '分鐘')])),
      span,
    ]),
  ]);

  function fillRooms(booking) {
    const sorted = [...rooms].sort((a, b) => a.studioName.localeCompare(b.studioName, 'zh-Hant') || a.name.localeCompare(b.name, 'zh-Hant'));
    const groups = new Map();
    for (const room of sorted) {
      if (!groups.has(room.studioName)) groups.set(room.studioName, []);
      groups.get(room.studioName).push(room);
    }
    let first = '— 從清單選一間 —';
    if (!loaded) first = '— 密室清單載入中 —';
    else if (!rooms.length) first = '— 這個縣市還沒有密室資料 —';
    const options = [el('option', { value: '' }, first)];
    if (booking.roomId && !rooms.some((r) => r.id === booking.roomId)) {
      const text = booking.roomLabel || `密室 #${booking.roomId}`;
      options.push(el('option', { value: String(booking.roomId) }, loaded ? `${text}（不在這個縣市的清單裡）` : text));
    }
    for (const [studio, list] of groups) {
      options.push(el('optgroup', { label: studio }, list.map((room) => el('option', { value: String(room.id) },
        `${room.name}（${room.difficultyLabel}・${roomDurationText(room.durationMin)}）`))));
    }
    options.push(el('option', { value: 'manual' }, '清單裡沒有：自己輸入'));
    roomSelect.replaceChildren(...options);
    roomSelect.value = bookingChoice(booking);
  }

  return {
    node,
    setRooms(list, booking, { done = true } = {}) {
      rooms = list;
      loaded = done;
      fillRooms(booking);
    },
    sync(booking, index) {
      number.textContent = `第 ${index + 1} 場`;
      const choice = bookingChoice(booking);
      if (roomSelect.value !== choice) {
        if ([...roomSelect.options].some((o) => o.value === choice)) roomSelect.value = choice;
        else fillRooms(booking);
      }
      manualBox.hidden = choice !== 'manual';
      setValue(label, booking.label);
      setValue(address, booking.address);
      linkInfo.textContent = booking.placeId
        ? (reference ? `已連到 Google：${reference.name}（${reference.address}）` : '已連到 Google 地點')
        : '';
      if (time.value() !== booking.start) time.setValue(booking.start);
      setValue(duration, booking.durationMin);
      duration.placeholder = typeof booking.roomDuration === 'number' ? String(booking.roomDuration) : '分鐘';
      const minutes = booking.durationMin || (typeof booking.roomDuration === 'number' ? booking.roomDuration : null);
      span.textContent = booking.start && minutes ? `${booking.start}–${addMinutes(booking.start, minutes)}` : '';
    },
  };
}

// ---------------------------------------------------------------- 畫面

export function createPlannerView({ meta }) {
  const allModes = meta.transport.modes.map((m) => m.key);
  const maxBookings = meta.limits.maxBookings;
  let counties = [];
  let countyRooms = [];
  let roomsReady = false;

  // ---- 基本資料
  const title = el('input', {
    type: 'text', maxlength: 60, placeholder: '例如：台南一日三刷', 'aria-label': '行程名稱',
    onInput: () => change({ title: title.value }),
  });
  const countySelect = el('select', {
    'aria-label': '縣市',
    onChange: () => {
      change({ county: countySelect.value });
      loadCountyRooms();
    },
  }, [el('option', { value: '' }, '載入中…')]);

  const dateNumber = (max, aria, cls) => el('input', {
    type: 'number', min: 1, max, step: 1, inputmode: 'numeric', class: `num ${cls}`, 'aria-label': aria,
    onInput: () => {
      const iso = dateFromParts(year.value, month.value, day.value);
      change({ date: iso });
      calendar.setValue(iso);
    },
  });
  const year = dateNumber(2100, '年', 'num--4');
  const month = dateNumber(12, '月', 'num--2');
  const day = dateNumber(31, '日', 'num--2');
  const dateHint = el('span', { class: 'small muted' });
  const calendar = createCalendar({
    onPick: (iso) => {
      const p = parseIsoDate(iso);
      year.value = String(p.year);
      month.value = String(p.month);
      day.value = String(p.day);
      change({ date: iso });
    },
    loadClosed,
  });

  const party = el('input', {
    type: 'number', min: 1, max: 30, inputmode: 'numeric', class: 'num num--2', 'aria-label': '人數',
    onInput: () => change({ party: toInt(party.value) }),
  });
  const arriveEarly = el('input', {
    type: 'number', min: 0, max: 60, step: 5, inputmode: 'numeric', class: 'num num--2', 'aria-label': '提早幾分鐘到',
    onInput: () => change({ arriveEarlyMin: toInt(arriveEarly.value) ?? DEFAULT_ARRIVE_EARLY }),
  });

  // ---- 出發地、終點
  const origin = createEndpoint({
    which: 'origin', withTime: true, county: () => getDraft().county,
    onChange: (patch) => change({ origin: { ...getDraft().origin, ...patch } }),
  });
  const end = createEndpoint({
    which: 'end', withTime: false, county: () => getDraft().county,
    onChange: (patch) => change({ end: { ...getDraft().end, ...patch } }),
  });

  // ---- 各場密室
  const rows = new Map(); // key → row
  const bookingList = el('ol', { class: 'booking-list' });
  const addButton = el('button', {
    type: 'button', class: 'btn btn--small',
    onClick: () => {
      const draft = getDraft();
      if (draft.bookings.length >= maxBookings) {
        toast(`一天最多排 ${maxBookings} 場。`, 'error');
        return;
      }
      setDraft({ ...draft, bookings: [...draft.bookings, emptyBooking()] });
      sync();
    },
  }, '＋ 加一場');

  // ---- 交通方式
  const modeInputs = new Map();
  const modeGroups = meta.transport.groups.map((group) => el('fieldset', { class: 'mode-pick' }, [
    el('legend', {}, group.label),
    ...meta.transport.modes.filter((m) => m.group === group.key).map((mode) => {
      const input = el('input', {
        type: 'checkbox', value: mode.key,
        onChange: () => {
          const chosen = allModes.filter((k) => modeInputs.get(k).checked);
          change({ modes: chosen.length === allModes.length ? null : chosen });
        },
      });
      modeInputs.set(mode.key, input);
      return el('label', { class: 'chip' }, [input, mode.label]);
    }),
  ]));
  const scooterNote = el('p', { class: 'small muted' });

  // ---- 動作
  const estimate = el('p', { class: 'small muted' });
  const status = el('p', { class: 'small', 'aria-live': 'polite' });
  const planButton = el('button', { type: 'button', class: 'btn btn--primary', onClick: () => plan() }, '規劃路線');
  const saveButton = el('button', { type: 'button', class: 'btn', onClick: () => save() }, '儲存');
  const saveAsButton = el('button', { type: 'button', class: 'btn btn--ghost', onClick: () => save({ asNew: true }) }, '另存新行程');
  const clearButton = el('button', { type: 'button', class: 'btn btn--ghost btn--danger', onClick: () => reset() }, '清空');
  const result = el('div', { class: 'plan-result', 'aria-live': 'polite' });

  const node = el('section', { class: 'view view--plan' }, [
    el('h1', {}, '排行程'),
    el('p', { class: 'muted' }, '填你預約好的場次。每一段路會比較七種交通方式（機車、共享機車、高鐵、捷運、火車、公車、開車，近的再加步行），標出最快的與來不來得及，再推薦沿路美食與住宿。'),
    el('section', { class: 'block card' }, [
      el('h2', {}, '基本資料'),
      el('div', { class: 'form-grid' }, [
        field('行程名稱（選填）', title),
        field('縣市', countySelect),
        el('div', { class: 'field field--wide' }, [
          el('span', { class: 'field__label' }, '日期'),
          el('div', { class: 'inline' }, [year, el('span', {}, '年'), month, el('span', {}, '月'), day, el('span', {}, '日'), calendar.node]),
          dateHint,
        ]),
        field('人數（選填）', party),
        field('每場提早幾分鐘到', arriveEarly, '密室通常要提早 10–15 分鐘報到。'),
      ]),
    ]),
    el('section', { class: 'block card' }, [
      el('h2', {}, '出發地（選填）'),
      el('p', { class: 'small muted' }, '從外縣市出發（例如搭高鐵來）就填，第一段路也會一起規劃；不填就從第一場開始算。'),
      origin.node,
    ]),
    el('section', { class: 'block card' }, [
      el('div', { class: 'block__head' }, [el('h2', {}, '密室場次'), addButton]),
      el('p', { class: 'small muted' }, '在「找密室」按「加入行程」也會出現在這裡。不用照時間排，規劃時會自動排序。'),
      bookingList,
    ]),
    el('section', { class: 'block card' }, [
      el('h2', {}, '終點（選填）'),
      el('p', { class: 'small muted' }, '例如今晚住的地方或回程的車站。住宿推薦會另外列在結果最後。'),
      end.node,
    ]),
    el('section', { class: 'block card' }, [
      el('h2', {}, '要比較的交通方式'),
      el('div', { class: 'mode-picks' }, modeGroups),
      scooterNote,
    ]),
    el('div', { class: 'plan-actions' }, [planButton, saveButton, saveAsButton, clearButton]),
    estimate,
    status,
    result,
  ]);

  // ---- 草稿 → 畫面
  function change(patch) {
    updateDraft(patch);
    sync();
  }

  function syncBookings(draft) {
    const keys = new Set(draft.bookings.map((b) => b.key));
    for (const [key, row] of rows) {
      if (!keys.has(key)) {
        row.node.remove();
        rows.delete(key);
      }
    }
    if (draft.bookings.length) bookingList.querySelector('.booking-empty')?.remove();
    draft.bookings.forEach((booking, index) => {
      let row = rows.get(booking.key);
      if (!row) {
        row = createBookingRow(booking.key, {
          onChange: (patch) => {
            updateBooking(booking.key, patch);
            sync();
          },
          onRemove: (key) => {
            const current = getDraft();
            setDraft({ ...current, bookings: current.bookings.filter((b) => b.key !== key) });
            sync();
          },
          county: () => getDraft().county,
        });
        row.setRooms(countyRooms, booking, { done: roomsReady });
        rows.set(booking.key, row);
      }
      // 只在位置不對時才搬：搬動節點會讓裡面正在打字的欄位失去焦點。
      const at = bookingList.children[index];
      if (at !== row.node) bookingList.insertBefore(row.node, at || null);
      row.sync(booking, index);
    });
    if (!draft.bookings.length && !bookingList.querySelector('.booking-empty')) {
      bookingList.append(el('li', { class: 'booking-empty muted' }, '還沒有場次。按「＋ 加一場」，或到「找密室」挑。'));
    }
    addButton.disabled = draft.bookings.length >= maxBookings;
  }

  function sync() {
    const draft = getDraft();
    setValue(title, draft.title);
    if (countySelect.value !== draft.county && [...countySelect.options].some((o) => o.value === draft.county)) {
      countySelect.value = draft.county;
    }
    const p = parseIsoDate(draft.date);
    if (p) {
      setValue(year, p.year);
      setValue(month, p.month);
      setValue(day, p.day);
      const days = daysBetween(todayIso(), draft.date);
      dateHint.textContent = `${dateText(draft.date)}${days > 0 ? `・還有 ${days} 天` : days === 0 ? '・就是今天' : '・已經過了'}`;
    } else {
      dateHint.textContent = '三格都填、或用日曆選。你排的密室公休的日子，日曆上不能選。';
    }
    setValue(party, draft.party);
    setValue(arriveEarly, draft.arriveEarlyMin);
    origin.sync(draft.origin);
    end.sync(draft.end);
    syncBookings(draft);
    for (const [key, input] of modeInputs) input.checked = draft.modes ? draft.modes.includes(key) : true;

    const operators = meta.sharedScooter.counties[draft.county] || [];
    scooterNote.textContent = !draft.county
      ? ''
      : operators.length
        ? `共享機車在這個縣市：${operators.map((o) => (o.area ? `${o.name}（${o.area}）` : o.name)).join('、')}。服務範圍以各家 App 為準（${meta.sharedScooter.checkedOn} 整理）。`
        : `這個縣市目前沒有查到共享機車服務（${meta.sharedScooter.checkedOn} 整理），勾了也會顯示「這段沒有」。`;

    const calls = estimateCalls(draft, allModes);
    estimate.textContent = draft.bookings.length
      ? `規劃一次大約用 ${countText(calls)} 次 Google 查詢（每人每天上限 ${countText(meta.limits.dailyGoogleCalls)} 次）。`
      : '';

    if (draft.tripId) {
      status.textContent = draft.dirty ? `行程 #${draft.tripId}：有改動還沒儲存。` : `已儲存（行程 #${draft.tripId}）。`;
    } else {
      status.textContent = draft.bookings.length || draft.title ? '還沒儲存：草稿只存在這個瀏覽器裡。' : '';
    }
    saveAsButton.hidden = !draft.tripId;
    planButton.disabled = planning;
    saveButton.disabled = saving;
    saveAsButton.disabled = saving;
  }

  /** 結果區：規劃中、失敗的原因、或最後一次的結果。fresh＝剛算完（不是回到這頁時補畫）。 */
  function showPlan({ fresh = false } = {}) {
    planButton.disabled = planning;
    if (planning) {
      clear(result).append(spinner('規劃中…每一段路要問 Google 好幾種交通方式，大約 5–20 秒。'));
      return;
    }
    if (planError) {
      clear(result).append(notice(planError.message, { kind: 'error' }));
      planError = null;
      return;
    }
    clear(result);
    if (!lastResult) return;
    if (!fresh) result.append(notice('這是上次規劃的結果；之後改過的欄位要重新按「規劃路線」才會算進去。'));
    result.append(renderItinerary(lastResult, { meta }));
    if (fresh && node.isConnected) result.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---- 資料
  async function loadCountyList() {
    try {
      counties = await loadCounties();
      countySelect.replaceChildren(
        el('option', { value: '' }, '— 選縣市 —'),
        ...counties.map((c) => el('option', { value: c.slug }, c.name)),
      );
      countySelect.value = getDraft().county;
      sync();
    } catch (error) {
      countySelect.replaceChildren(el('option', { value: '' }, '縣市清單載入失敗'));
      toast(error.message, 'error');
    }
  }

  async function loadCountyRooms() {
    const county = getDraft().county;
    countyRooms = [];
    roomsReady = false;
    let list = [];
    if (county) {
      try {
        list = await loadRooms(county);
      } catch (error) {
        toast(error.message, 'error');
      }
      if (getDraft().county !== county) return; // 載入途中又換了縣市，交給後來的那一次
    }
    countyRooms = list;
    roomsReady = true;
    const draft = getDraft();
    for (const booking of draft.bookings) rows.get(booking.key)?.setRooms(countyRooms, booking);
  }

  /** 日曆要的公休日：每一場有 Google 地點的，查營業時間（有快取）。 */
  async function loadClosed() {
    const targets = new Map(); // placeId → { names, roomName }
    const closed = new Map();
    const unknown = [];
    for (const b of getDraft().bookings) {
      const placeId = b.roomId ? b.roomPlaceId : b.placeId;
      const name = b.roomId ? b.roomLabel : (b.label || b.address);
      if (!placeId || !meta.mapsConfigured) {
        if (name) unknown.push(name);
        continue;
      }
      if (!targets.has(placeId)) targets.set(placeId, { names: [], roomName: b.roomName || '' });
      targets.get(placeId).names.push(name);
    }
    const answers = await Promise.all([...targets].map(async ([placeId, target]) => ({
      target,
      data: await placeDetails(placeId, target.roomName ? [target.roomName] : []),
    })));
    for (const { target, data } of answers) {
      const days = data.place.closedWeekdays;
      if (!Array.isArray(days)) {
        unknown.push(...target.names);
        continue;
      }
      for (const day of days) {
        if (!closed.has(day)) closed.set(day, []);
        closed.get(day).push(...target.names);
      }
    }
    return { closed, unknown };
  }

  // ---- 動作
  function showProblems(problems) {
    clear(result).append(el('div', { class: 'notice notice--error', role: 'alert' }, [
      el('strong', {}, '還差這些：'),
      el('ul', {}, problems.map((p) => el('li', {}, p))),
    ]));
  }

  async function plan() {
    if (planning) return;
    const draft = getDraft();
    const problems = validateDraft(draft, { maxBookings });
    if (problems.length) {
      showProblems(problems);
      return;
    }
    if (!meta.mapsConfigured) {
      clear(result).append(notice('伺服器還沒設定 Google 地圖的金鑰，沒辦法規劃路線。', { kind: 'error' }));
      return;
    }
    const mine = ++planSeq;
    planning = true;
    planError = null;
    showPlan();
    let data = null;
    let failure = null;
    try {
      // 後端 gunicorn 60 秒就會砍掉請求；再多等一點給網路，之後一定解開「規劃中」。
      data = await api('/api/plan', { method: 'POST', body: draftToTrip(draft, allModes), timeoutMs: 90_000 });
    } catch (error) {
      failure = error;
    }
    if (mine !== planSeq) return; // 途中按了「清空」或登出了
    planning = false;
    if (failure) planError = failure;
    else lastResult = data;
    // 人在別頁就先不畫（畫地圖也算一次 Google 的地圖載入），回到這頁時建立畫面會補畫。
    if (activeView?.node.isConnected) activeView.showPlan({ fresh: true });
  }

  async function save({ asNew = false } = {}) {
    if (saving) return;
    const sent = getDraft();
    const problems = validateDraft(sent, { maxBookings });
    if (problems.length) {
      showProblems(problems);
      return;
    }
    saving = true;
    sync();
    try {
      const body = draftToTrip(sent, allModes);
      const saved = sent.tripId && !asNew
        ? await api(`/api/trips/${sent.tripId}`, { method: 'PATCH', body })
        : await api('/api/trips', { method: 'POST', body });
      const now = getDraft();
      // 儲存途中又改了東西：記下行程編號，但仍然算「有改動」。
      setDraft({ ...now, tripId: saved.id }, { dirty: now !== sent });
      toast(asNew || !sent.tripId ? `已存成新行程 #${saved.id}。` : '已儲存。', 'ok');
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      saving = false;
      activeView?.sync();
    }
  }

  async function reset() {
    const draft = getDraft();
    if (draft.dirty && (draft.bookings.length || draft.title)) {
      const ok = await confirmDialog('草稿裡有還沒儲存的內容，清空就不見了。', { title: '清空草稿', okLabel: '清空', danger: true });
      if (!ok) return;
    }
    setDraft(emptyDraft(), { dirty: false });
    clearLastResult();
    showPlan();
    calendar.setValue('');
    year.value = '';
    month.value = '';
    day.value = '';
    sync();
    loadCountyRooms();
  }

  // ---- 開始
  activeView = { node, sync, showPlan };
  sync();
  calendar.setValue(getDraft().date); // 有日期的草稿，日曆直接翻到那個月
  loadCountyList();
  loadCountyRooms();
  showPlan();
  return node;
}
