// index.html 的設定、_headers 的 CSP、部署設定彼此要對得上。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csp, list, read, siteConfig } from './helpers.mjs';

const KEYS = ['__ESCAPE_DAY_SITE_NAME__', '__ESCAPE_DAY_API_HOST__', '__GOOGLE_CLIENT_ID__', '__GOOGLE_MAPS_KEY__', '__GOOGLE_MAP_ID__'];

test('site-config 有五個設定，site-config.js 每個都會讀', () => {
  const config = siteConfig();
  assert.deepEqual(Object.keys(config).sort(), [...KEYS].sort());
  const loader = read('js/site-config.js');
  for (const key of KEYS) assert.ok(loader.includes(key), `site-config.js 沒有讀 ${key}`);
});

test('index.html 沒有行內程式（每個 <script> 都是外部檔案或 JSON）', () => {
  const html = read('index.html').replace(/<!--[\s\S]*?-->/g, ''); // 註解裡提到 <script> 不算
  const tags = html.match(/<script\b[^>]*>/g);
  assert.ok(tags.length >= 3);
  for (const tag of tags) {
    assert.ok(/\bsrc=/.test(tag) || /type="application\/json"/.test(tag), `行內程式：${tag}`);
  }
  assert.doesNotMatch(html, /\son[a-z]+=/i, '不能有 onclick= 之類的行內事件');
});

test('後端主機在 connect-src 裡', () => {
  const host = siteConfig().__ESCAPE_DAY_API_HOST__;
  assert.match(host, /^https:\/\//);
  assert.ok(csp()['connect-src'].includes(host), `connect-src 少了 ${host}`);
});

test('script-src 沒有 unsafe-inline，但有 Google 登入與 Google 地圖', () => {
  const scripts = csp()['script-src'];
  assert.ok(!scripts.includes("'unsafe-inline'"));
  for (const source of ["'self'", 'https://accounts.google.com/gsi/client', 'https://*.googleapis.com', 'https://*.gstatic.com', '*.google.com']) {
    assert.ok(scripts.includes(source), `script-src 少了 ${source}`);
  }
});

test('Google 登入元件要的四條都在', () => {
  const policy = csp();
  assert.ok(policy['script-src'].includes('https://accounts.google.com/gsi/client'));
  assert.ok(policy['style-src'].includes('https://accounts.google.com/gsi/style'));
  assert.ok(policy['frame-src'].includes('https://accounts.google.com/gsi/'));
  assert.ok(policy['connect-src'].includes('https://accounts.google.com/gsi/'));
});

test('Google 地圖要的主機都在（照 Google 的 CSP 文件）', () => {
  const policy = csp();
  for (const source of ['https://*.googleapis.com', 'https://*.gstatic.com', '*.google.com', 'data:', 'blob:']) {
    assert.ok(policy['connect-src'].includes(source), `connect-src 少了 ${source}`);
  }
  for (const source of ['data:', 'https://*.googleapis.com', 'https://*.gstatic.com', '*.google.com', '*.googleusercontent.com']) {
    assert.ok(policy['img-src'].includes(source), `img-src 少了 ${source}`);
  }
  assert.ok(policy['frame-src'].includes('*.google.com'));
  assert.ok(policy['worker-src'].includes('blob:'));
  assert.ok(policy['font-src'].includes('https://fonts.gstatic.com'));
});

test('CSP 的其他防線', () => {
  const policy = csp();
  assert.deepEqual(policy['default-src'], ["'self'"]);
  assert.deepEqual(policy['object-src'], ["'none'"]);
  assert.deepEqual(policy['frame-ancestors'], ["'none'"]);
  assert.deepEqual(policy['base-uri'], ["'self'"]);
});

test('.assetsignore 不會把開發用的東西部署出去', () => {
  const ignored = read('.assetsignore').split(/\r?\n/).map((l) => l.trim());
  for (const name of ['dev', 'tests', 'README.md', 'wrangler.jsonc', '.git']) {
    assert.ok(ignored.includes(name), `.assetsignore 少了 ${name}`);
  }
  for (const name of ['js', 'index.html', 'style.css', 'privacy.html', 'terms.html', '_headers']) {
    assert.ok(!ignored.includes(name), `${name} 不能被排除`);
  }
});

// 根目錄就是網站根目錄：之後新增的 .gitattributes、.editorconfig 之類的設定檔，
// 忘了列進 .assetsignore 就會變成公開網址。
test('.assetsignore 擋住根目錄每一個 . 開頭的檔案或資料夾', () => {
  const ignored = new Set(read('.assetsignore').split(/\r?\n/).map((l) => l.trim()));
  for (const name of list('.').filter((n) => n.startsWith('.'))) {
    assert.ok(ignored.has(name), `.assetsignore 少了 ${name}`);
  }
});

test('wrangler.jsonc：純靜態，找不到的網址回 404（不導回首頁）', () => {
  const text = read('wrangler.jsonc');
  assert.match(text, /"not_found_handling"\s*:\s*"404-page"/);
  assert.doesNotMatch(text, /"main"\s*:/);
});

test('地圖用動態 <script src> 載入，網址在 script-src 允許的主機上', () => {
  const map = read('js/map.js');
  assert.match(map, /https:\/\/maps\.googleapis\.com\/maps\/api\/js\?/);
  assert.ok(csp()['script-src'].includes('https://*.googleapis.com'));
});
