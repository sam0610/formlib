# 表格範本庫（formlib）— 接手文件（Claude Code 用）

更新：2026-12-09。新對話開始時會自動讀呢份，先睇完再動手。
（PDF編輯器 `pdf-form-tool` 係另一個程式，唔喺呢個 repo。）

## 1. 項目係乜

Sam 公司內部用嘅「表格範本庫」：單一檔案 HTML 嘅 PWA（pdf.js 3.11.174 + pdf-lib 1.17.1 + fontkit 1.1.1）。管理員上載公司 PDF 表格，喺編輯器加可填欄位，發佈成範本；同事揀範本填寫再下載。

| 項目 | 位置 |
|---|---|
| GitHub repo | `sam0610/formlib`（main 分支，公開） |
| 正式網址（GitHub Pages） | https://sam0610.github.io/formlib/ |
| 舊預覽 Artifact（claude.ai，內容 v64） | https://claude.ai/artifact/7WhRQPa63hq2om7gXsVYEd |

**現時版本：v64（程式 commit `82fc3fd`，`sw.js` cache `fl-shell-v63`）。**
main 上面大部分 commit 係 Sam 喺程式入面發佈範本產生嘅（例如「發佈 XXX（SAM）」「修改資料 XXX」），只改 `data/`，唔會改程式。

## 2. 同 Sam 合作嘅規矩（必須遵守）

- **用繁體中文（廣東話口語）回覆。**
- **Sam 講「輸出／輸出GITHUB／推上去／PUSH」先可以推 main。** 佢講過「唔好輸出住」就要等。未輸出之前：改動留喺本機，用 Playwright 測試同截圖俾佢睇；或者推去另一個分支（唔好推 main）。
- **大嘅介面改動先出 MOCK**（獨立 HTML 截圖或者測試分支），Sam 揀好方案先做真功能。佢嘅回覆好短（例如「b 等高 保留原字」「同意的」）。
- 推之前用 Playwright 測試，並講清楚邊啲測咗、邊啲冇測。
- 推 GitHub 流程：`git pull --rebase` → 改 `index.html` → `sw.js` 嘅 `fl-shell-vNN` 加 1 → commit → push → 提 Sam Pages 要 1–2 分鐘，PWA 要重新整理。
- commit 訊息用中文。
- 每次改版要改 `index.html` 入面嘅版本號 `font-size:11px">vNN</small>`。
- 推之前睇 `git log`，確認 Sam 期間嘅「發佈／草稿／修改資料」commit（只改 `data/`）冇被覆蓋。

## 3. 舊預覽版同正式版唔同

以前喺 claude.ai 有個預覽 Artifact（本機 IndexedDB 示範資料，冇登入）。正式版（呢個 repo 嘅 `index.html`）用 GitHub 做後端（`data/index.json`、`data/files/*.pdf`、admin token、GraphQL 提交、登入畫面），靠 `window.APP_CONFIG`。**兩份唔可以直接互相複製。**
喺 Claude Code 只改 repo 嘅 `index.html` 就得；預覽 Artifact 已經唔再跟住更新。

## 4. 檔案結構

```
index.html            全部程式（約 2,100 行）
sw.js                 service worker（改版要升 fl-shell-vNN）
manifest.webmanifest  PWA 設定
fonts/font.ttf        中文黑體（Noto Sans CJK TC 繁體常用字子集，約 1.4MB）
fonts/serif.ttf       中文明體（Noto Serif CJK TC 子集，約 2MB）
data/                 index.json + files/*.pdf（範本資料，由程式自己提交，唔好手動改）
icons/  README.md  CLAUDE.md
```

### index.html 重要函數（用函數名搵，行號會變）

- 狀態：`S`（全域，Playwright 可以直接用）；編輯器 `S.ed`（E）、`E.fields`；填寫 `S.fill`（F）、`F.values`。
- 編輯器：`startEditor(file, name)`、`renderEditor()`、`drawBoxes()`、`renderPanel()`（`E.tab` = 'fmt' / 'list'，分節用 `sec(key, icon, title, body)`）、`addField()`、`uniqueName()`、`selIds()/setSel()`、`commit()/schedCommit()`、`undo()/redo()`。
- 右鍵選單：`openCx(x, y)` 砌 `rows`，`showCx()` 顯示；選單項 class 係 `.cxi`。
- 浮動格式列：`openFtb/renderFtb/ftbClick`。
- 讀寫 PDF：`loadPdf(blob)`、`readFields(doc)`、`buildTemplate()`、`buildFilled()`、`makeThumb()`、`getFont()`。
- 填寫畫面：`renderFill()`、`fieldEl(f, sc, ph)`、`styleBox()`。
- 自訂 PDF 欄位鍵：`FLFont`（字型）、`FLSp`（字距）、`FLLh`（行距）；`DEF_LH = 1.4`。
- 欄位類型 `kind`：text（含 `multiline`、`comb`）、check、radio、drop、sig；`f.ex` = 保留原樣只可刪除；`f.fixed` = 固定（只讀）。

## 5. 最近版本（v61 → v64）

| 版本 | 內容 | 關鍵函數 |
|---|---|---|
| v61 | 多行欄位「依橫線拆成單行欄位」：右邊面板、等高拆分、保留原字級，名稱 `原名_1…` | `splitSt` `splitInfo` `splitPrev` `splitField` |
| v62 | Tab／Shift+Tab 揀下一個物件並顯示次序號碼（工具列「次序」掣）；側欄揀咗一行按 Enter 改名，再 Enter／Tab 跳下一行；縮圖改 `contain` | `edOrder` `tabSel` `PANEL_RN` `renamePr` |
| v63 | 加密 PDF 可讀取：逐頁畫成 JPEG 重組成冇加密 PDF（上限 60 頁）；要開啟密碼就提示先移除 | `flattenEncrypted` `loadPdf` |
| （字型） | 補 `fonts/font.ttf`、`fonts/serif.ttf`，修正發佈時「找不到中文字型」 | — |
| v64 | 欄位「固定（唔俾填寫）」：右鍵選單 + 欄位設定剔選框；文字、剔選、單選、下拉都得（簽名唔得） | `f.fixed`、`.fb.fx`、`.fin.fx` |

### 「固定」點運作（v64）
- 資料：`f.fixed`；單選組成組一齊固定。
- 輸出：`buildTemplate()` 對固定欄位 `enableReadOnly()`；`readFields()` 用 `isReadOnly()` 讀返。
- 編輯器：青色虛線框，標籤「固定 · 欄位名」。
- 填寫畫面：class `fx`、readOnly、`tabIndex=-1`；「清除全部」保留固定內容；必填檢查略過。

## 6. 已知限制同未做嘅嘢

**已知限制**
- 加密 PDF 轉成圖片版本：文字唔可以選取，檔案變大，最多 60 頁。（PDF編輯器用 qpdf wasm 真正解密，將來可以考慮照搬。）
- `fonts/mono.ttf`（等寬）冇補，揀等寬字型加中文可能出錯。
- 字型只有繁體常用字 + 粵語常用字，冷僻字顯示唔到。
- 有中文預設文字嘅範本會嵌入成個字型（約 1.2MB，`subset: false`，因為 fontkit 子集會漏字）。
- 其他閱讀器（iOS 內置、Foxit）會用字級 + Q 對齊重畫欄位，唔識 `FLSp/FLLh/FLFont`。

**未測試（要老實講）**
- 「固定」欄位喺 Acrobat、Foxit、iPhone 內置閱讀器係咪真係鎖住。
- 要開啟密碼嘅 PDF 嗰個提示。
- Sam 嗰份實際加密 PDF（只用 qpdf 整嘅 AES-128／256 測試檔試過）。
- 真 iPhone／Safari。

## 7. 測試方法

- Node Playwright（`require('playwright')`），本機 `http.createServer` 開靜態伺服器（根目錄 = repo）。**HTML 一定要用 `Content-Type: text/html;charset=utf-8`**，否則中文變亂碼。
- 冇網絡時：`page.route(/cdnjs\.cloudflare\.com|unpkg\.com/)` 將 CDN 轉去本機 `node_modules`：`pdfjs-dist/build/pdf.min.js`、`pdf.worker.min.js`、`pdf-lib/dist/pdf-lib.min.js`、`@pdf-lib/fontkit/dist/fontkit.umd.js`（`npm i playwright pdfjs-dist@3.11.174 pdf-lib@1.17.1 @pdf-lib/fontkit`，裝喺 repo 以外嘅目錄，唔好 commit `node_modules`）。
- 冇登入入唔到範本庫：等 3 秒後直接喺 `page.evaluate` 叫函數，例如
  `S.ed = null; await startEditor(new File([bytes], 'x.pdf', {type:'application/pdf'}), 'x')` → 改 `S.ed.fields` → `await buildTemplate()` → 用 `PDFDocument.load` / `readFields` / `pdfjsLib.getDocument` 驗證。
- 測試 PDF：用 pdf-lib 生成；加密檔 `qpdf --encrypt "" owner 256 -- base.pdf enc.pdf`。

## 8. 開工步驟

1. `git pull --rebase`，`git log` 確認程式最新 commit（目前係 `82fc3fd` v64）。
2. 改 `index.html` → Playwright 測試 → 截圖／報告俾 Sam。
3. Sam 講「輸出」：升版本號同 `sw.js` cache → commit → push main。
4. 每次完成一個版本，更新呢份 `CLAUDE.md` 第 1、5、6 節。
