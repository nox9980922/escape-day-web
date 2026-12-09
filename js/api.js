/**
 * 唯一的 fetch 出口：帶登入 token、統一處理錯誤。
 *
 * 後端的錯誤一律是 {"error": "給人看的說明", "code": "..."}，這裡轉成 ApiError，
 * 畫面只要顯示 error.message。401 代表登入失效：清掉 token、交給 main.js 回到登入畫面。
 *
 * ★ 本機加 ?mock=1 時完全不打後端，改由 mock.js 回 dev/fixtures/ 的假資料
 *   （只在 localhost 有效，見 env.js）。mock.js 用動態 import：正式站根本不會載入它。
 */

import { apiBase, isMock } from './env.js';

export class ApiError extends Error {
  constructor(message, status = 0, code = '') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const TOKEN_KEY = 'escape-day.token';

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // 瀏覽器不讓存（例如某些無痕模式）：只是下次要重新登入。
  }
}

let unauthorized = () => {};

export function onUnauthorized(handler) {
  unauthorized = handler;
}

/** 把查詢參數接到路徑後面。陣列會變成重複的參數（?room=a&room=b），空值略過。 */
export function withQuery(path, query) {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const item of [].concat(value ?? [])) {
      if (item !== '' && item !== null && item !== undefined) params.append(key, String(item));
    }
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

/**
 * timeoutMs：等這麼久還沒回應就放棄（fetch 本身沒有上限，手機網路斷在半路時可能等好幾分鐘）。
 * 畫面上有「進行中」狀態的請求要設，不然那個狀態可能永遠解不開。
 */
export async function api(path, { method = 'GET', body, query, timeoutMs } = {}) {
  const url = withQuery(path, query);
  if (isMock()) {
    const { mockRequest } = await import('./mock.js');
    return mockRequest(method, url, body);
  }

  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`${apiBase()}${url}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
    });
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      throw new ApiError(`伺服器 ${Math.round(timeoutMs / 1000)} 秒都沒有回應，請稍後再試。`, 0, 'timeout');
    }
    throw new ApiError('連不上伺服器。請檢查網路；伺服器閒置一陣子之後，第一次開可能要等半分鐘再試。', 0, 'network');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new ApiError(data?.error || `伺服器回了錯誤（HTTP ${response.status}）。`, response.status, data?.code || '');
    if (response.status === 401 && path !== '/auth/login') {
      setToken('');
      unauthorized(error);
    }
    throw error;
  }
  return data;
}

// Google 地點的詳細資料（營業時間、評論）：評論區與日曆的公休日都要用。
// 同一次瀏覽只查一次，查失敗的不留，下次重查。只放在記憶體：Google 的資料不能存。
const placeCache = new Map();

export function placeDetails(placeId, roomNames = []) {
  const names = roomNames.filter(Boolean);
  const key = `${placeId}|${names.join('|')}`;
  if (!placeCache.has(key)) {
    const request = api(`/api/places/${encodeURIComponent(placeId)}`, { query: { room: names } });
    placeCache.set(key, request);
    // 只清掉自己：快取被清過（登出）又重查的話，那個位置已經是新的請求，不能被舊的失敗清掉。
    request.catch(() => {
      if (placeCache.get(key) === request) placeCache.delete(key);
    });
  }
  return placeCache.get(key);
}

export function clearApiCaches() {
  placeCache.clear();
}
