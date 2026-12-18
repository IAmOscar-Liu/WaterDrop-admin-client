# waterdrop-admin-client

水鏡管理後台。使用 Vite、React、TypeScript、Tailwind CSS、shadcn/ui 與 TanStack Query。介面採繁體中文，使用水鏡 NEXFLO 標誌。

## 本機開發

需求：Node.js 22.12+ 或 24、npm。連本機 API 時先啟動旁邊的 `waterdrop-server`；連 VM 的 dev/stg API 則不需啟動本機後端。

```bash
npm ci
npm run dev
```

開啟 http://127.0.0.1:5173 。React Fast Refresh / Vite HMR 預設啟用。

| 指令                                 | `/api` 代理目標                     | 介面環境標示 |
| ------------------------------------ | ----------------------------------- | ------------ |
| `npm run dev` 或 `npm run dev:local` | `http://localhost:4000`             | 本機環境     |
| `npm run dev:dev`                    | `https://dev-api.waterdropping.com` | 開發環境     |
| `npm run dev:stg`                    | `https://stg-api.waterdropping.com` | 測試環境     |

本機 FE 連 VM：

```bash
cd /Users/oscar/Desktop/my_code/waterdrop-project/waterdrop-admin-client
npm ci
npm run dev:dev
# 或停止後改用 npm run dev:stg
```

兩者皆開啟 http://127.0.0.1:5173，使用對應環境資料庫內的管理員帳號登入。本機 `admin@test.com` 帳號不會自動出現在 dev/stg。VM 後端需先部署新增 APIs 與所需遷移，否則會收到 404／伺服器錯誤。

若 `.env.local` 曾設定 `API_ENV=local` 或 `API_PROXY_TARGET=http://localhost:4000`，切換 dev/stg 前請移除或註解這兩項，避免覆寫指令預設目標。一般連線直接走上述 HTTPS 網域，不需 SSH tunnel。

代理設定集中在 `vite.config.ts`。所有前端請求使用相對路徑 `/api/...`，由 Vite 轉送，避免瀏覽器跨網域 Cookie 問題。修改環境後需重新啟動 Vite。

可複製 `.env.example` 為 `.env.local` 覆寫設定：

```dotenv
API_ENV=local
API_PROXY_TARGET=http://localhost:4000
```

`API_ENV` 可為 `local`、`dev`、`stg`；明確設定時優先於指令選擇的環境。`API_PROXY_TARGET` 只覆寫代理網址。Vite 的 `development` mode 對應本機 API（`local` 是 Vite 保留名稱）。設定檔不需任何資料庫、R2 或 SSH 憑證。

## 登入與頁面

使用現有、啟用中的平台 `admin` 帳號登入；未提供預設帳密，也不會自動建立帳號。賣家與員工無法登入此後台。

- `/login`：呼叫 `POST /api/admin/account/admin-login`，成功後導向 `/dashboard`。
- `/dashboard`：儀表板，內容暫時留白。
- `/categories`：商品分類管理與 App 顯示排序。
- `/support`：水滴客服，僅顯示用戶與平台的客服對話。
- `/maintenance`：系統維護，支援本機與已啟用維護功能的開發環境。
- `/consents`：目前生效版本、強制同意設定、分頁版本紀錄、草稿／已發布篩選、HTML 上傳、預覽與發布。

Access token 僅存於記憶體；HTTP-only refresh Cookie 用於重新整理後還原登入與 access token 過期時續期。並行請求共用一次 refresh，登入身分改變時清除查詢快取。登出會呼叫後端撤銷 session。

## 商品分類

平台管理員可新增、重新命名、軟刪除或恢復分類。輸入曾刪除的名稱時，確認後會恢復原有商品關聯。新分類與恢復的分類排在最後。

拖曳分類標籤，或點「⋯」選擇往前、往後或指定位置。鍵盤可用空白鍵拿起及放下、方向鍵移動、Esc 取消。完成後按「儲存排序」。App 下次取得清單時會依儲存順序顯示，「全部」固定在第一位。若其他管理員已改變清單，請重新載入再調整。

## 水滴客服

使用平台管理員帳號登入，開啟「水滴客服」。側欄和手機選單顯示所有使用中客服對話的未讀訊息總數，超過 99 則顯示 99+。管理員共用已讀狀態。搜尋會篩選已載入的對話，可按「載入更多對話」。開啟對話並停留在最新訊息時會標記已讀。聊天使用 `/api/admin/chatroom/events` 接收即時更新，連線中斷時會定時更新並重連。

- Enter 傳送，Shift + Enter 換行。可回覆、點擊引言查看原訊息、複製及選取文字。自己的訊息可在伺服器設定的時間內編輯或刪除，編輯時保留附件。
- 可選取、拖放或貼上附件。每則訊息最多 20 個附件，合計 50 MB。支援圖片、影片、PDF、TXT、Word 與 Excel。拍照及錄影依瀏覽器與裝置支援程度開啟相機或檔案選擇器。
- 部署時確認後台及 API 的反向代理允許 50 MB 加上 multipart 額外資料，並停用 SSE 緩衝。實際傳送會沿用後端的 App 推播流程。

## 系統維護

以平台管理員登入後，選擇「系統維護」。使用台灣時間設定單次排程，或選「立即維護」跳過 30 分鐘接單緩衝。排程時預設不發送通知，勾選後會依後端設定發送推播與訊息中心通知。開發環境可能通知全部用戶。

維護開始後，先確認主 API、資料庫與回呼服務皆已啟動，再選「開始復原」。交易核對完成且綠界待處理筆數歸零後，選「重新開放」。預計結束時間不會自動開放。後端與 Nginx 須支援維護期間存取 `/api/admin/maintenance` 與登入相關路由。

## 同意書管理

1. 直接輸入／貼上完整 HTML，或匯入 UTF-8 `.html` 檔後在編輯器修改（內容上限 2 MiB），並填寫唯一版本編號與文件名稱。儲存以編輯器目前內容為準，匯入新檔會取代編輯內容。
2. 文件先儲存為草稿，上傳後自動開啟預覽；不會自動發布。
3. 預覽後點選發布，確認文件內容並送出。
4. 強制同意可獨立啟用／停用；有已發布版本後才能啟用。

HTML 只需文字與 CSS。閱讀完成偵測由 App 注入，文件不需 JavaScript。前端先檢查基本格式與 scripts，後端執行完整內容驗證。預覽透過授權 API 取得 HTML，放入禁止 scripts 的 sandbox iframe，並限制外部資源載入。

發布及強制同意變更會送出 `expectedPolicyRevision`。若另一位管理員已更改政策，顯示衝突、重新讀取資料並要求再次確認，不會自動重送。已發布版本保留，內容修正需上傳新版本。

前端沒有內建假資料；API 無法連線時會顯示錯誤與重試操作。

## 後端需求

搭配 `waterdrop-server` 的 `feat/user-consent-management` 實作。目標環境需先部署同意書 APIs 與新增的 `POST /api/admin/account/admin-login`，並完成該環境所需的資料庫遷移／R2 設定。此專案本身不會執行遷移。

| API                                                 | 用途               |
| --------------------------------------------------- | ------------------ |
| `POST /api/admin/account/admin-login`               | 僅平台管理員登入   |
| `POST /api/admin/account/refresh-token`             | Cookie 續期        |
| `GET /api/admin/account/me`                         | 驗證登入身分       |
| `POST /api/admin/account/logout`                    | 登出               |
| `GET /api/admin/user-consent`                       | 政策與目前版本     |
| `GET /api/admin/user-consent/versions`              | 分頁／狀態篩選     |
| `POST /api/admin/user-consent/versions`             | multipart 草稿上傳 |
| `GET /api/admin/user-consent/versions/:id/preview`  | 授權 HTML 預覽     |
| `POST /api/admin/user-consent/versions/:id/publish` | 發布草稿           |
| `PUT /api/admin/user-consent/enforcement`           | 強制同意設定       |

完整規格見旁邊後端的 `docs/api/FE-confirmation/ADMIN_USER_CONSENT_API_CHANGES.md` 與 `/api-docs`。

## 驗證與建置

```bash
npm test
npm run build
npm run build:dev
npm run build:stg
```

測試涵蓋管理員限制、記憶體 token、並行續期、舊請求隔離、multipart、草稿上傳與預覽、發布確認、強制同意確認及政策衝突。

建置輸出依環境分開為 `dist/local/`、`dist/dev/`、`dist/stg/`。Vite `server.proxy` 僅供開發使用，`vite preview` 用於檢查靜態建置，不提供 API 代理。不要將後端密鑰放入前端環境變數。

## 用 PM2 執行建置結果

PM2 已列為專案依賴，安裝 `npm ci` 後即可使用以下指令。每個指令先建置對應環境，再啟動或重新載入該環境專用的 PM2 程序：

```bash
npm run pm2:local  # localhost:4000 API
npm run pm2:dev    # dev-api.waterdropping.com API
npm run pm2:stg    # stg-api.waterdropping.com API
```

dev/stg 使用不同的程序、port 與建置目錄，可以在同一個 VM／同一個 checkout 同時運行，重新建置其中一個環境不會覆寫另一個。這些指令在執行它的機器上運行，不會 SSH 或部署到 VM。VM 上使用時，先將專案放到對應目錄並安裝依賴。

| 環境  | PM2 程序                       | 監聽位置         | 建置目錄      | 對外網域                              |
| ----- | ------------------------------ | ---------------- | ------------- | ------------------------------------- |
| local | `waterdrop-admin-client-local` | `127.0.0.1:4173` | `dist/local/` | 本機                                  |
| dev   | `waterdrop-admin-client-dev`   | `127.0.0.1:9001` | `dist/dev/`   | `https://dev-admin.waterdropping.com` |
| stg   | `waterdrop-admin-client-stg`   | `127.0.0.1:9002` | `dist/stg/`   | `https://stg-admin.waterdropping.com` |

prod 預計使用 9000／`https://admin.waterdropping.com`，本次不啟用。

PM2 使用上表 port；直接以 `npm run start:*` 執行時也使用相同環境的預設 port（可用 `.env` 或 shell `PORT` 覆寫）。PM2 執行 `server/index.mjs`，提供靜態建置檔、SPA fallback、及 `/api` 反向代理；登入、refresh Cookie、multipart HTML 上傳皆使用相同來源。此模式不提供 HMR，修改後需重新建置／載入。

```bash
npm run pm2:status:dev
npm run pm2:logs:dev
npm run pm2:stop:dev
# stg 使用 pm2:status:stg / pm2:logs:stg / pm2:stop:stg
# 不帶環境的 pm2:status / pm2:logs / pm2:stop 管理 local 程序
```

已建置時也可直接執行 `npm run start:local`、`npm run start:dev`、`npm run start:stg`，不經 PM2。請確保建置環境與執行環境一致。一般開發仍建議 `dev:dev`／`dev:stg`，以保留熱更新。

建置檔伺服器設定在 `server/app.mjs`、`server/index.mjs`；PM2 設定在 `ecosystem.config.cjs`。執行時可用環境變數 `HOST`、`PORT`、`API_PROXY_TARGET` 覆寫監聽位置、port、代理目標，PM2 與建置檔伺服器共用相同的環境檔載入邏輯。例如，在 dev checkout 的 `.env` 設定：

```dotenv
PORT=9001
```

之後只需：

```bash
npm run pm2:dev
```

不建立 `.env` 時，dev 仍預設使用 9001。修改 `.env` 後再次執行 `npm run pm2:dev` 即會重建並重新載入設定。

優先順序為 shell 環境變數 > `.env.<環境>.local` > `.env.<環境>` > `.env` > 預設值；runtime 讀取 HOST／PORT／API_PROXY_TARGET，API_ENV 由 pm2／start 指令選定。共用一個 checkout 同時跑 dev/stg 時，請分別用 `.env.dev` 的 PORT=9001 與 `.env.stg` 的 PORT=9002，避免共用 `.env` 的單一 PORT 造成衝突。這些環境檔已加入 gitignore。

本機 Vite 熱更新仍使用 5173；`.env` 的 PORT 設定只作用於建置檔伺服器與 PM2。

在 VM 使用 Nginx 時，dev-admin 網域代理至 `127.0.0.1:9001`，stg-admin 網域代理至 `127.0.0.1:9002`。Node 伺服器處理 `/api`，預設轉送到 dev-api／stg-api HTTPS 網域，對應後端 port 分別為 5001／4010。也可在 VM 執行時以 `API_PROXY_TARGET=http://127.0.0.1:5001`（dev）或 `http://127.0.0.1:4010`（stg）直接轉送後端。

若使用先前只有 `waterdrop-admin-client` 單一程序的設定，確認新環境程序正常後，再手動停止舊程序，避免留下舊 4173 服務。未在此工作中修改 VM 部署。

## 品牌來源

`public/brand/nexflo.svg` 為瀏覽器分頁圖示，登入頁及側欄使用 `src/components/brand.tsx`。
