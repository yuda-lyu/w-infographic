// place: 圖形外側文字塊之重疊判定與排列(純幾何); 矩形為 { l, t, r, b }

// near: 矩形內距點 (cx, cy) 最近處之水平與垂直距離(點於矩形之該向範圍內者為 0)
function near(rect, cx, cy) {
    return {
        x: Math.max(rect.l - cx, cx - rect.r, 0),
        y: Math.max(rect.t - cy, cy - rect.b, 0),
    }
}

// hitCircle: 矩形是否壓到圓
function hitCircle(rect, cx, cy, r) {
    let d = near(rect, cx, cy)
    return Math.hypot(d.x, d.y) < r
}

// hitArc: 矩形是否壓到圓周線(半徑 r, 線寬 w)
function hitArc(rect, cx, cy, r, w) {
    let far = Math.hypot(Math.max(Math.abs(rect.l - cx), Math.abs(rect.r - cx)), Math.max(Math.abs(rect.t - cy), Math.abs(rect.b - cy)))
    return hitCircle(rect, cx, cy, r + w / 2) && far > r - w / 2
}

// hitHex: 矩形是否壓到尖頂六邊形(外接圓半徑 r)
function hitHex(rect, cx, cy, r) {
    let d = near(rect, cx, cy)
    return d.x < r * Math.sqrt(3) / 2 && d.y + d.x / Math.sqrt(3) < r
}

// hitRect: 兩矩形是否重疊(僅邊緣相接者不算)
function hitRect(a, b) {
    return a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b
}

// anyHit: blocks(各塊為其文字行之矩形陣列)是否有任一行壓到圖形(hitShape(rect))或與他塊之行重疊
function anyHit(blocks, hitShape) {
    return blocks.some((a, i) => a.some((ra) => hitShape(ra) || blocks.slice(i + 1).some((b) => b.some((rb) => hitRect(ra, rb)))))
}

// spread: 縱向排開文字塊使相鄰者至少相距 gap, 對原位置之位移平方和最小(保序迴歸); blocks 為 { y 中心, h 高 } 且已依 y 由小到大, 回傳各塊之中心
function spread(blocks, gap) {
    let offs = [] // 各塊緊鄰排列時相對首塊之中心位移
    blocks.forEach((b, i) => {
        offs.push(i === 0 ? 0 : offs[i - 1] + (blocks[i - 1].h + b.h) / 2 + gap)
    })
    let groups = [] // 緊鄰成群者共用同一個位移, 取群內平均
    blocks.forEach((b, i) => {
        let g = { sum: b.y - offs[i], n: 1 }
        while (groups.length > 0 && groups[groups.length - 1].sum / groups[groups.length - 1].n > g.sum / g.n) {
            let p = groups.pop()
            g.sum += p.sum
            g.n += p.n
        }
        groups.push(g)
    })
    return groups.flatMap((g) => Array(g.n).fill(g.sum / g.n)).map((v, i) => v + offs[i])
}

export { hitCircle, hitArc, hitHex, hitRect, anyHit, spread }
