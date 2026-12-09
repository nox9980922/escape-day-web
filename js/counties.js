/**
 * 首頁：全台 22 個縣市，有密室的排前面（依 Google 地圖上的工作室數），
 * 每個縣市附逃脫吧「中度玩家」「重度解謎」的篩選連結。
 *
 * 工作室數是後端每週向 Google 掃一次的結果（只存 place_id 與縣市）；
 * 主題數是本站整理的密室資料。
 */

import { countText, stampText } from './format.js';
import { loadCounties } from './store.js';
import { append, clear, el, external, navLink, notice, spinner } from './ui.js';

/** 有密室的在前（工作室多的在前，同數看本站主題數），然後是掃過但沒有的，最後是還沒掃的。 */
export function sortCounties(list) {
  const rank = (c) => {
    if (c.studioCount > 0 || c.roomCount > 0) return 0;
    if (c.scannedAt) return 1;
    return 2;
  };
  return [...list].sort((a, b) => rank(a) - rank(b)
    || b.studioCount - a.studioCount
    || b.roomCount - a.roomCount);
}

function countyCard(county) {
  return el('article', { class: 'county card' }, [
    el('h3', { class: 'county__name' }, [navLink({ view: 'county', county: county.slug }, county.name)]),
    el('p', { class: 'muted small' }, county.region),
    el('dl', { class: 'facts' }, [
      el('div', { class: 'fact' }, [el('dt', {}, 'Google 上'), el('dd', {}, `約 ${countText(county.studioCount)} 間工作室`)]),
      el('div', { class: 'fact' }, [el('dt', {}, '本站整理'), el('dd', {}, `${countText(county.roomCount)} 個主題`)]),
    ]),
    el('p', { class: 'county__links small' }, [
      '逃脫吧：',
      external(county.escapeBar.intermediate, '中手'),
      '・',
      external(county.escapeBar.expert, '高手'),
    ]),
    navLink({ view: 'county', county: county.slug }, '看密室 →', { class: 'btn btn--small' }),
  ]);
}

export function createHomeView() {
  const host = el('div', { 'aria-live': 'polite' }, spinner());
  const node = el('section', { class: 'view view--home' }, [
    el('h1', {}, '全台有密室的縣市'),
    el('p', {}, '選一個縣市，看評價高的中手、高手密室（類型、人數、時數、不劇透的評論），再把想玩的幾場排成一天的行程。'),
    el('p', { class: 'muted small' }, '工作室數來自 Google 地圖，每週更新；逃脫吧的連結會幫你開好「中度玩家」「重度解謎」的篩選，依評分排序。'),
    host,
  ]);

  async function load() {
    clear(host).append(spinner());
    try {
      const sorted = sortCounties(await loadCounties());
      const withRooms = sorted.filter((c) => c.studioCount > 0 || c.roomCount > 0);
      const without = sorted.filter((c) => !(c.studioCount > 0 || c.roomCount > 0));
      const scanned = sorted.map((c) => c.scannedAt).filter(Boolean).sort().pop();
      append(clear(host), [
        el('div', { class: 'county-grid' }, withRooms.map(countyCard)),
        without.length ? el('section', { class: 'block' }, [
          el('h2', {}, '目前沒找到密室的縣市'),
          el('ul', { class: 'county-rest' }, without.map((c) => el('li', {}, [
            navLink({ view: 'county', county: c.slug }, c.name),
            el('span', { class: 'muted small' }, c.scannedAt ? '（Google 上沒找到）' : '（還沒掃描）'),
          ]))),
        ]) : null,
        scanned ? el('p', { class: 'attribution' }, `工作室數：Google 地圖，${stampText(scanned)} 更新`) : null,
      ]);
      if (!withRooms.length) {
        host.prepend(notice('還沒有任何縣市的資料：伺服器還沒跑過每週的工作室掃描，也還沒匯入密室資料（見 README）。'));
      }
    } catch (error) {
      clear(host).append(notice(error.message, { kind: 'error', action: { label: '重試', onClick: load } }));
    }
  }

  load();
  return node;
}
