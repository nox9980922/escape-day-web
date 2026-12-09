/**
 * 共用的畫面元件：el / clear / icon / toast / 對話框 / 外部連結。
 *
 * ★ DOM 一律用 createElement＋textContent 建，不用 innerHTML。畫面上的字有一大半來自
 *   Google、PTT 與使用者輸入，用 innerHTML 等於把它們當成 HTML 執行。
 * ★ 連結只接受 http(s)、mailto 與站內網址（safeHref），javascript: 之類的一律不設，
 *   那個 <a> 就只是一段不能點的字。
 * ★ 這一支載入時不碰 document，所以 node --test 也能 import 用到它的模組。
 */

import { KINDS } from './marker-style.js';
import { go, hrefFor } from './route.js';

const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const BOOLEAN_PROPS = new Set(['hidden', 'disabled', 'checked', 'selected', 'required', 'multiple', 'open']);

export function safeHref(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return null;
  if ((text.startsWith('/') && !text.startsWith('//')) || text.startsWith('?') || text.startsWith('#')) return text;
  try {
    const url = new URL(text);
    return SAFE_PROTOCOLS.has(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * el('button', { class: 'btn', onClick: fn, disabled: true }, ['文字', otherNode])
 * 屬性名稱 on 開頭的是事件；值是 null / undefined / false 的屬性不設。
 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null) continue;
    if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'class') {
      if (value) node.className = value;
    } else if (BOOLEAN_PROPS.has(key)) {
      node[key] = Boolean(value);
    } else if (key === 'value') {
      node.value = String(value);
    } else if (key === 'href') {
      const href = safeHref(value);
      if (href) node.setAttribute('href', href);
    } else if (value !== false) {
      node.setAttribute(key, value === true ? '' : String(value));
    }
  }
  return append(node, children);
}

/**
 * 把 children 接到 node 後面：陣列（包幾層都可以）攤平，null / undefined / false / '' 略過，
 * 數字照印（0 也是內容）。
 * ★ 有可能是陣列或 null 的東西不要直接交給原生的 node.append()：null 會印成「null」，
 *   陣列會印成「[object HTMLParagraphElement],…」，而且不會有任何錯誤訊息。
 *   只攤平一層也不夠：[標題, list.map(...)] 裡面那一層一樣會被印成字。
 */
export function append(node, children) {
  for (const child of [children].flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === '') continue;
    node.append(child instanceof Node ? child : String(child));
  }
  return node;
}

export function clear(node) {
  node.replaceChildren();
  return node;
}

/**
 * 站內連結：一般點擊不重新載入頁面（go() 換網址、通知 main.js 換畫面）；
 * Ctrl／Cmd／中鍵點擊照瀏覽器原本的行為開新分頁。
 */
export function navLink(route, text, attrs = {}) {
  return el('a', {
    ...attrs,
    href: hrefFor(route),
    onClick: (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      go(route);
    },
  }, text);
}

/** 開新分頁的外部連結。網址不安全時只留文字。 */
export function external(href, text, attrs = {}) {
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer', ...attrs }, text);
}

/** 圓形圖示。大小由 marker-style.js 決定（密室、住宿大，其他小），text 可以換成編號。 */
export function icon(kind, { text, title } = {}) {
  const meta = KINDS[kind] || KINDS.food;
  return el('span', {
    class: `icon icon--${meta.size} icon--${kind}`,
    'aria-hidden': title ? null : 'true',
    title,
  }, text ?? meta.glyph);
}

export function spinner(text = '載入中…') {
  return el('div', { class: 'spinner', role: 'status' }, [el('span', { class: 'spinner__dot', 'aria-hidden': 'true' }), text]);
}

export function notice(message, { kind = 'info', action } = {}) {
  return el('div', { class: `notice notice--${kind}`, role: kind === 'error' ? 'alert' : null }, [
    el('span', {}, message),
    action ? el('button', { type: 'button', class: 'btn btn--small btn--ghost', onClick: action.onClick }, action.label) : null,
  ]);
}

export function badge(text, kind = '') {
  return el('span', { class: `badge${kind ? ` badge--${kind}` : ''}` }, text);
}

// ---------------------------------------------------------------- toast

let toastHost = null;

export function toast(message, kind = 'info') {
  if (!toastHost) {
    toastHost = el('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastHost);
  }
  const item = el('div', { class: `toast toast--${kind}` }, message);
  toastHost.append(item);
  setTimeout(() => item.remove(), kind === 'error' ? 8000 : 4000);
}

// ---------------------------------------------------------------- 對話框

/**
 * 原生 <dialog>：焦點鎖在裡面、Esc 關閉、背景不能點，這些瀏覽器都做好了。
 * actions 是 [{ label, kind, onClick }]，回傳 { close, setActions, body }。
 */
export function openDialog({ title, body, actions = [], wide = false, onClose } = {}) {
  const footer = el('div', { class: 'dialog__actions' });
  const content = el('div', { class: 'dialog__body' }, body);
  const dialog = el('dialog', { class: `dialog${wide ? ' dialog--wide' : ''}`, 'aria-label': title }, [
    el('div', { class: 'dialog__head' }, [
      el('h2', { class: 'dialog__title' }, title),
      el('button', { type: 'button', class: 'dialog__close', 'aria-label': '關閉', onClick: () => close() }, '×'),
    ]),
    content,
    footer,
  ]);

  let closed = false;
  function close(value) {
    if (closed) return;
    closed = true;
    dialog.close();
    dialog.remove();
    onClose?.(value);
  }
  function setActions(list) {
    clear(footer);
    for (const action of list) {
      footer.append(el('button', {
        type: 'button',
        class: `btn${action.kind ? ` btn--${action.kind}` : ''}`,
        disabled: action.disabled,
        onClick: action.onClick,
      }, action.label));
    }
    footer.hidden = list.length === 0;
  }

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  setActions(actions);
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, close, setActions, body: content };
}

export function confirmDialog(message, { title = '確認', okLabel = '確定', danger = false } = {}) {
  return new Promise((resolve) => {
    const box = openDialog({
      title,
      body: el('p', { class: 'pre-line' }, message),
      onClose: (value) => resolve(value === true),
      actions: [
        { label: '取消', kind: 'ghost', onClick: () => box.close(false) },
        { label: okLabel, kind: danger ? 'danger' : 'primary', onClick: () => box.close(true) },
      ],
    });
  });
}

export function alertDialog(title, message) {
  return new Promise((resolve) => {
    const box = openDialog({
      title,
      body: el('p', { class: 'pre-line' }, message),
      onClose: () => resolve(),
      actions: [{ label: '知道了', kind: 'primary', onClick: () => box.close() }],
    });
  });
}

/** 一個 label＋欄位＋說明的組合。 */
export function field(label, control, hint) {
  return el('label', { class: 'field' }, [
    el('span', { class: 'field__label' }, label),
    control,
    hint ? el('span', { class: 'field__hint' }, hint) : null,
  ]);
}

export function select(options, { value = '', ...attrs } = {}) {
  const node = el('select', attrs, options.map((o) => el('option', { value: o.value }, o.label)));
  node.value = value;
  return node;
}
