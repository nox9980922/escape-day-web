// 日曆：每月的天數與星期、翻月份、哪些日子不能選。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayState, monthDays, shiftMonth } from '../js/calendar.js';

test('2026 年 2 月：28 天，1 號是星期日', () => {
  const { lead, days } = monthDays(2026, 2);
  assert.equal(lead, 0);
  assert.equal(days.length, 28);
  assert.deepEqual(days[0], { iso: '2026-02-01', day: 1, weekday: 0 });
});

test('閏年的 2 月有 29 天；12 月有 31 天', () => {
  assert.equal(monthDays(2028, 2).days.length, 29);
  const dec = monthDays(2026, 12);
  assert.equal(dec.days.length, 31);
  assert.equal(dec.days[19].iso, '2026-12-20');
  assert.equal(dec.days[19].weekday, 0);
});

test('翻月份跨年', () => {
  assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth(2026, 1, -1), { year: 2025, month: 12 });
  assert.deepEqual(shiftMonth(2026, 6, 0), { year: 2026, month: 6 });
  assert.deepEqual(shiftMonth(2026, 6, -18), { year: 2024, month: 12 });
});

test('今天以前不能選，今天可以', () => {
  const today = '2026-12-08';
  assert.deepEqual(dayState('2026-12-07', { today }), { disabled: true, reason: '已經過了', closed: false });
  assert.equal(dayState('2026-12-08', { today }).disabled, false);
});

test('排的密室公休的星期幾不能選，並說是哪一間', () => {
  const closed = new Map([[1, ['示範解謎工作室・失落的鐘樓（示範）']]]);
  const monday = dayState('2026-12-14', { today: '2026-12-08', closed });
  assert.equal(monday.disabled, true);
  assert.equal(monday.closed, true);
  assert.match(monday.reason, /失落的鐘樓.*公休/);
  assert.equal(dayState('2026-12-15', { today: '2026-12-08', closed }).disabled, false);
});
