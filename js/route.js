/**
 * 網址與畫面的對應：?view=&county=。
 *
 *   （沒有 view）         縣市總覽
 *   ?view=county&county=  某個縣市的密室
 *   ?view=plan            排行程（草稿存在瀏覽器裡，見 draft.js）
 *   ?view=trips           存好的行程
 *
 * ★ 切換畫面時保留本機開發參數（?mock=1、?apiBase=…）：不然點一下就掉出假資料模式。
 *   這些參數只在本機有效（見 env.js），正式站留著也不會被讀。
 */

export const VIEWS = ['home', 'county', 'plan', 'trips'];
const DEV_KEEP = ['mock', 'apiBase', 'googleClientId', 'mapsKey', 'mapId'];

export function parseRoute(search) {
  const params = new URLSearchParams(search);
  const view = VIEWS.includes(params.get('view')) ? params.get('view') : 'home';
  return { view, county: params.get('county') || '' };
}

export function buildSearch(currentSearch, route) {
  const current = new URLSearchParams(currentSearch);
  const next = new URLSearchParams();
  if (route.view && route.view !== 'home') next.set('view', route.view);
  if (route.county) next.set('county', route.county);
  for (const key of DEV_KEEP) {
    const value = current.get(key);
    if (value !== null) next.set(key, value);
  }
  const text = next.toString();
  return text ? `?${text}` : '';
}

export function currentRoute() {
  return parseRoute(location.search);
}

export function hrefFor(route) {
  return `${location.pathname}${buildSearch(location.search, route)}`;
}

export function go(route, { replace = false } = {}) {
  const url = hrefFor(route);
  if (replace) history.replaceState(null, '', url);
  else history.pushState(null, '', url);
  window.dispatchEvent(new Event('routechange'));
}
