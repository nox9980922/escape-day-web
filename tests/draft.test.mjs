// 行程草稿：草稿 ↔ 後端的行程格式、送出前的檢查、Google 查詢次數估算。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addBooking, bookingFromRoom, draftToTrip, emptyBooking, emptyDraft, estimateCalls, normalizeDraft,
  tripToDraft, validateDraft,
} from '../js/draft.js';
import { readJson } from './helpers.mjs';

const meta = readJson('dev/fixtures/meta.json');
const ALL = meta.transport.modes.map((m) => m.key);
const rooms = readJson('dev/fixtures/rooms.json').rooms;
const roomsById = new Map(rooms.map((r) => [r.id, r]));
const room = (id) => roomsById.get(id);

function fullDraft() {
  return {
    ...emptyDraft(),
    title: ' 台南三刷 ',
    county: 'tainan',
    date: '2026-12-20',
    party: 4,
    origin: { label: '', address: '台北車站', placeId: null, departAt: '07:00' },
    end: { label: '今晚住的地方', address: '台南市中西區示範路9號', placeId: null },
    bookings: [
      { ...bookingFromRoom(room(2)), start: '10:00' },
      emptyBooking({ label: '朋友推薦', address: '台南市東區示範路2號', start: '13:00', durationMin: 75, manual: true }),
    ],
  };
}

test('草稿 → 行程：選清單的只送編號，自己輸入的送名稱地址；名稱去頭尾空白', () => {
  const trip = draftToTrip(fullDraft(), ALL);
  assert.equal(trip.title, '台南三刷');
  assert.deepEqual(trip.origin, { label: '', address: '台北車站', placeId: null, departAt: '07:00' });
  assert.deepEqual(trip.bookings[0], { roomId: 2, start: '10:00', durationMin: 90 });
  assert.deepEqual(trip.bookings[1], { label: '朋友推薦', address: '台南市東區示範路2號', placeId: null, start: '13:00', durationMin: 75 });
  assert.ok(!('key' in trip.bookings[1]) && !('manual' in trip.bookings[1]), '畫面用的欄位不送後端');
});

test('草稿 → 行程：交通方式一定送（後端 PATCH 是合併，不送會留著舊的）', () => {
  assert.deepEqual(draftToTrip(fullDraft(), ALL).modes, ALL);
  assert.deepEqual(draftToTrip({ ...fullDraft(), modes: ['scooter', 'mrt'] }, ALL).modes, ['scooter', 'mrt']);
});

test('沒填的出發地、終點送 null', () => {
  const trip = draftToTrip({ ...fullDraft(), origin: emptyDraft().origin, end: emptyDraft().end }, ALL);
  assert.equal(trip.origin, null);
  assert.equal(trip.end, null);
});

test('行程 → 草稿：補上密室名稱與時數；全部交通方式記成 null', () => {
  const trip = readJson('dev/fixtures/trips.json').trips[0];
  const draft = tripToDraft(trip, roomsById, ALL);
  assert.equal(draft.tripId, trip.id);
  assert.equal(draft.dirty, false);
  assert.equal(draft.modes, null);
  assert.equal(draft.bookings[0].roomLabel, '示範解謎工作室・失落的鐘樓（示範）');
  assert.equal(draft.bookings[0].durationMin, 90);
  assert.equal(draft.origin.departAt, '07:00');
  assert.equal(draft.end.label, '今晚住的地方');
  // 再轉回去，跟原本的行程一樣
  const back = draftToTrip(draft, ALL);
  assert.deepEqual(back.bookings.map((b) => b.roomId), trip.bookings.map((b) => b.roomId));
  assert.deepEqual(back.modes, ALL);
});

test('行程 → 草稿：找不到的密室顯示編號', () => {
  const draft = tripToDraft({ id: 1, county: 'tainan', date: '2026-12-20', bookings: [{ roomId: 999, start: '10:00', durationMin: 60 }] });
  assert.equal(draft.bookings[0].roomLabel, '密室 #999');
});

test('檢查：空草稿一次列出所有問題', () => {
  const problems = validateDraft(emptyDraft());
  assert.ok(problems.includes('請選擇縣市。'));
  assert.ok(problems.includes('至少要排一場密室。'));
  assert.ok(problems.some((p) => p.startsWith('請選日期')));
});

test('檢查：完整的草稿沒有問題', () => {
  assert.deepEqual(validateDraft(fullDraft()), []);
});

test('檢查：不存在的日期、出發地沒時間、沒地址、沒時數、時數超出範圍', () => {
  const draft = fullDraft();
  draft.date = '2026-02-30';
  draft.origin = { ...draft.origin, departAt: '' };
  draft.bookings = [
    emptyBooking({ start: '10:00', durationMin: 60 }),
    emptyBooking({ address: 'x', start: '', durationMin: null }),
    emptyBooking({ address: 'y', start: '15:00', durationMin: 400 }),
  ];
  const problems = validateDraft(draft);
  assert.ok(problems.some((p) => p.startsWith('請選日期')));
  assert.ok(problems.includes('填了出發地，也要填出發時間。'));
  assert.ok(problems.includes('第 1 場：請從清單選密室，或輸入地址。'));
  assert.ok(problems.includes('第 2 場：請填開始時間。'));
  assert.ok(problems.includes('第 2 場：請填要玩多久（分鐘）。'));
  assert.ok(problems.includes('第 3 場：時數要介於 20 到 300 分鐘。'));
});

test('檢查：選清單但那間沒標時數，要自己填', () => {
  const noDuration = { ...room(2), durationMin: null };
  const draft = { ...fullDraft(), bookings: [{ ...bookingFromRoom(noDuration), start: '10:00' }] };
  assert.ok(validateDraft(draft).includes('第 1 場：請填要玩多久（分鐘）。'));
});

test('檢查：交通方式全部取消勾選', () => {
  assert.ok(validateDraft({ ...fullDraft(), modes: [] }).includes('至少要選一種交通方式。'));
});

test('Google 查詢次數估算（跟後端 itinerary.py 的算法一致）', () => {
  // 出發地＋2 場＋終點＝4 站、3 段；全部方式每段 9 次；外加 1 次（住宿）
  assert.equal(estimateCalls(fullDraft(), ALL), 3 * 9 + 1);
  // 只比較機車：每段 開車1＋美食2＋機車1＝4
  assert.equal(estimateCalls({ ...fullDraft(), modes: ['scooter'] }, ALL), 3 * 4 + 1);
  assert.equal(estimateCalls(emptyDraft(), ALL), 0);
});

test('加入一場：縣市空的就用那間的縣市；不同縣市要提醒；滿了不能再加', () => {
  const first = addBooking(emptyDraft(), room(2));
  assert.equal(first.draft.county, 'tainan');
  assert.equal(first.otherCounty, false);
  const other = addBooking(first.draft, room(8));
  assert.equal(other.otherCounty, true);
  assert.equal(other.draft.county, 'tainan');
  const full = { ...emptyDraft(), bookings: Array.from({ length: 8 }, () => emptyBooking()) };
  assert.match(addBooking(full, room(2)).error, /最多排 8 場/);
});

test('舊版或壞掉的草稿補回預設值', () => {
  assert.deepEqual(normalizeDraft(null), emptyDraft());
  const fixed = normalizeDraft({ county: 'tainan', origin: { label: '家' }, bookings: [{ start: '10:00' }] });
  assert.equal(fixed.origin.address, '');
  assert.equal(fixed.origin.label, '家');
  assert.equal(fixed.bookings[0].start, '10:00');
  assert.ok(fixed.bookings[0].key);
});
