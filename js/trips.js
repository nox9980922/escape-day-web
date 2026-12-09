/**
 * 我的行程：存在伺服器上的行程（只看得到自己的）。打開＝載入成「排行程」的草稿。
 */

import { api } from './api.js';
import { getDraft, setDraft, tripToDraft } from './draft.js';
import { dateText, stampText } from './format.js';
import { clearLastResult } from './planner.js';
import { go } from './route.js';
import { loadCounties, loadRooms } from './store.js';
import { badge, clear, confirmDialog, el, notice, spinner, toast } from './ui.js';

/** 行程裡用到、但不在那個縣市清單裡的密室（例如跨縣市），一間一間補查；查不到的就算了。 */
async function roomsFor(trip) {
  const byId = new Map();
  try {
    for (const room of await loadRooms(trip.county)) byId.set(room.id, room);
  } catch {
    // 清單載不到也能打開，密室名稱會顯示成「密室 #編號」。
  }
  const missing = [...new Set(trip.bookings.map((b) => b.roomId).filter((id) => id && !byId.has(id)))];
  const extra = await Promise.all(missing.map((id) => api(`/api/rooms/${id}`).catch(() => null)));
  for (const room of extra) if (room) byId.set(room.id, room);
  return byId;
}

function endpointText(point) {
  if (!point) return '';
  return point.label || point.address || '（Google 地點）';
}

export function createTripsView({ meta }) {
  const allModes = meta.transport.modes.map((m) => m.key);
  const host = el('div', { 'aria-live': 'polite' }, spinner());
  const node = el('section', { class: 'view view--trips' }, [
    el('h1', {}, '我的行程'),
    el('p', { class: 'muted' }, '按過「儲存」的行程。打開會載入到「排行程」，換掉目前的草稿。'),
    host,
  ]);

  // 刪除後會重載、打開要先補查密室，都可能在上一次還沒回來時又來一次：
  // 只採用最後一次，晚到的舊結果不能蓋掉新的。
  let loadSeq = 0;
  let openSeq = 0;

  async function load() {
    const mine = ++loadSeq;
    clear(host).append(spinner());
    try {
      const [{ trips }, counties] = await Promise.all([api('/api/trips'), loadCounties()]);
      if (mine !== loadSeq) return;
      const names = new Map(counties.map((c) => [c.slug, c.name]));
      clear(host);
      if (!trips.length) {
        host.append(notice('還沒有存過行程。到「排行程」填好之後按「儲存」。'));
        return;
      }
      const editing = getDraft().tripId;
      host.append(el('ul', { class: 'trip-list' }, trips.map((trip) => el('li', { class: 'trip card' }, [
        el('div', { class: 'trip__main' }, [
          el('h3', { class: 'trip__title' }, [
            trip.title || `${names.get(trip.county) || trip.county}的行程`,
            trip.id === editing ? ' ' : null,
            trip.id === editing ? badge('正在編輯', 'best') : null,
          ]),
          el('p', { class: 'small' }, `${dateText(trip.date)}・${names.get(trip.county) || trip.county}・${trip.bookings.length} 場`),
          el('p', { class: 'muted small' }, [
            trip.origin ? `從「${endpointText(trip.origin)}」${trip.origin.departAt} 出發` : '從第一場開始',
            trip.end ? `，最後到「${endpointText(trip.end)}」` : '',
            `。${stampText(trip.updatedAt)} 存的`,
          ]),
        ]),
        el('div', { class: 'trip__actions' }, [
          el('button', { type: 'button', class: 'btn btn--small btn--primary', onClick: () => openTrip(trip) }, '打開'),
          el('button', { type: 'button', class: 'btn btn--small btn--ghost btn--danger', onClick: () => removeTrip(trip) }, '刪除'),
        ]),
      ]))));
    } catch (error) {
      if (mine !== loadSeq) return;
      clear(host).append(notice(error.message, { kind: 'error', action: { label: '重試', onClick: load } }));
    }
  }

  async function openTrip(trip) {
    const draft = getDraft();
    if (draft.dirty && (draft.bookings.length || draft.title) && draft.tripId !== trip.id) {
      const ok = await confirmDialog('「排行程」裡有還沒儲存的草稿，打開這個行程會把它換掉。', { title: '換掉草稿', okLabel: '換掉' });
      if (!ok) return;
    }
    const mine = ++openSeq;
    // 伺服器閒置後第一個請求可能要等半分鐘：慢的時候才提示，快的時候不閃一下。
    const slow = setTimeout(() => toast('載入行程中…（伺服器剛醒來時會比較久）'), 600);
    const roomsById = await roomsFor(trip);
    clearTimeout(slow);
    // 等的時候又按了別的行程，或已經離開這一頁（可能正在「排行程」改草稿）：
    // 這時才把草稿換掉、把人拉走，會蓋掉他剛做的事。
    if (mine !== openSeq || !node.isConnected) return;
    setDraft(tripToDraft(trip, roomsById, allModes), { dirty: false });
    clearLastResult();
    go({ view: 'plan' });
  }

  async function removeTrip(trip) {
    const ok = await confirmDialog(`確定要刪除「${trip.title || dateText(trip.date)}」？刪了就救不回來。`, {
      title: '刪除行程', okLabel: '刪除', danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/trips/${trip.id}`, { method: 'DELETE' });
      const draft = getDraft();
      // 草稿正是這個行程：留著草稿，但它不再對應伺服器上的行程。
      if (draft.tripId === trip.id) setDraft({ ...draft, tripId: null }, { dirty: true });
      toast('已刪除。', 'ok');
      load();
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  load();
  return node;
}
