/**
 * 評論區：Google 評論 3 則、PTT 密室板的心得標題、Dcard 與逃脫吧的連結。
 *
 * ★ Google 評論原文照登：不改字、不摘要，附作者、評論連結與「Google 地圖」標示
 *   （Google 的規定）。後端從 Google 給的最多 5 則裡挑「沒有劇透字眼、有提到這個主題、
 *   字數最多」的 3 則（plan_utils/spoilers.py）。萬一疑似有雷的還是被挑進來（那間店的
 *   評論都在講結局），這裡先模糊，按了才顯示。
 * ★ PTT 只列標題、日期、推文數與標題上的雷度標記，連回 PTT 看原文；本站不讀也不存內文。
 * ★ 逃脫吧的評論不抓、不轉貼、不摘要（它的服務條款禁止），只給連結。
 */

import { api, placeDetails } from './api.js';
import { ratingText } from './format.js';
import { pushText } from './room-data.js';
import { append, badge, clear, el, external, notice, openDialog, spinner } from './ui.js';

const SPOILER_KIND = { 有雷: 'late', 微雷: 'tight', 無雷: 'ok' };

const DECORATIONS = /【[^】]*】|\[[^\]]*\]|［[^］]*］|〔[^〕]*〕|（[^）]*）|\([^)]*\)/g;
const BRACKETS = /[【】[\]［］〔〕（）()]/g;
// 「｜」「|」後面通常是宣傳字，破折號和「-」後面通常是分店名。只有英文字中間、前後沒空白的
// 「-」不切：那可能是店名的一部分（例如 X-Room）。
const SEPARATORS = /\s*[|｜－—–]\s*|\s+-\s+|(?<=[\u3400-\u9fff])\s*-\s*|\s*-\s*(?=[\u3400-\u9fff])/;
// 空白後面最後一個以「店」「館」結尾的詞是分店名，例如「某某 西門旗艦館」「某某 站前店」。
const BRANCH_TAIL = /\s+\S*[店館]$/;
const GENERIC_TAIL = /\s*(?:工作室|密室逃脫|實境解謎|實境遊戲)$/;

function nameCore(segment) {
  let core = segment.replace(/\s+/g, ' ').trim();
  for (let before = ''; before !== core;) {
    before = core;
    core = core.replace(BRANCH_TAIL, '').replace(GENERIC_TAIL, '').trim();
  }
  return core;
}

/**
 * 店名 → 拿去 PTT、Dcard 搜尋的關鍵字。
 *
 * Google 上的店名常加了搜尋用的裝飾，例如「【密室逃脫】某某工作室(當日場次請來電預約)」、
 * 「某某工作室-晴光店」、「某某 西門旗艦館｜劇本遊戲」。整串拿去搜，幾乎不會出現在文章標題
 * 裡。所以拿掉括號和裡面的字，切掉「｜」和「-」後面的宣傳字與分店名，再拿掉結尾的分店名和
 * 「工作室」這類通稱。剩不到 2 個字就換下一段；都不行就改成只拿掉括號符號再試一次（店名
 * 本身在括號裡的情況，例如「【某某】密室逃脫」），還是不行就用原本的名稱。
 */
export function searchKeyword(name) {
  const original = String(name ?? '').replace(/\s+/g, ' ').trim();
  for (const text of [original.replace(DECORATIONS, ' '), original.replace(BRACKETS, ' ')]) {
    for (const segment of text.split(SEPARATORS)) {
      const core = nameCore(segment);
      if ([...core].length >= 2) return core;
    }
  }
  return original;
}

export function dcardSearchUrl(query) {
  return `https://www.dcard.tw/search?query=${encodeURIComponent(query)}`;
}

export function starsText(rating) {
  const n = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

/** Google 的營業時間 → 一句話。closedWeekdays 是 null 代表 Google 上沒寫。 */
export function closedText(closedWeekdays) {
  if (!Array.isArray(closedWeekdays)) return 'Google 上沒寫營業時間，請向店家確認。';
  if (!closedWeekdays.length) return '每天都有營業（依 Google 上的營業時間）。';
  const names = ['日', '一', '二', '三', '四', '五', '六'];
  return `公休：每週${closedWeekdays.map((d) => names[d]).join('、')}（依 Google 上的營業時間）。`;
}

function reviewItem(review) {
  // 模糊只擋眼睛；aria-hidden 讓螢幕閱讀器也先不唸，按了才一起打開。
  const text = el('p', {
    class: `review__text${review.spoiler ? ' is-hidden' : ''}`,
    'aria-hidden': review.spoiler ? 'true' : null,
  }, review.text);
  const reveal = review.spoiler
    ? el('button', {
      type: 'button',
      class: 'btn btn--small review__reveal',
      onClick: () => {
        text.classList.remove('is-hidden');
        text.removeAttribute('aria-hidden');
        reveal.remove();
      },
    }, '這則可能有雷，按了才顯示')
    : null;
  const author = review.author || 'Google 使用者';
  return el('li', { class: 'review' }, [
    el('div', { class: 'review__head' }, [
      review.authorUrl ? external(review.authorUrl, author, { class: 'review__author' }) : el('span', { class: 'review__author' }, author),
      el('span', { class: 'review__stars', title: `${review.rating} 顆星` }, starsText(review.rating)),
      el('span', { class: 'muted small' }, review.when),
      review.mentionsRoom ? badge('有提到這個主題', 'best') : null,
    ]),
    text,
    reveal,
    review.reviewUrl ? external(review.reviewUrl, '在 Google 地圖看這則', { class: 'small' }) : null,
  ]);
}

async function fillGoogle(box, placeId, roomName) {
  box.append(spinner('讀取 Google 評論…'));
  try {
    const data = await placeDetails(placeId, roomName ? [roomName] : []);
    const { place, reviews } = data;
    // append()（ui.js）會略過 null；原生的 box.append(null) 會印出「null」這幾個字。
    append(clear(box), [
      el('p', { class: 'review-place' }, [
        el('strong', {}, place.name),
        ' ',
        el('span', {}, ratingText(place.rating, place.ratingCount)),
        ' ',
        external(place.mapsUrl, '在 Google 地圖看全部評論', { class: 'small' }),
      ]),
      place.status === 'CLOSED_TEMPORARILY' ? notice('Google 顯示這間暫停營業中。', { kind: 'warn' }) : null,
      el('p', { class: 'small' }, closedText(place.closedWeekdays)),
      place.weekdayText?.length
        ? el('details', { class: 'hours small' }, [
          el('summary', {}, '營業時間'),
          el('ul', {}, place.weekdayText.map((line) => el('li', {}, line))),
        ])
        : null,
      reviews.length
        ? el('ol', { class: 'review-list' }, reviews.map(reviewItem))
        : notice('Google 上還沒有文字評論。'),
      el('p', { class: 'attribution' }, `評論來源：${data.attribution}。從 Google 提供的評論裡挑沒有劇透字眼、最詳細的 3 則，原文照登。`),
    ]);
  } catch (error) {
    clear(box);
    box.append(notice(error.message, { kind: 'error' }));
  }
}

function pttItem(item) {
  return el('li', { class: 'ptt' }, [
    el('span', { class: `ptt__push${item.push >= 100 ? ' is-hot' : ''}`, title: '推文數' }, pushText(item.push)),
    el('div', { class: 'ptt__main' }, [
      external(item.url, item.title, { class: 'ptt__title' }),
      el('div', { class: 'muted small' }, [
        item.date,
        item.spoiler ? ' ' : null,
        item.spoiler ? badge(item.spoiler, SPOILER_KIND[item.spoiler]) : null,
      ]),
    ]),
  ]);
}

async function fillPtt(box, query) {
  box.append(spinner('搜尋 PTT…'));
  try {
    const data = await api('/api/ptt', { query: { q: query } });
    clear(box);
    if (data.error) box.append(notice(data.error, { kind: 'warn' }));
    if (data.results.length) {
      box.append(el('ul', { class: 'ptt-list' }, data.results.map(pttItem)));
    } else if (!data.error) {
      box.append(notice(`True-Escape 板搜尋「${query}」沒有結果。`));
    }
    box.append(el('p', { class: 'small' }, [
      external(data.searchUrl, `到 PTT 搜尋「${query}」`),
      '　標題標「有雷」的，點進去前想清楚。',
    ]));
  } catch (error) {
    clear(box);
    box.append(notice(error.message, { kind: 'error' }));
  }
}

/**
 * room：從密室清單點的（有主題名稱）；studio：從 Google 工作室清單點的（只有店）。
 * county：/api/counties 的那一筆，用來給逃脫吧的縣市篩選連結。
 */
export function openReviews({ room = null, studio = null, county = null }) {
  const placeId = room ? room.placeId : studio?.placeId;
  const title = room ? `${room.studioName}・${room.name}` : studio.name;
  // 主題名稱是自己整理的，照原樣搜；店名可能是 Google 上加了裝飾的名稱，先整理成關鍵字。
  const pttQuery = room ? room.name : searchKeyword(studio.name);
  const searchQuery = room ? `${searchKeyword(room.studioName)} ${room.name}` : searchKeyword(studio.name);

  const googleBox = el('div', { class: 'review-box', 'aria-live': 'polite' });
  const pttBox = el('div', { class: 'review-box', 'aria-live': 'polite' });
  if (placeId) {
    fillGoogle(googleBox, placeId, room?.name);
  } else {
    googleBox.append(notice('這間還沒連到 Google 地點。按「編輯」，在「Google 地點」用 Google 找，連上之後就看得到評論、評分與營業時間。'));
  }
  fillPtt(pttBox, pttQuery);

  const elsewhere = el('ul', { class: 'link-list' }, [
    el('li', {}, [external(dcardSearchUrl(searchQuery), `在 Dcard 搜尋「${searchQuery}」`)]),
    room?.escapeBarUrl ? el('li', {}, [external(room.escapeBarUrl, '在逃脫吧看這個主題的評價與心得')]) : null,
    county ? el('li', {}, [
      `逃脫吧・${county.name}：`,
      external(county.escapeBar.intermediate, '中度玩家（中手）'),
      '、',
      external(county.escapeBar.expert, '重度解謎（高手）'),
      '，依評分排序',
    ]) : null,
  ]);

  const box = openDialog({
    title,
    wide: true,
    body: [
      el('section', { class: 'review-section' }, [el('h3', {}, 'Google 評論'), googleBox]),
      el('section', { class: 'review-section' }, [el('h3', {}, 'PTT 密室板（True-Escape）'), pttBox]),
      el('section', { class: 'review-section' }, [
        el('h3', {}, '其他地方'),
        elsewhere,
        el('p', { class: 'muted small' }, '逃脫吧的評論請到逃脫吧看：它的服務條款不允許轉載或用 AI 摘要，所以本站只放連結。'),
      ]),
    ],
    actions: [{ label: '關閉', kind: 'ghost', onClick: () => box.close() }],
  });
  return box;
}
