// 網址 ↔ 畫面。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VIEWS, buildSearch, parseRoute } from '../js/route.js';

test('沒有 view、或不認得的 view，都是首頁', () => {
  assert.deepEqual(parseRoute(''), { view: 'home', county: '' });
  assert.deepEqual(parseRoute('?view=admin'), { view: 'home', county: '' });
  assert.deepEqual(parseRoute('?view=county&county=tainan'), { view: 'county', county: 'tainan' });
  assert.deepEqual(VIEWS, ['home', 'county', 'plan', 'trips']);
});

test('組網址：首頁不寫 view，其他參數不帶過去', () => {
  assert.equal(buildSearch('?view=plan&foo=1', { view: 'home' }), '');
  assert.equal(buildSearch('', { view: 'county', county: 'tainan' }), '?view=county&county=tainan');
  assert.equal(buildSearch('?mock=1', { view: 'trips' }), '?view=trips&mock=1');
});

test('來回轉換不變', () => {
  for (const route of [{ view: 'home', county: '' }, { view: 'plan', county: '' }, { view: 'county', county: 'new-taipei' }]) {
    assert.deepEqual(parseRoute(buildSearch('', route)), route);
  }
});
