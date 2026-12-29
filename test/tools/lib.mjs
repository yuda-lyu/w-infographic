import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import wpw from 'w-playwright'
import pixelmatch from 'pixelmatch'
import { PNG } from 'pngjs'
import WInfographic from '../../src/WInfographic.mjs'
import { cdn } from './cdn.mjs'

// 測試共用層: 像素比對(反鋸齒容差, 補強層)、於真瀏覽器載入 buildHtml 之頁面供語意斷言、於入口函數截圖前一刻量測頁面

const __dir = path.dirname(fileURLToPath(import.meta.url))
const DIR_PICS = path.resolve(__dir, '../pics')
const MAX_DIFF = 100 // 容許之反鋸齒雜訊像素上限
const UPDATE = process.env.UPDATE_BASELINE === '1' // 僅產製標準圖時設定

const isPng = (buf) => Buffer.isBuffer(buf) && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47

// pixelDiff: 回傳兩 PNG 之差異像素數; 尺寸不同回傳 Infinity
// pixelmatch 8 之色差度量為 OKLab HyAB(7 為 YIQ), 無選項可還原 7 之判定; 選項為
// threshold 0.1、includeAA false(忽略反鋸齒邊緣)、checkerboard true(半透明像素以棋盤格底色混合後比較, 為 8 之預設)
function pixelDiff(a, b, diffPng) {
    let pa = PNG.sync.read(a)
    let pb = PNG.sync.read(b)
    if (pa.width !== pb.width || pa.height !== pb.height) {
        return Infinity
    }
    return pixelmatch(pa.data, pb.data, diffPng ? diffPng.data : null, pa.width, pa.height, { threshold: 0.1, includeAA: false, checkerboard: true })
}

// assertBaseline: 與 test/pics/<name>.png 比對; 不符時三聯組證據落 ./testPending/(不覆蓋、不自動刪)
function assertBaseline(buf, name) {
    let fp = path.resolve(DIR_PICS, `${name}.png`)
    if (UPDATE) {
        fs.mkdirSync(DIR_PICS, { recursive: true })
        fs.writeFileSync(fp, buf)
        return
    }
    assert.ok(fs.existsSync(fp), `缺標準圖 ${name}.png`)
    let base = fs.readFileSync(fp)
    let pb = PNG.sync.read(base)
    let pc = PNG.sync.read(buf)
    let same = pb.width === pc.width && pb.height === pc.height
    let diffPng = same ? new PNG({ width: pb.width, height: pb.height }) : null
    let n = same ? pixelDiff(base, buf, diffPng) : Infinity
    if (n > MAX_DIFF) {
        let dir = path.resolve('testPending')
        let ts = Date.now()
        fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(path.join(dir, `${name}-${ts}-capture.png`), buf)
        fs.writeFileSync(path.join(dir, `${name}-${ts}-baseline.png`), base)
        if (diffPng) {
            fs.writeFileSync(path.join(dir, `${name}-${ts}-diff.png`), PNG.sync.write(diffPng))
        }
        assert.fail(`${name} 與標準圖不符: ${same ? `${n} 像素差` : `尺寸 ${pb.width}x${pb.height} 變為 ${pc.width}x${pc.height}`}, 證據於 ${dir}`)
    }
}

// withPage: 於真瀏覽器載入 html 後執行 fn(page)
async function withPage(html, fn, opt = {}) {
    let browser = await wpw.launchChromium() // 一律經 w-playwright 啟動(headless shell; 本層不啟動真 Chrome、Edge、完整 Chromium); 經 cdn.mjs 安裝之單一啟動出口掛 CDN 本地副本路由
    try {
        assert.ok(cdn.isRouted(browser), 'withPage 啟動之瀏覽器未掛 CDN 本地副本路由(漏接)')
        let page = await browser.newPage({ viewport: { width: 4000, height: 3000 }, deviceScaleFactor: opt.scale || 1 })
        await page.setContent(html, { waitUntil: opt.waitUntil || 'load' })
        await page.evaluate(() => document.fonts.ready)
        if (opt.ready) {
            await opt.ready(page)
        }
        return await fn(page)
    }
    finally {
        await browser.close()
    }
}

// requestsOf: 於真瀏覽器載入 html(等載入完成與字型就緒), 回傳頁面發出之網路請求網址(不含 data:、about:、blob:)
async function requestsOf(html) {
    let browser = await wpw.launchChromium()
    try {
        assert.ok(cdn.isRouted(browser), 'requestsOf 啟動之瀏覽器未掛 CDN 本地副本路由(漏接)')
        let page = await browser.newPage()
        let urls = []
        page.on('request', (r) => {
            urls.push(r.url())
        })
        await page.setContent(html, { waitUntil: 'load' })
        await page.evaluate(() => document.fonts.ready)
        return urls.filter((u) => !/^(data|about|blob):/.test(u))
    }
    finally {
        await browser.close()
    }
}

// rectsOf: 回傳 selector 各元素之矩形(含中心點)與文字
async function rectsOf(page, selector) {
    return await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((el) => {
        let r = el.getBoundingClientRect()
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, width: r.width, height: r.height, text: el.textContent }
    }), selector)
}

// inspect: 經入口函數出圖, 於截圖前一刻在該頁面執行 fn(page, clip) 量測(clip 為截圖範圍, p2 為元素截圖而無); 回傳 { buf, res }
async function inspect(inp, opt, fn) {
    let res
    let restore = wpw.setBrowserTypeForTest({
        launch: async (o, next) => {
            let browser = await next()
            let newPage = browser.newPage.bind(browser)
            browser.newPage = async (...a) => {
                let page = await newPage(...a)
                let shot = page.screenshot.bind(page)
                page.screenshot = async (s) => {
                    res = await fn(page, s.clip)
                    return await shot(s)
                }
                return page
            }
            return browser
        },
    })
    try {
        let buf = await WInfographic(inp, opt)
        return { buf, res }
    }
    finally {
        restore()
    }
}

// textFaults: 於頁面量每個文字節點之逐行矩形(Range 之實際文字邊界, 不取元素框), 計數不合者:
//   outside 超出截圖範圍、overlap 兩行重疊、onShape 圖形外之文字壓到圓、虛線環或六邊形、escape 圓內之文字超出該圓
async function textFaults(page, clip) {
    return await page.evaluate((clip) => {
        let lines = []
        for (let el of document.querySelectorAll('.ctit, .clab, .ttl, .nt')) {
            let w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
            while (w.nextNode()) {
                let g = document.createRange()
                g.selectNodeContents(w.currentNode)
                for (let q of g.getClientRects()) {
                    if (q.width > 0) {
                        lines.push({ l: q.left, t: q.top, r: q.right, b: q.bottom, own: /^(ctit|clab)$/.test(el.className) ? el.closest('.item, .center') : null })
                    }
                }
            }
        }
        let shape = (el, k) => {
            let q = el.getBoundingClientRect()
            return { el, x: (q.left + q.right) / 2, y: (q.top + q.bottom) / 2, r: q[k] / 2 }
        }
        let circ = [...document.querySelectorAll('.item, .center')].map((el) => shape(el, 'width'))
        let rings = [...document.querySelectorAll('.ring circle')].map((el) => shape(el, 'width'))
        let hexs = [...document.querySelectorAll('.wires polygon')].map((el) => shape(el, 'height'))
        let near = (a, s) => [Math.max(a.l - s.x, s.x - a.r, 0), Math.max(a.t - s.y, s.y - a.b, 0)]
        let far = (a, s) => Math.hypot(Math.max(Math.abs(a.l - s.x), Math.abs(a.r - s.x)), Math.max(Math.abs(a.t - s.y), Math.abs(a.b - s.y)))
        let n = { lines: lines.length, outside: 0, overlap: 0, onShape: 0, escape: 0 }
        lines.forEach((a, i) => {
            n.outside += a.l < clip.x || a.t < clip.y || a.r > clip.x + clip.width || a.b > clip.y + clip.height ? 1 : 0
            n.overlap += lines.slice(i + 1).filter((b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5).length
            n.escape += circ.filter((s) => s.el === a.own && far(a, s) > s.r).length
            n.onShape += circ.filter((s) => s.el !== a.own && Math.hypot(...near(a, s)) < s.r - 0.01).length
            if (!a.own) {
                n.onShape += rings.filter((s) => Math.hypot(...near(a, s)) < s.r && far(a, s) > s.r).length
                n.onShape += hexs.filter((s) => near(a, s)[0] < s.r * Math.sqrt(3) / 2 && near(a, s)[1] + near(a, s)[0] / Math.sqrt(3) < s.r - 0.5).length
            }
        })
        return n
    }, clip)
}

// inkOf: PNG 內深於 level 之像素範圍 { x1, y1, x2, y2 } 與圖之寬高
function inkOf(buf, level = 245) {
    let p = PNG.sync.read(buf)
    let r = { x1: p.width, y1: p.height, x2: -1, y2: -1, width: p.width, height: p.height }
    for (let y = 0; y < p.height; y++) {
        for (let x = 0; x < p.width; x++) {
            let i = (y * p.width + x) * 4
            if (p.data[i + 3] > 0 && Math.min(p.data[i], p.data[i + 1], p.data[i + 2]) < level) {
                r.x1 = Math.min(r.x1, x)
                r.y1 = Math.min(r.y1, y)
                r.x2 = Math.max(r.x2, x)
                r.y2 = Math.max(r.y2, y)
            }
        }
    }
    return r
}

// assertTrimmed: 以像素判定成品之留白, 不沿用 src 之邊界算式
//   ①四邊(sides)留白皆為 24px, 即 2 倍解析度之 48 像素: 至少 44(線框之描邊半寬至多 1.5px 不計入量測邊界)、至多 max(陰影最外緣淺於 level, 不計為內容)
//   ②內容未被畫布夾斷: 同一頁面四周另加 200px 白邊後截圖, 內容之寬高須與成品者相同
//   level 為判定內容之色階(低於者為內容); hexagon 底層光暈之外緣本即裁去, 須給 235 使其不計為內容(光暈為緩坡, 245 附近每差 1 階邊緣即移動數十像素, 不可作判定之色階)
async function assertTrimmed(buf, html, { level = 253, max = 60, sides = ['left', 'top', 'right', 'bottom'] } = {}) {
    let a = inkOf(buf, level)
    let m = { left: a.x1, top: a.y1, right: a.width - 1 - a.x2, bottom: a.height - 1 - a.y2 }
    for (let k of sides) {
        assert.ok(m[k] >= 44 && m[k] <= max, `${k} 留白 ${m[k]} 像素: ${JSON.stringify(m)}`)
    }
    let ref = await withPage(html, async (page) => {
        let size = await page.evaluate(() => {
            document.body.style.padding = '200px'
            let b = document.querySelector('.wrap').getBoundingClientRect()
            return { width: Math.ceil(b.width) + 400, height: Math.ceil(b.height) + 400 }
        })
        await page.setViewportSize(size)
        return inkOf(await page.screenshot(), level)
    }, { scale: 2 })
    assert.ok(Math.abs((a.x2 - a.x1) - (ref.x2 - ref.x1)) <= 2, `內容寬 ${a.x2 - a.x1}, 應為 ${ref.x2 - ref.x1}`)
    assert.ok(Math.abs((a.y2 - a.y1) - (ref.y2 - ref.y1)) <= 2, `內容高 ${a.y2 - a.y1}, 應為 ${ref.y2 - ref.y1}`)
}

// inkMargins: 回傳 PNG 內非白(含非透明)區域距四邊之像素數
function inkMargins(buf) {
    let r = inkOf(buf)
    return { left: r.x1, top: r.y1, right: r.width - 1 - r.x2, bottom: r.height - 1 - r.y2, width: r.width, height: r.height }
}

export { isPng, pixelDiff, assertBaseline, assertTrimmed, withPage, requestsOf, rectsOf, inspect, textFaults, inkMargins, MAX_DIFF }
