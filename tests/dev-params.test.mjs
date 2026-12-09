// 本機開發參數（?apiBase=、?mock=1…）只在 localhost 有效：正式站讓網址決定後端在哪，
// 等於讓別人寄來的連結決定登入憑證送給誰。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOCAL_API, apiBase, devParam, googleClientId, isLocal, isMock, mapId, mapsKey } from '../js/env.js';

const config = {
  __ESCAPE_DAY_API_HOST__: 'https://escape-day-api.onrender.com/',
  __GOOGLE_CLIENT_ID__: 'prod-client',
  __GOOGLE_MAPS_KEY__: 'prod-key',
  __GOOGLE_MAP_ID__: 'prod-map',
};
const prod = (search = '') => ({ hostname: 'escape-day-web.example.workers.dev', search });
const local = (search = '', hostname = 'localhost') => ({ hostname, search });

test('只有 localhost、127.0.0.1、[::1] 算本機', () => {
  assert.ok(isLocal(local()));
  assert.ok(isLocal(local('', '127.0.0.1')));
  assert.ok(isLocal(local('', '[::1]')));
  assert.ok(!isLocal(prod()));
  assert.ok(!isLocal(local('', 'localhost.evil.example')));
});

test('正式站不讀任何開發參數', () => {
  const loc = prod('?apiBase=https://evil.example&mock=1&googleClientId=x&mapsKey=y&mapId=z');
  assert.equal(devParam('apiBase', loc), null);
  assert.equal(apiBase(loc, config), 'https://escape-day-api.onrender.com');
  assert.equal(isMock(loc), false);
  assert.equal(googleClientId(loc, config), 'prod-client');
  assert.equal(mapsKey(loc, config), 'prod-key');
  assert.equal(mapId(loc, config), 'prod-map');
});

test('本機：預設連本機後端，可以用 ?apiBase= 換，但只接受 http(s)', () => {
  assert.equal(apiBase(local(), config), LOCAL_API);
  assert.equal(apiBase(local('?apiBase=http://127.0.0.1:5002/'), config), 'http://127.0.0.1:5002');
  assert.equal(apiBase(local('?apiBase=javascript:alert(1)'), config), LOCAL_API);
});

test('本機：?mock=1 才是假資料模式；Google 的 ID 可以用參數換', () => {
  assert.equal(isMock(local('?mock=1')), true);
  assert.equal(isMock(local('?mock=0')), false);
  assert.equal(googleClientId(local('?googleClientId=dev-client'), config), 'dev-client');
  assert.equal(mapsKey(local('?mapsKey=dev-key'), config), 'dev-key');
  assert.equal(mapsKey(local(), config), 'prod-key');
});

test('換畫面時保留的開發參數，跟 env.js 讀的是同一組', async () => {
  const { buildSearch } = await import('../js/route.js');
  const search = buildSearch('?mock=1&apiBase=http://127.0.0.1:5002&googleClientId=a&mapsKey=b&mapId=c&other=1', { view: 'plan' });
  const params = new URLSearchParams(search);
  for (const key of ['mock', 'apiBase', 'googleClientId', 'mapsKey', 'mapId']) assert.ok(params.has(key), key);
  assert.ok(!params.has('other'));
});
