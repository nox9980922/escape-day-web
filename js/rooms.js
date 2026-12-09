/**
 * 某個縣市的密室：上半部是本站整理的密室主題（預設只看中手、高手，依工作室的 Google
 * 評分排序），下半部是 Google 地圖上這個縣市的密室工作室。
 *
 * ★ 篩選列只建一次，改篩選只重畫清單（不重建輸入欄位）。
 * ★ 工作室清單（含評分）每次瀏覽每個縣市只向後端要一次，只放記憶體：Google 的資料
 *   不能存。多載一頁要多花 Google 查詢，所以要按了才載。
 */

import { api } from './api.js';
import { getDraft, addRoomToDraft } from './draft.js';
import { countText, playersText, priceText, ratingText, roomDurationText, stampText } from './format.js';
import { openReviews } from './reviews.js';
import { openRoomForm } from './room-form.js';
import { filterRooms, sortRooms } from './room-data.js';
import { loadCounties, loadRooms, roomsChanged } from './store.js';
import { badge, clear, confirmDialog, el, external, icon, navLink, notice, select, spinner, toast } from './ui.js';

export const DEFAULT_LEVELS = ['intermediate', 'expert'];
const MAX_STUDIO_PAGES = 3;

const studioCache = new Map(); // county → { pages, promise }

function loadStudios(county, pages) {
  const hit = studioCache.get(county);
  if (hit && hit.pages >= pages) return hit.promise;
  const promise = api(`/api/counties/${encodeURIComponent(county)}/studios`, { query: { pages } });
  studioCache.set(county, { pages, promise });
  promise.catch(() => {
    if (studioCache.get(county)?.promise === promise) studioCache.delete(county);
  });
  return promise;
}

function fact(label, value) {
  return el('div', { class: 'fact' }, [el('dt', {}, label), el('dd', {}, value)]);
}

function button(label, onClick, kind = '') {
  const classes = ['btn', 'btn--small', ...kind.split(' ').filter(Boolean).map((k) => `btn--${k}`)];
  return el('button', { type: 'button', class: classes.join(' '), onClick }, label);
}

function roomCard(room, rating, actions) {
  const level = room.difficultyRaw ? `${room.difficultyLabel}（店家標：${room.difficultyRaw}）` : room.difficultyLabel;
  return el('article', { class: 'room card' }, [
    el('header', { class: 'room__head' }, [
      icon('room'),
      el('div', { class: 'room__title' }, [
        el('h3', { class: 'room__name' }, room.name),
        el('div', { class: 'muted small' }, [
          room.studioName,
          rating ? `・Google ${ratingText(rating.rating, rating.ratingCount)}` : '',
        ]),
      ]),
      badge(level, `level-${room.difficulty}`),
    ]),
    el('dl', { class: 'facts' }, [
      fact('類型', [room.category, ...room.tags].join('・')),
      fact('人數', playersText(room.playersMin, room.playersMax)),
      fact('時數', roomDurationText(room.durationMin)),
      fact('價格', priceText(room.priceFrom)),
      room.address ? fact('地址', room.address) : null,
    ]),
    room.notes ? el('p', { class: 'room__notes small' }, room.notes) : null,
    el('div', { class: 'room__links small' }, [
      room.officialUrl ? external(room.officialUrl, '官網') : null,
      room.escapeBarUrl ? external(room.escapeBarUrl, '逃脫吧') : null,
      room.sourceUrl ? external(room.sourceUrl, `資料來源${room.checkedOn ? `（${room.checkedOn} 查）` : ''}`) : null,
      room.placeId ? null : el('span', { class: 'muted' }, '還沒連到 Google 地點'),
    ]),
    el('div', { class: 'room__actions' }, [
      button('看評論', actions.reviews, 'primary'),
      button('加入行程', actions.add),
      button('編輯', actions.edit, 'ghost'),
      button('刪除', actions.remove, 'ghost danger'),
    ]),
  ]);
}

function studioItem(studio, recorded, actions) {
  return el('li', { class: 'studio' }, [
    icon('room'),
    el('div', { class: 'studio__main' }, [
      external(studio.mapsUrl, studio.name, { class: 'studio__name' }),
      el('div', { class: 'muted small' }, `${ratingText(studio.rating, studio.ratingCount)}・${studio.address}`),
      el('div', { class: 'small' }, [
        recorded ? badge(`本站有 ${recorded} 個主題`, 'ok') : badge('本站還沒有主題資料'),
        studio.status === 'CLOSED_TEMPORARILY' ? badge('暫停營業', 'late') : null,
      ]),
    ]),
    el('div', { class: 'studio__actions' }, [
      studio.website ? external(studio.website, '官網', { class: 'btn btn--small btn--ghost' }) : null,
      button('看評論', actions.reviews),
      button('記一個主題', actions.addRoom, 'ghost'),
    ]),
  ]);
}

export function createCountyView(slug, { meta }) {
  const levels = new Set(DEFAULT_LEVELS);
  let rooms = [];
  let studios = null; // null＝還沒載入
  let studioPages = 1;
  let noMoreStudios = false;
  let county = null;
  let counties = [];
  // 兩份清單都可能在上一次還沒回來時重載（重試、改了密室、多載入一頁）：
  // 只採用最後一次的結果，晚到的舊結果不能蓋掉新的。
  let roomSeq = 0;
  let studioSeq = 0;

  // ---- 骨架（只建一次）
  const heading = el('h1', {}, '');
  const summary = el('p', { class: 'muted' });
  const escapeLinks = el('p', { class: 'small' });

  const levelInputs = meta.vocab.difficulties.map((d) => el('input', {
    type: 'checkbox',
    value: d.key,
    checked: levels.has(d.key),
    onChange: (event) => {
      if (event.target.checked) levels.add(d.key);
      else levels.delete(d.key);
      renderRooms();
    },
  }));
  const categorySelect = select([{ value: '', label: '全部類別' }, ...meta.vocab.categories.map((c) => ({ value: c, label: c }))], {
    'aria-label': '類別',
    onChange: () => renderRooms(),
  });
  const tagSelect = select([{ value: '', label: '全部類型' }, ...meta.vocab.tags.map((t) => ({ value: t, label: t }))], {
    'aria-label': '類型',
    onChange: () => renderRooms(),
  });
  const playersInput = el('input', {
    type: 'number', min: 1, max: 30, inputmode: 'numeric', class: 'num num--3', placeholder: '人數', 'aria-label': '你們幾個人',
    onInput: () => renderRooms(),
  });

  const roomList = el('div', { class: 'room-list', 'aria-live': 'polite' }, spinner());
  const roomCount = el('p', { class: 'muted small' });
  const studioList = el('div', { class: 'studio-list' });
  const moreHost = el('div');

  const node = el('section', { class: 'view view--county' }, [
    el('p', { class: 'crumbs small' }, [navLink({ view: 'home' }, '← 全部縣市')]),
    heading,
    summary,
    escapeLinks,
    el('section', { class: 'block' }, [
      el('div', { class: 'block__head' }, [
        el('h2', {}, '密室主題'),
        el('button', { type: 'button', class: 'btn btn--small', onClick: () => editRoom(null) }, '＋ 新增密室'),
      ]),
      el('div', { class: 'filters' }, [
        el('div', { class: 'chips', role: 'group', 'aria-label': '難度' }, meta.vocab.difficulties.map((d, i) => el('label', { class: 'chip' }, [levelInputs[i], d.label]))),
        categorySelect,
        tagSelect,
        el('label', { class: 'inline small' }, [playersInput, '人']),
      ]),
      roomCount,
      roomList,
    ]),
    el('section', { class: 'block' }, [
      el('div', { class: 'block__head' }, [el('h2', {}, 'Google 地圖上的密室工作室')]),
      el('p', { class: 'muted small' }, '依 Google 評分與評論數排序。「本站有幾個主題」是我們整理的資料；還沒有的，可以按「記一個主題」補上。'),
      studioList,
      moreHost,
      el('p', { class: 'attribution' }, '工作室、評分：Google 地圖'),
    ]),
  ]);

  // ---- 資料
  async function load() {
    try {
      counties = await loadCounties();
      county = counties.find((c) => c.slug === slug);
      if (!county) {
        clear(node).append(notice('沒有這個縣市。'), el('p', {}, [navLink({ view: 'home' }, '回到全部縣市')]));
        return;
      }
      heading.textContent = `${county.name}的密室`;
      document.title = `${county.name}｜${document.title.split('｜').pop()}`;
      summary.textContent = county.scannedAt
        ? `${county.region}・Google 地圖上約 ${countText(county.studioCount)} 間密室工作室（${stampText(county.scannedAt)} 更新）・本站整理了 ${countText(county.roomCount)} 個主題`
        : `${county.region}・Google 地圖上的工作室還沒掃描・本站整理了 ${countText(county.roomCount)} 個主題`;
      clear(escapeLinks).append(
        '在逃脫吧看評價：',
        external(county.escapeBar.intermediate, '中度玩家（中手）'),
        '、',
        external(county.escapeBar.expert, '重度解謎（高手）'),
        '、',
        external(county.escapeBar.all, '全部'),
      );
    } catch (error) {
      clear(roomList).append(notice(error.message, { kind: 'error', action: { label: '重試', onClick: load } }));
      return;
    }
    loadRoomList();
    loadStudioList();
  }

  async function loadRoomList({ refresh = false } = {}) {
    const mine = ++roomSeq;
    clear(roomList).append(spinner());
    try {
      const list = await loadRooms(slug, { refresh });
      if (mine !== roomSeq) return;
      rooms = list;
      renderRooms();
      if (studios) renderStudios(); // 「本站有幾個主題」跟著更新
    } catch (error) {
      if (mine !== roomSeq) return;
      clear(roomList).append(notice(error.message, { kind: 'error', action: { label: '重試', onClick: () => loadRoomList() } }));
    }
  }

  async function loadStudioList() {
    const mine = ++studioSeq;
    clear(moreHost);
    if (!meta.mapsConfigured) {
      clear(studioList).append(notice('伺服器還沒設定 Google 地圖的金鑰，看不到工作室清單與評分。'));
      return;
    }
    clear(studioList).append(spinner('向 Google 查這個縣市的密室工作室…'));
    const before = studios ? studios.length : 0;
    try {
      const data = await loadStudios(slug, studioPages);
      if (mine !== studioSeq) return;
      studios = data.studios;
      // 多載一頁卻沒有多出新的：Google 那邊沒有更多了。
      if (studioPages > 1 && studios.length <= before) noMoreStudios = true;
      renderStudios();
      renderRooms(); // 有評分了，重新排序
    } catch (error) {
      if (mine !== studioSeq) return;
      clear(studioList).append(notice(error.message, { kind: 'error', action: { label: '重試', onClick: loadStudioList } }));
    }
  }

  function ratings() {
    return new Map((studios || []).map((s) => [s.placeId, { rating: s.rating, ratingCount: s.ratingCount }]));
  }

  // ---- 畫面
  function renderRooms() {
    if (!county) return;
    const others = { category: categorySelect.value, tag: tagSelect.value, players: playersInput.value };
    const shown = sortRooms(filterRooms(rooms, { difficulties: levels, ...others }), ratings());
    // 很多官網根本不標難度：被「未標示」擋掉的要說一聲，不然看起來像是沒有資料。
    const unlabeled = levels.has('unknown')
      ? 0
      : filterRooms(rooms, { difficulties: new Set(['unknown']), ...others }).length;
    const rated = ratings();
    roomCount.textContent = rooms.length
      ? [
        `共 ${rooms.length} 個主題，符合篩選的 ${shown.length} 個。`,
        unlabeled ? `另有 ${unlabeled} 個店家沒標難度，勾「未標示」就看得到。` : '',
        '有 Google 評分的排前面（用工作室的評分）。',
      ].join('')
      : '';
    clear(roomList);
    if (!rooms.length) {
      roomList.append(notice(`本站還沒有${county.name}的密室資料。可以按「＋ 新增密室」，或從下面的 Google 工作室清單按「記一個主題」。`));
      return;
    }
    if (!shown.length) {
      roomList.append(notice('沒有符合篩選的密室。試試多勾幾個難度，或清掉類別、類型、人數。'));
      return;
    }
    for (const room of shown) {
      roomList.append(roomCard(room, room.placeId ? rated.get(room.placeId) : null, {
        reviews: () => openReviews({ room, county }),
        add: () => addToTrip(room),
        edit: () => editRoom(room),
        remove: () => removeRoom(room),
      }));
    }
  }

  function renderStudios() {
    clear(studioList);
    clear(moreHost);
    if (!studios.length) {
      studioList.append(notice('Google 地圖上找不到這個縣市的密室工作室。'));
      return;
    }
    const recorded = new Map();
    for (const room of rooms) if (room.placeId) recorded.set(room.placeId, (recorded.get(room.placeId) || 0) + 1);
    studioList.append(el('ul', { class: 'studios' }, studios.map((studio) => studioItem(studio, recorded.get(studio.placeId) || 0, {
      reviews: () => openReviews({ studio, county }),
      addRoom: () => editRoom(null, studio),
    }))));
    if (noMoreStudios) {
      moreHost.append(el('p', { class: 'muted small' }, 'Google 那邊沒有更多了。'));
    } else if (studioPages < MAX_STUDIO_PAGES && studios.length >= 10) {
      const next = studioPages + 1;
      moreHost.append(el('button', {
        type: 'button',
        class: 'btn btn--small btn--ghost',
        onClick: () => {
          studioPages = next;
          loadStudioList();
        },
      }, `多載入一頁（會用掉 ${next} 次 Google 查詢）`));
    }
  }

  // ---- 動作
  async function addToTrip(room) {
    const draft = getDraft();
    if (draft.county && draft.county !== room.county) {
      const current = counties.find((c) => c.slug === draft.county)?.name || draft.county;
      const ok = await confirmDialog(
        `「排行程」目前的縣市是${current}，這間在${county.name}。\n還是要加進去嗎？（跨縣市的交通時間要多留一點）`,
        { okLabel: '加進去' },
      );
      if (!ok) return;
    }
    const result = addRoomToDraft(room, { maxBookings: meta.limits.maxBookings });
    if (result.error) {
      toast(result.error, 'error');
      return;
    }
    toast(`已加入行程（第 ${result.draft.bookings.length} 場）。到「排行程」填預約時間。`, 'ok');
  }

  async function editRoom(room, place = null) {
    const saved = await openRoomForm({ meta, counties, county: slug, room, place });
    if (!saved) return;
    toast(room ? '已儲存修改。' : '已新增。', 'ok');
    await loadRoomList({ refresh: true });
  }

  async function removeRoom(room) {
    const ok = await confirmDialog(
      `確定要刪除「${room.studioName}・${room.name}」？\n密室資料是大家共用的，刪了別人也看不到。已經排進行程的這一場，規劃時會請你重新選一間。`,
      { title: '刪除密室', okLabel: '刪除', danger: true },
    );
    if (!ok) return;
    try {
      await api(`/api/rooms/${room.id}`, { method: 'DELETE' });
      roomsChanged(slug);
      toast('已刪除。', 'ok');
      await loadRoomList({ refresh: true });
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  load();
  return node;
}
