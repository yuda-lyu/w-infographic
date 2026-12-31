import assert from 'assert/strict'
import WInfographic from '../src/WInfographic.mjs'
import { layout as layoutCircles, buildHtml as buildCircles } from '../src/circles/gen.mjs'
import { layout as layoutHexagon, buildHtml as buildHexagon } from '../src/hexagon/gen.mjs'
import { fitTexts, readBlocks } from '../src/common/pageText.mjs'
import { buildHtml as buildP2 } from '../src/hierarchy/p2/gen.mjs'
import { isPng, withPage, inspect, textFaults, inkMargins } from './tools/lib.mjs'
import { useCdnGuard, useCdnEnsure } from './tools/cdn.mjs'

// 六類文字: [標題與標籤, 要點]
const TEXTS = {
    '一般長度': ['需求訪談', '訪談與分析要點'],
    '2 倍長度': ['需求訪談'.repeat(2), '訪談與分析要點'.repeat(2)],
    '10 倍長度': ['需求訪談'.repeat(10), '訪談與分析要點'.repeat(10)],
    '無空白之長英數字串': ['CustomerId2026'.repeat(4), 'https://example.com/a/b_c-d?x=1&y=2/'.repeat(3)],
    '全形半形混排': ['ABC測試１２３ｄｅｆ混排 mixed 文字', '全形ＡＢＣ與半形abc混排，含標點（括號）與 1,234.56 數值以及 long words'],
    '含換行字元': ['第一行\n第二行\n第三行\n第四行', '要點\n換行\n內容'],
}

// make: n 項、每項 k 則要點之數據; title 未給者同標籤
const make = ([label, note], n, k, icon, title = label) => ({
    center: { title },
    items: Array.from({ length: n }, () => ({ label, icon: icon ? 'mdi:wrench' : undefined, notes: Array(k).fill(note) })),
})

// boxFaults: 層級樹各節點盒內逐行文字(Range 之實際邊界)超出該盒之行數, 與各盒超出其 foreignObject(p2)之個數
const boxFaults = async (page) => await page.evaluate(() => {
    let r = { lines: 0, escape: 0, cut: 0 }
    for (let box of document.querySelectorAll('.lead, .gbox, .gcard')) {
        let b = box.getBoundingClientRect()
        let g = document.createRange()
        g.selectNodeContents(box)
        for (let q of g.getClientRects()) {
            r.lines++
            r.escape += q.left < b.left - 0.5 || q.right > b.right + 0.5 || q.top < b.top - 0.5 || q.bottom > b.bottom + 0.5 ? 1 : 0
        }
        let fo = box.closest('foreignObject')
        if (fo) {
            let f = fo.getBoundingClientRect()
            r.cut += b.bottom > f.bottom + 0.5 || b.right > f.right + 0.5 ? 1 : 0
        }
    }
    return r
})

// 規格來源: 各圖種 gen.mjs 檔頭〈文字放不下時改版面, 不裁切〉、nodeBox.mjs、render.mjs 之 MAX_PIXELS
describe('長文字之版面與畫布上限', function() {

    useCdnGuard()

    // 規格: 任何文字皆落在畫布內、彼此不重疊、不壓到圖形, 圓內之文字不超出該圓; 於截圖前一刻量, 即成品之版面
    let check = async (inp, opt) => {
        let { buf, res } = await inspect(inp, opt, textFaults)
        assert.ok(isPng(buf))
        let { lines, ...faults } = res
        assert.deepEqual(faults, { outside: 0, overlap: 0, onShape: 0, escape: 0 })
        return lines
    }
    for (let [name, t] of Object.entries(TEXTS)) {
        it(`circles ${name}`, async function() {
            assert.ok(await check(make(t, 1, 1, true), { type: 'circles', startAngle: 0 }) >= 3)
            assert.ok(await check(make(t, 4, 2, true), { type: 'circles' }) >= 13)
            assert.ok(await check(make(t, 8, 2, false), { type: 'circles', startAngle: -45 }) >= 25)
        })
        it(`hexagon ${name}`, async function() {
            assert.ok(await check(make(t, 2, 1, true), { type: 'hexagon' }) >= 5)
            assert.ok(await check(make(t, 6, 3, true), { type: 'hexagon' }) >= 25)
            assert.ok(await check(make(t, 10, 5, false), { type: 'hexagon' }) >= 61)
        })
    }

    // 規格: 只有放不下之部分才改版面; 標籤與中心標題各自放大其圓, 另一者不變
    it('只放大放不下之圓', async function() {
        let size = async (inp) => (await inspect(inp, { type: 'circles', startAngle: -45 }, async (page) => await page.evaluate(() => ['.center', '.item'].map((s) => document.querySelector(s).getBoundingClientRect().width)))).res
        let long = '一二三四五六七八九十'.repeat(5)
        assert.deepEqual(await size(make(['標籤', ''], 4, 0, true, '標題')), [300, 200], '皆放得下')
        assert.deepEqual(await size(make(['標籤', ''], 4, 0, true, '\n\n\n甲\n\n\n\n')), [300, 200], '前後之空白行不使圓放大')
        let [c1, i1] = await size(make(['標籤', ''], 4, 0, true, long))
        assert.ok(c1 > 300 && i1 === 200, `長標題: ${c1}、${i1}`)
        let [c2, i2] = await size(make([long, ''], 4, 0, true, '標題'))
        assert.ok(c2 === 300 && i2 > 200, `長標籤: ${c2}、${i2}`)
        let hex = async (title) => (await inspect(make(['標籤', '要點'], 4, 1, true, title), { type: 'hexagon' }, async (page) => await page.evaluate(() => document.querySelector('.center').getBoundingClientRect().width))).res
        assert.equal(await hex('標題'), 340)
        assert.ok(await hex(long) > 340)
    })

    // 規格: 圓放大至其內之文字(行高取字級)與圖示距圓緣 6 以上、不足 7(取整); circles 之外圓以色環內緣計, hexagon 之中心圓以承載標題之小圓計
    it('放大後之圓恰容得下文字', async function() {
        let slack = async (inp, type, sel, circle) => (await inspect(inp, { type, startAngle: -45 }, async (page) => await page.evaluate(([sel, circle]) => {
            let el = document.querySelector(sel)
            let c = el.closest(circle).getBoundingClientRect()
            let g = document.createRange()
            g.selectNodeContents(el)
            let half = parseFloat(getComputedStyle(el).fontSize) / 2
            let [cx, cy] = [(c.left + c.right) / 2, (c.top + c.bottom) / 2]
            let far = [...g.getClientRects()].filter((q) => q.width > 0).map((q) => Math.hypot(Math.max(Math.abs(q.left - cx), Math.abs(q.right - cx)), Math.abs((q.top + q.bottom) / 2 - cy) + half))
            let ico = el.previousElementSibling?.getBoundingClientRect()
            return c.width / 2 - Math.max(...far, ico ? Math.hypot(ico.width / 2, cy - ico.top) : 0)
        }, [sel, circle]))).res
        let long = '一二三四五六七八九十'.repeat(6)
        for (let [inp, type, sel, circle] of [
            [make(['標籤', ''], 4, 0, true, long), 'circles', '.ctit', '.center'],
            [make([long, ''], 4, 0, true, '標題'), 'circles', '.clab', '.inner'],
            [make([long, ''], 4, 0, false, '標題'), 'circles', '.clab', '.inner'],
            [make(['一\n二\n三\n四', ''], 4, 0, true, '標題'), 'circles', '.clab', '.inner'], // 最遠者為圖示之頂角
            [make(['標籤', ''], 4, 0, true, long), 'hexagon', '.ctit', '.cface'],
        ]) {
            let d = await slack(inp, type, sel, circle)
            assert.ok(d > 5.95 && d < 7.05, `${type} ${sel}: 文字距圓緣 ${d}`)
        }
    })

    // 規格: 放不下者取所需半徑最小之折行寬, 相同者取最窄, 至少 2 字寬; 每行僅一字者任何折行寬之半徑皆同, 故為 2 × 23
    it('所需半徑相同之折行寬取最窄者', async function() {
        let r = await withPage(buildCircles(make(['一\n二\n三\n四', ''], 1, 0, true, '題'), 0), async (page) => await page.evaluate(fitTexts, { sel: '.clab', gap: 8, limit: 0 }))
        assert.equal(r.length, 1)
        assert.ok(r[0].need > 0 && r[0].best === r[0].need, JSON.stringify(r))
        assert.equal(r[0].width, 46)
    })

    // 規格: 圖形旁之文字於預留寬(circles 400、hexagon 430)加畫布留白 40 扣間距內折行; 改直欄者於預留寬內折行,
    //   距圖形外緣固定(circles 為外圓之外接圓再加 44; hexagon 為最外槽線框再加 30), 相鄰塊至少相距 14(hexagon 16);
    //   各塊以引線連回圖形: 起於圓緣(circles, 並於外接圓轉折)或線框之外側垂直邊(hexagon), 止於該塊近圖形之一側外 8、其垂直中心
    it('外側文字之折行寬與直欄之間距', async function() {
        let read = async (inp, opt, sel) => (await inspect(inp, opt, async (page) => await page.evaluate((sel) => {
            let c = document.querySelector('.center').getBoundingClientRect()
            let [cx, cy] = [(c.left + c.right) / 2, (c.top + c.bottom) / 2]
            let bs = [...document.querySelectorAll(sel)].map((el) => {
                let b = el.getBoundingClientRect()
                return { bRight: b.left > cx, off: b.left > cx ? b.left - cx : cx - b.right, t: b.top, b: b.bottom, y: (b.top + b.bottom) / 2 - cy, maxW: el.style.maxWidth }
            })
            let svg = document.querySelector('.ring, .wires')
            let o = svg.getBoundingClientRect()
            let shapes = [...document.querySelectorAll('.item, .wires polygon')].map((el) => el.getBoundingClientRect()).map((q) => [(q.left + q.right) / 2 - cx, (q.top + q.bottom) / 2 - cy])
            let leads = [...document.querySelectorAll('polyline')].map((el) => [...el.points].map((p) => [p.x + o.left - cx, p.y + o.top - cy])) // 相對圖心
            return { bs, leads, shapes, text: svg.textContent.trim() }
        }, sel))).res
        let side = (t, n, k) => make(t, n, k, false, '題')
        let long = ['標籤', '長'.repeat(60)]
        let [hw, step, r0] = [Math.sqrt(3) / 2 * 125, Math.sqrt(3) / 2 * 125 * 1.07, 170 + 22 + 44 + 140]
        let hexExt = Math.sqrt(r0 * r0 - (1.5 * 125 * 1.07) ** 2) - step + 2 * step // 最外槽形心距中心: 由第 2 槽之淨距定欄軸
        for (let [type, sel, near, wide, off, gap] of [
            ['circles', '.notes', 422, 400, 276 + 100 + 14 + 30, 14],
            ['hexagon', '.side', 470, 430, hexExt + hw * 1.185 + 30, 16],
        ]) {
            let a = await read(side(long, 1, 1), { type, startAngle: 0 }, sel)
            assert.deepEqual([a.bs.length, a.bs[0].maxW, a.leads.length], [1, `${near}px`, 0], `${type} 圖形旁`)
            let n = type === 'circles' ? 8 : 10
            let { bs, leads, shapes, text } = await read(side(long, n, 3), { type, startAngle: -45 }, sel)
            assert.deepEqual([leads.length, shapes.length, text], [n, n, ''])
            leads.forEach((ps, i) => {
                let [from, to, sx] = [ps[0], ps[ps.length - 1], bs[i].bRight ? 1 : -1]
                let msg = `${type} 第 ${i} 條引線 ${JSON.stringify(ps)}`
                assert.ok(Math.abs(to[0] - sx * (off - 8)) < 0.2 && Math.abs(to[1] - bs[i].y) < 0.7, `${msg} 應止於文字塊旁 ${bs[i].y}`)
                let [dx, dy] = [from[0] - shapes[i][0], from[1] - shapes[i][1]]
                if (type === 'circles') {
                    assert.ok(ps.length === 3 && Math.abs(Math.hypot(dx, dy) - 100) < 0.2 && Math.abs(Math.hypot(...ps[1]) - 390) < 0.2, msg)
                }
                else {
                    assert.ok(ps.length === 2 && Math.abs(dx - sx * hw * 1.185) < 0.2 && Math.abs(dy) < 0.2, msg)
                }
            })
            for (let bRight of [true, false]) {
                let q = bs.filter((b) => b.bRight === bRight).sort((x, y) => x.t - y.t)
                assert.ok(q.length >= 3)
                q.forEach((b) => assert.ok(b.maxW === `${wide}px` && Math.abs(b.off - off) < 0.2, `${type} 直欄: ${JSON.stringify(b)}, 應距中心 ${off}`))
                let gaps = q.slice(1).map((b, i) => b.t - q[i].b)
                assert.ok(Math.abs(Math.min(...gaps) - gap) < 0.2, `${type} 相鄰塊之間距 ${gaps}`)
            }
        }
    })

    // 規格: 避讓判定所用之文字範圍含各行文字與其項目符號: circles 之項目符號為要點左緣、距其頂緣 0.85 字高之 8 見方圓點,
    //   hexagon 者為行內文字, 不另計; 已折行之塊縮至最長行之寬
    it('文字塊之範圍含各行文字與項目符號', async function() {
        let inp = { center: { title: '題' }, items: [{ label: '標籤', notes: ['短', '長'.repeat(60)] }] }
        let read = async (html, block, line) => await withPage(html, async (page) => {
            let blocks = await page.evaluate(readBlocks, { block, line })
            let [box, ...els] = await page.evaluate((sels) => sels.flatMap((v) => [...document.querySelectorAll(v)]).map((el) => {
                let b = el.getBoundingClientRect()
                return { l: b.left, t: b.top, r: b.right, h: b.height }
            }), [block, line])
            assert.equal(blocks.length, 1)
            assert.deepEqual([blocks[0].key, blocks[0].h], [0, box.h])
            let texts = blocks[0].lines.filter((v) => !v.dot)
            assert.ok(texts.length >= els.length + 2 && texts.every((v) => v.l >= box.l - 0.5 && v.r <= box.r + 0.5 && v.b > v.t), JSON.stringify(texts))
            let slack = box.r - Math.max(...texts.map((v) => v.r))
            assert.ok(slack >= -0.1 && slack < 1.1, `最長行距塊右緣 ${slack}`)
            return { dots: blocks[0].lines.filter((v) => v.dot), els }
        })
        let { dots, els } = await read(buildCircles(inp, 0), '.notes', '.nt')
        assert.equal(dots.length, 2)
        dots.forEach((d, i) => assert.ok([d.l - els[i].l, d.t - els[i].t - 0.85 * 21, d.r - d.l - 8, d.b - d.t - 8].every((v) => Math.abs(v) < 0.1), JSON.stringify([d, els[i]])))
        assert.deepEqual((await read(buildHexagon(inp), '.side', '.ttl, .nt')).dots, [])
    })

    // 規格: 節點盒寬固定, 無空白之長字串(網址、識別字)於盒內折行, 盒高依內容
    let longs = ['https://example.com/a/b_c-d?x=1&y=2'.repeat(3), 'C:/data/project/output/report/final', 'customerRelationshipManagementServiceIdentifier', '一二三四五六七八九十'.repeat(4), 'mixed 混排 veryLongIdentifierWithoutAnySpace 文字']
    let tree = {
        title: longs[2],
        subtitle: longs[0],
        children: longs.map((v, i) => ({ title: v, desc: v, items: [v, '短'], icon: i % 2 ? 'mdi:wrench' : undefined, children: i ? undefined : [{ title: v }] })),
    }
    it('hierarchy p1 節點內之長字串不超出節點盒', async function() {
        for (let boxStyle of ['band', 'card']) {
            let { res } = await inspect({ tree }, { type: 'hierarchy', boxStyle }, boxFaults)
            assert.equal(res.escape, 0, `${boxStyle}: ${JSON.stringify(res)}`)
            assert.ok(res.lines > 40)
        }
    })

    // 規格: 畫布像素數(含 2 倍解析度)至多 50,000,000, 超過者於截圖前以固定訊息拒絕, 瀏覽器不崩潰、不逾時
    it('內容過多而超過畫布像素上限者以固定訊息拒絕', async function() {
        let msg = { message: 'invalid inp: must have less content, the image exceeds 50000000 pixels' }
        let wide = { title: 'r', children: Array.from({ length: 1500 }, (_, i) => ({ title: `n${i}`, desc: '說明文字'.repeat(20) })) }
        await assert.rejects(() => WInfographic({ tree: wide }, { type: 'hierarchy' }), msg)
        await assert.rejects(() => WInfographic({ tree: wide }, { type: 'hierarchy', boxStyle: 'card' }), msg)
        await assert.rejects(() => WInfographic(make(['x', '長'.repeat(100000)], 4, 1, false), { type: 'circles' }), msg)
        await assert.rejects(() => WInfographic(make(['x', '長'.repeat(100000)], 4, 1, false), { type: 'hexagon' }), msg)
        await assert.rejects(() => WInfographic(make(['x', 'y'], 1000, 1, false), { type: 'circles' }), msg, '外圓過多')
    })

    // 規格: 版面本身已超過像素上限者, 於把內容載入頁面之前即拒絕(不使瀏覽器排版過大之頁面); 以假頁面計載入次數, 不開瀏覽器
    it('版面超過像素上限者於載入頁面內容前即拒絕', async function() {
        let msg = { message: 'invalid inp: must have less content, the image exceeds 50000000 pixels' }
        let loads = 0
        let need = 0
        let page = {
            setContent: async () => {
                loads++
            },
            evaluate: async (fn) => (fn === fitTexts ? [{ need, best: need, width: 100 }] : []),
        }
        await assert.rejects(() => layoutCircles(page, make(['x', 'y'], 1000, 1, false), -90), msg)
        assert.equal(loads, 0, '外圓過多')
        need = 100000
        await assert.rejects(() => layoutCircles(page, make(['x', 'y'], 4, 1, false), -90), msg)
        assert.equal(loads, 1, 'circles 放大後之版面')
        await assert.rejects(() => layoutHexagon(page, make(['x', 'y'], 4, 1, false)), msg)
        assert.equal(loads, 2, 'hexagon 放大後之版面')
    })

    // 規格: 排版須載入多次者(起始、直欄量高、排開), 待最後一次載入完成後才交付截圖; 以載入有延遲之假頁面驗, 不開瀏覽器
    it('最後一次載入完成後才結束排版', async function() {
        let blocks = [0, 1, 2, 3].map((key) => ({ key, h: 50, lines: [{ l: -1e5, t: -1e5, r: 1e5, b: 1e5 }] })) // 必壓到圖形
        for (let [type, run] of [['circles', (page) => layoutCircles(page, make(['x', 'y'], 4, 1, false), -90)], ['hexagon', (page) => layoutHexagon(page, make(['x', 'y'], 4, 1, false))]]) {
            let n = { start: 0, loaded: 0, ready: 0 }
            await run({
                setContent: async () => {
                    n.start++
                    await new Promise((resolve) => setTimeout(resolve, 5))
                    n.loaded++
                },
                evaluate: async (fn) => {
                    if (fn === fitTexts) {
                        return [{ need: 0, best: 0, width: 0 }]
                    }
                    if (fn === readBlocks) {
                        return blocks
                    }
                    n.ready++ // 等字型就緒
                },
            })
            assert.deepEqual(n, { start: 3, loaded: 3, ready: 3 }, type)
        }
    })

    describe('hierarchy p2', function() {

        useCdnEnsure()

        let p2Page = { ready: async (page) => await page.waitForFunction('window.__done === true', null, { timeout: 15000 }) }
        let P2 = { nodeWidth: 196, width: 1300, height: 640, compact: false }

        // 規格: 根節點盒寬固定 280, 標題或副標放不下時於盒內折行、盒高依內容; 放得下者維持原高(僅標題 58, 含副標 78)
        it('根節點之長標題於盒內折行', async function() {
            let root = async (t) => await withPage(buildP2({ tree: { ...t, children: [{ title: '甲' }] } }, P2), async (page) => ({
                ...await boxFaults(page),
                ...await page.evaluate(() => {
                    let el = document.querySelector('.lead')
                    return { w: el.offsetWidth, h: el.offsetHeight }
                }),
            }), p2Page)
            for (let t of [{ title: longs[3] }, { title: longs[0] }, { title: '短', subtitle: longs[3] }, { title: longs[2], subtitle: longs[1], icon: 'mdi:store' }]) {
                let r = await root(t)
                assert.equal(r.escape + r.cut, 0, `${t.title}: ${JSON.stringify(r)}`)
                assert.equal(r.w, 280)
                assert.ok(r.h > 78, `盒高 ${r.h} 應依內容增高`)
            }
            let a = await root({ title: '門市營運' })
            assert.deepEqual([a.w, a.h, a.escape + a.cut], [280, 58, 0])
            let b = await root({ title: '門市營運', subtitle: '副標' })
            assert.deepEqual([b.w, b.h, b.escape + b.cut], [280, 78, 0])
        })

        // 規格: 節點高為內容之實際高度; 於 nodeWidth 允許之範圍內, 任何內容皆不得被節點邊界裁掉, 節點高亦不得多於內容(多出者連接線與盒脫開)
        it('節點高於各寬度下皆恰容得下內容', async function() {
            let nodes = [
                { title: '甲' },
                { title: '一二三四五六七八九十一二' },
                { title: '一二三四五六七八九十'.repeat(4) },
                { title: '一二三四五六七八九十一二', icon: 'mdi:wrench' },
                { title: '條列', items: ['一二三四五六七八九十一二三四五六七八', '短', '一二三四五六七八九十一二'] },
                { title: '說明', desc: '一二三四五六七八九十'.repeat(6) },
                { title: longs[0] },
                { title: longs[1], icon: 'mdi:wrench' },
                { title: '識別字', items: [longs[2], 'user_account_identifier'] },
                { title: '網址', desc: longs[0] },
                { title: '混排', items: ['ABC測試１２３ｄｅｆ混排 mixed 文字'], desc: longs[4] },
                { title: '第一行\n第二行', desc: '全形ＡＢＣ與半形abc混排，含標點（括號）與 1,234.56 數值' },
            ]
            let widths = [...Array.from({ length: 40 }, (_, i) => Math.round(80 + i * 920 / 39)), 196, 203, 226]
            assert.ok(widths[0] === 80 && widths[39] === 1000 && new Set(widths).size >= 40)
            await withPage('<p>', async (page0) => {
                let run = async (nodeWidth) => {
                    let page = await page0.context().browser().newPage({ viewport: { width: 1280, height: 720 } }) // 各寬度各開新分頁: 同一分頁重新載入內容會沿用前次之 window
                    await page.setContent(buildP2({ tree: { title: 'r', children: nodes } }, { ...P2, nodeWidth }), { waitUntil: 'load' })
                    await p2Page.ready(page)
                    let r = await page.evaluate(() => [...document.querySelectorAll('.gbox')].map((b) => ({ need: parseFloat(getComputedStyle(b).height), got: Number(b.closest('foreignObject').getAttribute('height')) })))
                    assert.equal(r.length, nodes.length)
                    r.forEach((v, i) => assert.ok(v.got >= v.need && v.got < v.need + 1, `nodeWidth ${nodeWidth} 之第 ${i} 個節點: 需 ${v.need}, 得 ${v.got}`))
                    let f = await boxFaults(page)
                    assert.equal(f.escape + f.cut, 0, `nodeWidth ${nodeWidth}: ${JSON.stringify(f)}`)
                    await page.close()
                }
                for (let i = 0; i < widths.length; i += 4) { // 同一瀏覽器內每次 4 個分頁
                    await Promise.all(widths.slice(i, i + 4).map(run))
                }
            })
        })

        // 規格: width、height 為畫布尺寸, 內容自動縮放至畫布內; height 較小時內容不得超出上下緣
        it('較小之 height 不裁切內容', async function() {
            let inp = { tree: { title: '門市', children: [{ title: '甲', desc: '說明文字' }, { title: '乙', children: [{ title: '丙' }] }] } }
            for (let [width, height] of [[1300, 200], [1300, 300], [1300, 400], [200, 200], [1300, 640], [300, 900]]) {
                let r = await withPage(buildP2(inp, { ...P2, width, height }), async (page) => await page.evaluate(() => {
                    let c = document.querySelector('#chart').getBoundingClientRect()
                    let bs = [...document.querySelectorAll('.lead, .gbox')].map((el) => el.getBoundingClientRect())
                    return { n: bs.length, w: c.width, h: c.height, out: bs.filter((b) => b.left < c.left || b.right > c.right || b.top < c.top || b.bottom > c.bottom).length }
                }), p2Page)
                assert.deepEqual(r, { n: 4, w: width, h: height, out: 0 })
            }
            let m = inkMargins(await WInfographic(inp, { type: 'hierarchy', mode: 'p2', height: 300 }))
            for (let k of ['left', 'right', 'top', 'bottom']) {
                assert.ok(m[k] >= 24 && m[k] <= 32, `${k} 留白 ${m[k]}`)
            }
        })

        // 規格: 內容依所給之 height 縮放; 受高度所限之樹, height 愈大內容愈大
        //   引擎之 fit 於內容四周各留 50 單位後占繪圖高之 90%, 繪圖高為 height 減 20(預設 640 者為 620); 期望之縮放由此幾何算出
        it('較大之 height 依所給之高放大內容', async function() {
            let chain = null
            for (let title of ['己', '戊', '丁', '丙', '乙', '甲']) {
                chain = { title, children: chain ? [chain] : [] }
            }
            let inp = { tree: { title: '門市', children: [chain] } }
            await withPage('<p>', async (page0) => {
                await Promise.all([[600, 620], [640, 620], [641, 621], [880, 860], [2000, 1980]].map(async ([height, svgH]) => {
                    let page = await page0.context().browser().newPage({ viewport: { width: 1280, height: 720 } }) // 各高度各開新分頁, 視窗同產品端
                    await page.setContent(buildP2(inp, { ...P2, height }), { waitUntil: 'load' })
                    await p2Page.ready(page)
                    let r = await page.evaluate(() => {
                        let c = document.querySelector('#chart').getBoundingClientRect()
                        let bs = [...document.querySelectorAll('#chart .node-foreign-object')].map((el) => ({ q: el.getBoundingClientRect(), w: Number(el.getAttribute('width')) }))
                        let top = Math.min(...bs.map((b) => b.q.top))
                        let bottom = Math.max(...bs.map((b) => b.q.bottom))
                        return { n: bs.length, scale: bs[0].q.width / bs[0].w, tall: bottom - top, inside: top >= c.top && bottom <= c.bottom }
                    })
                    assert.equal(r.n, 7)
                    assert.ok(r.inside, `height ${height} 之內容須在畫布內`)
                    let exp = 0.9 * svgH / (r.tall / r.scale + 100)
                    assert.ok(Math.abs(r.scale - exp) < 5e-4, `height ${height} 之縮放 ${r.scale}, 應為 ${exp}`)
                }))
            })
            // 經入口函數出圖: 未給 height 同 640; 成品之內容高隨 height 等比
            let run = async (o) => {
                let m = inkMargins(await WInfographic(inp, { type: 'hierarchy', mode: 'p2', ...o }))
                return m.height - m.top - m.bottom
            }
            let [def, h640, h880, h2000] = [await run({}), await run({ height: 640 }), await run({ height: 880 }), await run({ height: 2000 })]
            assert.equal(def, h640)
            assert.ok(Math.abs(h880 / h640 - 860 / 620) < 0.01, `880 與 640 之比 ${h880 / h640}`)
            assert.ok(Math.abs(h2000 / h640 - 1980 / 620) < 0.02, `2000 與 640 之比 ${h2000 / h640}`)
        })

        // 規格: 受寬度所限之樹, 加大 height 不改變內容大小
        it('受寬度所限者加大 height 不改變內容大小', async function() {
            let inp = { tree: { title: '門市', children: Array.from({ length: 7 }, (_, i) => ({ title: `第${i + 1}店` })) } }
            let size = async (height) => {
                let { left, right, top, bottom, width, height: h } = inkMargins(await WInfographic(inp, { type: 'hierarchy', mode: 'p2', height }))
                return [width - left - right, h - top - bottom]
            }
            let a = await size(640)
            let b = await size(2000)
            assert.ok(Math.abs(a[0] - b[0]) <= 2 && Math.abs(a[1] - b[1]) <= 2, `${a} 與 ${b}`)
        })

        // 規格: width 與 height 各在上限內而相乘超過畫布像素上限者, 於啟動瀏覽器前拒絕
        it('width 乘 height 超過像素上限者拒絕', async function() {
            await assert.rejects(() => WInfographic({ tree: { title: 'r' } }, { type: 'hierarchy', mode: 'p2', width: 5000, height: 2501 }), { message: 'invalid opt.width: must be at most 12500000 when multiplied by opt.height' })
            assert.ok(isPng(await WInfographic({ tree: { title: 'r' } }, { type: 'hierarchy', mode: 'p2', width: 5000, height: 2500 })), '恰為上限者可出圖')
        })

    })

})
