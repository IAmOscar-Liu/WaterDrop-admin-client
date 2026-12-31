# 水鏡建置與代理

[開發首頁](../README.md) · [操作指南](README.md) · [執行設定](../server/runtime-env.cjs) · [PM2](../ecosystem.config.cjs)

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

目前可用的建置與執行環境為 local、dev、stg。

PM2 使用上表 port。直接以 `npm run start:*` 執行時也使用相同環境的預設 port（可用 `.env` 或 shell `PORT` 覆寫）。PM2 執行 `server/index.mjs`，提供靜態建置檔、SPA fallback、及 `/api` 反向代理。登入、refresh Cookie、multipart HTML 上傳皆使用相同來源。此模式不提供 HMR，修改後需重新建置／載入。

```bash
npm run pm2:status:dev
npm run pm2:logs:dev
npm run pm2:stop:dev
# stg 使用 pm2:status:stg / pm2:logs:stg / pm2:stop:stg
# 不帶環境的 pm2:status / pm2:logs / pm2:stop 管理 local 程序
```

已建置時也可直接執行 `npm run start:local`、`npm run start:dev`、`npm run start:stg`，不經 PM2。請確保建置環境與執行環境一致。一般開發仍建議 `dev:dev`／`dev:stg`，以保留熱更新。

建置檔伺服器設定在 `server/app.mjs`、`server/index.mjs`。PM2 設定在 `ecosystem.config.cjs`。執行時可用環境變數 `HOST`、`PORT`、`API_PROXY_TARGET` 覆寫監聽位置、port、代理目標，PM2 與建置檔伺服器共用相同的環境檔載入邏輯。例如，在 dev checkout 的 `.env` 設定：

```dotenv
PORT=9001
```

之後只需：

```bash
npm run pm2:dev
```

不建立 `.env` 時，dev 仍預設使用 9001。修改 `.env` 後再次執行 `npm run pm2:dev` 即會重建並重新載入設定。

優先順序為 shell 環境變數 > `.env.<環境>.local` > `.env.<環境>` > `.env` > 預設值。runtime 讀取 HOST／PORT／API_PROXY_TARGET，API_ENV 由 pm2／start 指令選定。共用一個 checkout 同時跑 dev/stg 時，請分別用 `.env.dev` 的 PORT=9001 與 `.env.stg` 的 PORT=9002，避免共用 `.env` 的單一 PORT 造成衝突。這些環境檔已加入 gitignore。

本機 Vite 熱更新仍使用 5173。`.env` 的 PORT 設定只作用於建置檔伺服器與 PM2。

在 VM 使用 Nginx 時，dev-admin 網域代理至 `127.0.0.1:9001`，stg-admin 網域代理至 `127.0.0.1:9002`。Node 伺服器處理 `/api`，預設轉送到 dev-api／stg-api HTTPS 網域，對應後端 port 分別為 5001／4010。也可在 VM 執行時以 `API_PROXY_TARGET=http://127.0.0.1:5001`（dev）或 `http://127.0.0.1:4010`（stg）直接轉送後端。
