// 隱私權說明、使用條款：純文字頁，沒有程式；Google 地圖要求的條款連結都在。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { read } from './helpers.mjs';

for (const page of ['privacy.html', 'terms.html']) {
  test(`${page}：沒有程式，自己帶一層更嚴的 CSP`, () => {
    const html = read(page);
    assert.doesNotMatch(html, /<script\b/i);
    assert.doesNotMatch(html, /\son[a-z]+=/i);
    assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
    assert.match(html, /<html lang="zh-Hant">/);
  });
}

test('使用條款連到 Google 地圖附加條款與 Google 隱私權政策', () => {
  const html = read('terms.html');
  assert.ok(html.includes('https://maps.google.com/help/terms_maps.html'));
  assert.ok(html.includes('https://www.google.com/policies/privacy'));
});

test('隱私權說明提到 Google 的內容只存 place_id', () => {
  const html = read('privacy.html');
  assert.ok(html.includes('place_id'));
  assert.ok(html.includes('https://www.google.com/policies/privacy'));
});
