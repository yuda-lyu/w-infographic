/* global d3 */
import wpw from 'w-playwright'
import sharp from 'sharp'
import { gboxHtml, leadHtml, nodeBoxCss, LINE } from '../nodeBox.mjs'
import { SCALE, MAX_PIXELS } from '../../common/render.mjs'

// p2: d3-org-chart(MIT), 節點內容為任意 HTML(foreignObject), 自動 fit 進固定畫布, 複雜數據首選; CDN 載入, 需網路
//   CDN: d3@7.9.0 + d3-flextree@2.1.2 + d3-org-chart@3.1.1(jsdelivr)
//   opt: { nodeWidth 子節點盒寬(預設 196), width/height 畫布尺寸(預設 1300x640), compact 緊湊佈局(預設 false, 葉節點收摺省寬) }
//   引擎須事先給定各節點固定高: 先以起始高度繪製, 再於頁面量各節點之實際高度重繪, 使盒內容不被裁切且連接線與盒相接; 內容超出畫布高度者依畫布高度重繪
//   根節點盒寬固定, 標題或副標放不下時於盒內折行、盒高依內容; 成品裁去畫布留白後四邊補回等寬白邊

const ROOT_W = 280 // 根節點盒寬
const ROOT_H = 58 // 根節點盒高, 折行者依內容增高
const ROOT_H_SUB = 78 // 有副標之根節點盒高, 折行者依內容增高
const NODE_H = 60 // 子節點之起始高度, 只供首次繪製, 隨即改用頁面實測之高度(fitRows)
const TRIM_PX = 24 // 裁去畫布留白後四邊補回之白邊(成品像素)
const SVG_GAP = 20 // 引擎之繪圖高較畫布高少之 px
const MIN_SVG_H = 620 // 首次繪製之繪圖高下限(預設畫布高 640 減 SVG_GAP); 內容因而超出較矮之畫布者, 再依畫布高重繪

// flatten: 層級樹攤平為引擎之 [{id, parentId, html, w, h}]
function flatten(tree, w) {
    let rows = []
    let seq = 0
    let walk = (n, parentId, isRoot) => {
        let id = `n${seq++}`
        rows.push({ id, parentId, html: isRoot ? leadHtml(n) : gboxHtml(n), w: isRoot ? ROOT_W : w, h: isRoot ? (n.subtitle ? ROOT_H_SUB : ROOT_H) : NODE_H })
        for (let c of (n.children || [])) {
            walk(c, id, false)
        }
    }
    walk(tree, null, true)
    return rows
}

// fitRows: 於頁面內執行; 依已繪製之節點把 rows 之高度改為實際高度(過高者連接線會與盒脫開, 過低者內容被裁切), 並使放不下之根節點折行, 回傳是否有修正
function fitRows(rows) {
    let kp = new Map(rows.map((r) => [r.id, r]))
    let changed = false
    document.querySelectorAll('#chart .node-foreign-object-div').forEach((el) => {
        let row = kp.get(el.__data__.data.id)
        let box = el.firstElementChild
        if (box.classList.contains('lead')) {
            let g = document.createRange()
            g.selectNodeContents(box)
            let b = box.getBoundingClientRect()
            let over = [...g.getClientRects()].some((r) => r.left < b.left || r.right > b.right || r.top < b.top || r.bottom > b.bottom)
            if (!over) {
                return
            }
            row.html = row.html.replace('class="node lead"', 'class="node lead fold"')
            box.classList.add('fold') // 折行且高度依內容, 以下即得實際高度
        }
        let h = Math.ceil(parseFloat(getComputedStyle(box).height))
        if (h !== row.h) {
            row.h = h
            changed = true
        }
        changed = changed || box.classList.contains('fold')
    })
    return changed
}

// overCanvas: 於頁面內執行; 節點是否超出畫布 #chart 之上緣或下緣(首次繪製之繪圖高有下限 MIN_SVG_H, 較矮之畫布可能容不下)
function overCanvas() {
    let c = document.querySelector('#chart').getBoundingClientRect()
    return [...document.querySelectorAll('#chart .node-foreign-object-div')].some((el) => {
        let b = el.getBoundingClientRect()
        return b.top < c.top || b.bottom > c.bottom
    })
}

function buildHtml(inp, opt) {
    let { nodeWidth, width, height, compact } = opt
    let rows = flatten(inp.tree, nodeWidth)

    return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<script src="https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/d3-flextree@2.1.2/build/d3-flextree.js"></script>
<script src="https://cdn.jsdelivr.net/npm/d3-org-chart@3.1.1/build/d3-org-chart.js"></script>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: "微軟正黑體", "Microsoft JhengHei", sans-serif; background: #ffffff; }
  #chart { width: ${width}px; height: ${height}px; background: #ffffff; }
${nodeBoxCss(nodeWidth)}
  .node-foreign-object-div { white-space: normal; } /*引擎容器預設 nowrap 會繼承進盒內使說明無法斷行, 重置之*/
  .lead { width: 100%; height: 100%; display: flex; flex-direction: column; justify-content: center; } /*根盒撐滿 foreignObject*/
  .lead.fold { height: auto; min-height: 100%; padding: 13px 14px; white-space: normal; overflow-wrap: anywhere; } /*標題或副標放不下時於盒內折行*/
</style>
</head>
<body>
<div id="chart"></div>
<script>
  const rows = ${JSON.stringify(rows).replace(/</g, '\\u003c')}
  const fitRows = ${fitRows}
  const overCanvas = ${overCanvas}
  const draw = (svgHeight = ${Math.max(MIN_SVG_H, height - SVG_GAP)}) => {
    document.querySelector('#chart').innerHTML = ''
    return new d3.OrgChart()
      .svgHeight(svgHeight)
      .container('#chart')
      .data(rows.map((r) => ({ ...r }))) //引擎會改寫所給之資料
      .nodeWidth((d) => d.data.w)
      .nodeHeight((d) => d.data.h)
      .childrenMargin(() => 44)
      .siblingsMargin(() => 24)
      .neighbourMargin(() => 24)
      .compact(${compact})
      .duration(0)
      .buttonContent(() => '') //全展開呈現, 不畫收合鈕
      .nodeContent((d) => d.data.html)
      .linkUpdate(function() { d3.select(this).attr('stroke', '${LINE}').attr('stroke-width', 1.5) })
      .render()
      .expandAll()
  }
  const finish = () => { window.__done = true }
  let chart = draw()
  if (fitRows(rows)) chart = draw()
  chart.fit({ onCompleted: () => { //縮放由引擎以轉場套用, 完成後方能判定是否超出畫布
    if (overCanvas()) draw(${height}).fit({ onCompleted: finish })
    else finish()
  } })
</script>
</body>
</html>`
}

// waitReady: 確認 CDN 繪圖庫已載入再等引擎繪製完成(最長 timeout 毫秒); 任一繪圖庫未載入(離線、DNS 失敗、被阻擋、CDN 回應錯誤)即拋明確錯誤, 不等逾時、不產出空白圖
//   注意 page.waitForFunction 之參數為 (pageFunction, arg, options), 逾時須置於第三參數; 置於第二參數會被當成 arg 而不生效(預設 30 秒)
async function waitReady(page, timeout = 15000) {
    let miss = await page.evaluate(() => {
        let r = []
        if (typeof d3 === 'undefined') {
            return ['d3', 'd3-flextree', 'd3-org-chart']
        }
        if (typeof d3.flextree !== 'function') {
            r.push('d3-flextree')
        }
        if (typeof d3.OrgChart !== 'function') {
            r.push('d3-org-chart')
        }
        return r
    })
    if (miss.length > 0) {
        throw new Error(`hierarchy p2 無法載入繪圖庫 ${miss.join('、')}(由 cdn.jsdelivr.net 載入), 請確認可連線至 jsDelivr`)
    }
    await page.waitForFunction('window.__done === true', null, { timeout })
}

// gen: hooks.onPage(page) 為測試用接縫, 於頁面建立後、載入 html 前呼叫(供注入網路失敗等情境), 一般呼叫不給
async function gen(inp, opt, hooks = {}) {
    if (opt.width * opt.height * SCALE * SCALE > MAX_PIXELS) {
        throw new Error(`invalid opt.width: must be at most ${MAX_PIXELS / SCALE / SCALE} when multiplied by opt.height`)
    }
    let html = buildHtml(inp, opt)
    let browser = await wpw.launchChromium() // 經 w-playwright 啟動(無頭 headless shell, 一律加入其守門參數)
    let buf
    try {
        let page = await browser.newPage({ deviceScaleFactor: SCALE }) // 2x 提高清晰度
        if (typeof hooks.onPage === 'function') {
            await hooks.onPage(page)
        }
        await page.setContent(html, { waitUntil: 'networkidle' }) // 等 CDN 資源載畢
        await page.evaluate(() => document.fonts.ready)
        await waitReady(page)
        await page.waitForTimeout(250) // fit() 後緩衝一拍再截圖
        buf = await page.locator('#chart').screenshot()
    }
    finally {
        await browser.close()
    }
    let core = await sharp(buf).trim().toBuffer()
    return await sharp(core).extend({ top: TRIM_PX, bottom: TRIM_PX, left: TRIM_PX, right: TRIM_PX, background: '#ffffff' }).png().toBuffer()
}

export { gen, buildHtml, waitReady }
