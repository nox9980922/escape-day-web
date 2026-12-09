/**
 * 用 Google 找地點（出發地、終點、自己輸入的密室、密室資料的 Google 地點欄位）。
 *
 * ★ 選了之後呼叫端只記下 place_id。顯示出來的 Google 名稱與地址只是讓你確認，
 *   不會寫進欄位、不會存（Google 的規定：除了 place_id 都不能存）。
 * ★ 每搜尋一次算 1 次 Google 查詢（後端會扣每人每日額度），所以不做「邊打邊搜」。
 */

import { api } from './api.js';
import { clear, el, notice, openDialog, spinner } from './ui.js';

/** 回傳 Promise<{ placeId, name, address, location, query } | null> */
export function pickPlace({ query = '', county = '', title = '用 Google 找地點' } = {}) {
  return new Promise((resolve) => {
    let picked = null;
    const input = el('input', {
      type: 'search',
      value: query,
      placeholder: '例如：台南車站、某某密室工作室',
      'aria-label': '要找的地點',
      onKeydown: (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          search();
        }
      },
    });
    const results = el('div', { class: 'picker__results', 'aria-live': 'polite' });
    const box = openDialog({
      title,
      body: [
        el('div', { class: 'picker__row' }, [
          input,
          el('button', { type: 'button', class: 'btn btn--primary', onClick: () => search() }, '搜尋'),
        ]),
        el('p', { class: 'muted small' }, '每搜尋一次算 1 次 Google 查詢。選了之後只記下 Google 的地點編號，欄位裡仍是你自己打的字。'),
        results,
        el('p', { class: 'attribution' }, '地點資料：Google 地圖'),
      ],
      onClose: () => resolve(picked),
    });

    async function search() {
      const q = input.value.trim();
      clear(results);
      if (q.length < 2) {
        results.append(notice('至少打兩個字。'));
        return;
      }
      results.append(spinner('搜尋中…'));
      try {
        const data = await api('/api/places/search', { query: { q, county } });
        clear(results);
        if (!data.results.length) {
          results.append(notice('找不到，換個說法試試（加上縣市或路名）。'));
          return;
        }
        for (const place of data.results) {
          results.append(el('div', { class: 'picker__item' }, [
            el('div', {}, [el('strong', {}, place.name), el('div', { class: 'muted small' }, place.address)]),
            el('button', {
              type: 'button',
              class: 'btn btn--small',
              onClick: () => {
                picked = { ...place, query: q };
                box.close();
              },
            }, '就是這裡'),
          ]));
        }
      } catch (error) {
        clear(results);
        results.append(notice(error.message, { kind: 'error' }));
      }
    }

    input.focus();
  });
}
