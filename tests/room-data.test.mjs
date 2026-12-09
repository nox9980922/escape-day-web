// 密室清單的篩選、排序，表單 → API body，以及其他畫面上的小函式。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sortCounties } from '../js/counties.js';
import { bookingChoice } from '../js/planner.js';
import { closedText, dcardSearchUrl, searchKeyword, starsText } from '../js/reviews.js';
import { filterRooms, pushText, roomBody, sortRooms } from '../js/room-data.js';
import { DEFAULT_LEVELS } from '../js/rooms.js';
import { emptyBooking } from '../js/draft.js';
import { readJson } from './helpers.mjs';

const rooms = readJson('dev/fixtures/rooms.json').rooms;
const studios = readJson('dev/fixtures/studios-tainan.json').studios;
const ratings = new Map(studios.map((s) => [s.placeId, { rating: s.rating, ratingCount: s.ratingCount }]));
const ids = (list) => list.map((r) => r.id);

test('預設只看中手與高手', () => {
  assert.deepEqual(DEFAULT_LEVELS, ['intermediate', 'expert']);
  const shown = filterRooms(rooms, { difficulties: new Set(DEFAULT_LEVELS) });
  assert.ok(shown.every((r) => DEFAULT_LEVELS.includes(r.difficulty)));
  assert.ok(!ids(shown).includes(5), '新手的不列');
  assert.ok(!ids(shown).includes(6), '未標示的不列');
});

test('依類別、類型、人數篩選；沒標人數的不排除', () => {
  assert.deepEqual(ids(filterRooms(rooms, { category: '實境解謎' })).sort(), [4, 9]);
  assert.deepEqual(ids(filterRooms(rooms, { tag: '恐怖' })), [3]);
  const three = filterRooms(rooms, { players: '3' });
  assert.ok(!ids(three).includes(3), '最少 4 人的不列');
  assert.ok(ids(three).includes(2));
  const unknown = [{ ...rooms[0], playersMin: null, playersMax: null }];
  assert.equal(filterRooms(unknown, { players: '12' }).length, 1);
});

test('依工作室的 Google 評分排序，沒有評分的排最後', () => {
  const sorted = sortRooms(rooms.filter((r) => r.county === 'tainan'), ratings);
  assert.equal(sorted[0].id, 4, '4.9 分的工作室排第一');
  assert.equal(sorted.at(-1).id, 7, '沒連 Google 地點的排最後');
  const rated = sorted.map((r) => ratings.get(r.placeId)?.rating ?? -1);
  assert.deepEqual(rated, [...rated].sort((a, b) => b - a));
});

test('同分看評論數', () => {
  const a = { ...rooms[0], id: 1, placeId: 'P_A', studioName: 'A', name: 'a' };
  const b = { ...rooms[0], id: 2, placeId: 'P_B', studioName: 'B', name: 'b' };
  const map = new Map([['P_A', { rating: 4.5, ratingCount: 10 }], ['P_B', { rating: 4.5, ratingCount: 900 }]]);
  assert.deepEqual(ids(sortRooms([a, b], map)), [2, 1]);
});

test('表單 → API：空字串變 null、數字變數字、去頭尾空白', () => {
  const body = roomBody({
    county: 'tainan', studioName: ' 示範館 ', name: ' 主題 ', category: '密室逃脫', tags: ['恐怖'],
    playersMin: '2', playersMax: '', durationMin: '90', difficulty: '', difficultyRaw: ' 中等 ', priceFrom: '',
    address: ' 地址 ', placeId: null, officialUrl: ' https://example.com ', escapeBarUrl: '', sourceUrl: '',
    checkedOn: '2026-12-08', notes: '  ',
  });
  assert.equal(body.studioName, '示範館');
  assert.equal(body.playersMin, 2);
  assert.equal(body.playersMax, null);
  assert.equal(body.durationMin, 90);
  assert.equal(body.difficulty, 'unknown');
  assert.equal(body.difficultyRaw, '中等');
  assert.equal(body.priceFrom, null);
  assert.equal(body.officialUrl, 'https://example.com');
  assert.equal(body.notes, '');
});

test('PTT 推文數', () => {
  assert.equal(pushText(100), '爆');
  assert.equal(pushText(12), '12');
  assert.equal(pushText(-10), '噓多');
});

test('營業時間、星星、Dcard 搜尋連結', () => {
  assert.match(closedText(null), /沒寫營業時間/);
  assert.match(closedText([]), /每天都有營業/);
  assert.equal(closedText([1, 2]), '公休：每週一、二（依 Google 上的營業時間）。');
  assert.equal(starsText(4.4), '★★★★☆');
  assert.equal(starsText(5), '★★★★★');
  assert.equal(dcardSearchUrl('示範 密室'), 'https://www.dcard.tw/search?query=%E7%A4%BA%E7%AF%84%20%E5%AF%86%E5%AE%A4');
});

test('店名 → PTT、Dcard 的搜尋關鍵字：拿掉 Google 店名上的裝飾', () => {
  assert.equal(searchKeyword('【密室逃脫】Demo示範工作室(當日場次請來電預約)'), 'Demo示範');
  assert.equal(searchKeyword('範例工作室（台北館）'), '範例');
  assert.equal(searchKeyword('示範密室｜台北最好玩的實境解謎'), '示範密室');
  assert.equal(searchKeyword('示範工作室－信義店'), '示範');
  assert.equal(searchKeyword('示範工作室-信義店'), '示範', '中文旁邊的 - 也切');
  assert.equal(searchKeyword('示範空間-Demo'), '示範空間');
  assert.equal(searchKeyword('Demo 示範 - 信義店'), 'Demo 示範');
  assert.equal(searchKeyword('Demo GAME密室逃脫 西門旗艦館'), 'Demo GAME', '結尾的分店名和通稱都拿掉');
  assert.equal(searchKeyword('DEMO Escape 範例店'), 'DEMO Escape');
  assert.equal(searchKeyword('範例探案館 示範館'), '範例探案館');
  assert.equal(searchKeyword('範例探案館'), '範例探案館', '只有一個詞就不當成分店名');
  assert.equal(searchKeyword('示範密室 - 信義店'), '示範密室');
  assert.equal(searchKeyword('示範密室逃脫工作室'), '示範');
  assert.equal(searchKeyword('密室逃脫 | 範例工作室'), '範例', '前一段只剩通稱就用下一段');
  assert.equal(searchKeyword('【示範】密室逃脫'), '示範', '店名本身在括號裡');
  assert.equal(searchKeyword('X-Room 示範'), 'X-Room 示範', '前後沒空白的 - 不切');
  assert.equal(searchKeyword('工作室'), '工作室', '整理完不到 2 個字就用原名');
  assert.equal(searchKeyword('  示範   密室  '), '示範 密室');
  assert.equal(searchKeyword(null), '');
});

test('縣市排序：有密室的在前，掃過但沒有的其次，還沒掃的最後', () => {
  const counties = readJson('dev/fixtures/counties.json').counties;
  const sorted = sortCounties(counties);
  const rank = (c) => (c.studioCount > 0 || c.roomCount > 0 ? 0 : c.scannedAt ? 1 : 2);
  assert.deepEqual(sorted.map(rank), [...sorted.map(rank)].sort((a, b) => a - b));
  const withRooms = sorted.filter((c) => rank(c) === 0);
  assert.deepEqual(withRooms.map((c) => c.studioCount), [...withRooms.map((c) => c.studioCount)].sort((a, b) => b - a));
});

test('排行程：每一場在下拉選單裡選的是什麼', () => {
  assert.equal(bookingChoice(emptyBooking()), '');
  assert.equal(bookingChoice(emptyBooking({ roomId: 3 })), '3');
  assert.equal(bookingChoice(emptyBooking({ manual: true })), 'manual');
  assert.equal(bookingChoice(emptyBooking({ address: '某地址' })), 'manual');
});
