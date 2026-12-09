/**
 * 行程地圖（Google Maps JavaScript API）：密室與住宿用大圖示，美食、出發地、終點用
 * 小圖示而且疊在下面（大小與疊放順序都在 marker-style.js）。
 *
 * ★ Google 的地點資料（店名、評分）依規定只能畫在 Google 地圖上，所以用 Google 地圖，
 *   不用其他圖資。
 * ★ 沒填瀏覽器金鑰（index.html 的 __GOOGLE_MAPS_KEY__）時只顯示圖例與說明，
 *   下面的行程照樣能看：地圖是輔助，行程才是主角。
 * ★ 用 <script src> 動態載入，不用 Google 文件裡那段行內 bootstrap 程式：
 *   CSP 不准行內程式（見 _headers）。
 * ★ AdvancedMarkerElement 需要 Map ID。沒填時用 Google 文件給的 DEMO_MAP_ID。
 */

import { mapId, mapsKey } from './env.js';
import { KINDS, MAP_KINDS, zOf } from './marker-style.js';
import { clear, el, icon } from './ui.js';

const CALLBACK = '__escapeDayMapsReady';
let loader = null;
const authFailures = new Set();

function loadMapsApi(key) {
  if (loader) return loader;
  loader = new Promise((resolve, reject) => {
    window[CALLBACK] = () => resolve(window.google.maps);
    // 金鑰錯、或金鑰沒允許這個網址時，Google 會呼叫這個全域函式（可能在載入成功之後）。
    window.gm_authFailure = () => {
      for (const handler of authFailures) handler();
      reject(new Error('Google 地圖的金鑰無效，或沒有允許這個網址使用。'));
    };
    const params = new URLSearchParams({
      key, v: 'weekly', loading: 'async', language: 'zh-TW', region: 'TW', callback: CALLBACK,
    });
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
    script.async = true;
    script.onerror = () => reject(new Error('Google 地圖載入失敗（網路，或擋廣告的擴充功能）。'));
    document.head.append(script);
  });
  loader.catch(() => {
    loader = null;
  });
  return loader;
}

/** 行程裡要畫的點。同一家店出現在兩段路只畫一次。 */
export function collectPoints(plan) {
  const points = [];
  let roomNo = 0;
  for (const stop of plan.stops) {
    if (stop.kind === 'room') roomNo += 1;
    if (!stop.location) continue;
    points.push({
      kind: stop.kind,
      lat: stop.location.lat,
      lng: stop.location.lng,
      title: stop.label,
      text: stop.kind === 'room' ? String(roomNo) : undefined,
    });
  }
  const seen = new Set();
  const add = (kind, place) => {
    if (!place.location || seen.has(place.placeId)) return;
    seen.add(place.placeId);
    points.push({ kind, lat: place.location.lat, lng: place.location.lng, title: place.name });
  };
  for (const leg of plan.legs) {
    for (const place of [...leg.food, ...leg.gapFood]) add('food', place);
  }
  for (const group of [plan.stay?.near, plan.stay?.station]) {
    for (const hotel of group?.hotels || []) add('stay', hotel);
  }
  return points;
}

function legend() {
  return el('ul', { class: 'legend', 'aria-label': '圖例' }, MAP_KINDS.map((kind) => el('li', {}, [
    icon(kind),
    el('span', {}, KINDS[kind].label),
  ])));
}

function placeholder(text) {
  return el('p', { class: 'map__placeholder' }, text);
}

export function createPlanMap(plan) {
  const canvas = el('div', { class: 'map__canvas' });
  const wrap = el('section', { class: 'map', 'aria-label': '行程地圖' }, [canvas, legend()]);
  const key = mapsKey();
  const points = collectPoints(plan);
  // 沒有地圖可畫時，框縮成一行字的高度，不要留一大塊空白。
  const fail = (message) => {
    clear(canvas);
    canvas.classList.add('is-empty');
    canvas.append(placeholder(message));
  };
  if (!key) {
    fail('要顯示地圖，請在 index.html 填 Google 地圖的瀏覽器金鑰（__GOOGLE_MAPS_KEY__）。下面的行程不受影響。');
    return wrap;
  }
  if (!points.length) {
    fail('這份行程沒有座標可以畫在地圖上。');
    return wrap;
  }
  authFailures.add(() => fail('Google 地圖的金鑰無效，或沒有允許這個網址使用（見 escape-day 主 README 的 Part D）。'));
  draw(canvas, plan, points, key).catch((error) => fail(error.message));
  return wrap;
}

async function draw(canvas, plan, points, key) {
  const maps = await loadMapsApi(key);
  const [{ Map, Polyline }, { AdvancedMarkerElement }, { encoding }] = await Promise.all([
    maps.importLibrary('maps'),
    maps.importLibrary('marker'),
    maps.importLibrary('geometry'),
  ]);
  const map = new Map(canvas, {
    mapId: mapId() || 'DEMO_MAP_ID',
    gestureHandling: 'cooperative',
    mapTypeControl: false,
    streetViewControl: false,
    clickableIcons: false,
  });
  const bounds = new maps.LatLngBounds();
  for (const point of points) {
    const position = { lat: point.lat, lng: point.lng };
    new AdvancedMarkerElement({
      map,
      position,
      title: point.title,
      zIndex: zOf(point.kind),
      content: icon(point.kind, { text: point.text, title: point.title }),
    });
    bounds.extend(position);
  }
  for (const leg of plan.legs) {
    if (!leg.polyline) continue;
    new Polyline({
      map,
      path: encoding.decodePath(leg.polyline),
      strokeColor: '#2563eb',
      strokeOpacity: 0.7,
      strokeWeight: 4,
      zIndex: 1,
    });
  }
  map.fitBounds(bounds, 48);
}
