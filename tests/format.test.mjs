// 時間、日期、距離、評分的文字。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addMinutes, dateFromParts, dateText, daysBetween, distanceText, minutesText, parseIsoDate, playersText,
  priceText, ratingText, stampText, timeFromParts, toMinutes,
} from '../js/format.js';

test('分鐘', () => {
  assert.equal(minutesText(45), '45 分');
  assert.equal(minutesText(65), '1 小時 5 分');
  assert.equal(minutesText(120), '2 小時');
  assert.equal(minutesText(4589), '76 小時 29 分');
  assert.equal(minutesText(Number.NaN), '');
  assert.equal(minutesText(undefined), '');
});

test('距離', () => {
  assert.equal(distanceText(4), '10 公尺');
  assert.equal(distanceText(456), '460 公尺');
  assert.equal(distanceText(1234), '1.2 公里');
});

test('評分、人數、價格', () => {
  assert.equal(ratingText(4.8, 1520), '★ 4.8（1,520 則）');
  assert.equal(ratingText(undefined, 0), '還沒有評分');
  assert.equal(playersText(2, 6), '2–6 人');
  assert.equal(playersText(4, 4), '4 人');
  assert.equal(playersText(null, null), '人數未標示');
  assert.equal(priceText(680), '680 元起');
  assert.equal(priceText(null), '價格未標示');
});

test('日期：不存在的日子回 null，不經過時區換算', () => {
  assert.equal(parseIsoDate('2026-02-30'), null);
  assert.equal(parseIsoDate('2026/12/20'), null);
  assert.deepEqual(parseIsoDate('2026-12-20'), { year: 2026, month: 12, day: 20, weekday: 0 });
  assert.equal(dateText('2026-12-20'), '2026/12/20（日）');
  assert.equal(daysBetween('2026-12-08', '2026-12-20'), 12);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
});

test('年月日三格 → 日期', () => {
  assert.equal(dateFromParts('2026', '12', '20'), '2026-12-20');
  assert.equal(dateFromParts('2026', '2', '29'), '');
  assert.equal(dateFromParts('2028', '2', '29'), '2028-02-29');
  assert.equal(dateFromParts('26', '12', '20'), '');
  assert.equal(dateFromParts('2026', '', '20'), '');
});

test('時分兩格 → HH:MM', () => {
  assert.equal(timeFromParts('9', '5'), '09:05');
  assert.equal(timeFromParts('24', '0'), '');
  assert.equal(timeFromParts('9', ''), '');
  assert.equal(timeFromParts('9.5', '0'), '');
  assert.equal(toMinutes('10:30'), 630);
  assert.equal(toMinutes('25:00'), null);
});

test('加分鐘：過午夜寫成隔天', () => {
  assert.equal(addMinutes('10:00', 90), '11:30');
  assert.equal(addMinutes('23:30', 45), '隔天 00:15');
  assert.equal(addMinutes('bad', 10), '');
});

test('後端的時間戳記用台灣時間顯示', () => {
  assert.equal(stampText('2026-12-08T02:00:00Z'), '12/8 10:00');
  assert.equal(stampText('2026-12-08T10:00:00+08:00'), '12/8 10:00');
  assert.equal(stampText('not a date'), '');
});
