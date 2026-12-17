# Google 模式設定（Google 登入 + Google Drive）

範本放喺你自己 Google Drive 嘅私人資料夾，同事用 Gmail 登入，主管批准先入到。
`gas/Code.gs` 係後端，用 Google Apps Script 以你身份執行。

全部免費，大約 20 分鐘。

---

## 第 1 步：開 Google OAuth 用戶端（攞 CLIENT_ID）

1. 去 https://console.cloud.google.com/ ，左上角揀「建立專案」，名叫 `formlib`。
2. 左邊選單 →「API 和服務」→「OAuth 同意畫面」：
   - 使用者類型：**外部**
   - 應用程式名稱：`表格範本庫`；支援電郵同開發人員電郵填你自己。
   - 範圍：**乜都唔使加**（只用基本嘅電郵同名）。
   - 完成後撳 **「發布應用程式」**，狀態變「實際運作中」。
     （留喺「測試中」只可以俾 100 個測試用戶用。）
3. 「憑證」→「建立憑證」→「OAuth 用戶端 ID」：
   - 應用程式類型：**網頁應用程式**
   - 已授權的 JavaScript 來源：`https://sam0610.github.io`
     （本機測試可以另加 `http://localhost:8000`）
   - 唔使填重新導向 URI。
4. 抄低「用戶端 ID」（`xxxx.apps.googleusercontent.com`）。

## 第 2 步：建立 Apps Script

1. 去 https://script.google.com/ →「新專案」，改名 `表格範本庫 API`。
2. 刪走預設內容，將 `gas/Code.gs` 全部貼入去，儲存。
3. 左邊齒輪「專案設定」→ 最底「指令碼屬性」→ 新增：
   - `CLIENT_ID` = 第 1 步抄低嘅用戶端 ID
4. 返去編輯器，上面揀函式 `setup` → 撳「執行」→ 授權（揀你自己帳戶 →「進階」→「前往（不安全）」→ 允許）。
   - 會喺你 Drive 建立「表格範本庫（資料，唔好分享）」資料夾同「使用者名單」Sheet。
   - 執行記錄會顯示資料夾連結。
5. 搬現有範本：揀函式 `importFromGitHub` → 執行。
   （範本多嘅話可能超過 6 分鐘時限，再撳一次會由未搬嘅繼續。）

6. 開通電郵通知：揀函式 `testEmail` → 執行 → 授權「代表你傳送電子郵件」。
   你會收到一封測試申請信（入面啲掣唔使撳）。

## 第 3 步：部署

1. 右上「部署」→「新增部署作業」→ 類型揀「網頁應用程式」：
   - 執行身分：**我**
   - 誰可以存取：**所有人**
     （放心：冇 Google 登入 + 唔喺名單嘅人攞唔到任何資料。）
2. 撳「部署」，抄低「網頁應用程式網址」（`https://script.google.com/macros/s/…/exec`）。

> 以後改咗 `Code.gs`：「部署」→「管理部署作業」→ 編輯 → 版本揀「新版本」→ 部署。網址唔變。

## 第 4 步：將兩個值俾 Claude

把 `CLIENT_ID` 同部署網址交俾 Claude，佢會填入 `index.html`：

```js
window.APP_CONFIG = { …, gasUrl: '部署網址', googleClientId: 'CLIENT_ID' };
```

兩個都有值先會轉用 Google 模式；任何一個係空就照用舊嘅 GitHub 模式。

## 日常使用

- **新申請電郵**：有新 Gmail 申請，所有主管會收到電郵，入面有「✓ 批准」「✕ 拒絕」掣，撳一下就處理。連結 14 日內有效。
- 被拒絕嘅人再登入會見到「申請已被拒絕」，唔會再寄信；主管可以喺「名單」改返批准，或者刪除佢等佢重新申請。

- **使用者名單**：範本庫右上「名單」掣，或者直接改 Drive 入面嗰張 Sheet（`role` 填 `admin`／`user`／`pending`）。
- **擁有人**（指令碼屬性 `OWNER_EMAIL`，預設係你）永遠係主管，唔可以被移除。
- 移除某人會即時生效，佢下一個動作就會被登出。
- 登入一次記住 30 日（`Code.gs` 入面 `SESSION_DAYS`）。
- 唔好將個 Drive 資料夾分享俾人；所有存取都經 Apps Script。

## 搬完之後

確認 Google 模式用得之後，記得清走公開 GitHub repo 入面嘅 `data/`。舊 commit 歷史都有齊所有 PDF，所以要轉私人、刪除 repo，或者開新 repo 放程式。

## 更新 Code.gs 之後

1. 將新 `Code.gs` 全部貼入去，儲存。
2. 如果有新權限（例如電郵），行一次 `testEmail` 授權。
3. 「部署」→「管理部署作業」→ 編輯（筆仔）→ 版本揀「新版本」→ 部署。網址唔變。
