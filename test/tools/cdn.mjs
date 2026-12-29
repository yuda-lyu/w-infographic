import assert from 'assert'
import path from 'path'
import { fileURLToPath } from 'url'
import wpw from 'w-playwright'
import createCdnLocal from 'w-package-tools-e2e/src/createCdnLocal.mjs'

// 測試端之 CDN 本地副本(w-package-tools-e2e 之 createCdnLocal): 測試開啟之頁面不連 CDN
//   清單 test/tools/cdn.manifest.json(3 個釘版繪圖庫之網址、sha256、大小; 由 w-package-tools-e2e 之 tools/genCdnManifest.mjs 依產品之 CDN 網址產生, 入版控; 指令見 sgud/rule/rulebook.md R14)
//   快取 test/_cache/cdn(內容定址; 已列 .gitignore): 首次執行須能連 CDN 下載並校驗, 之後離線可跑(環境變數 W_CDN_OFFLINE=1 強制離線)
//   單一啟動出口: 本檔載入時以 cdn.install({ wpw }) 安裝一次, 其後任何經 w-playwright 啟動之瀏覽器皆已掛 CDN 本地副本路由;
//     不論啟動來自 src(renderTrimmed、p2 gen)、測試共用層(withPage、requestsOf、inspect)或測試自設之啟動替身(setBrowserTypeForTest 內直接呼叫 next()), 不必在替身內自行包路由
//     安裝集中於本檔一處; 要暫時移除者用 cdn.suspendInstall(fn)(unit-cdnLocal 之獨立實例案與對照案), fn 結束後自動復裝
//     測試共用層以 cdn.isRouted 斷言啟動之瀏覽器已掛路由, 漏接即拋「漏接」
//   清單以外之外部請求一律中止並記錄, 以 useCdnGuard 之 afterEach 使測試失敗; 本庫之測試與產品皆無 Node 端對外 fetch, 故不呼叫 cdn.patchFetch()

const __dir = path.dirname(fileURLToPath(import.meta.url))
const FP_MANIFEST = path.resolve(__dir, 'cdn.manifest.json')
const DIR_CACHE = path.resolve(__dir, '../_cache/cdn') // 以檔案位置定位(不隨工作目錄), 各 mocha worker 共用同一個快取與鎖

// makeCdn: 建立一個實例(測試之主實例 cdn 與負向對照用之獨立實例共用同一份清單與快取)
function makeCdn(opt = {}) {
    return createCdnLocal({ manifest: FP_MANIFEST, cacheDir: DIR_CACHE, ...opt })
}

// 主實例之 served 事件(供應本地副本之網址; 同一網址可被瀏覽器請求多次, 此處逐次記錄)
let servedLog = []
const cdn = makeCdn({
    onTrace: (e) => {
        if (e.type === 'served') {
            servedLog.push(e.url)
        }
    },
})

// servedUrls: 自載入起由本地副本供應之網址(依序, 含重複)
const servedUrls = () => servedLog.slice()

cdn.install({ wpw })

// launchCount: 經單一啟動出口掛上路由之瀏覽器數(供測試斷言每個啟動點皆經過出口)
const launchCount = () => cdn.stats().routed.attached

// hookInstalled: 出口是否安裝著(暫停期間為 false)
const hookInstalled = () => cdn.stats().installed

// useCdnGuard: 於 describe 內呼叫一次; 每案前取違規標記、案後斷言自標記起無清單外之外部請求, 並斷言出口仍安裝著
function useCdnGuard() {
    let mark = null
    beforeEach(function() {
        mark = cdn.violationMark()
    })
    afterEach(function() {
        cdn.assertNoViolation(mark)
        assert.ok(hookInstalled(), '出口於案後須仍安裝著')
    })
}

// useCdnEnsure: 於需要 CDN 本地副本之 describe 內呼叫一次; before 取得(缺什麼取什麼, 已備妥者只校驗), 首次下載之時限依 cdn.hookTimeoutMs, 不沿用 mocha 全域之 180 秒
function useCdnEnsure() {
    before(async function() {
        this.timeout(cdn.hookTimeoutMs)
        await cdn.ensure()
    })
}

export { cdn, makeCdn, launchCount, hookInstalled, servedUrls, useCdnGuard, useCdnEnsure, FP_MANIFEST, DIR_CACHE }
