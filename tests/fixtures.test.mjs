// 假資料（dev/fixtures，?mock=1 用）：一看就知道是假的，格式跟正式後端一樣。
//
// ★ 店名、評論、作者一律帶「示範」或「範例」：截圖或錄影傳出去，也不會被當成真的店、
//   真的評論。這些檔案由 dev/make_fixtures.py 用真的後端程式產生，要改請改那支再重跑。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { list, read, readJson } from './helpers.mjs';

const FAKE = /示範|範例/;
const fake = (text, where) => assert.match(String(text), FAKE, `${where}：「${text}」看起來像真的`);

const meta = readJson('dev/fixtures/meta.json');

test('mock.js 用到的假資料檔都存在', () => {
  const files = new Set(list('dev/fixtures'));
  const source = read('js/mock.js');
  const names = [...source.matchAll(/fixture\('([a-z-]+)'\)/g)].map((m) => m[1]);
  assert.ok(names.length >= 7);
  for (const name of names) assert.ok(files.has(`${name}.json`), `少了 ${name}.json`);
  for (const name of ['studios-tainan', 'studios-taipei', 'place-DemoPlace_StudioA']) assert.ok(files.has(`${name}.json`));
});

test('使用者、密室、工作室、行程都是假的', () => {
  const me = readJson('dev/fixtures/me.json').user;
  fake(me.name, 'me');
  assert.match(me.email, /@example\.com$/);
  for (const room of readJson('dev/fixtures/rooms.json').rooms) {
    fake(room.studioName, `room ${room.id}`);
    fake(room.name, `room ${room.id}`);
    assert.match(room.officialUrl, /^https:\/\/example\.com\//);
  }
  for (const file of list('dev/fixtures').filter((f) => f.startsWith('studios-'))) {
    for (const studio of readJson(`dev/fixtures/${file}`).studios) {
      fake(studio.name, file);
      assert.match(studio.placeId, /^DemoPlace_/);
    }
  }
  for (const trip of readJson('dev/fixtures/trips.json').trips) fake(trip.title, 'trip');
  for (const place of readJson('dev/fixtures/places-search.json').results) fake(place.name, 'places-search');
});

test('評論與作者都是假的', () => {
  for (const file of list('dev/fixtures').filter((f) => f.startsWith('place-'))) {
    const data = readJson(`dev/fixtures/${file}`);
    fake(data.place.name, file);
    assert.equal(data.reviews.length, 3, `${file}：一次給 3 則`);
    for (const review of data.reviews) {
      assert.match(review.text, /^（示範評論）/, file);
      fake(review.author, file);
    }
  }
  for (const item of readJson('dev/fixtures/ptt.json').results) {
    fake(item.title, 'ptt');
    assert.match(item.url, /^https:\/\/www\.ptt\.cc\/bbs\/True-Escape\//);
  }
});

test('規劃結果：密室、美食、住宿都是假的；交通方式都是 meta 裡有的', () => {
  const plan = readJson('dev/fixtures/plan.json');
  const modes = new Set(meta.transport.modes.map((m) => m.key));
  const groups = new Set(meta.transport.groups.map((g) => g.key));
  for (const stop of plan.stops.filter((s) => s.kind === 'room')) fake(stop.label, 'plan stop');
  assert.equal(plan.legs.length, plan.stops.length - 1, 'legs[i] 連接 stops[i] 與 stops[i+1]');
  for (const leg of plan.legs) {
    for (const option of leg.options) {
      assert.ok(modes.has(option.mode), option.mode);
      assert.ok(groups.has(option.group), option.group);
      if (!option.available) assert.ok(option.reason, `${option.mode} 不能用時要說原因`);
    }
    for (const place of [...leg.food, ...leg.gapFood]) fake(place.name, 'food');
  }
  for (const group of [plan.stay.near, plan.stay.station]) {
    for (const hotel of group.hotels) fake(hotel.name, 'hotel');
  }
});

test('用詞表與縣市', () => {
  const levels = meta.vocab.difficulties.map((d) => d.key);
  assert.ok(levels.includes('intermediate') && levels.includes('expert'));
  const counties = readJson('dev/fixtures/counties.json').counties;
  assert.equal(counties.length, 22);
  for (const county of counties) {
    assert.match(county.escapeBar.intermediate, /^https:\/\/escape\.bar\/games\?city=\d+&tags=2&/);
    assert.match(county.escapeBar.expert, /^https:\/\/escape\.bar\/games\?city=\d+&tags=3&/);
  }
});
