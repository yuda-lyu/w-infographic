# 套件現況

本檔記載當前已開發功能之最新狀態:各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證或發布之版本.規則帳本(`sgud/rule/rulebook.md`)為藍圖、本檔為現況,兩者比對即知尚未做到者.只記現況,過程寫入 `sgud/exp/experience.md`.

## 版本與驗證

- `package.json` 之版本為 1.0.76;本檔所記為晚於 1.0.76 之現況(行為改變見 README〈Breaking changes〉).
- 測試共 118 案(`npm test`,mocha `--no-parallel`):`unit-cdnLocal` 12、`unit-circles` 11、`unit-entry` 7、`unit-hexagon` 9、`unit-hierarchy` 14、`unit-inp` 16、`unit-longText` 27、`unit-opt` 8、`unit-place` 8、`unit-wpwWiring` 6.現況全部通過.
- 本輪(ir1995,2026-12-31):p2 之 `height` 大於 640 者起作用(原本內容大小不變);`inp` 及其內各物件只收一般物件;每側項數與像素上限於啟動瀏覽器之前拒絕;複製後之檢核納入同一層保護;文字逃逸改用 wsemi `htmlEncode`(成品不變);根節點支援之欄位、縮放規則、告知只一次寫入文件.
- 標準圖比對:pixelmatch 8,`{ threshold: 0.1, includeAA: false, checkerboard: true }`,容差 100 像素(規則帳本 R12).
- 測試之網路需求:首次執行須能連 jsDelivr 下載並校驗 3 個繪圖庫(約 399 KB)至 `test/_cache/cdn`,之後可離線(`W_CDN_OFFLINE=1`);其餘測試不需網路.

## 功能現況

| 功能 | 狀態 | 規則帳本 | 測試檔 |
|---|---|---|---|
| 入口 `WInfographic(inp, opt)` 依 `opt.type` 分派;`inp`、`opt` 之檢核與取副本 | 完成 | R1、R4、R5 | `unit-entry`、`unit-inp`、`unit-opt` |
| circles 圓形放射圖(`startAngle`、`#rrggbb`/色票鍵/循環取色、圖示、外側要點) | 完成 | R2、R6、R7、R15 | `unit-circles`、`unit-longText` |
| hexagon 六邊形資訊圖(欄位分派、10 槽位、每側至多 5 項、兩主色系) | 完成 | R2、R7、R15 | `unit-hexagon`、`unit-longText` |
| hierarchy p1 層級樹(色帶、卡片、巢狀、條列) | 完成 | R2、R6、R7、R15 | `unit-hierarchy`、`unit-longText` |
| hierarchy p2(d3-org-chart,需連 jsDelivr;`nodeWidth`、`width`、`height`、`compact`) | 完成 | R2、R9、R15 | `unit-hierarchy`、`unit-longText` |
| 視覺邊界裁切(四邊留白一致,畫布不足者補足) | 完成 | R8 | `assertTrimmed`(以像素判定)、`inkMargins`、`unit-place` |
| 放不下時之版面與上限(像素、層數、節點數、三個尺寸選項) | 完成 | R15 | `unit-longText`、`unit-place`、`unit-inp`、`unit-opt` |
| 建置與發布(`script.txt`、`toolg/`、JSDoc、dist) | 完成,依 dspec A 型標準寫法;`w-playwright` 為 external | R11 | 實跑 `jsdoc`、`gDistRollup`、`genDocsDist`;`unit-wpwWiring`(external 靜態斷言) |
| Chromium 啟動經 w-playwright(2 處 src 啟動點、測試共用層 2 處;不直接依賴 playwright) | 完成;只用 headless shell | R13 | `unit-wpwWiring` |
| 測試不連 CDN(p2 之 3 個釘版繪圖庫由本地副本供應;單一啟動出口＝`cdn.install({ wpw })`,集中於 `test/tools/cdn.mjs`;清單外之外部請求使測試失敗) | 完成;清單 `test/tools/cdn.manifest.json`,快取 `test/_cache/cdn`(不入版控);本庫無 Node 端外部 `fetch`,未呼叫 `patchFetch()` | R14 | `unit-cdnLocal`、`unit-hierarchy`、`unit-entry`、`unit-wpwWiring` |

## 已知缺口與待辦

- 測試每次 `withPage`、`requestsOf` 皆啟動一次 headless shell(共約 30 次);headless shell 不觸發登入驗證,共用瀏覽器屬效能而非守門之需要,暫不改(w-playwright 設計 §5.2:headless shell 之共用為選做).
- 圖內字型固定微軟正黑體,非 Windows 且未安裝該字型之環境會落到 sans-serif,可能缺字;未偵測字型是否存在.
- p2 於連線被黑洞(封包丟棄)時為 Playwright 之 30 秒逾時原文訊息(規則帳本 R9 已知限制).
- 清單之 sha256 與 jsDelivr 現行內容是否相同無自動測試(測試不連 CDN 之取捨);升版或發布前手動核對:`node node_modules/w-package-tools-e2e/tools/genCdnManifest.mjs --url <3 個網址,見 R14> --out test/tools/cdn.manifest.json --check`(需連網,不寫檔).
- 清單內之網址被測試自設之 route 以 `continue()` 放走,共用函式不視為違規(線上不被偵測),本庫以 `unit-cdnLocal` 之掃描案把關(規則帳本 R14).
- 量測邊界不含線框之描邊半寬(至多 1.5px),最外緣為線框之一側留白為 22.5～24px;改之會改變標準圖,刻意不改(規則帳本 R8).
- circles 之 `cls` 只收 `#rrggbb`(6 位十六進位);`#abc`、`#rrggbbaa` 等寫法視同未給,依序循環取色.

## 標準圖

- `test/pics` 6 張標準圖:5 張與提出方原型位元組相同,`hierarchy-p2-compact` 於 2026-12-30(原圖之節點高為估算,連接線未對準盒之中線)與 2026-12-31(見下)重產.
- `hierarchy-p2-compact` 之資料給 `height: 880`,2026-12-31 起該值起作用,成品由 864x1020 變為 1088x1285(縮放 0.7371 變為 0.9387,版面相同);新圖已逐一看過(四邊留白 24px、無裁切與重疊)並採用.
