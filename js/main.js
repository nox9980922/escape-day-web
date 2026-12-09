/**
 * 入口：外框（標題、導覽、使用者）、登入檢查、依網址切換畫面。
 *
 *   ?（沒有 view）        縣市總覽      counties.js
 *   ?view=county&county=  某縣市的密室  rooms.js
 *   ?view=plan            排行程        planner.js
 *   ?view=trips           我的行程      trips.js
 *
 * ★ 換畫面用 history.pushState（route.js），不重新載入頁面；上一頁、下一頁走 popstate。
 * ★ 任何請求回 401（登入失效）→ api.js 清掉 token → 這裡回到登入畫面並說明原因。
 */

import { clearApiCaches, onUnauthorized } from './api.js';
import { forgetUser, getUser, logout, onAuthChange, renderLogin, restoreSession } from './auth.js';
import { createHomeView } from './counties.js';
import { STORAGE_KEY as DRAFT_KEY, getDraft, reloadDraft } from './draft.js';
import { isMock, siteName } from './env.js';
import { clearLastResult, createPlannerView } from './planner.js';
import { createCountyView } from './rooms.js';
import { currentRoute } from './route.js';
import { loadMeta, resetStore } from './store.js';
import { createTripsView } from './trips.js';
import { clear, el, external, navLink, notice, spinner } from './ui.js';

const app = document.getElementById('app');
let shell = null;
let loginReason = '';
let renderSeq = 0;

function buildShell(user) {
  const navItems = [
    { view: 'home', text: '找密室', route: { view: 'home' } },
    { view: 'plan', text: '排行程', route: { view: 'plan' } },
    { view: 'trips', text: '我的行程', route: { view: 'trips' } },
  ];
  const links = navItems.map((item) => ({ ...item, node: navLink(item.route, item.text, { class: 'nav__link' }) }));
  const planCount = el('span', { class: 'nav__count', hidden: true });
  links[1].node.append(planCount);

  const banner = el('div', { class: 'banner-host' });
  const main = el('main', { class: 'main', id: 'main' });
  const header = el('header', { class: 'topbar' }, [
    el('div', { class: 'topbar__inner' }, [
      navLink({ view: 'home' }, siteName(), { class: 'brand' }),
      el('nav', { class: 'nav', 'aria-label': '主要' }, links.map((l) => l.node)),
      el('div', { class: 'user' }, [
        el('span', { class: 'user__name small', title: user.email }, user.name || user.email),
        el('button', { type: 'button', class: 'btn btn--small btn--ghost', onClick: () => logout() }, '登出'),
      ]),
    ]),
  ]);
  const footer = el('footer', { class: 'footer small muted' }, [
    el('span', {}, `${siteName()}・私人網站`),
    external('/privacy.html', '隱私權說明'),
    external('/terms.html', '使用條款'),
    el('span', {}, '地點、評分、路線：Google 地圖'),
  ]);
  clear(app).append(header, banner, main, footer);

  return {
    main,
    banner,
    setActive(view) {
      for (const link of links) {
        const active = link.view === view || (view === 'county' && link.view === 'home');
        if (active) link.node.setAttribute('aria-current', 'page');
        else link.node.removeAttribute('aria-current');
      }
    },
    setPlanCount(n) {
      planCount.textContent = String(n);
      planCount.hidden = !n;
    },
  };
}

function syncBanner(meta) {
  clear(shell.banner);
  if (isMock()) {
    shell.banner.append(notice('示範模式（?mock=1）：資料、店名、評論都是假的；新增或修改的東西，重新整理就不見。', { kind: 'warn' }));
  }
  if (!meta.mapsConfigured) {
    shell.banner.append(notice('伺服器還沒設定 Google 地圖的金鑰：工作室清單、評論、路線規劃都暫時不能用。', { kind: 'warn' }));
  }
}

function showLogin() {
  shell = null;
  document.title = siteName();
  renderLogin(app, { reason: loginReason });
  loginReason = '';
}

async function render({ scroll = false } = {}) {
  const mine = ++renderSeq;
  const user = getUser();
  if (!user) {
    showLogin();
    return;
  }
  shell ??= buildShell(user);
  const route = currentRoute();
  shell.setActive(route.view);
  shell.setPlanCount(getDraft().bookings.length);
  clear(shell.main).append(spinner());

  let meta;
  try {
    meta = await loadMeta();
  } catch (error) {
    if (mine !== renderSeq || !shell) return;
    clear(shell.main).append(notice(error.message, { kind: 'error', action: { label: '重試', onClick: () => render() } }));
    return;
  }
  if (mine !== renderSeq || !shell) return;
  syncBanner(meta);

  document.title = siteName();
  let view;
  if (route.view === 'county' && route.county) {
    view = createCountyView(route.county, { meta });
  } else if (route.view === 'plan') {
    document.title = `排行程｜${siteName()}`;
    view = createPlannerView({ meta });
  } else if (route.view === 'trips') {
    document.title = `我的行程｜${siteName()}`;
    view = createTripsView({ meta });
  } else {
    view = createHomeView({ meta });
  }
  clear(shell.main).append(view);
  if (scroll) window.scrollTo(0, 0);
}

/** 開頁時問後端「我是誰」。伺服器閒置後第一次開可能要等，失敗了可以重試。 */
async function start() {
  clear(app).append(el('div', { class: 'boot' }, spinner('連線中…')));
  try {
    await restoreSession();
  } catch (error) {
    clear(app).append(el('div', { class: 'boot' }, notice(error.message, {
      kind: 'error',
      action: { label: '重試', onClick: () => start() },
    })));
    return;
  }
  render();
}

onUnauthorized(() => {
  loginReason = '登入已經失效（太久沒用，或在別的地方登出了），請重新登入。';
  forgetUser();
});
onAuthChange((user) => {
  if (!user) {
    resetStore();
    clearApiCaches();
    clearLastResult(); // 上一位的規劃結果（含 Google 的資料）；還在算的那次也作廢
  }
  render({ scroll: true });
});
window.addEventListener('popstate', () => render());
window.addEventListener('routechange', () => render({ scroll: true }));
// 草稿的場次數（導覽列「排行程」旁的數字）：這一頁改的（draftchange）、別的分頁改的（storage）。
const syncPlanCount = () => shell?.setPlanCount(getDraft().bookings.length);
window.addEventListener('draftchange', syncPlanCount);
window.addEventListener('storage', (event) => {
  if (event.key !== DRAFT_KEY) return;
  reloadDraft();
  syncPlanCount();
});

start();
