// 地圖上要畫哪些點：站點、沿路美食、住宿；同一家店只畫一次；密室依序編號。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectPoints } from '../js/map.js';
import { readJson } from './helpers.mjs';

const at = (lat, lng) => ({ lat, lng });

test('站點、美食、住宿都畫，同一家店只畫一次', () => {
  const food = { placeId: 'F1', name: '示範小吃', location: at(23, 120.2) };
  const plan = {
    stops: [
      { kind: 'origin', label: '出發', location: at(25, 121.5) },
      { kind: 'room', label: '第一間', location: at(23, 120.1) },
      { kind: 'room', label: '沒有座標的', location: null },
      { kind: 'room', label: '第三間', location: at(23, 120.3) },
      { kind: 'end', label: '終點', location: at(23, 120.4) },
    ],
    legs: [
      { food: [food], gapFood: [] },
      { food: [], gapFood: [food, { placeId: 'F2', name: '示範甜點', location: at(23.1, 120.2) }] },
      { food: [], gapFood: [] },
      { food: [], gapFood: [] },
    ],
    stay: {
      near: { label: '第三間', hotels: [{ placeId: 'H1', name: '示範旅店', location: at(23, 120.31) }] },
      station: { label: '台南車站', hotels: [{ placeId: 'H1', name: '示範旅店', location: at(23, 120.31) }] },
    },
  };
  const points = collectPoints(plan);
  assert.deepEqual(points.map((p) => p.kind), ['origin', 'room', 'room', 'end', 'food', 'food', 'stay']);
  const rooms = points.filter((p) => p.kind === 'room');
  assert.deepEqual(rooms.map((p) => p.text), ['1', '3'], '編號跟時間軸一樣，沒座標的那場也算一號');
  assert.equal(points.filter((p) => p.kind === 'food').length, 2);
});

test('沒有住宿推薦也可以', () => {
  const points = collectPoints({ stops: [{ kind: 'room', label: 'x', location: at(1, 2) }], legs: [], stay: {} });
  assert.equal(points.length, 1);
});

test('假資料的規劃結果畫得出來', () => {
  const points = collectPoints(readJson('dev/fixtures/plan.json'));
  for (const kind of ['origin', 'room', 'end', 'food', 'stay']) {
    assert.ok(points.some((p) => p.kind === kind), `少了 ${kind}`);
  }
  for (const point of points) {
    assert.equal(typeof point.lat, 'number');
    assert.equal(typeof point.lng, 'number');
  }
});
