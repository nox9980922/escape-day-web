/**
 * 時間欄位：上排「時、分」下拉是捷徑，下排兩個數字欄位才是真正讀的值。
 *
 * ★ 跟朋友 booking.js 的做法一樣：下拉只給 00、15、30、45，常用的時間點一下就好；
 *   預約時間是 10:20 這種的，直接在下排打數字。下排是普通的數字輸入，沒有原生
 *   時間控制項那種「打到一半跳掉」的區段問題。
 */

import { pad2, timeFromParts, isHhmm } from './format.js';
import { el } from './ui.js';

const HOURS = Array.from({ length: 24 }, (_, i) => pad2(i));
const MINUTES = ['00', '15', '30', '45'];

export function createTimeField({ label, onChange }) {
  const option = (value, text) => el('option', { value }, text);
  const hourSelect = el('select', {
    class: 'time-field__select',
    'aria-label': `${label}：用下拉選小時`,
    onChange: () => {
      if (hourSelect.value === '') return;
      // 下排顯示成「10 : 00」，不要「10 : 0」（"00" 對數字欄位是合法的值）。
      hh.value = hourSelect.value;
      if (mm.value === '') mm.value = '00';
      emit();
    },
  }, [option('', '時'), ...HOURS.map((h) => option(h, h))]);
  const minuteSelect = el('select', {
    class: 'time-field__select',
    'aria-label': `${label}：用下拉選分鐘`,
    onChange: () => {
      if (minuteSelect.value === '') return;
      mm.value = minuteSelect.value;
      emit();
    },
  }, [option('', '分'), ...MINUTES.map((m) => option(m, m))]);

  const number = (max, placeholder, aria) => el('input', {
    type: 'number',
    min: 0,
    max,
    step: 1,
    inputmode: 'numeric',
    placeholder,
    class: 'num num--2',
    'aria-label': aria,
    onInput: emit,
  });
  const hh = number(23, 'hh', `${label}：小時（0–23）`);
  const mm = number(59, 'mm', `${label}：分鐘（0–59）`);

  const node = el('div', { class: 'time-field' }, [
    el('span', { class: 'time-field__row' }, [hourSelect, el('span', { 'aria-hidden': 'true' }, ':'), minuteSelect]),
    el('span', { class: 'time-field__or muted small' }, '或打'),
    el('span', { class: 'time-field__row' }, [hh, el('span', { 'aria-hidden': 'true' }, ':'), mm]),
  ]);

  function value() {
    return timeFromParts(hh.value, mm.value);
  }

  // 下拉跟著數字欄位顯示：數字欄位的值剛好是下拉有的選項才選上，否則顯示「時／分」。
  function syncSelects() {
    const h = hh.value === '' ? '' : pad2(Number(hh.value));
    const m = mm.value === '' ? '' : pad2(Number(mm.value));
    hourSelect.value = HOURS.includes(h) ? h : '';
    minuteSelect.value = MINUTES.includes(m) ? m : '';
  }

  function emit() {
    syncSelects();
    onChange?.(value());
  }

  return {
    node,
    value,
    setValue(hhmm) {
      if (isHhmm(hhmm)) {
        const [h, m] = hhmm.split(':').map(Number);
        hh.value = pad2(h);
        mm.value = pad2(m);
      } else {
        hh.value = '';
        mm.value = '';
      }
      syncSelects();
    },
  };
}
