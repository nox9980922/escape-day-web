// 交通卡片的措辭：分組順序、餘裕怎麼說、轉乘、時間窗。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupOptions, optionDetails, slackKind, slackText, transferText, transitDetail, windowText } from '../js/transport.js';
import { readJson } from './helpers.mjs';

const meta = readJson('dev/fixtures/meta.json');
const groups = meta.transport.groups;

test('依 meta 的分組順序排，沒有選項的組不列', () => {
  const options = [
    { mode: 'hsr', group: 'transit' },
    { mode: 'scooter', group: 'own' },
    { mode: 'bus', group: 'transit' },
  ];
  const result = groupOptions(options, groups);
  assert.deepEqual(result.map((g) => g.key), ['own', 'transit']);
  assert.deepEqual(result[1].options.map((o) => o.mode), ['hsr', 'bus']);
});

test('七種方式都分得到組', () => {
  const keys = new Set(groups.map((g) => g.key));
  for (const mode of meta.transport.modes) assert.ok(keys.has(mode.group), mode.key);
  const wanted = ['scooter', 'shared-scooter', 'hsr', 'mrt', 'tra', 'bus', 'drive'];
  for (const key of wanted) assert.ok(meta.transport.modes.some((m) => m.key === key), key);
});

test('餘裕：騎車開車說「可晚出發」，大眾運輸說「提早到」，不夠說「差」', () => {
  assert.equal(slackText({ available: true, slackMin: 12, group: 'own' }), '可晚 12 分出發');
  assert.equal(slackText({ available: true, slackMin: 12, group: 'shared' }), '可晚 12 分出發');
  assert.equal(slackText({ available: true, slackMin: 75, group: 'transit' }), '提早 1 小時 15 分到');
  assert.equal(slackText({ available: true, slackMin: -8, group: 'own' }), '差 8 分');
  assert.equal(slackText({ available: true, slackMin: 0, group: 'transit' }), '剛好趕上');
  assert.equal(slackText({ available: true, slackMin: null, group: 'own' }), '');
  assert.equal(slackText({ available: false, reason: '這段沒有' }), '');
});

test('餘裕的顏色：來不及、很趕、來得及', () => {
  assert.equal(slackKind({ available: true, slackMin: -1 }), 'late');
  assert.equal(slackKind({ available: true, slackMin: 0 }), 'tight');
  assert.equal(slackKind({ available: true, slackMin: 4 }), 'tight');
  assert.equal(slackKind({ available: true, slackMin: 5 }), 'ok');
  assert.equal(slackKind({ available: true, slackMin: null }), '');
  assert.equal(slackKind({ available: false }), '');
});

test('轉乘與大眾運輸的細節', () => {
  assert.equal(transferText({ mixed: true, transfers: 1 }), '含轉乘');
  assert.equal(transferText({ transfers: 2 }), '轉乘 2 次');
  assert.equal(transferText({ transfers: 0 }), '直達');
  assert.equal(
    transitDetail({ board: '台北', alight: '台南', lines: ['高鐵', '沙崙線'], transfers: 1, mixed: true }),
    '台北上車 → 台南下車・搭 高鐵 → 沙崙線・含轉乘',
  );
});

test('時間窗：沒有趕時間、可用多久、時間重疊', () => {
  assert.equal(windowText({ earliestDepart: '16:30', deadline: null, windowMin: null }), '16:30 之後出發，沒有趕時間');
  assert.equal(windowText({ earliestDepart: '11:30', deadline: '12:45', windowMin: 75 }), '最早 11:30 出發，12:45 前要到（可用 1 小時 15 分）');
  assert.match(windowText({ earliestDepart: '11:30', deadline: '11:20', windowMin: -10 }), /時間重疊 10 分/);
});

test('選項細節：距離、額外時間、共享機車業者', () => {
  assert.equal(optionDetails({ group: 'own', distanceKm: 12.34, overheadNote: '含停車、戴安全帽 3 分' }), '12.3 公里・含停車、戴安全帽 3 分');
  assert.match(optionDetails({ group: 'shared', distanceKm: 3, overheadNote: '', operators: ['GoShare'] }), /GoShare（服務範圍以 App 為準）/);
});

test('假資料的規劃結果：每一段都只有一個「最快」，而且是可行的選項', () => {
  const plan = readJson('dev/fixtures/plan.json');
  for (const leg of plan.legs) {
    const fastest = leg.options.filter((o) => o.fastest);
    assert.ok(fastest.length <= 1);
    for (const option of fastest) assert.equal(option.available, true);
    assert.deepEqual(new Set(groupOptions(leg.options, groups).flatMap((g) => g.options)).size, leg.options.length);
  }
});
