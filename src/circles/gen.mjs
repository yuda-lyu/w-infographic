import { PALETTE, INK } from '../common/palette.mjs'
import { esc, escBr, iconInner } from '../common/text.mjs'
import { renderTrimmed, loadHtml, assertCanvas } from '../common/render.mjs'
import { fitTexts, readBlocks } from '../common/pageText.mjs'
import { hitCircle, hitArc, anyHit, spread } from '../common/place.mjs'

// circles: 圓形放射圖(中心圓 + n 外圓), 環形均布以三角函數計算絕對定位, 不需網路
//   視覺: 中心深色大圓 + 外圓色環白圓(圖示+標籤) + 外圓間虛線環 + 外圓外側要點
//   inp: { center: { title }, items: [{ label, icon, cls, notes }] }
//     title 與 label 支援 \n 換行; icon: '<svg' raw SVG 或 'mdi:名稱'(可省略); cls: 色票鍵或 #rrggbb(未給依序循環取色)
//     notes: 外圓外側要點(字串陣列, 可省略; 依外圓於畫布左/右半自動置於外側, 正上方與正下方者置右側)
//   opt: { startAngle: 首個外圓之角度(度, 預設 -90 為正上方, 順時針遞增; 相差 360 之倍數者結果相同) }
//   文字放不下時改版面, 不裁切: 要點於可用寬度內折行; 中心標題與標籤超出圓者放大該圓(外圓同步放大, 間距不變); 外圓多於 8 個時放大環之半徑使相鄰外圓不相疊;
//     要點壓到圖形或彼此重疊時, 左右兩側改為直欄依序排開並以引線連回外圓

const R_CENTER = 150 // 中心圓半徑
const R_ITEM = 100 // 外圓半徑
const RING_W = 13 // 外圓色環寬
const GAP = 26 // 中心圓緣至外圓緣之距離
const GAP_ITEM = 10 // 相鄰外圓緣之最小距離
const PAD = 40 // 畫布外留白
const NOTE_W = 400 // 要點預留寬
const NOTE_GAP = 18 // 外圓緣至要點之距離
const FIT_PAD = 6 // 放大圓時文字至圓緣之距離
const ICO_GAP = 8 // 圖示與標籤之間距
const COL_OFF = 30 // 直欄排列時, 要點距外圓外接圓之距離
const COL_GAP = 14 // 直欄排列時, 相鄰要點塊之間距
const CENTER_TEXT = '#ffffff'
const RING = '#9aa7b0'
const RING_LINE = 3 // 虛線環之線寬
const SELECTOR = '.center, .item, .notes .nt, .ring circle' // 量 .nt 行寬而非 .notes 容器, 邊界方為真值

// 版面參數之起始值: rc 中心圓半徑、ri 外圓半徑、wc 中心標題折行寬、ws 各標籤折行寬(null 為圓之內徑)、ys 直欄排列時各要點塊之中心(null 為置於各外圓旁)
const LAY = { rc: R_CENTER, ri: R_ITEM, wc: null, ws: null, ys: null }

// colorOf: cls 為 #rrggbb 時直接使用, 色票鍵查色票(僅色票自有鍵, 不取原型鏈成員如 constructor), 其餘依序循環取色
function colorOf(cls, i) {
    if (typeof cls === 'string' && /^#[0-9a-fA-F]{6}$/.test(cls)) {
        return cls
    }
    let keys = Object.keys(PALETTE)
    return Object.prototype.hasOwnProperty.call(PALETTE, cls) ? PALETTE[cls] : PALETTE[keys[i % keys.length]]
}

const hasNotes = (it) => Array.isArray(it.notes) && it.notes.length > 0

// geoOf: 畫布尺寸、圓心、佈局半徑與各外圓之位置
function geoOf(inp, startAngle, lay) {
    let n = inp.items.length
    let R = lay.rc + GAP + lay.ri // 佈局半徑(中心到外圓心)
    if (n > 2) {
        R = Math.max(R, (lay.ri + GAP_ITEM / 2) / Math.sin(Math.PI / n))
    }
    let padX = PAD + (inp.items.some(hasNotes) ? NOTE_W : 0) // 有要點時左右加寬(左右對稱, 版面置中不偏)
    let W = 2 * (R + lay.ri) + 2 * padX
    let H = 2 * (R + lay.ri) + 2 * PAD
    let cx = W / 2
    let cy = H / 2
    let start = (startAngle % 360 + 360) % 360 // 化為 0～360, 等價之角度得相同之浮點數
    let pts = inp.items.map((_, i) => {
        let rad = (start + (360 / n) * i) % 360 * Math.PI / 180
        let cos = Math.cos(rad)
        let sin = Math.sin(rad)
        return { x: cx + R * cos, y: cy + R * sin, cos, sin, bRight: cos > -1e-9 } // 圓於畫布右半(含正上方與正下方) → 要點置右外側, 反之置左
    })
    let rOut = R + lay.ri + 14 // 外圓之外接圓半徑(含間隙), 直欄與引線以此避開各外圓
    return { W, H, cx, cy, R, pts, rOut, xCol: rOut + COL_OFF }
}

function buildHtml(inp, startAngle, lay = LAY) {
    let { rc, ri } = lay
    let { W, H, cx, cy, R, pts, rOut, xCol } = geoOf(inp, startAngle, lay)

    let leads = []
    let itemsHtml = inp.items.map((it, i) => {
        let { x, y, cos, sin, bRight } = pts[i]
        let c = colorOf(it.cls, i)
        let icon = it.icon ? `<div class="cico">${iconInner(it.icon)}</div>` : ''
        let notes = ''
        if (hasNotes(it)) {
            let off = ri * 2 + NOTE_GAP // 要點塊距外圓對側緣
            let top = '50%'
            let maxW = Math.ceil((bRight ? W - x : x) - ri - NOTE_GAP) // 折行寬: 至預留畫布之邊緣為止
            if (lay.ys) {
                off = (bRight ? cx + xCol - x : x - cx + xCol) + ri
                top = `${(lay.ys[i] - y + ri).toFixed(1)}px`
                maxW = NOTE_W
                let sx = bRight ? 1 : -1
                leads.push(`<polyline points="${[[x + ri * cos, y + ri * sin], [cx + rOut * cos, cy + rOut * sin], [cx + sx * (xCol - 8), lay.ys[i]]].map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${c}" stroke-width="1.5"/>`)
            }
            notes = `<div class="notes" data-i="${i}" style="${bRight ? 'left' : 'right'}: ${off.toFixed(1)}px; top: ${top}; max-width: ${maxW}px;">${it.notes.map((t) => `<div class="nt">${esc(t)}</div>`).join('')}</div>`
        }
        let labW = lay.ws ? ` style="width: max-content; max-width: ${lay.ws[i]}px;"` : ''
        return `<div class="item" style="left: ${(x - ri).toFixed(1)}px; top: ${(y - ri).toFixed(1)}px; --c: ${c};">
      <div class="inner">${icon}<div class="clab"${labW}>${escBr(it.label)}</div></div>${notes}
    </div>`
    }).join('\n')

    // 虛線環置底層, 半徑為佈局半徑, 外圓與中心圓覆蓋後僅餘相鄰外圓間之弧段; 引線同置底層
    let ringHtml = `<svg class="ring" width="${W}" height="${H}"><circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${RING}" stroke-width="${RING_LINE}" stroke-dasharray="14 12"/>${leads.join('')}</svg>`
    let titW = lay.wc ? ` style="width: max-content; max-width: ${lay.wc}px;"` : ''

    return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: "微軟正黑體", "Microsoft JhengHei", sans-serif; background: #ffffff; }
  .wrap { position: relative; width: ${W}px; height: ${H}px; background: #ffffff; }
  .ring { position: absolute; left: 0; top: 0; overflow: visible; }
  .center { position: absolute; left: ${cx - rc}px; top: ${cy - rc}px; width: ${rc * 2}px; height: ${rc * 2}px;
    border-radius: 50%; background: radial-gradient(circle at 42% 32%, #31475a 0%, #243845 70%); /*左上受光之浮凸*/
    box-shadow: 0 18px 34px rgba(28,43,54,.32); /*落地陰影*/
    display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
  .ctit { color: ${CENTER_TEXT}; font-size: 32px; font-weight: 700; letter-spacing: 3px; line-height: 1.55; text-shadow: 0 2px 5px rgba(0,0,0,.4); overflow-wrap: anywhere; }
  /*外圓三層: 色環(上亮下深漸層+落地陰影) → 內圓(同心置中, radial 漸層浮凸) → 內圓下緣投影於色環*/
  .item { position: absolute; width: ${ri * 2}px; height: ${ri * 2}px; border-radius: 50%;
    background: linear-gradient(168deg, color-mix(in srgb, var(--c) 74%, white) 4%, var(--c) 58%);
    box-shadow: 0 14px 26px rgba(28,43,54,.28); /*落地陰影*/
    display: flex; align-items: center; justify-content: center; }
  .inner { width: ${(ri - RING_W) * 2}px; height: ${(ri - RING_W) * 2}px; border-radius: 50%; /*同心置中, 色環均勻寬 13px*/
    background: radial-gradient(circle at 50% 30%, #ffffff 0%, #f3f4f6 52%, #e2e6ea 100%); /*中央亮邊緣灰之浮凸*/
    box-shadow: 0 8px 14px rgba(28,43,54,.32); /*內圓浮於色環之上*/
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: ${ICO_GAP}px; text-align: center; }
  .cico { color: #2c3e6b; }
  .cico svg { width: 78px; height: 78px; display: block; }
  .clab { color: ${INK.title}; font-size: 23px; font-weight: 700; letter-spacing: 1px; line-height: 1.4; overflow-wrap: anywhere; }
  .notes { position: absolute; transform: translateY(-50%); width: max-content; }
  .nt { position: relative; color: ${INK.desc}; font-size: 21px; line-height: 1.9; padding-left: 21px; overflow-wrap: anywhere; }
  .nt::before { content: ''; position: absolute; left: 0; top: 0.85em; width: 8px; height: 8px; border-radius: 50%; background: ${INK.desc}; }
</style>
</head>
<body>
  <div class="wrap">
    ${ringHtml}
${itemsHtml}
    <div class="center"><div class="ctit"${titW}>${escBr(inp.center.title)}</div></div>
  </div>
</body>
</html>`
}

// fitCircles: 中心標題與標籤超出圓者, 回傳放大後之版面參數; 皆放得下者原樣回傳
async function fitCircles(page, lay) {
    let rIn = lay.ri - RING_W
    let [tit] = await page.evaluate(fitTexts, { sel: '.ctit', gap: 0, limit: lay.rc })
    let labs = await page.evaluate(fitTexts, { sel: '.clab', gap: ICO_GAP, limit: rIn })
    let r = { ...lay }
    if (tit.need > lay.rc) {
        r.rc = Math.ceil(Math.max(lay.rc, tit.best + FIT_PAD))
        r.wc = tit.width
    }
    let over = labs.filter((v) => v.need > rIn)
    if (over.length > 0) {
        r.ri = Math.ceil(Math.max(rIn, ...over.map((v) => v.best + FIT_PAD))) + RING_W
        r.ws = labs.map((v) => (v.need > rIn ? v.width : rIn * 2)) // 原放得下者維持原折行寬
    }
    return r
}

// layout: 於頁面排好版面(放大圓、避開重疊); 內容皆放得下時即為 buildHtml 之起始版面
async function layout(page, inp, startAngle) {
    let lay = LAY
    let draw = async () => {
        let { W, H } = geoOf(inp, startAngle, lay)
        assertCanvas(W, H)
        await loadHtml(page, buildHtml(inp, startAngle, lay))
        return await page.evaluate(readBlocks, { block: '.notes', line: '.nt' })
    }
    let blocks = await draw()
    let fit = await fitCircles(page, lay)
    if (fit.wc || fit.ws) {
        lay = fit
        blocks = await draw()
    }
    let { cx, cy, R, pts, rOut } = geoOf(inp, startAngle, lay)
    let hitShape = (rect) => hitCircle(rect, cx, cy, lay.rc) || (!rect.dot && hitArc(rect, cx, cy, R, RING_LINE)) || pts.some((p) => hitCircle(rect, p.x, p.y, lay.ri))
    if (anyHit(blocks.map((b) => b.lines), hitShape)) {
        lay = { ...lay, ys: pts.map((p) => cy + rOut * p.sin) } // 先以直欄之折行寬量各塊高度, 再排開
        blocks = await draw()
        for (let bRight of [true, false]) {
            let side = blocks.filter((b) => pts[b.key].bRight === bRight).map((b) => ({ i: b.key, h: b.h, y: lay.ys[b.key] })).sort((a, b) => a.y - b.y)
            spread(side, COL_GAP).forEach((y, k) => {
                lay.ys[side[k].i] = y
            })
        }
        await draw()
    }
}

async function gen(inp, opt) {
    let { W, H } = geoOf(inp, opt.startAngle, LAY)
    assertCanvas(W, H) // 起始版面即超過像素上限者(外圓過多), 於啟動瀏覽器之前拒絕
    return await renderTrimmed(async (page) => await layout(page, inp, opt.startAngle), SELECTOR)
}

export { gen, buildHtml, layout, SELECTOR }
