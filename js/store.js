/**
 * 幾個畫面共用、不常變的資料：用詞表（/api/meta）、縣市清單、各縣市的密室。
 * 第一次要用時才抓，之後共用同一份；失敗的不留，下次重抓。
 */

import { api } from './api.js';

let meta = null;
let counties = null;
const rooms = new Map();

/**
 * 失敗了就忘掉，但只忘掉自己：重新整理（refresh、改過密室）之後，那個位置已經是新的
 * 請求，舊的那次晚一點才失敗時不能把新的清掉。
 */
function remember(promise, isMine, forget) {
  promise.catch(() => {
    if (isMine(promise)) forget();
  });
  return promise;
}

export function loadMeta() {
  meta ??= remember(api('/api/meta'), (p) => meta === p, () => { meta = null; });
  return meta;
}

export function loadCounties({ refresh = false } = {}) {
  if (refresh) counties = null;
  counties ??= remember(api('/api/counties').then((data) => data.counties),
    (p) => counties === p, () => { counties = null; });
  return counties;
}

export function loadRooms(county, { refresh = false } = {}) {
  if (refresh) rooms.delete(county);
  if (!rooms.has(county)) {
    rooms.set(county, remember(api('/api/rooms', { query: { county } }).then((data) => data.rooms),
      (p) => rooms.get(county) === p, () => rooms.delete(county)));
  }
  return rooms.get(county);
}

/** 密室資料改了（新增、修改、刪除）之後：清掉那個縣市的密室和縣市清單的數字。 */
export function roomsChanged(county) {
  rooms.delete(county);
  counties = null;
}

export function resetStore() {
  meta = null;
  counties = null;
  rooms.clear();
}

export async function countyName(slug) {
  const list = await loadCounties();
  return list.find((county) => county.slug === slug)?.name || slug;
}
