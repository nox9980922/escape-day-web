/**
 * 讀 index.html 裡的 JSON 設定（id="site-config"），放到 window 上給其他模組用
 * （讀的地方集中在 js/env.js）。
 *
 * ★ 這一支是一般的 <script>，不是 module，而且排在 main.js 前面：module 會延後到
 *   整頁解析完才執行，所以 main.js 與它載入的每一支執行時，這些值都已經在了。
 * ★ JSON 寫錯（多一個逗號、少一個引號）會在主控台報錯、頁面打不了 API：
 *   壞得看得見，不會安靜地用錯的值。
 */
(() => {
  const KEYS = [
    '__ESCAPE_DAY_SITE_NAME__',
    '__ESCAPE_DAY_API_HOST__',
    '__GOOGLE_CLIENT_ID__',
    '__GOOGLE_MAPS_KEY__',
    '__GOOGLE_MAP_ID__',
  ];
  const config = JSON.parse(document.getElementById('site-config').textContent);
  for (const key of KEYS) {
    if (typeof config[key] === 'string') window[key] = config[key];
  }
})();
