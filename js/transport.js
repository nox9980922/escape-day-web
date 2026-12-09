/**
 * 一段路的交通卡片：七種方式（加步行）依「自己騎／開、共享運具、大眾運輸、步行」
 * 分組，每一種標出要多久、幾點出發幾點到、來不來得及、是不是最快。
 *
 * ★ 數字全是後端算好的（plan_utils/legs.py），這裡只負責措辭：
 *   餘裕是正的 → 騎車開車寫「可晚 N 分出發」（出發時間自己決定），大眾運輸寫
 *   「提早 N 分到」（班次是固定的，晚出發就搭不上這一班）；負的一律「差 N 分」。
 * ★ 上半部是純函式，node --test 直接測。
 */

import { distanceText, minutesText } from './format.js';
import { badge, el, external, icon } from './ui.js';

export function groupOptions(options, groups) {
  return groups
    .map((group) => ({ ...group, options: options.filter((option) => option.group === group.key) }))
    .filter((group) => group.options.length);
}

export function slackText(option) {
  const slack = option.slackMin;
  if (!option.available || slack === null || slack === undefined) return '';
  if (slack < 0) return `差 ${minutesText(-slack)}`;
  if (slack === 0) return '剛好趕上';
  return option.group === 'transit' ? `提早 ${minutesText(slack)}到` : `可晚 ${minutesText(slack)}出發`;
}

/** late：來不及；tight：5 分鐘內；ok：來得及；空字串：這段沒有時間限制。 */
export function slackKind(option) {
  const slack = option.slackMin;
  if (!option.available || slack === null || slack === undefined) return '';
  if (slack < 0) return 'late';
  if (slack < 5) return 'tight';
  return 'ok';
}

export function transferText(option) {
  if (option.mixed) return '含轉乘';
  if (option.transfers) return `轉乘 ${option.transfers} 次`;
  return '直達';
}

export function transitDetail(option) {
  const parts = [];
  if (option.board && option.alight) parts.push(`${option.board}上車 → ${option.alight}下車`);
  if (option.lines?.length) parts.push(`搭 ${option.lines.join(' → ')}`);
  parts.push(transferText(option));
  return parts.join('・');
}

export function windowText(leg) {
  if (!leg.deadline) return `${leg.earliestDepart} 之後出發，沒有趕時間`;
  if (leg.windowMin < 0) return `${leg.earliestDepart} 才能出發，但 ${leg.deadline} 就要到：時間重疊 ${minutesText(-leg.windowMin)}`;
  return `最早 ${leg.earliestDepart} 出發，${leg.deadline} 前要到（可用 ${minutesText(leg.windowMin)}）`;
}

export function optionDetails(option) {
  const parts = [];
  if (typeof option.distanceKm === 'number') parts.push(distanceText(option.distanceKm * 1000));
  if (option.group === 'transit') parts.push(transitDetail(option));
  if (option.overheadNote) parts.push(option.overheadNote);
  if (option.operators?.length) parts.push(`${option.operators.join('、')}（服務範圍以 App 為準）`);
  return parts.join('・');
}

// ---------------------------------------------------------------- 畫面

function renderOption(option) {
  if (!option.available) {
    return el('li', { class: 'mode mode--off' }, [
      icon(option.mode),
      el('div', { class: 'mode__main' }, [
        el('span', { class: 'mode__label' }, option.label),
        el('span', { class: 'mode__reason muted small' }, option.reason),
      ]),
    ]);
  }
  const kind = slackKind(option);
  const classes = ['mode'];
  if (option.fastest) classes.push('mode--fastest');
  if (kind) classes.push(`mode--${kind}`);
  return el('li', { class: classes.join(' ') }, [
    icon(option.mode),
    el('div', { class: 'mode__main' }, [
      el('div', { class: 'mode__top' }, [
        el('span', { class: 'mode__label' }, option.label),
        el('span', { class: 'mode__time' }, minutesText(option.travelMin)),
        el('span', { class: 'mode__clock' }, `${option.leaveAt} 出發 → ${option.arriveAt} 到`),
        kind ? badge(slackText(option), kind) : null,
        option.fastest ? badge('最快', 'best') : null,
      ]),
      el('div', { class: 'mode__detail muted small' }, optionDetails(option)),
    ]),
    external(option.mapsUrl, '導航', {
      class: 'btn btn--small btn--ghost mode__nav',
      'aria-label': `用 Google 地圖導航（${option.label}）`,
    }),
  ]);
}

export function renderLeg(leg, { groups, number }) {
  const fastest = leg.options.find((option) => option.fastest);
  const best = fastest
    ? el('div', { class: 'leg__best' }, [
      icon(fastest.mode),
      el('span', {}, `最快：${fastest.label}，${minutesText(fastest.travelMin)}，${fastest.arriveAt} 到`),
      leg.feasible === false ? badge('最快的也來不及', 'late') : null,
    ])
    : el('div', { class: 'leg__best muted' }, '這段查不到任何可行的交通方式。');

  return el('article', { class: `leg card${leg.feasible === false ? ' leg--late' : ''}` }, [
    el('header', { class: 'leg__head' }, [
      el('h3', { class: 'leg__title' }, `第 ${number} 段：${leg.from} → ${leg.to}`),
      el('p', { class: 'leg__window muted small' }, windowText(leg)),
      best,
    ]),
    el('div', { class: 'leg__groups' }, groupOptions(leg.options, groups).map((group) => el('section', { class: 'mode-group' }, [
      el('h4', { class: 'mode-group__title' }, group.label),
      el('ul', { class: 'mode-list' }, group.options.map(renderOption)),
    ]))),
  ]);
}
