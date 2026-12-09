// 測試共用的小工具：讀專案裡的檔案、解析 _headers 的 CSP。
import { readFileSync, readdirSync } from 'node:fs';

export const root = new URL('../', import.meta.url);

export function read(path) {
  return readFileSync(new URL(path, root), 'utf8');
}

export function readJson(path) {
  return JSON.parse(read(path));
}

export function list(dir) {
  return readdirSync(new URL(dir, root));
}

/** _headers 裡 /* 那一段的 Content-Security-Policy → { 'script-src': [...], ... } */
export function csp() {
  const line = read('_headers').split('\n').find((l) => l.trim().startsWith('Content-Security-Policy:'));
  const value = line.slice(line.indexOf(':') + 1).trim();
  const out = {};
  for (const part of value.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) out[name] = sources;
  }
  return out;
}

/** index.html 裡 <script type="application/json" id="site-config"> 的內容 */
export function siteConfig() {
  const html = read('index.html');
  const match = /<script type="application\/json" id="site-config">([\s\S]*?)<\/script>/.exec(html);
  return JSON.parse(match[1]);
}
