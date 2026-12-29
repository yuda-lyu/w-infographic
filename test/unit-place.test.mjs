import assert from 'assert/strict'
import { hitCircle, hitArc, hitHex, hitRect, anyHit, spread } from '../src/common/place.mjs'
import { spanOf, assertCanvas, MAX_PIXELS } from '../src/common/render.mjs'

const rect = (l, t, r, b) => ({ l, t, r, b })

// 規格來源: src/common/place.mjs、src/common/render.mjs 各函數之註解; 期望值由幾何另算
describe('文字塊之重疊判定、排列與截圖範圍(純幾何)', function() {

    // 規格: 矩形與圓之最近點距離小於半徑即為壓到(恰相切者不算)
    it('hitCircle', function() {
        // 圓心 (100, 200)、半徑 10
        let h = (l, t, r, b) => hitCircle(rect(l, t, r, b), 100, 200, 10)
        assert.equal(h(90, 190, 110, 210), true, '圓心於矩形內')
        for (let [msg, near, far] of [
            ['右', [109, 195, 150, 205], [110, 195, 150, 205]],
            ['左', [50, 195, 91, 205], [50, 195, 90, 205]],
            ['下', [95, 209, 105, 250], [95, 210, 105, 250]],
            ['上', [95, 150, 105, 191], [95, 150, 105, 190]],
            ['右下角', [105.9, 207.9, 150, 250], [106, 208, 150, 250]], // 6、8、10 直角三角形
            ['左上角', [50, 150, 94.1, 192.1], [50, 150, 94, 192]],
        ]) {
            assert.equal(h(...near), true, `${msg}: 壓到`)
            assert.equal(h(...far), false, `${msg}: 相切不算`)
        }
        assert.equal(h(109.99, 150, 150, 250), true, '矩形之上下跨過圓心者, 垂直距離為 0')
        assert.equal(h(50, 209.99, 150, 250), true, '矩形之左右跨過圓心者, 水平距離為 0')
    })

    // 規格: 矩形壓到圓周線(半徑 r、線寬 w)才算; 完全在圓周內側或外側者不算
    it('hitArc', function() {
        // 圓心 (0, 0)、半徑 100、線寬 4: 線於 98～102 之間
        let h = (l, t, r, b) => hitArc(rect(l, t, r, b), 0, 0, 100, 4)
        assert.equal(h(90, -5, 110, 5), true, '橫跨圓周')
        assert.equal(h(101, -5, 150, 5), true, '自外側壓到線')
        assert.equal(h(101.9, -5, 150, 5), true, '自外側壓到線之外緣內')
        assert.equal(h(102, -5, 150, 5), false, '外側相切不算')
        assert.equal(h(0, 80, 0, 98), false, '內側相切不算')
        assert.equal(h(0, 80, 0, 98.1), true, '自內側壓到線之內緣外')
        assert.equal(h(-5, 80, 5, 98.5), true, '自內側壓到線')
        assert.equal(h(-3, 80, 3, 97), false, '內側未及')
        assert.equal(h(-150, -5, -101, 5), true, '左側')
        assert.equal(h(-5, -98.5, 5, -80), true, '上側')
        assert.equal(h(-20, -20, 20, 20), false, '圓心附近')
        assert.equal(h(-200, -200, 200, 200), true, '包住整個圓')
        assert.equal(h(-10, -98.5, 1, -90), true, '最遠點取較遠之左緣')
    })

    // 規格: 尖頂六邊形(外接圓半徑 r): 左右為垂直邊(半寬 √3r/2), 上下為頂點
    it('hitHex', function() {
        let r = 100
        let hw = r * Math.sqrt(3) / 2
        let h = (l, t, rr, b) => hitHex(rect(l, t, rr, b), 0, 0, r)
        assert.equal(h(hw - 0.1, -5, 200, 5), true, '右垂直邊內')
        assert.equal(h(hw + 0.1, -5, 200, 5), false, '右垂直邊外')
        assert.equal(h(-5, 99.9, 5, 200), true, '下頂點內')
        assert.equal(h(-5, 100.1, 5, 200), false, '下頂點外')
        assert.equal(h(hw, -5, 200, 5), false, '與右垂直邊相接不算')
        assert.equal(h(-5, 100, 5, 200), false, '與下頂點相接不算')
        // 右下斜邊: 頂點 (0, 100) 至 (hw, 50); 中點 (hw/2, 75)
        assert.equal(h(hw / 2 - 0.2, 75 - 0.2, 200, 200), true, '斜邊內')
        assert.equal(h(hw / 2 + 0.2, 75 + 0.2, 200, 200), false, '斜邊外(在外接圓內)')
        assert.equal(h(-200, -200, -hw / 2 + 0.2, -75 + 0.2), true, '左上斜邊內')
        assert.equal(h(-200, -200, -hw / 2 - 0.2, -75 - 0.2), false, '左上斜邊外')
    })

    // 規格: 兩矩形有面積重疊才算, 僅邊緣相接者不算
    it('hitRect', function() {
        let a = rect(0, 0, 10, 10)
        assert.equal(hitRect(a, rect(9, 9, 20, 20)), true)
        assert.equal(hitRect(rect(9, 9, 20, 20), a), true)
        for (let b of [rect(10, 0, 20, 10), rect(-10, 0, 0, 10), rect(0, 10, 10, 20), rect(0, -10, 10, 0)]) {
            assert.equal(hitRect(a, b), false, '相接')
            assert.equal(hitRect(b, a), false, '相接(對調)')
        }
    })

    // 規格: 任一行壓到圖形, 或與他塊之行重疊即為真; 同一塊內之行不互相比較
    it('anyHit', function() {
        let none = () => false
        let l1 = rect(0, 0, 10, 10)
        let l2 = rect(5, 5, 15, 15)
        assert.equal(anyHit([], none), false)
        assert.equal(anyHit([[l1, l2]], none), false, '同一塊內之行重疊不算')
        assert.equal(anyHit([[l1], [rect(20, 20, 30, 30)]], none), false)
        assert.equal(anyHit([[l1], [rect(20, 20, 30, 30)], [rect(40, 40, 50, 50), l2]], none), true, '首塊與末塊之第二行重疊')
        assert.equal(anyHit([[l1], [l2]], none), true)
        assert.equal(anyHit([[rect(50, 50, 51, 51)], [rect(20, 20, 30, 30), l1]], (r) => r === l1), true, '末塊之第二行壓到圖形')
    })

    // 規格: 排開後相鄰者至少相距 gap、次序不變、對原位置之位移平方和最小(以窮舉搜尋對照)
    it('spread', function() {
        assert.deepEqual(spread([], 10), [])
        assert.deepEqual(spread([{ y: 5, h: 20 }], 10), [5])
        assert.deepEqual(spread([{ y: 0, h: 20 }, { y: 30, h: 20 }], 10), [0, 30], '已相距足夠者不動')
        assert.deepEqual(spread([{ y: 0, h: 20 }, { y: 10, h: 20 }], 10), [-10, 20], '兩塊對稱推開')
        assert.deepEqual(spread([{ y: 0, h: 10 }, { y: 0, h: 30 }], 4), [-12, 12], '高度不同者以半高和加間距')
        assert.deepEqual(spread([{ y: 0, h: 10 }, { y: 0, h: 10 }, { y: 0, h: 10 }, { y: 100, h: 10 }], 0), [-10, 0, 10, 100], '只推開相疊之群')
        // 與窮舉之最小位移平方和比較(整數格點)
        let sets = [[0, 3, 4], [0, 0, 9], [2, 3, 30], [0, 8, 9]]
        for (let ys of sets) {
            let hs = [4, 6, 2]
            let need = [6, 5] // (4+6)/2+1、(6+2)/2+1
            let r = spread(ys.map((y, i) => ({ y, h: hs[i] })), 1)
            assert.ok(r[1] - r[0] >= need[0] - 1e-9 && r[2] - r[1] >= need[1] - 1e-9, `間距不足: ${r}`)
            let cost = (a) => a.reduce((m, v, i) => m + (v - ys[i]) ** 2, 0)
            let best = Infinity
            for (let a = -15; a <= 40; a += 0.5) {
                for (let b = a + need[0]; b <= 45; b += 0.5) {
                    for (let c = b + need[1]; c <= 50; c += 0.5) {
                        best = Math.min(best, cost([a, b, c]))
                    }
                }
            }
            assert.ok(cost(r) <= best + 1e-9, `位移平方和 ${cost(r)} 大於窮舉之 ${best}`)
        }
    })

    // 規格: 畫布兩端留白(24px)不足 1px 以上者補足(起端平移整數 px, 末端加長畫布); 不足 1px 者視為足夠, 取至畫布緣
    it('spanOf', function() {
        assert.deepEqual(spanOf(100, 300, 500), { shift: 0, from: 76, to: 324, size: 500 }, '兩端皆足')
        assert.deepEqual(spanOf(24, 476, 500), { shift: 0, from: 0, to: 500, size: 500 }, '恰足')
        assert.deepEqual(spanOf(23.5, 476.5, 500), { shift: 0, from: 0, to: 500, size: 500 }, '不足 1px')
        assert.deepEqual(spanOf(23, 300, 500), { shift: 1, from: 0, to: 325, size: 501 }, '起端恰差 1px')
        assert.deepEqual(spanOf(10.5, 300, 500), { shift: 14, from: 0, to: 338, size: 514 }, '起端不足, 平移整數 px')
        assert.deepEqual(spanOf(100, 477, 500), { shift: 0, from: 76, to: 501, size: 501 }, '末端恰差 1px')
        assert.deepEqual(spanOf(100, 520.5, 500), { shift: 0, from: 76, to: 544.5, size: 545 }, '內容超出末端')
        assert.deepEqual(spanOf(-6, 520, 500), { shift: 30, from: 0, to: 574, size: 574 }, '兩端皆超出')
    })

    // 規格: 畫布(CSS px)乘上 2 倍解析度之像素數至多 50,000,000; 超過與非有限值以固定訊息拒絕
    it('assertCanvas', function() {
        assert.equal(MAX_PIXELS, 50000000)
        assertCanvas(5000, 2500)
        assertCanvas(1, 1)
        let msg = { message: 'invalid inp: must have less content, the image exceeds 50000000 pixels' }
        for (let [w, h] of [[5000, 2500.001], [5000.01, 2500], [Infinity, 1], [NaN, 100], [100, NaN]]) {
            assert.throws(() => assertCanvas(w, h), msg)
        }
    })

})
