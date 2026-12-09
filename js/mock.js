/**
 * 本機假資料模式（?mock=1，只在 localhost 有效）：不打後端，回 dev/fixtures/ 的 JSON。
 *
 * 用途是沒有金鑰、沒有後端也能把整個介面點過一遍。假資料是用真的後端程式產生的
 * （dev/make_fixtures.py），格式跟正式後端一樣；店名、評論都是編的。
 *
 * ★ 新增、修改、刪除只改記憶體裡的那一份，重新整理就回到原樣。
 * ★ 規劃結果固定是同一份，不管你填了什麼，所以結果最上面會多一條提醒。
 */

import { ApiError } from './api.js';

const DELAY_MS = 250;
const NOTE = '這是示範資料（?mock=1）：不是依你填的行程算的，店名與評論都是編的。';

const files = new Map();

async function fixture(name) {
  if (!files.has(name)) {
    files.set(name, fetch(`/dev/fixtures/${name}.json`).then((response) => {
      if (!response.ok) throw new ApiError(`假資料模式沒有 ${name}.json`, 404, 'mock');
      return response.json();
    }));
  }
  return structuredClone(await files.get(name));
}

let rooms = null;
let trips = null;
let nextId = 1000;

async function roomList() {
  rooms ??= (await fixture('rooms')).rooms;
  return rooms;
}

async function tripList() {
  trips ??= (await fixture('trips')).trips;
  return trips;
}

function bad(message, status = 400) {
  return new ApiError(message, status, 'mock');
}

async function saveRoom(body, existing) {
  const merged = { ...(existing || {}), ...body };
  if (!merged.county) throw bad('請選擇縣市。');
  if (!merged.studioName?.trim()) throw bad('請填工作室名稱。');
  if (!merged.name?.trim()) throw bad('請填密室名稱。');
  const meta = await fixture('meta');
  const label = meta.vocab.difficulties.find((d) => d.key === (merged.difficulty || 'unknown'))?.label || '未標示';
  return {
    id: existing?.id ?? nextId++,
    county: merged.county,
    studioName: merged.studioName.trim(),
    name: merged.name.trim(),
    category: merged.category || '密室逃脫',
    tags: merged.tags || [],
    playersMin: merged.playersMin ?? null,
    playersMax: merged.playersMax ?? null,
    durationMin: merged.durationMin ?? null,
    difficulty: merged.difficulty || 'unknown',
    difficultyLabel: label,
    difficultyRaw: merged.difficultyRaw || '',
    priceFrom: merged.priceFrom ?? null,
    address: merged.address || '',
    placeId: merged.placeId || null,
    officialUrl: merged.officialUrl || '',
    escapeBarUrl: merged.escapeBarUrl || '',
    sourceUrl: merged.sourceUrl || '',
    checkedOn: merged.checkedOn || null,
    notes: merged.notes || '',
    seeded: false,
    updatedAt: new Date().toISOString(),
  };
}

function saveTrip(body, existing) {
  const merged = { ...(existing || {}), ...body };
  if (!merged.county) throw bad('請選擇縣市。');
  if (!merged.date) throw bad('請選日期。');
  if (!merged.bookings?.length) throw bad('至少要排一場密室。');
  return {
    id: existing?.id ?? nextId++,
    title: merged.title || '',
    date: merged.date,
    county: merged.county,
    party: merged.party ?? null,
    arriveEarlyMin: merged.arriveEarlyMin ?? 15,
    origin: merged.origin || null,
    end: merged.end || null,
    bookings: [...merged.bookings].sort((a, b) => a.start.localeCompare(b.start)),
    modes: merged.modes || null,
    updatedAt: new Date().toISOString(),
  };
}

export async function mockRequest(method, url, body) {
  await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
  const { pathname, searchParams } = new URL(url, 'http://mock.invalid');
  const [, area, kind, id, action] = pathname.split('/');
  const route = `${method} ${pathname}`;

  if (route === 'GET /auth/me') return fixture('me');
  if (route === 'POST /auth/logout') return { ok: true };
  if (route === 'GET /api/meta') return fixture('meta');
  if (route === 'GET /api/counties') return fixture('counties');
  if (route === 'GET /api/places/search') return fixture('places-search');

  if (route === 'GET /api/ptt') {
    const data = await fixture('ptt');
    const q = searchParams.get('q');
    if (!q) return data;
    // 搜尋連結跟著關鍵字走，格式跟後端 source_utils/ptt.py 的 search_url 一樣（空白編成 +）。
    return { ...data, query: q, searchUrl: `https://www.ptt.cc/bbs/True-Escape/search?${new URLSearchParams({ q })}` };
  }

  if (area === 'api' && kind === 'counties' && action === 'studios') {
    try {
      return await fixture(`studios-${id}`);
    } catch {
      return { county: id, studios: [], attribution: 'Google 地圖' };
    }
  }

  if (area === 'api' && kind === 'places' && id && method === 'GET') {
    return fixture(`place-${id}`);
  }

  if (area === 'api' && kind === 'rooms') {
    const list = await roomList();
    if (!id && method === 'GET') {
      const county = searchParams.get('county');
      return { rooms: structuredClone(list.filter((room) => !county || room.county === county)) };
    }
    if (!id && method === 'POST') {
      const room = await saveRoom(body);
      list.push(room);
      return structuredClone(room);
    }
    const index = list.findIndex((room) => room.id === Number(id));
    if (index < 0) throw bad('找不到這間密室（可能已經被刪除）。', 404);
    if (method === 'GET') return structuredClone(list[index]);
    if (method === 'PATCH') {
      list[index] = await saveRoom(body, list[index]);
      return structuredClone(list[index]);
    }
    if (method === 'DELETE') {
      list.splice(index, 1);
      return { ok: true };
    }
  }

  if (route === 'POST /api/plan' || (area === 'api' && kind === 'trips' && action === 'plan')) {
    const plan = await fixture('plan');
    return { ...plan, warnings: [NOTE, ...plan.warnings] };
  }

  if (area === 'api' && kind === 'trips') {
    const list = await tripList();
    if (!id && method === 'GET') return { trips: structuredClone(list) };
    if (!id && method === 'POST') {
      const trip = saveTrip(body);
      list.unshift(trip);
      return structuredClone(trip);
    }
    const index = list.findIndex((trip) => trip.id === Number(id));
    if (index < 0) throw bad('找不到這個行程。', 404);
    if (method === 'GET') return structuredClone(list[index]);
    if (method === 'PATCH') {
      list[index] = saveTrip(body, list[index]);
      return structuredClone(list[index]);
    }
    if (method === 'DELETE') {
      list.splice(index, 1);
      return { ok: true };
    }
  }

  throw bad(`假資料模式沒有這個網址：${method} ${pathname}`, 404);
}
