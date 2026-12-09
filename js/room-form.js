/**
 * 新增／修改一間密室（所有登入的人共用同一份密室資料）。
 *
 * ★ 「Google 地點」可以用 Google 找，但選了只記下 place_id（用來查評論、評分、營業時間、
 *   規劃路線）。Google 回來的店名、地址只顯示給你對照，不會自動填進欄位，名稱與地址要
 *   自己打：Google 的規定是除了 place_id 都不能存。
 * ★ 欄位限制跟後端 plan_utils/room_input.py 一致；最後的把關仍然是後端，
 *   它回的錯誤訊息原樣顯示在表單上。
 */

import { api } from './api.js';
import { todayIso } from './format.js';
import { pickPlace } from './place-picker.js';
import { roomBody } from './room-data.js';
import { roomsChanged } from './store.js';
import { clear, el, field, notice, openDialog, select } from './ui.js';

export const MAX_TAGS = 6;

/**
 * place：從 Google 工作室清單點進來時，那一間的資料（只拿 placeId 存，名稱、地址當參考）。
 * 回傳 Promise<存好的密室 | null>
 */
export function openRoomForm({ meta, counties, county = '', room = null, place = null }) {
  return new Promise((resolve) => {
    const vocab = meta.vocab;
    let saved = null;
    let placeId = room?.placeId || place?.placeId || null;
    let placeRef = room ? null : place; // 只用來顯示

    const text = (value, attrs = {}) => el('input', { type: 'text', value: value ?? '', ...attrs });
    const number = (value, attrs = {}) => el('input', {
      type: 'number', inputmode: 'numeric', step: 1, class: 'num num--4', value: value ?? '', ...attrs,
    });
    const url = (value, placeholder) => el('input', { type: 'url', value: value || '', maxlength: 300, placeholder });

    const countySelect = select(counties.map((c) => ({ value: c.slug, label: c.name })), {
      value: room?.county || county,
      required: true,
    });
    const studioName = text(room?.studioName, { maxlength: 60, required: true, placeholder: '工作室（店）的名稱' });
    const name = text(room?.name, { maxlength: 80, required: true, placeholder: '主題名稱' });
    const category = select(vocab.categories.map((c) => ({ value: c, label: c })), { value: room?.category || vocab.categories[0] });
    const tagMessage = el('span', { class: 'field__hint', 'aria-live': 'polite' });
    const tagInputs = vocab.tags.map((tag) => {
      const input = el('input', {
        type: 'checkbox',
        value: tag,
        checked: Boolean(room?.tags.includes(tag)),
        onChange: () => {
          const count = tagInputs.filter((t) => t.checked).length;
          if (count > MAX_TAGS) {
            input.checked = false;
            tagMessage.textContent = `類型標籤最多 ${MAX_TAGS} 個。`;
          } else {
            tagMessage.textContent = '';
          }
        },
      });
      return input;
    });
    const playersMin = number(room?.playersMin, { min: 1, max: 30, 'aria-label': '最少人數' });
    const playersMax = number(room?.playersMax, { min: 1, max: 30, 'aria-label': '最多人數' });
    const durationMin = number(room?.durationMin, { min: 20, max: 300, step: 5 });
    const difficulty = select(vocab.difficulties.map((d) => ({ value: d.key, label: d.label })), { value: room?.difficulty || 'unknown' });
    const difficultyRaw = text(room?.difficultyRaw, { maxlength: 40, placeholder: '例如：★★★★☆、燒腦、3/5' });
    const priceFrom = number(room?.priceFrom, { min: 0, max: 20000, step: 10 });
    const address = text(room?.address, { maxlength: 120, placeholder: '自己打；規劃路線時沒連 Google 地點就用它' });
    const officialUrl = url(room?.officialUrl, 'https://');
    const escapeBarUrl = url(room?.escapeBarUrl, 'https://escape.bar/game/12345');
    const sourceUrl = url(room?.sourceUrl, '你從哪裡看到這些資料');
    const checkedOn = el('input', { type: 'date', value: room?.checkedOn || todayIso() });
    const notes = el('textarea', { rows: 3, maxlength: 500, placeholder: '只記事實，不要寫劇情或解法' });
    notes.value = room?.notes || '';

    const placeBox = el('div', { class: 'place-link' });
    function renderPlace() {
      clear(placeBox);
      if (placeId) {
        placeBox.append(
          el('span', { class: 'small' }, placeRef ? `已連到：${placeRef.name}（${placeRef.address}）` : '已連到 Google 地點'),
          el('button', {
            type: 'button',
            class: 'btn btn--small btn--ghost',
            onClick: () => {
              placeId = null;
              placeRef = null;
              renderPlace();
            },
          }, '取消連結'),
        );
      } else {
        placeBox.append(el('span', { class: 'muted small' }, '還沒連到。連了才看得到評論、評分、營業時間，規劃路線也比較準。'));
      }
      placeBox.append(el('button', {
        type: 'button',
        class: 'btn btn--small',
        onClick: async () => {
          const query = [studioName.value.trim(), address.value.trim()].filter(Boolean).join(' ');
          const county = counties.find((c) => c.slug === countySelect.value);
          const picked = await pickPlace({
            query: query || `密室逃脫 ${county?.name || ''}`.trim(),
            county: countySelect.value,
            title: '用 Google 找這間工作室',
          });
          if (picked) {
            placeId = picked.placeId;
            placeRef = picked;
            renderPlace();
          }
        },
      }, placeId ? '重新找' : '用 Google 找'));
    }
    renderPlace();

    const errorBox = el('div', { 'aria-live': 'polite' });

    const body = el('div', { class: 'form-grid' }, [
      field('縣市', countySelect),
      field('工作室名稱', studioName),
      field('主題名稱', name),
      field('類別', category),
      el('fieldset', { class: 'field field--wide' }, [
        el('legend', { class: 'field__label' }, `類型標籤（最多 ${MAX_TAGS} 個）`),
        el('div', { class: 'chips' }, tagInputs.map((input) => el('label', { class: 'chip' }, [input, input.value]))),
        tagMessage,
      ]),
      el('div', { class: 'field' }, [
        el('span', { class: 'field__label' }, '人數'),
        el('div', { class: 'inline' }, [playersMin, el('span', {}, '到'), playersMax, el('span', {}, '人')]),
      ]),
      field('時數（分鐘）', durationMin),
      field('難度', difficulty, '依工作室自己的標示換算；沒標就選「未標示」。'),
      field('工作室標的難度（原文）', difficultyRaw),
      field('最低價格（每人，元）', priceFrom),
      field('地址', address),
      el('div', { class: 'field field--wide' }, [el('span', { class: 'field__label' }, 'Google 地點'), placeBox]),
      field('官網', officialUrl),
      field('逃脫吧網址', escapeBarUrl, '只放連結；逃脫吧的評論不轉貼。'),
      field('資料來源', sourceUrl),
      field('查詢日期', checkedOn),
      el('label', { class: 'field field--wide' }, [el('span', { class: 'field__label' }, '備註'), notes]),
      errorBox,
    ]);

    const actions = (busy) => [
      { label: '取消', kind: 'ghost', disabled: busy, onClick: () => box.close() },
      { label: busy ? '儲存中…' : (room ? '儲存修改' : '新增'), kind: 'primary', disabled: busy, onClick: save },
    ];

    const box = openDialog({
      title: room ? `修改：${room.studioName}・${room.name}` : '新增一間密室',
      wide: true,
      body,
      actions: actions(false),
      onClose: () => resolve(saved),
    });

    async function save() {
      clear(errorBox);
      const values = {
        county: countySelect.value,
        studioName: studioName.value,
        name: name.value,
        category: category.value,
        tags: tagInputs.filter((t) => t.checked).map((t) => t.value),
        playersMin: playersMin.value,
        playersMax: playersMax.value,
        durationMin: durationMin.value,
        difficulty: difficulty.value,
        difficultyRaw: difficultyRaw.value,
        priceFrom: priceFrom.value,
        address: address.value,
        placeId,
        officialUrl: officialUrl.value,
        escapeBarUrl: escapeBarUrl.value,
        sourceUrl: sourceUrl.value,
        checkedOn: checkedOn.value,
        notes: notes.value,
      };
      const missing = [];
      if (!values.county) missing.push('縣市');
      if (!values.studioName.trim()) missing.push('工作室名稱');
      if (!values.name.trim()) missing.push('主題名稱');
      if (missing.length) {
        errorBox.append(notice(`請填：${missing.join('、')}。`, { kind: 'error' }));
        return;
      }
      box.setActions(actions(true));
      try {
        const payload = roomBody(values);
        saved = room
          ? await api(`/api/rooms/${room.id}`, { method: 'PATCH', body: payload })
          : await api('/api/rooms', { method: 'POST', body: payload });
        roomsChanged(payload.county);
        if (room && room.county !== payload.county) roomsChanged(room.county);
        box.close();
      } catch (error) {
        box.setActions(actions(false));
        errorBox.append(notice(error.message, { kind: 'error' }));
      }
    }

    (room ? name : studioName).focus();
  });
}
