/**
 * 選日期的日曆：今天以前不能選，你排的密室有公休的星期幾也不能選。
 *
 * 設計照朋友 boo-king-king 的日曆（重寫，不是複製）：
 *
 * ## 為什麼要自己刻
 * 原生 <input type="date"> 只吃 min/max，沒辦法把區間內「每週一」這種個別的日子變成
 * 不能選。用原生控制項只能讓人選下去、再告訴他不行。代價是手機上沒有系統的日期滾輪，
 * 所以格子做到 44px，手指好按。
 *
 * ## 跟外面的分工
 * 這支只管「哪幾天能點、點了通知你」，不打 API：公休資料由 loadClosed 提供
 * （planner.js 從 Google 的營業時間算）。
 *
 * ★ 它是「輸入輔助」，不是資料來源。planner.js 的年、月、日三個數字欄位才是送出時
 *   真正讀的；這裡點一下只是幫你把那三格填好。就算日曆壞了，手動輸入的路仍然通。
 * ★ 公休資料「讀不到」跟「沒有公休」要分開：讀不到時日子照樣能選，但要說出來，
 *   不能讓一次網路失敗看起來像「每天都有開」。Google 上沒寫營業時間的店也一樣：
 *   loadClosed 把它們放在 unknown，這裡照實說「查不到」。
 */

import { WEEKDAYS, isoDate, parseIsoDate, todayIso } from './format.js';
import { clear, el } from './ui.js';

/** 一個月有幾天、1 號是星期幾。只用 Date 算星期與天數，不涉及時區。 */
export function monthDays(year, month) {
  const lead = new Date(year, month - 1, 1).getDay();
  const total = new Date(year, month, 0).getDate();
  return {
    lead,
    days: Array.from({ length: total }, (_, i) => ({
      iso: isoDate(year, month, i + 1),
      day: i + 1,
      weekday: (lead + i) % 7,
    })),
  };
}

export function shiftMonth(year, month, delta) {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** closed：Map<星期幾（0＝週日）, [公休的密室名稱]> */
export function dayState(iso, { today, closed = new Map() }) {
  if (iso < today) return { disabled: true, reason: '已經過了', closed: false };
  const names = closed.get(parseIsoDate(iso)?.weekday);
  if (names?.length) return { disabled: true, reason: `${names.join('、')}公休`, closed: true };
  return { disabled: false, reason: '', closed: false };
}

/**
 * @param {object} opts
 * @param {(iso: string) => void} opts.onPick
 * @param {() => Promise<{ closed: Map<number, string[]>, unknown: string[] }>} opts.loadClosed
 */
export function createCalendar({ onPick, loadClosed }) {
  const now = new Date();
  let year = now.getFullYear();
  let month = now.getMonth() + 1;
  let selected = '';
  let closed = new Map();
  let unknown = [];
  let state = 'idle'; // loading / ready / failed
  // 公休資料的世代序：打開日曆後又改了密室，兩個請求同時在飛，晚發的才算數。
  let seq = 0;

  const trigger = el('button', {
    type: 'button',
    class: 'cal-trigger',
    'aria-haspopup': 'dialog',
    'aria-expanded': 'false',
    onClick: () => (panel.hidden ? open() : close()),
  }, '📅 用日曆選');

  const title = el('div', { class: 'cal__title', 'aria-live': 'polite' });
  const grid = el('div', { class: 'cal__grid', role: 'grid' });
  const status = el('div', { class: 'cal__status', 'aria-live': 'polite' });
  const nav = (label, text, delta) => el('button', {
    type: 'button',
    class: 'cal__nav',
    'aria-label': label,
    onClick: () => {
      ({ year, month } = shiftMonth(year, month, delta));
      render();
    },
  }, text);
  const panel = el('div', { class: 'cal', hidden: true, role: 'dialog', 'aria-label': '選擇日期' }, [
    el('div', { class: 'cal__head' }, [nav('上個月', '‹', -1), title, nav('下個月', '›', 1)]),
    grid,
    status,
  ]);
  const node = el('div', { class: 'cal-wrap' }, [trigger, panel]);

  async function load() {
    const mine = ++seq;
    state = 'loading';
    render();
    try {
      const result = await loadClosed();
      if (mine !== seq) return;
      closed = result?.closed || new Map();
      unknown = result?.unknown || [];
      state = 'ready';
    } catch {
      if (mine !== seq) return;
      closed = new Map();
      unknown = [];
      state = 'failed';
    }
    render();
  }

  function readyText() {
    const parts = [];
    if (closed.size) parts.push('畫斜線的日子是你排的密室有公休（滑鼠停在上面看是哪一間）。');
    if (unknown.length) parts.push(`${unknown.join('、')}查不到營業時間（Google 上沒寫，或還沒連到 Google 地點），請自己確認。`);
    return parts.join('');
  }

  function render() {
    title.textContent = `${year} 年 ${month} 月`;
    clear(grid);
    grid.append(...WEEKDAYS.map((w) => el('div', { class: 'cal__dow', role: 'columnheader' }, w)));
    const today = todayIso();
    const { lead, days } = monthDays(year, month);
    for (let i = 0; i < lead; i += 1) grid.append(el('div', { class: 'cal__pad' }));
    for (const day of days) {
      const s = dayState(day.iso, { today, closed });
      const classes = ['cal__day'];
      if (day.iso === selected) classes.push('is-selected');
      if (day.iso === today) classes.push('is-today');
      if (s.closed) classes.push('is-closed');
      grid.append(el('button', {
        type: 'button',
        class: classes.join(' '),
        disabled: s.disabled,
        title: s.reason || null,
        'aria-label': `${month} 月 ${day.day} 日（${WEEKDAYS[day.weekday]}）${s.reason ? `，${s.reason}` : ''}`,
        onClick: () => {
          selected = day.iso;
          close();
          onPick(day.iso);
        },
      }, String(day.day)));
    }
    status.textContent = {
      loading: '讀取各間密室的公休日中…',
      failed: '公休日讀取失敗：日子照樣可以選，請自己確認營業時間。',
      ready: readyText(),
      idle: '',
    }[state];
  }

  function open() {
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    // 每次打開都重算：你可能剛換了密室。查過的地點有快取（api.js），不會重複花額度。
    load();
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
  }

  function close() {
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', onOutside);
    document.removeEventListener('keydown', onKey);
  }

  // mousedown 而不是 click：按下去的那一刻面板就該收起來。
  function onOutside(event) {
    if (!node.contains(event.target)) close();
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      close();
      trigger.focus();
    }
  }

  return {
    node,
    /** 外面改了日期（例如手動打三格）時同步：選中的格子跟著換，月份也翻過去。 */
    setValue(iso) {
      selected = parseIsoDate(iso) ? iso : '';
      if (selected) {
        const p = parseIsoDate(selected);
        year = p.year;
        month = p.month;
      }
      if (!panel.hidden) render();
    },
  };
}
