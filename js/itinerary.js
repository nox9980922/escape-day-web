/**
 * 規劃結果：地圖、時間軸（出發 → 路段 → 密室 → 路段 → … → 終點）、每段沿路的美食、
 * 住宿推薦。資料是 POST /api/plan 的回應（後端 plan_utils/itinerary.py）。
 *
 * ★ 圖示大小：密室與住宿用大圖示，其他（美食、出發地、終點、交通方式）一律小圖示
 *   （marker-style.js；tests/markers.test.mjs 檢查）。
 */

import { createPlanMap } from './map.js';
import { dateText, distanceText, minutesText, ratingText, stampText } from './format.js';
import { renderLeg } from './transport.js';
import { badge, el, external, icon, notice } from './ui.js';

function stopItem(stop, roomNo) {
  const link = external(stop.mapsUrl, '地圖', { class: 'small' });
  if (stop.kind === 'origin') {
    return el('li', { class: 'stop stop--origin' }, [
      icon('origin'),
      el('div', { class: 'stop__main' }, [
        el('div', { class: 'stop__time' }, `${stop.start} 出發`),
        el('div', { class: 'stop__label' }, [stop.label, ' ', link]),
      ]),
    ]);
  }
  if (stop.kind === 'end') {
    return el('li', { class: 'stop stop--end' }, [
      icon('end'),
      el('div', { class: 'stop__main' }, [
        el('div', { class: 'stop__time' }, '終點'),
        el('div', { class: 'stop__label' }, [stop.label, ' ', link]),
      ]),
    ]);
  }
  return el('li', { class: 'stop stop--room' }, [
    icon('room', { text: String(roomNo) }),
    el('div', { class: 'stop__main' }, [
      el('div', { class: 'stop__time' }, `${stop.start}–${stop.end}（${minutesText(stop.durationMin)}）`),
      el('div', { class: 'stop__label stop__label--room' }, [stop.label, ' ', link]),
    ]),
  ]);
}

function foodItem(place) {
  const facts = [ratingText(place.rating, place.ratingCount)];
  if (typeof place.detourMin === 'number') facts.push(place.detourMin ? `繞路約 ${place.detourMin} 分` : '幾乎順路');
  if (typeof place.distanceM === 'number') facts.push(`離密室 ${distanceText(place.distanceM)}`);
  if (place.passAt) facts.push(`約 ${place.passAt} 經過`);
  return el('li', { class: 'place' }, [
    icon('food'),
    el('div', { class: 'place__main' }, [
      external(place.mapsUrl, place.name, { class: 'place__name' }),
      el('div', { class: 'muted small' }, facts.join('・')),
    ]),
    place.openKnown === false ? badge('營業時間未知', 'tight') : null,
  ]);
}

function foodBlock(leg) {
  const blocks = [];
  if (leg.food.length) {
    blocks.push(el('div', { class: 'food' }, [
      el('h4', { class: 'food__title' }, '沿路的知名美食'),
      el('p', { class: 'muted small' }, 'Google 評分 4.3 以上、評論 500 則以上，繞路 10 分鐘內（以開車估），經過時有營業。'),
      el('ul', { class: 'place-list' }, leg.food.map(foodItem)),
    ]));
  }
  if (leg.gapFood.length) {
    blocks.push(el('div', { class: 'food' }, [
      el('h4', { class: 'food__title' }, '到了還有空檔：密室附近 500 公尺的美食'),
      el('ul', { class: 'place-list' }, leg.gapFood.map(foodItem)),
    ]));
  }
  return blocks;
}

function hotelItem(hotel) {
  const facts = [ratingText(hotel.rating, hotel.ratingCount)];
  facts.push(typeof hotel.walkMin === 'number' ? `走路約 ${hotel.walkMin} 分` : `距離 ${distanceText(hotel.distanceM)}`);
  return el('li', { class: 'place place--stay' }, [
    icon('stay'),
    el('div', { class: 'place__main' }, [
      external(hotel.mapsUrl, hotel.name, { class: 'place__name' }),
      el('div', { class: 'muted small' }, facts.join('・')),
    ]),
    hotel.website ? external(hotel.website, '官網', { class: 'btn btn--small btn--ghost' }) : null,
  ]);
}

function hotelGroup(title, group) {
  return el('div', { class: 'stay__group' }, [
    el('h4', {}, title),
    group.hotels.length
      ? el('ul', { class: 'place-list' }, group.hotels.map(hotelItem))
      : el('p', { class: 'muted small' }, '附近 2 公里內沒有評分 4.0 以上、評論 30 則以上的住宿。'),
  ]);
}

function stayBlock(stay) {
  if (!stay?.near && !stay?.station) return null;
  return el('section', { class: 'stay card' }, [
    el('h3', {}, '住宿推薦'),
    stay.near ? hotelGroup(`最後一場「${stay.near.label}」附近`, stay.near) : null,
    stay.station ? hotelGroup(`${stay.station.label}附近（從外縣市來的話，回程方便）`, stay.station) : null,
  ]);
}

export function renderItinerary(plan, { meta }) {
  const groups = meta.transport.groups;
  const timeline = el('ol', { class: 'timeline' });
  let roomNo = 0;
  plan.stops.forEach((stop, i) => {
    if (stop.kind === 'room') roomNo += 1;
    timeline.append(stopItem(stop, roomNo));
    const leg = plan.legs[i];
    if (leg) {
      timeline.append(el('li', { class: 'timeline__leg' }, [renderLeg(leg, { groups, number: i + 1 }), ...foodBlock(leg)]));
    }
  });

  const late = plan.legs.filter((leg) => leg.feasible === false).length;
  return el('section', { class: 'itinerary', 'aria-label': '規劃結果' }, [
    el('header', { class: 'itinerary__head' }, [
      el('h2', {}, `${dateText(plan.date)}・${plan.countyName}`),
      el('p', { class: 'muted small' }, `${stampText(plan.generatedAt)} 算的。每場提早 ${plan.arriveEarlyMin} 分鐘到；交通時間會隨路況、班次變動，出門前再查一次。`),
      late
        ? notice(`有 ${late} 段路最快的方式也來不及，看下面紅色的那段。`, { kind: 'error' })
        : (plan.legs.some((leg) => leg.deadline) ? notice('每一段都來得及。', { kind: 'ok' }) : null),
    ]),
    ...plan.warnings.map((warning) => notice(warning, { kind: 'warn' })),
    createPlanMap(plan),
    timeline,
    stayBlock(plan.stay),
    el('p', { class: 'attribution' }, `地點、評分與路線資料：Google 地圖。共享機車的服務範圍是 ${plan.sharedScooterCheckedOn} 整理的公開資料，以各家 App 為準。`),
  ]);
}
