// 圖示大小規則：美食和其他圖示都不能大於（或等於）密室與住宿的圖示，地圖上也不能蓋在它們上面。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KINDS, MAP_KINDS, PRIMARY, SIZES, sizeOf, zOf } from '../js/marker-style.js';
import { read, readJson } from './helpers.mjs';

test('大圖示比小圖示大', () => {
  assert.ok(SIZES.sm < SIZES.lg);
});

test('密室與住宿用大圖示', () => {
  assert.deepEqual([...PRIMARY].sort(), ['room', 'stay']);
  for (const kind of PRIMARY) assert.equal(KINDS[kind].size, 'lg', kind);
});

test('其他每一種圖示都比密室、住宿小，而且疊在它們下面', () => {
  const smallestPrimary = Math.min(...PRIMARY.map(sizeOf));
  const lowestPrimaryZ = Math.min(...PRIMARY.map(zOf));
  for (const kind of Object.keys(KINDS).filter((k) => !PRIMARY.includes(k))) {
    assert.ok(sizeOf(kind) < smallestPrimary, `${kind} 的圖示不能 ≥ 密室／住宿`);
    assert.ok(zOf(kind) < lowestPrimaryZ, `${kind} 不能疊在密室／住宿上面`);
  }
  assert.ok(sizeOf('food') < sizeOf('room'));
  assert.ok(sizeOf('food') < sizeOf('stay'));
});

test('密室疊在住宿上面（住宿常常就在最後一場旁邊）', () => {
  assert.ok(zOf('room') > zOf('stay'));
});

test('不認得的種類退回小圖示', () => {
  assert.equal(sizeOf('something-new'), SIZES.sm);
  assert.equal(zOf('something-new'), 0);
});

test('style.css 的 --marker-lg、--marker-sm 跟 marker-style.js 一樣', () => {
  const css = read('style.css');
  const lg = /--marker-lg:\s*(\d+)px/.exec(css);
  const sm = /--marker-sm:\s*(\d+)px/.exec(css);
  assert.ok(lg && sm, 'style.css 要定義 --marker-lg 與 --marker-sm');
  assert.equal(Number(lg[1]), SIZES.lg);
  assert.equal(Number(sm[1]), SIZES.sm);
  assert.match(css, /\.icon--lg\s*\{[^}]*width:\s*var\(--marker-lg\)/);
  assert.match(css, /\.icon--sm\s*\{[^}]*width:\s*var\(--marker-sm\)/);
});

test('地圖圖例的種類、每一種交通方式都有圖示', () => {
  for (const kind of MAP_KINDS) assert.ok(KINDS[kind], kind);
  const meta = readJson('dev/fixtures/meta.json');
  for (const mode of meta.transport.modes) {
    assert.ok(KINDS[mode.key], `交通方式 ${mode.key} 沒有圖示`);
    assert.equal(KINDS[mode.key].size, 'sm', `交通方式 ${mode.key} 要用小圖示`);
  }
});
