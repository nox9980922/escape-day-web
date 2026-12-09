# 中文

## escape-day-web — 前端

「密室一日遊」的前端：縣市總覽、各縣市的密室與評論、排行程（含日曆）、規劃結果與地圖。純靜態網站，沒有 build step，部署在 Cloudflare Workers。資料都來自 escape-day-backend；整套上線步驟在 meta repo（escape-day）的 README。

- [專案報告](#專案報告)：這個前端做什麼、為什麼這樣設計
- [架設 SOP](#架設-sop--setup-guide)：本機開發、測試、部署到 Cloudflare、設定總覽

報告與 SOP 刻意分開：想知道「為什麼」看報告，只想把它跑起來看 SOP。

## 專案報告

### 這是什麼

四個畫面，用網址的 `?view=` 切換：

| 網址 | 畫面 | 做什麼 |
|---|---|---|
| `/` | 縣市總覽 | 全台 22 縣市，有密室的排前面，附逃脫吧「中度玩家」「重度解謎」的篩選連結 |
| `/?view=county&county=tainan` | 某縣市的密室 | 本站整理的密室主題（預設只看中手、高手），標出類型、人數、時數、難度、價格；「看評論」有 3 則不劇透的 Google 評論、PTT 心得標題、Dcard 與逃脫吧連結；下半部是 Google 地圖上這個縣市的工作室 |
| `/?view=plan` | 排行程 | 日期（日曆）、出發地與出發時間、各場密室與預約時間、終點、要比較的交通方式 → 規劃 |
| `/?view=trips` | 我的行程 | 存在伺服器上的行程，打開就載入成「排行程」的草稿 |

規劃結果是一條時間軸：出發 → 路段 → 密室 → 路段 → … → 終點。每個路段把七種交通方式分成「自己騎／開」「共享運具」「大眾運輸」「步行」四組，標出要多久、幾點出發幾點到、來不來得及、哪個最快，底下列沿路美食；最後是住宿推薦。最上面是 Google 地圖。

### 系統架構

```
escape-day/                 ← meta repo（不部署）
├── escape-day-backend/     ← Flask API → Render
└── escape-day-web/         ← 這個 repo：純靜態前端 → Cloudflare Workers
```

頁面載入的順序：

1. `index.html` 載入 `style.css`、設定區塊（`<script type="application/json" id="site-config">`）、`js/site-config.js`（一般 script，把設定讀到 `window` 上）、Google 登入元件。
2. `js/main.js`（module）畫外框，問後端「我是誰」（`js/auth.js`），沒登入就顯示 Google 登入按鈕。
3. 依網址的 `?view=` 顯示畫面（`js/route.js`）：`counties.js`、`rooms.js`、`planner.js`、`trips.js`。幾個畫面共用的資料（用詞表、縣市、密室）在 `js/store.js`，所有請求都經過 `js/api.js`。
4. 換畫面用 `history.pushState`，不重新載入頁面；上一頁、下一頁走 `popstate`。

### 沒有 build step，一個檔案一件事

- 瀏覽器直接執行原生 ES modules，沒有打包、轉譯、`node_modules`。改了存檔、重新整理就生效；部署就是把檔案原封不動放上去。
- 一個檔案一件事：`calendar.js` 只管哪幾天能點，`time-field.js` 只管時間欄位，`transport.js` 只管交通卡片的措辭。純計算的部分（`format.js`、`draft.js` 上半部、`room-data.js`、`transport.js` 上半部）不碰 DOM，`node --test` 直接測。
- Node.js 只用來跑測試（版本寫在 `.nvmrc`）。

### 兩條硬規則

照朋友 boo-king-king 的規則：

1. **DOM 一律用 `createElement`＋`textContent` 建，不用 `innerHTML`**。畫面上的字有一大半來自 Google、PTT 與使用者輸入，用 `innerHTML` 等於把它們當成 HTML 執行。連結只接受 `http(s)`、`mailto` 與站內網址（`ui.js` 的 `safeHref`），`javascript:` 之類的一律不設。`tests/dom-rules.test.mjs` 會擋 `innerHTML`、`outerHTML`、`insertAdjacentHTML`、`document.write` 與 `eval`。
2. **輸入類元件的骨架只建一次，之後只同步值**。重建輸入欄位會吃掉游標和輸入法正在組的字（打注音打到一半就不見）。排行程的每一場密室是一列一個元件，用 key 對應：新增、刪除只動那一列；同步時只在位置真的不同時才搬動節點，正在打字的欄位不會失去焦點；有焦點的欄位不去改它的值。

★ 組畫面用 `ui.js` 的 `el()`／`append()`，不要直接用原生的 `Node.append()` 塞可能是 `null` 或陣列的東西：原生的會把 `null` 印成「null」這四個字，把陣列印成「[object HTMLParagraphElement],…」，而且不會報錯。`append()` 會把多層陣列攤平（`[標題, list.map(...)]` 這種寫法也行），略過 `null`、`undefined`、`false`。

### 圖示大小：密室與住宿最大

`js/marker-style.js` 是唯一的規則來源：密室與住宿用大圖示（40px），美食、出發地、終點、交通方式一律用小圖示（24px），在地圖上也疊在密室與住宿下面（zIndex 較小）。密室又疊在住宿上面：推薦的住宿常常就在最後一場旁邊，同一層會把密室蓋住。時間軸、地圖標記、圖例都從這裡讀。`tests/markers.test.mjs` 檢查「任何其他圖示都不能大於或等於密室與住宿」，以及 `style.css` 的 `--marker-lg`／`--marker-sm` 跟這裡的數字一致。

### 登入與白名單

- 用 Google Identity Services 的按鈕拿到 ID token → `POST /auth/login` → 後端驗證、查白名單 → 回 session token，存在 `localStorage`，關掉瀏覽器再打開還是登入狀態。之後每個請求由 `api.js` 帶在 `Authorization` 標頭。
- 白名單外的帳號，後端回 403 與一句說明（請架站的人把你加進 `ALLOWED_EMAILS`），原樣顯示在登入按鈕下面。
- 任何請求回 401（登入失效）→ 清掉 token → 回到登入畫面並說明原因。

### Google 的資料只放記憶體，草稿只存你打的字

- Google 的條款規定，除了 place_id 都不能存。所以工作室清單、評分、評論、營業時間只放在記憶體（同一次瀏覽只查一次），重新整理就重查。
- 「排行程」的草稿存在這個瀏覽器的 `localStorage`，換畫面、重新整理都還在；按「儲存」才存到伺服器。草稿只存你自己打的字、密室編號與 place_id。
- 用 Google 找地點時（`place-picker.js`），選了只記下 place_id；顯示的 Google 名稱與地址只是讓你確認，不會寫進欄位。每搜尋一次算一次 Google 查詢，所以不做「邊打邊搜」。
- 工作室清單一次載一頁，多載一頁要多花 Google 查詢，所以要按了才載。

### 日期與時間：輸入欄位才是真正的值

- **日曆**（`calendar.js`）照朋友的日曆重寫：今天以前不能選，你排的密室有公休的星期幾也不能選（依 Google 的營業時間）。原生的 `<input type="date">` 只吃最小、最大日期，沒辦法把「每週一」這種個別的日子變成不能選，所以自己刻；格子做到 44px，手指好按。
- 日曆是**輸入輔助，不是資料來源**：年、月、日三個數字欄位才是送出時真正讀的，日曆點一下只是幫你把三格填好。就算日曆壞了，手動輸入的路仍然通。
- 公休資料「讀不到」跟「沒有公休」分開：讀不到時日子照樣能選，但會說出是哪一場查不到。
- **時間**（`time-field.js`）照朋友 booking.js 的做法：上排「時、分」下拉（00、15、30、45）是捷徑，下排兩個數字欄位才是真正的值。預約時間是 10:20 這種的，直接在下排打。

### 內容安全政策（`_headers`）

Cloudflare 依 `_headers` 加上回應標頭。CSP 限制頁面能從哪裡載入程式、能把資料送到哪裡：

- `connect-src` 只有自家後端、Google 登入元件、Google 地圖：就算頁面被塞進惡意程式，也沒辦法把登入憑證送去別的主機。
- `script-src` **沒有** `'unsafe-inline'`：頁面裡不能有直接寫在 HTML 裡的程式，這是擋注入攻擊的主要防線。所以設定寫成 `type="application/json"` 的區塊，由 `js/site-config.js` 讀；Google 地圖用 `js/map.js` 動態載入外部檔案，不用 Google 文件裡那段行內的載入程式。
- Google 地圖需要的主機照 Google 文件「Content Security Policy guide」的範例；`'unsafe-eval'` 是為了 Google 地圖（Google 的兩個範例都有）。`style-src` 有 `'unsafe-inline'`：Google 地圖與登入元件會直接在元素上設 style。
- 另外還有 `X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`Permissions-Policy`（關掉相機、麥克風、定位）。
- `tests/site-config.test.mjs` 檢查 index.html 的後端網址有在 `connect-src` 裡、頁面沒有行內 script。

### 根目錄就是網站

`wrangler.jsonc` 的 `assets.directory` 是 `./`：repo 的根目錄就是網站的根目錄，沒列在 `.assetsignore` 的檔案都會變成公開網址。所以 `.git`、`README.md`、`tests`、`dev`、`wrangler.jsonc` 等都列在 `.assetsignore`。

找不到的檔案回 404，不導回首頁（`not_found_handling: "404-page"`）：畫面切換都用 `?view=` 參數，路徑永遠是 `/`，導回首頁只會把「檔名打錯」偽裝成「頁面正常」。

### 本機參數只在本機有效

`js/env.js` 讀這幾個網址參數，**只在主機是 `localhost`、`127.0.0.1`、`[::1]` 時有效**：

| 參數 | 作用 |
|---|---|
| `?apiBase=http://127.0.0.1:5002` | 換後端（本機預設就是 `http://127.0.0.1:5001`） |
| `?googleClientId=...` | 換 Google 登入用戶端（本機測試用的那一個） |
| `?mapsKey=...`、`?mapId=...` | 換地圖的瀏覽器金鑰與 Map ID |
| `?mock=1` | 不打後端，用 `dev/fixtures/` 的假資料看介面 |

正式站完全不讀這些參數：網址參數是任何人都能寫進連結裡的，而這個頁面會把登入憑證附在每個請求上；讓連結決定後端在哪，等於讓連結決定憑證送給誰。`tests/dev-params.test.mjs` 檢查。換畫面時這些參數會保留（`route.js`），不會點一下就掉出假資料模式。

### 假資料模式（`?mock=1`）

沒有金鑰、沒有後端，也能把整個介面點過一遍：`http://localhost:5173/?mock=1`。

- 假資料不是手寫的：`dev/make_fixtures.py` 把假的 Google、PTT 回應餵給**真的**後端程式（Flask 路由＋規劃邏輯），存下它回給前端的 JSON。所以假資料的格式跟正式後端一模一樣。
- 店名、評論、作者、PTT 標題全是編的，名字裡都有「示範」或「範例」（`tests/fixtures.test.mjs` 檢查）。
- 新增、修改、刪除只改記憶體裡的那一份，重新整理就回到原樣。規劃結果固定是同一份，所以結果最上面會多一條提醒。
- `mock.js` 用動態 import：正式站根本不會載入它；`dev/` 也列在 `.assetsignore`，不會被部署。

### 測試

`node --test`（不用裝任何套件）：

| 檔案 | 檢查什麼 |
|---|---|
| `site-config.test.mjs` | CSP 與 index.html 的設定對得上、沒有行內 script、`.assetsignore` 擋住不該公開的檔案 |
| `dev-params.test.mjs` | 本機參數只在 localhost 有效 |
| `dom-rules.test.mjs` | 沒有 `innerHTML` 之類的寫法、沒有 `eval` 或用字串建函式；模組在沒有瀏覽器的環境也載入得起來 |
| `markers.test.mjs` | 圖示大小規則 |
| `fixtures.test.mjs` | 假資料檔都在；店名、評論、作者都標了「示範」「範例」；交通方式都是後端用詞表裡有的 |
| `doc-pages.test.mjs` | 隱私權政策與使用條款頁沒有程式、自帶更嚴的 CSP，並連到 Google 的條款 |
| `transport.test.mjs` | 交通卡片的分組與措辭；假資料的規劃結果每段只有一個「最快」 |
| `ui.test.mjs` | `append()` 會攤平多層陣列、略過 `null`／`undefined`／`false`、照印數字 0 |
| `format`、`draft`、`calendar`、`route`、`room-data`、`map` | 純函式：時間格式、草稿、日曆、網址、密室篩選排序、地圖要畫的點 |

### 檔案結構

| 檔案 | 負責 |
|---|---|
| `index.html` | 唯一的頁面；設定區塊在這裡 |
| `style.css` | 全部的樣式；`:root` 的 token（顏色、間距、圖示大小） |
| `_headers` | Cloudflare 的回應標頭（CSP 等） |
| `wrangler.jsonc` | Cloudflare 的部署設定（純靜態、404 不導回首頁） |
| `.assetsignore` | 不部署成網址的檔案 |
| `privacy.html`、`terms.html` | 隱私權政策、使用條款 |
| `favicon.svg` | 網站圖示 |
| `js/site-config.js` | 讀 index.html 的設定區塊 |
| `js/main.js` | 入口：外框、登入檢查、切換畫面 |
| `js/env.js` | 後端網址、Google 的各種 ID、本機參數 |
| `js/route.js` | 網址與畫面的對應 |
| `js/api.js` | 唯一的 fetch 出口：帶 token、統一處理錯誤 |
| `js/auth.js` | Google 登入與登入狀態 |
| `js/store.js` | 幾個畫面共用的資料（用詞表、縣市、密室） |
| `js/ui.js` | 共用元件：`el`、`clear`、`append`、`icon`、toast、對話框、外部連結 |
| `js/format.js` | 時間、日期、距離、評分、人數的格式 |
| `js/counties.js` | 縣市總覽 |
| `js/rooms.js` | 某縣市的密室與工作室清單 |
| `js/room-data.js` | 密室的篩選、排序、表單轉成 API 的資料 |
| `js/room-form.js` | 新增、修改密室 |
| `js/reviews.js` | 評論區（Google、PTT、Dcard、逃脫吧） |
| `js/place-picker.js` | 用 Google 找地點 |
| `js/planner.js` | 排行程 |
| `js/draft.js` | 行程草稿（存在瀏覽器） |
| `js/calendar.js` | 日曆 |
| `js/time-field.js` | 時間欄位 |
| `js/trips.js` | 我的行程 |
| `js/itinerary.js` | 規劃結果的時間軸、美食、住宿 |
| `js/transport.js` | 一段路的交通卡片 |
| `js/map.js` | 行程地圖 |
| `js/marker-style.js` | 圖示大小與疊放順序的規則 |
| `js/mock.js` | 假資料模式 |
| `dev/make_fixtures.py`、`dev/fixtures/` | 產生假資料的程式與假資料（不部署） |
| `tests/` | `node --test` |

### 已知限制

- ★ 草稿存在這個瀏覽器：換電腦或清除瀏覽資料就不見了，要按「儲存」才會存到伺服器。兩個分頁同時改同一份草稿，後改的會蓋掉先改的（另一個分頁會重新載入草稿）。
- ★ 沒填地圖的瀏覽器金鑰時，只顯示圖例與說明；下面的行程照樣能看。
- ★ 日曆的公休日只來自 Google 的每週營業時間；沒有連到 Google 地點的密室查不到公休日（日曆會照實說）。
- ★ 假資料模式的規劃結果固定是同一份，跟你填了什麼無關。
- ★ CSP 為了 Google 地圖留了 `'unsafe-eval'`，為了 Google 地圖與登入元件留了 `style-src 'unsafe-inline'`。
- ★ 只有繁體中文介面，也沒有離線功能。

---

# 架設 SOP / Setup Guide

★ 這裡只講這個前端自己。Cloudflare 以外的設定（Google、Render、Neon）與三邊怎麼接，看 meta repo（escape-day）README 的上線 SOP。

## Part A. 本機開發

### 1. 需要的工具

- Python（只用它內建的 `http.server` 起一個本機網站）
- Node.js 26（只用來跑測試；版本寫在 `.nvmrc`）

### 2. 起站

在 `escape-day-web` 資料夾裡：

```powershell
python -m http.server 5173 --bind 127.0.0.1
```

打開 `http://localhost:5173/?mock=1`，用假資料把介面點過一遍。

★ 本機起站不會套用 `_headers`（那是 Cloudflare 讀的），CSP 要部署後才看得到效果。

### 3. 接後端

1. 照 escape-day-backend README 的 Part A 把後端跑起來（`http://127.0.0.1:5001`）。後端的 `.env` 要填**本機測試用**的 OAuth Client ID，`ALLOWED_ORIGINS` 是 `http://localhost:5173`。
2. 打開：

   ```
   http://localhost:5173/?googleClientId=<本機測試用的 Client ID>
   ```

3. 要在本機看地圖，再加 `&mapsKey=<地圖瀏覽器金鑰>`（那把金鑰的網站限制要加上 `http://localhost:5173/*`，見 meta repo README 的 Part D），有 Map ID 的話再加 `&mapId=<Map ID>`。

★ 網址一定要用 `localhost`，不要用 `127.0.0.1`：Google 登入的本機用戶端與後端的 `ALLOWED_ORIGINS` 登記的都是 `http://localhost:5173`。
★ 後端在別的位址時，加 `&apiBase=http://127.0.0.1:<埠號>`。

### 4. 跑測試

```powershell
node --test
```

預期：全部 pass，沒有 fail。

### 5. 重新產生假資料

後端回給前端的格式改了，就重跑一次（在 meta repo 的結構下，用後端的虛擬環境）：

```powershell
..\escape-day-backend\.venv\Scripts\python dev\make_fixtures.py
node --test
```

★ 這支會找旁邊的 `../escape-day-backend`，所以要在 meta repo（escape-day）裡跑。

## Part B. 部署到 Cloudflare Workers

完整步驟在 meta repo README 的 Part F。這裡是 Worker 的設定與要注意的地方：

| 欄位 | 值 |
|---|---|
| Project name | `escape-day-web`（要跟 `wrangler.jsonc` 的 `name` 一樣） |
| Build command | 空白（沒有 build step） |
| Deploy command | `npx wrangler deploy` |
| Path（Advanced settings） | `/` |

- ★ `wrangler.jsonc` 刻意沒有 `main`：那是 Worker 程式的進入點，這個站沒有伺服器程式，只有靜態檔。
- ★ `name` 就是網址的第一段（`<name>.<你的子網域>.workers.dev`）。改名會部署出另一個 Worker，舊的不會自己消失；後端的 `ALLOWED_ORIGINS`、Google OAuth 的 origin、地圖瀏覽器金鑰的網站限制都要跟著改。
- ★ 新增任何不該公開的檔案，記得加進 `.assetsignore`。
- ★ push 到 `main` 就會自動重新部署。

部署後確認：

1. 打開 `<前端網址>`，看得到 Google 登入按鈕。
2. `curl.exe -s -o NUL -w "%{http_code}" <前端網址>/README.md`，預期 `404`。
3. `curl.exe -sI <前端網址>/`，看得到 `Content-Security-Policy:` 那一行。
4. 三邊接好之後（meta repo README 的 Part G），用白名單上的帳號登入成功。

## Part C. 設定總覽

| 位置 | 鍵／欄位 | 說明 |
|---|---|---|
| `index.html` | `__ESCAPE_DAY_SITE_NAME__` | 站名 |
| `index.html` | `__ESCAPE_DAY_API_HOST__` | `<後端網址>`，含 `https://`、結尾沒有斜線 |
| `index.html` | `__GOOGLE_CLIENT_ID__` | 正式用的 OAuth Client ID |
| `index.html` | `__GOOGLE_MAPS_KEY__` | 地圖的瀏覽器金鑰（限制只能從 `<前端網址>` 使用） |
| `index.html` | `__GOOGLE_MAP_ID__` | Map ID；空著就用 Google 的 `DEMO_MAP_ID` |
| `_headers` | `connect-src` 裡的後端主機 | 要跟 `__ESCAPE_DAY_API_HOST__` 一樣（`node --test` 會檢查） |
| `wrangler.jsonc` | `name` | Worker 名稱，也是網址的第一段 |

★ index.html 裡的值都不是祕密：Client ID 與地圖的瀏覽器金鑰本來就會出現在網頁上。後端用的地圖「伺服器」金鑰絕對不能放這裡。
★ 設定區塊是 JSON：多一個逗號、少一個引號，主控台會報錯、頁面打不了 API。壞得看得見，不會安靜地用錯的值。

---

# English

## escape-day-web — Frontend

The frontend of "Escape Room Day Trip" (密室一日遊): the county overview, each county's rooms and reviews, the trip planner with a calendar, and the itinerary with a map. A static site with no build step, deployed on Cloudflare Workers. All data comes from escape-day-backend; the full go-live procedure is in the README of the meta repo (escape-day).

- [Project Report](#project-report): what this frontend does and why it is built this way
- [Setup Guide](#setup-guide): local development, tests, deploying to Cloudflare, settings

The report and the guide are deliberately separate: read the report for the "why", the guide to get it running.

## Project Report

### What This Is

Four views, switched by the `?view=` URL parameter:

| URL | View | What it does |
|---|---|---|
| `/` | County overview | All 22 counties, those with escape rooms first, with Escape.bar's "中度玩家" (intermediate) and "重度解謎" (expert) filter links |
| `/?view=county&county=tainan` | A county's rooms | The site's room themes (intermediate and expert by default) with category, players, duration, difficulty and price; "看評論" shows 3 spoiler-free Google reviews, PTT post titles, and Dcard and Escape.bar links; below, the county's studios on Google Maps |
| `/?view=plan` | Planner | Date (calendar), start point and time, each room with its booking time, end point, and which modes to compare → plan |
| `/?view=trips` | My trips | Trips saved on the server; opening one loads it into the planner as the draft |

The itinerary is a timeline: start → leg → room → leg → … → end. Each leg groups the seven modes into "ride or drive yourself", "shared vehicles", "public transport" and "walking", showing how long each takes, when you leave and arrive, whether you will make it, and which is fastest, with food along the way underneath. Lodging suggestions come last, and a Google map sits at the top.

### Architecture

```
escape-day/                 ← meta repo (not deployed)
├── escape-day-backend/     ← Flask API → Render
└── escape-day-web/         ← this repo: static frontend → Cloudflare Workers
```

Page load order:

1. `index.html` loads `style.css`, the settings block (`<script type="application/json" id="site-config">`), `js/site-config.js` (a classic script that copies the settings onto `window`), and the Google sign-in library.
2. `js/main.js` (a module) draws the frame, asks the backend "who am I" (`js/auth.js`), and shows the Google sign-in button if needed.
3. The view comes from `?view=` (`js/route.js`): `counties.js`, `rooms.js`, `planner.js`, `trips.js`. Data shared by several views (vocabulary, counties, rooms) lives in `js/store.js`, and every request goes through `js/api.js`.
4. Views change with `history.pushState` without reloading; back and forward use `popstate`.

### No Build Step, One File per Concern

- The browser runs native ES modules directly: no bundling, no transpiling, no `node_modules`. Save and reload to see a change; deploying means uploading the files as they are.
- One file per concern: `calendar.js` only decides which days can be picked, `time-field.js` only handles time inputs, `transport.js` only words the transport cards. Pure logic (`format.js`, the top half of `draft.js`, `room-data.js`, the top half of `transport.js`) never touches the DOM and is tested directly with `node --test`.
- Node.js is only used to run tests (the version is in `.nvmrc`).

### Two Hard Rules

Following my friend's boo-king-king:

1. **Build the DOM with `createElement` + `textContent`, never `innerHTML`.** Most text on screen comes from Google, PTT and user input; `innerHTML` would execute it as HTML. Links accept only `http(s)`, `mailto` and same-site URLs (`safeHref` in `ui.js`); anything like `javascript:` is dropped. `tests/dom-rules.test.mjs` blocks `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` and `eval`.
2. **Build input skeletons once, then only sync values.** Rebuilding an input eats the caret and any text an input method is still composing (half-typed Zhuyin vanishes). Each room in the planner is its own row component, matched by key: adding or removing touches only that row; syncing moves a node only when its position actually changed, so the field you are typing in keeps focus; and a focused field's value is never overwritten.

★ Build views with `el()`/`append()` from `ui.js`, not the native `Node.append()` with something that may be `null` or an array. The native one prints `null` as the literal text "null" and an array as "[object HTMLParagraphElement],…", with no error. `append()` flattens nested arrays (so `[heading, list.map(...)]` works) and skips `null`, `undefined` and `false`.

### Icon Sizes: Rooms and Lodging Are the Biggest

`js/marker-style.js` is the single source of the rule: rooms and lodging use the large icon (40px); food, start, end and transport modes always use the small icon (24px), and on the map they sit underneath rooms and lodging (lower zIndex). Rooms in turn sit above lodging: the suggested lodging is often right next to the last room, and at the same level it would hide the room. The timeline, map markers and legend all read from it. `tests/markers.test.mjs` checks that no other icon is as large as or larger than the room and lodging icons, and that `--marker-lg`/`--marker-sm` in `style.css` match.

### Sign-In and the Allowlist

- The Google Identity Services button yields an ID token → `POST /auth/login` → the backend verifies it and checks the allowlist → returns a session token, kept in `localStorage` so you stay signed in after closing the browser. `api.js` then sends it in the `Authorization` header.
- An account not on the allowlist gets a 403 with an explanation (ask the site owner to add you to `ALLOWED_EMAILS`), shown as-is under the sign-in button.
- Any 401 (expired sign-in) → the token is cleared → back to the sign-in screen with the reason.

### Google Data Stays in Memory; Drafts Keep Only What You Typed

- Google's terms forbid storing anything but the place ID. Studio lists, ratings, reviews and opening hours are kept only in memory (fetched once per visit) and fetched again after a reload.
- The planner's draft lives in this browser's `localStorage`, surviving view changes and reloads; "儲存" (save) stores it on the server. The draft holds only what you typed, room IDs and place IDs.
- When you search Google for a place (`place-picker.js`), only the place ID is kept; the Google name and address are shown for confirmation and never written into your fields. Every search is one Google call, so there is no search-as-you-type.
- Studio lists load one page at a time; each extra page costs Google calls, so it loads only when you ask.

### Dates and Times: The Input Fields Are the Real Values

- **The calendar** (`calendar.js`) is a rewrite of my friend's: past days cannot be picked, nor can weekdays when one of your rooms is closed (from Google's opening hours). A native `<input type="date">` only takes a min and max date and cannot disable individual days such as "every Monday", hence the custom one, with 44px cells for fingers.
- The calendar is an **input aid, not the source of truth**: the year, month and day number fields are what gets submitted, and clicking a day just fills them in. If the calendar breaks, typing still works.
- "Closed days unavailable" is kept apart from "no closed days": when they cannot be loaded, days stay selectable, and the calendar says which room could not be checked.
- **Times** (`time-field.js`) follow my friend's booking.js: the hour/minute dropdowns (00, 15, 30, 45) are shortcuts, and the two number fields below are the real value. For a booking at 10:20, type it into the fields.

### Content Security Policy (`_headers`)

Cloudflare adds the headers in `_headers`. The CSP limits where the page can load code from and send data to:

- `connect-src` allows only our backend, Google sign-in and Google Maps: even injected code cannot send the sign-in token to another host.
- `script-src` has **no** `'unsafe-inline'`: no code may be written inline in the HTML, the main defence against injection. That is why the settings are a `type="application/json"` block read by `js/site-config.js`, and why `js/map.js` loads Google Maps as an external script instead of using the inline loader from Google's docs.
- The Google Maps hosts follow the samples in Google's "Content Security Policy guide"; `'unsafe-eval'` is there for Google Maps (both of Google's samples include it). `style-src` has `'unsafe-inline'` because Google Maps and the sign-in library set styles directly on elements.
- Also set: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and a `Permissions-Policy` that disables camera, microphone and geolocation.
- `tests/site-config.test.mjs` checks that the backend URL in index.html is in `connect-src` and that the page has no inline scripts.

### The Repo Root Is the Website

`assets.directory` in `wrangler.jsonc` is `./`: the repo root is the site root, and every file not listed in `.assetsignore` becomes a public URL. So `.git`, `README.md`, `tests`, `dev`, `wrangler.jsonc` and the like are listed in `.assetsignore`.

Missing files return 404 instead of redirecting to the home page (`not_found_handling: "404-page"`): views switch via `?view=` and the path is always `/`, so a redirect would only disguise a mistyped file name as a working page.

### Local Parameters Work Only Locally

`js/env.js` reads these URL parameters **only when the host is `localhost`, `127.0.0.1` or `[::1]`**:

| Parameter | Effect |
|---|---|
| `?apiBase=http://127.0.0.1:5002` | Use another backend (locally the default is already `http://127.0.0.1:5001`) |
| `?googleClientId=...` | Use another Google sign-in client (the local test one) |
| `?mapsKey=...`, `?mapId=...` | Use another Maps browser key and Map ID |
| `?mock=1` | Skip the backend and browse with the fake data in `dev/fixtures/` |

The live site ignores them entirely: anyone can put URL parameters into a link, and this page attaches the sign-in token to every request; letting a link choose the backend would let a link choose who receives the token. `tests/dev-params.test.mjs` checks this. The parameters survive view changes (`route.js`), so one click does not drop you out of mock mode.

### Mock Mode (`?mock=1`)

Click through the whole interface with no keys and no backend: `http://localhost:5173/?mock=1`.

- The fake data is not hand-written: `dev/make_fixtures.py` feeds fake Google and PTT responses to the **real** backend code (Flask routes plus planning logic) and saves the JSON it returns. So mock data has exactly the production format.
- Studio names, reviews, authors and PTT titles are all made up, and every name contains "示範" or "範例" (checked by `tests/fixtures.test.mjs`).
- Creating, editing and deleting change only the in-memory copy; a reload restores it. The plan result is always the same one, so a notice appears at its top.
- `mock.js` is loaded with a dynamic import, so the live site never downloads it, and `dev/` is listed in `.assetsignore`, so it is never deployed.

### Tests

`node --test` (nothing to install):

| File | Checks |
|---|---|
| `site-config.test.mjs` | The CSP and index.html settings agree, no inline scripts, `.assetsignore` hides what should not be public |
| `dev-params.test.mjs` | Local parameters work only on localhost |
| `dom-rules.test.mjs` | No `innerHTML`-style writes, no `eval` or functions built from strings; modules load without a browser |
| `markers.test.mjs` | The icon size rule |
| `fixtures.test.mjs` | The fake data files exist; studio names, reviews and authors are labelled "示範"/"範例"; every transport mode exists in the backend vocabulary |
| `doc-pages.test.mjs` | The privacy and terms pages contain no code, carry a stricter CSP of their own, and link to Google's terms |
| `transport.test.mjs` | Transport card grouping and wording; each leg of the fake plan has exactly one "fastest" |
| `ui.test.mjs` | `append()` flattens nested arrays, skips `null`/`undefined`/`false`, and still prints the number 0 |
| `format`, `draft`, `calendar`, `route`, `room-data`, `map` | Pure functions: time formats, drafts, the calendar, URLs, room filtering and sorting, map points |

### File Layout

| File | Responsibility |
|---|---|
| `index.html` | The only page; holds the settings block |
| `style.css` | All styles; tokens in `:root` (colours, spacing, icon sizes) |
| `_headers` | Cloudflare response headers (CSP etc.) |
| `wrangler.jsonc` | Cloudflare deploy settings (static only, 404 without redirect) |
| `.assetsignore` | Files never deployed as URLs |
| `privacy.html`, `terms.html` | Privacy policy, terms of use |
| `favicon.svg` | Site icon |
| `js/site-config.js` | Reads the settings block in index.html |
| `js/main.js` | Entry: frame, sign-in check, view switching |
| `js/env.js` | Backend URL, Google IDs, local parameters |
| `js/route.js` | URL-to-view mapping |
| `js/api.js` | The single fetch exit: token, uniform error handling |
| `js/auth.js` | Google sign-in and sign-in state |
| `js/store.js` | Data shared by several views (vocabulary, counties, rooms) |
| `js/ui.js` | Shared building blocks: `el`, `clear`, `append`, `icon`, toasts, dialogs, external links |
| `js/format.js` | Formatting of times, dates, distances, ratings, player counts |
| `js/counties.js` | County overview |
| `js/rooms.js` | A county's rooms and studio list |
| `js/room-data.js` | Room filtering, sorting, form-to-API conversion |
| `js/room-form.js` | Add or edit a room |
| `js/reviews.js` | Reviews (Google, PTT, Dcard, Escape.bar) |
| `js/place-picker.js` | Google place search |
| `js/planner.js` | The planner |
| `js/draft.js` | The trip draft (kept in the browser) |
| `js/calendar.js` | The calendar |
| `js/time-field.js` | The time input |
| `js/trips.js` | My trips |
| `js/itinerary.js` | Itinerary timeline, food, lodging |
| `js/transport.js` | The transport card for one leg |
| `js/map.js` | The itinerary map |
| `js/marker-style.js` | Icon size and stacking rules |
| `js/mock.js` | Mock mode |
| `dev/make_fixtures.py`, `dev/fixtures/` | The fake-data generator and its output (not deployed) |
| `tests/` | `node --test` |

### Known Limitations

- ★ Drafts live in this browser: a different computer or clearing browsing data loses them until you press "儲存" (save). With two tabs editing the same draft, the later edit wins (the other tab reloads the draft).
- ★ Without the Maps browser key, only the legend and a note are shown; the itinerary below still works.
- ★ Closed days come only from Google's weekly opening hours; rooms not linked to a Google place cannot be checked (the calendar says so).
- ★ In mock mode the plan result is always the same, whatever you enter.
- ★ The CSP keeps `'unsafe-eval'` for Google Maps and `style-src 'unsafe-inline'` for Google Maps and the sign-in library.
- ★ The interface is Traditional Chinese only, and there is no offline mode.

---

# Setup Guide

★ This covers the frontend alone. Settings outside Cloudflare (Google, Render, Neon) and how the three sides connect are in the setup guide of the meta repo (escape-day) README.

## Part A. Local development

### 1. Tools you need

- Python (only for its built-in `http.server`)
- Node.js 26 (only for the tests; the version is in `.nvmrc`)

### 2. Serve the site

In the `escape-day-web` folder:

```powershell
python -m http.server 5173 --bind 127.0.0.1
```

Open `http://localhost:5173/?mock=1` to click through the interface with fake data.

★ The local server does not apply `_headers` (only Cloudflare reads it), so the CSP takes effect only after deploying.

### 3. Connect to the backend

1. Start the backend as in Part A of the escape-day-backend README (`http://127.0.0.1:5001`). Its `.env` needs the **local test** OAuth Client ID, with `ALLOWED_ORIGINS` set to `http://localhost:5173`.
2. Open:

   ```
   http://localhost:5173/?googleClientId=<local test Client ID>
   ```

3. To see the map locally, add `&mapsKey=<Maps browser key>` (that key's website restriction must include `http://localhost:5173/*`; see Part D of the meta repo README), plus `&mapId=<Map ID>` if you have one.

★ Use `localhost`, not `127.0.0.1`: both the local Google sign-in client and the backend's `ALLOWED_ORIGINS` register `http://localhost:5173`.
★ If the backend runs elsewhere, add `&apiBase=http://127.0.0.1:<port>`.

### 4. Run the tests

```powershell
node --test
```

Expect: everything passes, nothing fails.

### 5. Regenerate the fake data

Whenever the backend's response format changes, run it again (inside the meta repo layout, with the backend's virtual environment):

```powershell
..\escape-day-backend\.venv\Scripts\python dev\make_fixtures.py
node --test
```

★ The script looks for `../escape-day-backend`, so run it inside the meta repo (escape-day).

## Part B. Deploying to Cloudflare Workers

The full procedure is Part F of the meta repo README. These are the Worker settings and the things to watch:

| Field | Value |
|---|---|
| Project name | `escape-day-web` (must equal `name` in `wrangler.jsonc`) |
| Build command | empty (no build step) |
| Deploy command | `npx wrangler deploy` |
| Path (Advanced settings) | `/` |

- ★ `wrangler.jsonc` deliberately has no `main`: that is the entry point of Worker code, and this site has no server code, only static files.
- ★ `name` is the first part of the URL (`<name>.<your-subdomain>.workers.dev`). Renaming deploys a second Worker and leaves the old one in place; the backend's `ALLOWED_ORIGINS`, the Google OAuth origin and the Maps browser key's website restriction must all follow.
- ★ Any new file that should not be public must be added to `.assetsignore`.
- ★ Every push to `main` redeploys automatically.

After deploying, check:

1. Open `<frontend URL>`; the Google sign-in button appears.
2. `curl.exe -s -o NUL -w "%{http_code}" <frontend URL>/README.md` prints `404`.
3. `curl.exe -sI <frontend URL>/` shows a `Content-Security-Policy:` line.
4. Once everything is wired up (Part G of the meta repo README), an allowlisted account can sign in.

## Part C. Settings

| Where | Key / field | Notes |
|---|---|---|
| `index.html` | `__ESCAPE_DAY_SITE_NAME__` | Site name |
| `index.html` | `__ESCAPE_DAY_API_HOST__` | `<backend URL>`, with `https://`, no trailing slash |
| `index.html` | `__GOOGLE_CLIENT_ID__` | The production OAuth Client ID |
| `index.html` | `__GOOGLE_MAPS_KEY__` | The Maps browser key (restricted to `<frontend URL>`) |
| `index.html` | `__GOOGLE_MAP_ID__` | Map ID; empty means Google's `DEMO_MAP_ID` |
| `_headers` | The backend host in `connect-src` | Must match `__ESCAPE_DAY_API_HOST__` (`node --test` checks) |
| `wrangler.jsonc` | `name` | Worker name, also the first part of the URL |

★ None of the index.html values are secrets: the Client ID and the Maps browser key appear in the page anyway. The backend's Maps *server* key must never go here.
★ The settings block is JSON: an extra comma or a missing quote shows an error in the console and the page cannot reach the API. It fails visibly instead of quietly using wrong values.
