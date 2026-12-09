/**
 * 圖示的大小規則：密室與住宿是主角，用大圖示；美食、出發地、終點、交通方式一律用
 * 小圖示，而且在地圖上疊在主角下面。行程時間軸、地圖標記、圖例都從這裡讀。
 *
 * ★ 規則：任何不是密室、住宿的圖示，都不能大於或等於密室與住宿的圖示，在地圖上也
 *   不能蓋在它們上面。tests/markers.test.mjs 會檢查這一份，以及 style.css 的
 *   --marker-lg / --marker-sm 跟這裡的數字一致。
 * ★ 密室再疊在住宿上面：推薦的住宿常常就在最後一場旁邊（走路幾分鐘），同一層的話，
 *   後畫的住宿會把那一場的密室圖示整個蓋住。
 * ★ 圖示用 emoji 放在固定大小的圓裡，大小由圓決定，不靠字型大小。
 */

export const SIZES = { lg: 40, sm: 24 };

export const PRIMARY = ['room', 'stay'];

export const KINDS = {
  room: { size: 'lg', z: 40, glyph: '🗝️', label: '密室' },
  stay: { size: 'lg', z: 30, glyph: '🛏️', label: '住宿' },
  origin: { size: 'sm', z: 20, glyph: '🚩', label: '出發地' },
  end: { size: 'sm', z: 20, glyph: '🏁', label: '終點' },
  food: { size: 'sm', z: 10, glyph: '🍜', label: '美食' },
  scooter: { size: 'sm', z: 0, glyph: '🛵', label: '機車' },
  drive: { size: 'sm', z: 0, glyph: '🚗', label: '開車' },
  'shared-scooter': { size: 'sm', z: 0, glyph: '🛴', label: '共享機車' },
  mrt: { size: 'sm', z: 0, glyph: '🚇', label: '捷運' },
  bus: { size: 'sm', z: 0, glyph: '🚌', label: '公車' },
  tra: { size: 'sm', z: 0, glyph: '🚆', label: '火車' },
  hsr: { size: 'sm', z: 0, glyph: '🚄', label: '高鐵' },
  walk: { size: 'sm', z: 0, glyph: '🚶', label: '步行' },
};

/** 地圖圖例要列的種類（交通方式不畫在地圖上）。 */
export const MAP_KINDS = ['room', 'stay', 'food', 'origin', 'end'];

export function sizeOf(kind) {
  const meta = KINDS[kind];
  return meta ? SIZES[meta.size] : SIZES.sm;
}

export function zOf(kind) {
  return KINDS[kind]?.z ?? 0;
}
