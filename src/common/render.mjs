import wpw from 'w-playwright'

const TRIM_PAD = 24 // 成品四邊統一留白 px(自視覺邊界起算)
const SCALE = 2 // 截圖解析度倍率
const MAX_PIXELS = 50000000 // 畫布像素數上限(含 2 倍解析度); 由實測定, 量測表見 sgud/rule/rulebook.md R15

// assertCanvas: 畫布(CSS px)超過像素上限即以固定訊息拒絕, 於截圖前呼叫(不使瀏覽器耗盡記憶體或逾時)
function assertCanvas(w, h) {
    if (!(w * h * SCALE * SCALE <= MAX_PIXELS)) { // 非有限值(NaN、Infinity)亦拒絕
        throw new Error(`invalid inp: must have less content, the image exceeds ${MAX_PIXELS} pixels`)
    }
}

// measure: 於頁面內量測內容之視覺聯集邊界 = getBoundingClientRect ∪ box-shadow ∪ filter(blur/drop-shadow)之逐向外擴; pad 為四邊留白
function measure({ selector, pad }) {
    // parseShadow: 解析 computed 陰影("rgba(..) Xpx Ypx Bpx Spx")為四向外擴量(blur+spread 為暈染半徑, offset 平移之)
    let parseShadow = (s) => {
        if (!s || s === 'none') {
            return { l: 0, r: 0, t: 0, b: 0 }
        }
        let v = (s.match(/(-?[\d.]+)px/g) || []).map(parseFloat)
        let ox = v[0] || 0
        let oy = v[1] || 0
        let e = (v[2] || 0) + (v[3] || 0)
        return { l: Math.max(0, e - ox), r: Math.max(0, e + ox), t: Math.max(0, e - oy), b: Math.max(0, e + oy) }
    }
    // parseFilter: 解析 computed filter; drop-shadow 同陰影語法取各向最大, blur(σ=N)視覺延伸約 1.5N
    let parseFilter = (s) => {
        let r = { l: 0, r: 0, t: 0, b: 0 }
        if (!s || s === 'none') {
            return r
        }
        for (let seg of s.split('drop-shadow').slice(1)) {
            let sh = parseShadow(seg)
            r.l = Math.max(r.l, sh.l)
            r.r = Math.max(r.r, sh.r)
            r.t = Math.max(r.t, sh.t)
            r.b = Math.max(r.b, sh.b)
        }
        let mb = s.match(/blur\((-?[\d.]+)px\)/)
        if (mb) {
            let e = 1.5 * parseFloat(mb[1])
            r.l = Math.max(r.l, e)
            r.r = Math.max(r.r, e)
            r.t = Math.max(r.t, e)
            r.b = Math.max(r.b, e)
        }
        return r
    }
    let x1 = Infinity
    let y1 = Infinity
    let x2 = -Infinity
    let y2 = -Infinity
    let w = document.querySelector('.wrap').getBoundingClientRect()
    document.querySelectorAll(selector).forEach((el) => {
        let r = el.getBoundingClientRect()
        let cs = getComputedStyle(el)
        let sh = parseShadow(cs.boxShadow)
        let fl = parseFilter(cs.filter)
        let b = [r.left - sh.l - fl.l, r.top - sh.t - fl.t, r.right + sh.r + fl.r, r.bottom + sh.b + fl.b]
        if (cs.filter !== 'none') { // 以 filter 模糊之投影外緣近透明, 量測框大於可見範圍: 以畫布扣除留白為限, 不因此加大畫布
            b = [Math.max(b[0], w.left + pad), Math.max(b[1], w.top + pad), Math.min(b[2], w.right - pad), Math.min(b[3], w.bottom - pad)]
        }
        x1 = Math.min(x1, b[0])
        y1 = Math.min(y1, b[1])
        x2 = Math.max(x2, b[2])
        y2 = Math.max(y2, b[3])
    })
    return { x1, y1, x2, y2, W: w.width, H: w.height }
}

// loadHtml: 頁面載入 html 並等字型就緒
async function loadHtml(page, html) {
    await page.setContent(html, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready) // 確保字型載入後再量測與截圖
}

// spanOf: 單一軸向之截圖範圍 { shift 平移量, from, to }; a、b 為內容兩端, size 為畫布長度
//   畫布兩端留白不足 1px 以上者, 起端以平移整數 px 補足(不改變內容之次像素位置), 末端以加長畫布補足; 不足 1px 者視為足夠, 取至畫布緣
function spanOf(a, b, size) {
    let shift = TRIM_PAD - a >= 1 ? Math.ceil(TRIM_PAD - a) : 0
    let from = shift > 0 ? 0 : Math.max(0, a - TRIM_PAD)
    let to = b + TRIM_PAD - size >= 1 ? b + TRIM_PAD : Math.min(size, b + TRIM_PAD)
    return { shift, from, to: to + shift, size: Math.ceil(Math.max(size, to)) + shift }
}

// frameContent: 使畫布涵蓋內容之視覺邊界四邊各加 TRIM_PAD, 回傳截圖範圍
async function frameContent(page, selector) {
    let bb = await page.evaluate(measure, { selector, pad: TRIM_PAD })
    let sx = spanOf(bb.x1, bb.x2, bb.W)
    let sy = spanOf(bb.y1, bb.y2, bb.H)
    assertCanvas(sx.size, sy.size)
    if (sx.shift > 0 || sy.shift > 0) {
        await page.evaluate((s) => {
            document.body.style.padding = s
        }, `${sy.shift}px 0 0 ${sx.shift}px`)
    }
    await page.setViewportSize({ width: sx.size, height: sy.size }) // viewport 涵蓋全畫布, clip 方不被視窗截斷
    return { x: sx.from, y: sy.from, width: sx.to - sx.from, height: sy.to - sy.from }
}

// renderTrimmed: 以 layout(page) 排好頁面後, 依 selector 內容之視覺邊界裁切並回傳 PNG Buffer, 成品四邊留白寬度一致(畫布須為 .wrap 且自 0,0 起)
//   瀏覽器經 w-playwright 啟動(無頭之 headless shell, 一律加入其守門參數; 受管瀏覽器未安裝時拋 code 為 E_BROWSER_MISSING 之錯誤, 請先 wpw.ensureChromium())
async function renderTrimmed(layout, selector) {
    let browser = await wpw.launchChromium()
    try {
        let page = await browser.newPage({ deviceScaleFactor: SCALE }) // 2x 提高清晰度
        await layout(page)
        let clip = await frameContent(page, selector)
        return await page.screenshot({ clip })
    }
    finally {
        await browser.close()
    }
}

export { renderTrimmed, frameContent, spanOf, loadHtml, assertCanvas, TRIM_PAD, SCALE, MAX_PIXELS }
