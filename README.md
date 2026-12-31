# 水鏡管理後台

[頁面與操作指南](docs/README.md) · [建置、代理與 PM2](docs/runtime.md) · [路由入口](src/main.tsx)

水鏡供平台管理員查核訂單、處理異常、審核款項及管理平台設定。地平線負責賣家設定與退貨安排。

## 本機開發

使用 Node.js 22.12+ 或 24 和 npm。執行 `npm ci`，選擇以下一個指令，再開啟 [水鏡](http://127.0.0.1:5173)。

| 指令                                 | `/api` 代理目標                     | 介面環境標示 |
| ------------------------------------ | ----------------------------------- | ------------ |
| `npm run dev` 或 `npm run dev:local` | `http://localhost:4000`             | 本機環境     |
| `npm run dev:dev`                    | `https://dev-api.waterdropping.com` | 開發環境     |
| `npm run dev:stg`                    | `https://stg-api.waterdropping.com` | 測試環境     |

使用目標環境已啟用的 `admin` 帳號。登入後的請求會操作所選環境的資料。賣家與員工無法登入水鏡。

[Vite 設定](vite.config.ts)代理相對路徑 `/api`。切換環境前檢查 `API_ENV` 和 `API_PROXY_TARGET`，包含 `.env.local` 的覆寫值。修改後重新啟動開發伺服器。建置時的環境標示與實際代理目標都要核對。

## 驗證

```sh
npm test
npm run build
```

前端使用 React、TypeScript、TanStack Query、Tailwind CSS 及 shadcn/ui。API 欄位見目標後端的 `/api-docs`。資料庫遷移由後端管理。

## 品牌來源

`public/brand/nexflo.svg` 為瀏覽器分頁圖示，登入頁及側欄使用 `src/components/brand.tsx`。
