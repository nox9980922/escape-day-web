/**
 * 密室清單的篩選、排序，以及表單 → API body。純函式，node --test 直接測。
 */

/** filters：{ difficulties: Set, category, tag, players } */
export function filterRooms(rooms, { difficulties = null, category = '', tag = '', players = '' } = {}) {
  const party = Number(players) || 0;
  return rooms.filter((room) => {
    if (difficulties && !difficulties.has(room.difficulty)) return false;
    if (category && room.category !== category) return false;
    if (tag && !room.tags.includes(tag)) return false;
    if (party) {
      // 沒標人數的不排除：不知道不代表不行。
      if (room.playersMin && party < room.playersMin) return false;
      if (room.playersMax && party > room.playersMax) return false;
    }
    return true;
  });
}

/**
 * 依工作室的 Google 評分排序：評分高的在前，同分看評論數；還沒有評分的（沒連到
 * Google 地點、或不在已載入的工作室清單裡）排最後，依工作室、主題名稱。
 * ratings：Map<placeId, { rating, ratingCount }>
 */
export function sortRooms(rooms, ratings = new Map()) {
  const scoreOf = (room) => {
    const found = room.placeId ? ratings.get(room.placeId) : null;
    return found && typeof found.rating === 'number' ? found : null;
  };
  const byName = (a, b) => a.studioName.localeCompare(b.studioName, 'zh-Hant') || a.name.localeCompare(b.name, 'zh-Hant');
  return [...rooms].sort((a, b) => {
    const sa = scoreOf(a);
    const sb = scoreOf(b);
    if (sa && !sb) return -1;
    if (!sa && sb) return 1;
    if (sa && sb) {
      if (sb.rating !== sa.rating) return sb.rating - sa.rating;
      if (sb.ratingCount !== sa.ratingCount) return sb.ratingCount - sa.ratingCount;
    }
    return byName(a, b);
  });
}

const toInt = (value) => {
  const text = String(value ?? '').trim();
  return text === '' ? null : Number(text);
};

/** 表單欄位（全是字串）→ POST/PATCH /api/rooms 的 body（格式見後端 room_input.py）。 */
export function roomBody(values) {
  return {
    county: values.county,
    studioName: values.studioName.trim(),
    name: values.name.trim(),
    category: values.category,
    tags: [...values.tags],
    playersMin: toInt(values.playersMin),
    playersMax: toInt(values.playersMax),
    durationMin: toInt(values.durationMin),
    difficulty: values.difficulty || 'unknown',
    difficultyRaw: values.difficultyRaw.trim(),
    priceFrom: toInt(values.priceFrom),
    address: values.address.trim(),
    placeId: values.placeId || null,
    officialUrl: values.officialUrl.trim(),
    escapeBarUrl: values.escapeBarUrl.trim(),
    sourceUrl: values.sourceUrl.trim(),
    checkedOn: values.checkedOn || null,
    notes: values.notes.trim(),
  };
}

export function pushText(push) {
  if (push >= 100) return '爆';
  if (push <= -10) return '噓多';
  return String(push);
}
