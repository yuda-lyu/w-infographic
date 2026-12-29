import assert from 'assert/strict'
import crypto from 'crypto'
import WInfographic from '../src/WInfographic.mjs'
import { isPng } from './tools/lib.mjs'
import { circlesInp, hexagonInp, treeBandInp, treeCardInp, treeP2Inp } from './tools/data.mjs'
import { useCdnGuard, useCdnEnsure } from './tools/cdn.mjs'

const copy = (v) => JSON.parse(JSON.stringify(v))
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex')

// rejects: 以完整訊息比對(固定詞彙, 不回顯輸入值)
const rejects = async (inp, opt, message) => {
    await assert.rejects(() => WInfographic(inp, opt), { message })
}

// chain: n 層之單鏈層級樹
const chain = (n) => {
    let tree = { title: 'r' }
    let p = tree
    for (let i = 1; i < n; i++) {
        p.children = [{ title: `L${i}` }]
        p = p.children[0]
    }
    return tree
}

// 規格來源: src/WInfographic.mjs 之 JSDoc、src/common/checkInp.mjs 檔頭; 訊息依 dspec 輸入參數之檢測機制 V19(invalid <名稱>: must …)、V20(不回顯輸入值)
describe('inp 與 opt 之檢核', function() {

    useCdnGuard()

    // 規格: notes、items、children 只有 undefined 與 null 視為未給, 其餘非陣列者(含 false、0、空字串、NaN)一律拋錯, 訊息帶該處之位置
    it('選填之陣列給了而非陣列者拋錯', async function() {
        for (let bad of [false, true, 0, 5, NaN, '', 'SECRET', {}, { length: 1 }, () => {}]) {
            for (let type of ['circles', 'hexagon']) {
                await rejects({ center: { title: 'a' }, items: [{ label: 'x' }, { label: 'y', notes: bad }] }, { type }, 'invalid inp.items[1].notes: must be an array')
            }
            for (let k of ['items', 'children']) {
                await rejects({ tree: { title: 'a', children: [{ title: 'b' }, { title: 'c', [k]: bad }] } }, { type: 'hierarchy' }, `invalid inp.tree.children[1].${k}: must be an array`)
                await rejects({ tree: { title: 'a', [k]: bad } }, { type: 'hierarchy', mode: 'p2' }, `invalid inp.tree.${k}: must be an array`)
            }
        }
    })

    // 規格: 同上, undefined、null 與空陣列為未給或無內容, 可出圖
    it('選填之陣列為 undefined、null、空陣列者可出圖', async function() {
        for (let v of [undefined, null, []]) {
            for (let type of ['circles', 'hexagon']) {
                assert.ok(isPng(await WInfographic({ center: { title: 'a' }, items: [{ label: 'x', notes: v }] }, { type })))
            }
            assert.ok(isPng(await WInfographic({ tree: { title: 'a', items: v, children: v } }, { type: 'hierarchy' })))
            assert.ok(isPng(await WInfographic({ tree: { title: 'a', children: [{ title: 'b', items: v, children: v }] } }, { type: 'hierarchy' })))
        }
    })

    // 規格: 必給之欄位不合者指出是哪一處; items 是否為空以長度判定, 元素缺欄位另給該元素之訊息
    it('必給之欄位不合者之訊息指出位置', async function() {
        for (let type of ['circles', 'hexagon']) {
            let c = { title: 'a' }
            for (let inp of [undefined, null, 5, 'x', [], () => {}, new Map()]) {
                await rejects(inp, { type }, 'invalid inp: must be an object')
            }
            await rejects({ items: [{ label: 'x' }] }, { type }, 'invalid inp.center: must be an object')
            await rejects({ center: 'a', items: [{ label: 'x' }] }, { type }, 'invalid inp.center: must be an object')
            await rejects({ center: {}, items: [{ label: 'x' }] }, { type }, 'invalid inp.center.title: must be a non-empty string')
            await rejects({ center: { title: '' }, items: [{ label: 'x' }] }, { type }, 'invalid inp.center.title: must be a non-empty string')
            for (let items of [undefined, null, [], {}, 'ab']) {
                await rejects({ center: c, items }, { type }, 'invalid inp.items: must be a non-empty array')
            }
            await rejects({ center: c, items: [{}] }, { type }, 'invalid inp.items[0].label: must be a non-empty string')
            await rejects({ center: c, items: [{ label: 'x' }, { label: 5 }] }, { type }, 'invalid inp.items[1].label: must be a non-empty string')
            await rejects({ center: c, items: [{ label: 'x' }, null] }, { type }, 'invalid inp.items[1]: must be an object')
            await rejects({ center: c, items: new Array(2) }, { type }, 'invalid inp.items[0]: must be an object')
        }
        let h = { type: 'hierarchy' }
        await rejects(null, h, 'invalid inp: must be an object')
        await rejects({}, h, 'invalid inp.tree: must be an object')
        await rejects({ tree: {} }, h, 'invalid inp.tree.title: must be a non-empty string')
        await rejects({ tree: { title: 'a', children: [{ title: 'b' }, { title: 'c', children: [{ title: 'd' }, {}] }] } }, h, 'invalid inp.tree.children[1].children[1].title: must be a non-empty string')
        await rejects({ tree: { title: 'a', children: [5] } }, h, 'invalid inp.tree.children[0]: must be an object')
    })

    // 規格: 讀取時拋錯之輸入以固定訊息拒絕, 不外露其錯誤內容; 其他欄位過深而無法複製者亦同
    it('讀取時拋錯與無法複製之 inp 以固定訊息拒絕', async function() {
        let boom = () => {
            throw new Error('SECRET')
        }
        let msg = 'invalid inp: must be a readable object'
        await rejects(Object.defineProperty({ items: [{ label: 'x' }] }, 'center', { enumerable: true, get: boom }), { type: 'circles' }, msg)
        await rejects({ tree: Object.defineProperty({}, 'title', { enumerable: true, get: boom }) }, { type: 'hierarchy' }, msg)
        let deep = {}
        let p = deep
        for (let i = 0; i < 20000; i++) {
            p.a = {}
            p = p.a
        }
        await rejects({ center: { title: 'a' }, items: [{ label: 'x', extra: deep }] }, { type: 'circles' }, msg)
    })

    // 規格: 檢核與繪製用同一份副本; 每次讀取回傳不同值之存取器, 以複製所得之值檢核
    it('各次讀取之值不同之層級樹, 以副本之值檢核', async function() {
        let once = (key, good, bad) => {
            let n = 0
            return Object.defineProperty({ title: 'a' }, key, { enumerable: true, configurable: true, get: () => (n++ === 0 ? good : bad) })
        }
        for (let mode of ['p1', 'p2']) {
            await rejects({ tree: once('title', 'a', 5) }, { type: 'hierarchy', mode }, 'invalid inp.tree.title: must be a non-empty string')
        }
    })

    // 規格: 層級樹至多 50 層; 循環參照與超過層數者以同一個固定訊息拒絕, 不得用盡呼叫堆疊或停住
    it('循環參照與超過層數上限以固定訊息拒絕', async function() {
        let msg = 'invalid inp.tree: must have at most 50 levels and no circular reference'
        let self = { title: 'a' }
        self.children = [self]
        let far = chain(5)
        far.children[0].children[0].children = [{ title: 'x', children: [far] }]
        for (let mode of ['p1', 'p2']) {
            await rejects({ tree: self }, { type: 'hierarchy', mode }, msg)
            await rejects({ tree: far }, { type: 'hierarchy', mode }, msg)
            await rejects({ tree: chain(51) }, { type: 'hierarchy', mode }, msg)
            await rejects({ tree: chain(20000) }, { type: 'hierarchy', mode }, msg)
        }
        assert.ok(isPng(await WInfographic({ tree: chain(50) }, { type: 'hierarchy' })), '恰為上限者可出圖')
        let same = { title: '同一節點' }
        assert.ok(isPng(await WInfographic({ tree: { title: 'a', children: [same, same] } }, { type: 'hierarchy' })), '同一節點被引用兩次而未成循環者可出圖')
    })

    // 規格: 層級樹至多 2000 個節點; 同一節點被引用多次者逐次計
    it('超過節點數上限以固定訊息拒絕', async function() {
        let msg = 'invalid inp.tree: must have at most 2000 nodes'
        let wide = (n) => ({ title: 'r', children: Array.from({ length: n }, () => ({ title: 'x' })) })
        await rejects({ tree: wide(2000) }, { type: 'hierarchy' }, msg)
        let t = { title: 'x' }
        for (let i = 0; i < 40; i++) {
            t = { title: 'x', children: [t, t] } // 只有 41 個物件, 展開後為 2 的 41 次方級
        }
        await rejects({ tree: t }, { type: 'hierarchy' }, msg)
        await rejects({ tree: wide(1999) }, { type: 'hierarchy' }, 'invalid inp: must have less content, the image exceeds 50000000 pixels') // 恰為上限者通過節點數之檢核, 由像素上限拒絕
    })

    // 規格: opt 只收一般物件(未給、null 視為未給)並只讀自有鍵
    it('opt 給了而非一般物件者拋錯', async function() {
        class Opt {
            constructor() {
                this.type = 'circles'
            }
        }
        let bad = [5, 'circles', true, ['circles'], Object.assign([], { type: 'circles' }), Object.assign(() => {}, { type: 'circles' }), new Map(), new Opt(), Object.create({ type: 'circles' })]
        for (let opt of bad) {
            await rejects(circlesInp, opt, 'invalid opt: must be a readable object')
        }
        for (let opt of [undefined, null, {}, { type: 'pie' }, { type: 'Circles' }]) {
            await rejects(circlesInp, opt, 'invalid opt.type: must be one of \'circles\', \'hexagon\', \'hierarchy\'')
        }
    })

    describe('呼叫後呼叫端再改動輸入', function() {

        useCdnEnsure()

        // 規格: opt 與 inp 於呼叫當下取副本, 檢核與繪製用同一份; 呼叫後改值、刪鍵、補上原本沒有之鍵皆不影響本次結果
        let cases = [
            ['circles', circlesInp, {}, (v) => v.items[0], 'notes', 'cls'],
            ['hexagon', hexagonInp, {}, (v) => v.items[0], 'notes', 'side'],
            ['hierarchy p1 band', treeBandInp, {}, (v) => v.tree.children[0], 'children', 'items'],
            ['hierarchy p1 card', treeCardInp, { boxStyle: 'card' }, (v) => v.tree.children[0], 'desc', 'children'],
            ['hierarchy p2', treeP2Inp, { mode: 'p2' }, (v) => v.tree.children[0], 'items', 'desc'],
        ]
        for (let [name, src, o, at, kDel, kAdd] of cases) {
            it(name, async function() {
                let org = copy(src)
                delete at(org)[kAdd] // 使該鍵於呼叫時不存在
                let opt = { type: name.split(' ')[0], ...o }
                let exp = sha(await WInfographic(copy(org), copy(opt)))
                let add = { cls: '#ff0000', side: 'right', items: ['補上'], children: [{ title: '補上' }], desc: '補上' }
                let edits = {
                    '改值': (inp, op) => {
                        for (let k of ['title', 'label']) {
                            if (at(inp)[k]) {
                                at(inp)[k] = '改過之文字'
                            }
                        }
                        if (inp.center) {
                            inp.center.title = '改過之文字'
                        }
                        op.type = 'pie'
                    },
                    '改為不合之值': (inp) => {
                        for (let k of Object.keys(inp)) {
                            inp[k] = null
                        }
                    },
                    '刪鍵': (inp, op) => {
                        delete at(inp)[kDel]
                        delete op.type
                    },
                    '補鍵': (inp, op) => {
                        at(inp)[kAdd] = add[kAdd]
                        Object.assign(op, { startAngle: 30, boxStyle: 'card', nodeWidth: 400, compact: true })
                        if (o.boxStyle) {
                            op.boxStyle = 'band'
                        }
                    },
                }
                for (let [k, edit] of Object.entries(edits)) {
                    let inp = copy(org)
                    let op = copy(opt)
                    let p = WInfographic(inp, op)
                    edit(inp, op)
                    assert.equal(sha(await p), exp, `${k}後結果須不變`)
                    // 對照: 改動後之輸入另行呼叫, 結果須不同(或拋錯), 否則此案無鑑別力
                    let after = await WInfographic(inp, op).then(sha, () => 'reject')
                    assert.notEqual(after, exp, `${k}須確實改變輸入`)
                }
            })
        }

    })

})
