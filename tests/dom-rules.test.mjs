// 兩條硬規則：
//   1. DOM 一律用 createElement＋textContent 建，不用 innerHTML 之類把字串當 HTML 的寫法
//      （畫面上的字大多來自 Google、PTT 與使用者輸入）。
//   2. 模組載入時不碰 document／window（只有入口 main.js 與 site-config.js 例外），
//      所以每個模組都能在 node 裡 import 來測。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { list, read } from './helpers.mjs';

const modules = list('js').filter((f) => f.endsWith('.js'));

test('沒有 innerHTML、outerHTML、insertAdjacentHTML、document.write', () => {
  for (const file of modules) {
    const source = read(`js/${file}`);
    // 註解裡提到這些字可以（ui.js 的檔頭就在說為什麼不用），真的用到才算。
    assert.doesNotMatch(source, /\.(innerHTML|outerHTML)\b|\.insertAdjacentHTML\(|document\.write\(/, file);
  }
});

test('沒有 eval 或用字串建函式', () => {
  for (const file of modules) {
    const source = read(`js/${file}`);
    assert.doesNotMatch(source, /\beval\(|new Function\(/, file);
  }
});

for (const file of modules.filter((f) => !['main.js', 'site-config.js'].includes(f))) {
  test(`${file} 在沒有瀏覽器的環境也能載入`, async () => {
    await import(`../js/${file}`);
  });
}
