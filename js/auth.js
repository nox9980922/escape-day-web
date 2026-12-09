/**
 * Google 登入與登入狀態。
 *
 * 流程：Google Identity Services（GIS）的按鈕給一個 credential（ID token）→
 * POST /auth/login → 後端驗證、查白名單 → 回 session token → 存在 localStorage，
 * 之後每個請求由 api.js 帶在 Authorization 標頭。
 *
 * ★ 白名單外的帳號，後端回 403 與一句說明（要請架站的人加進 ALLOWED_EMAILS），
 *   這裡原樣顯示在登入按鈕下面。
 * ★ ?mock=1 時不用真的登入：直接用假資料裡的示範使用者。
 */

import { api, getToken, setToken } from './api.js';
import { googleClientId, isLocal, isMock, siteName } from './env.js';
import { clear, el, external } from './ui.js';

let user = null;
const listeners = new Set();

export function getUser() {
  return user;
}

export function onAuthChange(listener) {
  listeners.add(listener);
}

function setUser(next) {
  user = next;
  for (const listener of listeners) listener(user);
}

/** 開頁時：有 token 就問後端「我是誰」。token 過期（401）就當作沒登入。 */
export async function restoreSession() {
  if (!isMock() && !getToken()) return null;
  try {
    const data = await api('/auth/me');
    user = data.user;
  } catch (error) {
    if (error.status !== 401) throw error;
    user = null;
  }
  return user;
}

/** 後端說登入失效（401）時：token 已經由 api.js 清掉，這裡只把畫面切回登入。 */
export function forgetUser() {
  if (user) setUser(null);
}

export async function logout() {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch {
    // 登出失敗也照樣清掉本機的 token：最壞情況是後端那一筆 session 閒置到期。
  }
  setToken('');
  window.google?.accounts?.id?.disableAutoSelect?.();
  setUser(null);
}

function waitForGoogle(timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const check = () => {
      if (window.google?.accounts?.id) resolve(window.google.accounts.id);
      else if (Date.now() - started > timeoutMs) reject(new Error('timeout'));
      else setTimeout(check, 100);
    };
    check();
  });
}

/** 登入畫面。登入成功後由 onAuthChange 的監聽者（main.js）切換畫面。 */
export function renderLogin(container, { reason = '' } = {}) {
  clear(container);
  const message = el('p', { class: 'login__message', role: 'alert' }, reason);
  const buttonHost = el('div', { class: 'login__button' });
  container.append(el('section', { class: 'login card' }, [
    el('h1', { class: 'login__title' }, siteName()),
    el('p', {}, '找評價高的中手、高手密室，把一天幾場排成行程：每段路比較七種交通方式、標出最快與來不來得及，順便推薦沿路美食與住宿。'),
    el('p', { class: 'muted' }, '這是私人網站，只有白名單裡的 Google 帳號可以登入。'),
    buttonHost,
    message,
    el('p', { class: 'muted small' }, [
      '登入即表示同意',
      external('/terms.html', '使用條款'),
      '與',
      external('/privacy.html', '隱私權說明'),
      '。',
    ]),
  ]));

  if (isMock()) {
    buttonHost.append(el('button', {
      type: 'button',
      class: 'btn btn--primary',
      onClick: async () => setUser((await api('/auth/me')).user),
    }, '進入示範模式'));
    return;
  }

  const clientId = googleClientId();
  if (!clientId) {
    message.textContent = isLocal()
      ? '還沒設定 Google 登入。本機可以在網址加 ?googleClientId=<本機測試用的 Client ID>，或加 ?mock=1 用假資料看介面。'
      : '這個網站還沒設定 Google 登入（index.html 的 __GOOGLE_CLIENT_ID__）。';
    return;
  }

  waitForGoogle().then((gis) => {
    gis.initialize({
      client_id: clientId,
      callback: (response) => onCredential(response, message),
      auto_select: false,
      cancel_on_tap_outside: true,
    });
    gis.renderButton(buttonHost, { theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', locale: 'zh-TW' });
  }).catch(() => {
    message.textContent = 'Google 登入元件載入失敗。請檢查網路或關掉擋廣告的擴充功能後重新整理。';
  });
}

async function onCredential(response, message) {
  message.textContent = '登入中…';
  try {
    const data = await api('/auth/login', { method: 'POST', body: { credential: response.credential } });
    setToken(data.token);
    message.textContent = '';
    setUser(data.user);
  } catch (error) {
    message.textContent = error.message;
  }
}
