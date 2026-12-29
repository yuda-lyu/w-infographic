// pageText: 於頁面內執行之文字量測(交給 page.evaluate, 函數內不得引用外部變數)

// fitTexts: 圓內文字所需之半徑; 對 sel 各元素回傳 { need, best, width }
//   need 為現行排版所需之半徑; 超過 limit 者另試不同折行寬, best 為其中最小之所需半徑, width 為其折行寬(px)
//   文字連同其上之圖示(前一個兄弟元素, 間距 gap)於圓內垂直置中; 每行以字身框(高為字級, 於行內置中)之四角判定, 圖示以其頂角判定
function fitTexts({ sel, gap, limit }) {
    let linesOf = (el) => {
        let g = document.createRange()
        g.selectNodeContents(el)
        return [...g.getClientRects()].filter((r) => r.width > 0)
    }
    let needOf = (el) => {
        let fs = parseFloat(getComputedStyle(el).fontSize)
        let b = el.getBoundingClientRect()
        let ico = el.previousElementSibling
        let icoH = ico ? ico.getBoundingClientRect().height : 0
        let icoW = ico ? ico.getBoundingClientRect().width : 0
        let total = b.height + (ico ? icoH + gap : 0)
        let top = total / 2 - b.height // 文字塊頂緣相對圓心
        let need = ico ? Math.hypot(icoW / 2, total / 2) : 0
        for (let r of linesOf(el)) {
            let y = Math.abs(top + (r.top + r.bottom) / 2 - b.top) + fs / 2
            let x = Math.max(Math.abs(r.left - (b.left + b.right) / 2), Math.abs(r.right - (b.left + b.right) / 2))
            need = Math.max(need, Math.hypot(x, y))
        }
        return need
    }
    return [...document.querySelectorAll(sel)].map((el) => {
        let need = needOf(el)
        if (need <= limit) {
            return { need, best: need, width: 0 }
        }
        let css = el.style.cssText
        let cs = getComputedStyle(el)
        let len = linesOf(el).reduce((s, r) => s + r.width, 0)
        let ico = el.previousElementSibling
        let area = len * parseFloat(cs.lineHeight) + (ico ? ico.getBoundingClientRect().height * ico.getBoundingClientRect().width : 0)
        let r0 = Math.sqrt(area / Math.PI) // 文字與圖示之面積化為圓之半徑
        let best = Infinity
        let width = 0
        for (let k = 0.8; k <= 2.4; k += 0.1) {
            let w = Math.ceil(Math.max(k * r0, 2 * parseFloat(cs.fontSize)))
            el.style.width = 'max-content'
            el.style.maxWidth = `${w}px`
            let v = needOf(el)
            if (v < best) {
                best = v
                width = w
            }
        }
        el.style.cssText = css
        return { need, best, width }
    })
}

// readBlocks: 讀取 block 各文字塊之行矩形, 並把因折行而右側留空之塊縮至最長行之寬(折行位置不變); line 為塊內之行元素
//   回傳 [{ key, h, lines: [{ l, t, r, b, dot }] }], key 為塊之 data-i; 行矩形取 Range 之實際文字邊界, 以偽元素繪製之項目符號另成一個矩形(dot 為 true)
function readBlocks({ block, line }) {
    return [...document.querySelectorAll(block)].map((el) => {
        let read = () => [...el.querySelectorAll(line)].flatMap((v) => {
            let g = document.createRange()
            g.selectNodeContents(v)
            let rs = [...g.getClientRects()].filter((r) => r.width > 0).map((r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom }))
            let cs = getComputedStyle(v, '::before')
            if (cs.content !== 'none') {
                let b = v.getBoundingClientRect()
                let l = b.left + parseFloat(cs.left)
                let t = b.top + parseFloat(cs.top)
                rs.push({ l, t, r: l + parseFloat(cs.width), b: t + parseFloat(cs.height), dot: true })
            }
            return rs
        })
        let b = el.getBoundingClientRect()
        let w = read().reduce((m, r) => Math.max(m, r.r - b.left), 0)
        if (b.width > parseFloat(getComputedStyle(el).maxWidth) - 1 && b.width - w > 1) { // 寬度已達上限者才有折行
            el.style.width = `${Math.ceil(w)}px`
        }
        return { key: Number(el.dataset.i), h: el.getBoundingClientRect().height, lines: read() }
    })
}

export { fitTexts, readBlocks }
