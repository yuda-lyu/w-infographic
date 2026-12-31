// WInfographic — 統一產圖入口: 輸入正規化繪圖數據 inp 與 opt.type, 產出資訊圖 PNG(經 w-playwright 啟動 Chromium 渲染, 2 倍解析度, 圖內不畫圖名)
//   opt.type: 'circles'(圓形放射圖)、'hexagon'(六邊形資訊圖)、'hierarchy'(層級樹, opt.mode 'p1' 純 HTML/CSS、'p2' d3-org-chart)
//   各圖種之版式與欄位見 src/circles/gen.mjs、src/hexagon/gen.mjs、src/hierarchy/ 檔頭說明
//   回傳: Promise<Buffer>(PNG); 本檔只有預設匯出(具名匯出會使 UMD 打包改為具名輸出)
import normOpt from './common/normOpt.mjs'
import checkInp from './common/checkInp.mjs'

// 各圖種延遲載入: 依 opt.type、opt.mode 動態 import()
const LOADERS = {
    'circles': () => import('./circles/gen.mjs'),
    'hexagon': () => import('./hexagon/gen.mjs'),
    'hierarchy-p1': () => import('./hierarchy/p1/gen.mjs'),
    'hierarchy-p2': () => import('./hierarchy/p2/gen.mjs'),
}

/**
 * 產製資訊圖 PNG
 *
 * 呼叫當下即讀畢 inp 與 opt 並取副本,其後呼叫端再改動兩者不影響本次結果,兩者亦不被改動
 * 文字放不下時於盒內或可用寬度內折行並調整版面(放大圓、要點改為左右直欄並以引線連回),不裁切;原本放得下之內容版面不變
 *
 * @param {Object} inp 輸入正規化繪圖數據物件,格式依 opt.type:circles、hexagon 為 { center: { title }, items: [{ label, icon?, cls?, notes? }] }(hexagon 之項目另可給 side);hierarchy 為 { tree: { title, subtitle?, icon?, children?: [{ title, desc?, items?, icon?, cls?, children? }] } }(根節點只支援 title、subtitle、icon、children,給 cls、desc、items 者不顯示).inp、center、items 各元素與 tree 各節點須為一般物件,否則拋錯.notes、items(節點之條列)、children 只有 undefined 與 null 視為未給,其餘非陣列者拋錯;層級樹至多 50 層、2000 個節點,不得循環參照
 * @param {Object} opt 輸入設定物件,須為一般物件並只讀其自有鍵,給了而非一般物件者拋錯
 * @param {String} opt.type 輸入圖種字串,必給,可選 'circles'(圓形放射圖)、'hexagon'(六邊形資訊圖)、'hierarchy'(層級樹)
 * @param {Number|String} [opt.startAngle=-90] 輸入 circles 之首個外圓角度數字或數字字串(度,-90 為正上方,順時針遞增,相差 360 之倍數者結果相同),非有效數字(含 Infinity)或絕對值超過 360000 視為未給,預設 -90
 * @param {String} [opt.mode='p1'] 輸入 hierarchy 之產線字串,可選 'p1'(純 HTML/CSS,不需網路)或 'p2'(d3-org-chart,自動 fit,需網路載 CDN),預設 'p1'
 * @param {String} [opt.boxStyle='band'] 輸入 hierarchy p1 之節點版式字串,可選 'band'(色帶標題盒)或 'card'(卡片盒,不顯示節點之 items),預設 'band'
 * @param {Number|String} [opt.nodeWidth=196] 輸入 hierarchy p2 之子節點盒寬整數或其字串(px),範圍 80 至 1000,非整數或超出範圍視為未給,預設 196
 * @param {Number|String} [opt.width=1300] 輸入 hierarchy p2 之畫布寬整數或其字串(px),範圍 200 至 5000,非整數或超出範圍視為未給,預設 1300;與 opt.height 相乘不得超過 12500000;內容等比縮放至放得進畫布為止,由寬、高中較緊之一方決定大小
 * @param {Number|String} [opt.height=640] 輸入 hierarchy p2 之畫布高整數或其字串(px),範圍 200 至 5000,非整數或超出範圍視為未給,預設 640;樹較高者加大本值,內容才會變大
 * @param {Boolean} [opt.compact=false] 輸入 hierarchy p2 是否緊湊佈局布林值,預設 false
 * @param {Boolean} [opt.debug=false] 輸入是否告知被視為未給之設定值與未知之設定鍵布林值,預設 false
 * @param {Function} [opt.funLog=console.warn] 輸入 opt.debug 為 true 時之告知函數,同一鍵於同一行程只告知一次,預設 console.warn
 * @returns {Promise} 回傳 Promise,resolve 回傳 PNG 圖之 Buffer(2 倍解析度),reject 回傳錯誤訊息:inp 或 opt 不合時為 'invalid <名稱>: must …'(固定詞彙,不含輸入值;含 hexagon 單側超過 5 項、內容過多而使圖超過 50000000 像素);p2 無法連線載入繪圖庫時指出缺哪個庫;瀏覽器啟動失敗時為 w-playwright 之錯誤,其 code 如 E_BROWSER_MISSING 表受管瀏覽器未安裝,請先 await wpw.ensureChromium()
 * @example
 *
 * import fs from 'fs'
 * import WInfographic from 'w-infographic'
 *
 * let inp = {
 *     center: { title: '產品開發' },
 *     items: [
 *         { label: '需求', icon: 'mdi:clipboard-text', notes: ['訪談', '規格'] },
 *         { label: '設計', icon: 'mdi:pencil-ruler', notes: ['架構', '介面'] },
 *         { label: '實作', icon: 'mdi:code-tags', notes: ['開發', '審查'] },
 *         { label: '測試', icon: 'mdi:test-tube', notes: ['單元', '整合'] },
 *     ],
 * }
 *
 * let buf = await WInfographic(inp, { type: 'circles', startAngle: -45 })
 * fs.writeFileSync('circles.png', buf)
 * // => 產出 circles.png
 */
async function WInfographic(inp, opt = {}) {
    // opt 與 inp 於第一個 await 之前讀畢並取副本, 其後呼叫端再改動不影響本次結果
    let o = normOpt(opt)
    let data = checkInp(inp, o.type)

    if (o.type === 'circles') {
        let { gen } = await LOADERS.circles()
        return await gen(data, { startAngle: o.startAngle })
    }
    if (o.type === 'hexagon') {
        let { gen } = await LOADERS.hexagon()
        return await gen(data)
    }
    if (o.mode === 'p2') {
        let { gen } = await LOADERS['hierarchy-p2']()
        return await gen(data, { nodeWidth: o.nodeWidth, width: o.width, height: o.height, compact: o.compact })
    }
    let { gen } = await LOADERS['hierarchy-p1']()
    return await gen(data, { boxStyle: o.boxStyle })
}

export default WInfographic
