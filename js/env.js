/**
 * 執行環境：後端網址、Google 的各種 ID，以及只在本機有效的網址參數。
 *
 *   ?apiBase=http://127.0.0.1:5002   換後端
 *   ?googleClientId=...              換 Google 登入用戶端（本機測試用的那一個）
 *   ?mapsKey=...  ?mapId=...         換 Google 地圖的瀏覽器金鑰與 Map ID
 *   ?mock=1                          不打後端，改用 dev/fixtures/ 的假資料看介面
 *
 * ★ 這些參數只在主機是 localhost、127.0.0.1、[::1] 時有效。正式站不讀：網址參數是
 *   任何人都能寫進連結裡的，而這個頁面會把登入憑證附在每個請求上，讓連結決定後端
 *   在哪，等於讓連結決定憑證送給誰（tests/dev-params.test.mjs 檢查）。
 * ★ 每個函式都可以傳 loc / config 進來，測試不需要瀏覽器。
 */

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** 本機開發時，後端（python app.py）預設的位址。用 127.0.0.1 而不是 localhost：
 *  後端只聽 IPv4，有些瀏覽器會先試 localhost 的 IPv6（::1）。 */
export const LOCAL_API = 'http://127.0.0.1:5001';

const here = () => globalThis.location;
const site = () => globalThis;

export function isLocal(loc = here()) {
  return Boolean(loc) && LOCAL_HOSTS.has(loc.hostname);
}

export function devParam(name, loc = here()) {
  if (!isLocal(loc)) return null;
  const value = new URLSearchParams(loc.search).get(name);
  return value ? value : null;
}

const trimSlash = (text) => String(text || '').replace(/\/+$/, '');

export function apiBase(loc = here(), config = site()) {
  const override = devParam('apiBase', loc);
  if (override && /^https?:\/\/[^\s]+$/.test(override)) return trimSlash(override);
  if (isLocal(loc)) return LOCAL_API;
  return trimSlash(config.__ESCAPE_DAY_API_HOST__);
}

export function isMock(loc = here()) {
  return devParam('mock', loc) === '1';
}

export function siteName(config = site()) {
  return config.__ESCAPE_DAY_SITE_NAME__ || '密室一日遊';
}

export function googleClientId(loc = here(), config = site()) {
  return devParam('googleClientId', loc) || config.__GOOGLE_CLIENT_ID__ || '';
}

export function mapsKey(loc = here(), config = site()) {
  return devParam('mapsKey', loc) || config.__GOOGLE_MAPS_KEY__ || '';
}

export function mapId(loc = here(), config = site()) {
  return devParam('mapId', loc) || config.__GOOGLE_MAP_ID__ || '';
}
