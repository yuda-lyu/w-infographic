import assert from 'assert'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import normOpt, { MAX_ANGLE, MIN_NODE_WIDTH, MAX_NODE_WIDTH, MIN_SIDE, MAX_SIDE } from '../src/common/normOpt.mjs'

const DEF = { type: 'circles', startAngle: -90, mode: 'p1', boxStyle: 'band', nodeWidth: 196, width: 1300, height: 640, compact: false }

// 規格來源: src/WInfographic.mjs 之 JSDoc 與 src/common/normOpt.mjs 檔頭; 非預期之 opt 值視為未給、改用預設(dspec 輸入參數之檢測機制 K3)
describe('normOpt 入口參數正規化', function() {

    // 規格: opt.type 必給, 可選 circles、hexagon、hierarchy, 不合即拋錯
    it('type 必給且限三值', function() {
        for (let type of ['circles', 'hexagon', 'hierarchy']) {
            assert.strictEqual(normOpt({ type }).type, type)
        }
        for (let o of [undefined, null, {}, { type: 'pie' }, { type: 'Circles' }, { type: 1 }, { type: null }]) {
            assert.throws(() => normOpt(o), { message: 'invalid opt.type: must be one of \'circles\', \'hexagon\', \'hierarchy\'' })
        }
    })

    // 規格(dspec V4): opt 只收一般物件; 給了而非一般物件者(原始值、陣列、函數、類別實例、自原型繼承鍵之物件)拋錯; 只讀自有鍵, 被汙染之 Object.prototype 不影響結果
    it('opt 只收一般物件並只讀自有鍵', function() {
        for (let o of ['circles', 5, true, ['circles'], Object.assign([], { type: 'circles' }), Object.assign(() => {}, { type: 'circles' }), new Date(), Object.create({ type: 'circles' }), Object.assign(Object.create({ startAngle: 30 }), { type: 'circles' })]) {
            assert.throws(() => normOpt(o), { message: 'invalid opt: must be a readable object' })
        }
        assert.deepStrictEqual(normOpt(Object.assign(Object.create(null), { type: 'circles' })), DEF)
        try {
            Object.prototype.startAngle = 33 // eslint-disable-line no-extend-native
            assert.strictEqual(normOpt({ type: 'circles' }).startAngle, -90)
        }
        finally {
            delete Object.prototype.startAngle
        }
    })

    // 規格: opt.debug 為 true 時, 視為未給之值與未知之鍵以固定詞彙告知(funLog 未給時印至 console), 結果仍為預設
    it('opt.debug 告知視為未給之值', function() {
        getOptReader.resetWarned()
        let logs = []
        let bad = { type: 'circles', nodeWidth: 5, width: 'x', height: 1, startAngle: Infinity, mode: 'p4', boxStyle: 'x', compact: 'true', typo: 1 }
        assert.deepStrictEqual(normOpt({ ...bad, debug: true, funLog: (m) => logs.push(m) }), DEF)
        assert.deepStrictEqual(logs.map(String), [
            '[w-infographic] invalid opt.typo: unknown option, ignored',
            '[w-infographic] invalid opt.startAngle: must be a number between -360000 and 360000, using default -90',
            '[w-infographic] invalid opt.mode: must be one of \'p1\', \'p2\', using default \'p1\'',
            '[w-infographic] invalid opt.boxStyle: must be one of \'band\', \'card\', using default \'band\'',
            '[w-infographic] invalid opt.nodeWidth: must be an integer between 80 and 1000, using default 196',
            '[w-infographic] invalid opt.width: must be an integer between 200 and 5000, using default 1300',
            '[w-infographic] invalid opt.height: must be an integer between 200 and 5000, using default 640',
            '[w-infographic] invalid opt.compact: must be a boolean, using default false',
        ])
        getOptReader.resetWarned()
        logs = []
        normOpt({ ...bad, funLog: (m) => logs.push(m) })
        assert.deepStrictEqual(logs, [], '未給 debug 者不告知')
    })

    // 規格: 其餘鍵未給取預設(startAngle -90, mode p1, boxStyle band, nodeWidth 196, width 1300, height 640, compact false)
    it('其餘鍵未給取預設', function() {
        assert.deepStrictEqual(normOpt({ type: 'circles' }), DEF)
        assert.deepStrictEqual(normOpt({ type: 'circles', startAngle: undefined, mode: null, nodeWidth: undefined }), DEF)
    })

    // 規格: startAngle 為有效數字或數字字串(度, 轉換後使用); 非有效數字(含 Infinity、NaN、非十進位寫法)或絕對值超過 360000 視為未給
    it('startAngle 之有效值與非預期值', function() {
        let a = (v) => normOpt({ type: 'circles', startAngle: v }).startAngle
        assert.strictEqual(a(-45), -45)
        assert.strictEqual(a('-45'), -45)
        assert.strictEqual(a(' 30 '), 30)
        assert.strictEqual(a('1e2'), 100)
        assert.strictEqual(a(0), 0) // 0 為有效角度, 非未給
        assert.strictEqual(a(1.5), 1.5)
        assert.strictEqual(a(MAX_ANGLE), MAX_ANGLE)
        assert.strictEqual(a(-MAX_ANGLE), -MAX_ANGLE)
        for (let v of [MAX_ANGLE + 1, -MAX_ANGLE - 1, 1e308, Infinity, -Infinity, NaN, '0x10', '0b11', 'Infinity', 'abc', '12abc', '', ' ', true, false, null, undefined, [], {}, [30]]) {
            assert.strictEqual(a(v), -90, `${String(v)} 應視為未給`)
        }
    })

    // 規格: nodeWidth 為 80～1000、width 與 height 為 200～5000 之整數或其字串(轉換後使用); 其餘(含超出範圍者)視為未給; 上下限之依據見規則帳本 R15
    it('nodeWidth、width、height 之有效值與非預期值', function() {
        assert.deepStrictEqual([MIN_NODE_WIDTH, MAX_NODE_WIDTH, MIN_SIDE, MAX_SIDE], [80, 1000, 200, 5000])
        for (let [k, def, min, max] of [['nodeWidth', 196, 80, 1000], ['width', 1300, 200, 5000], ['height', 640, 200, 5000]]) {
            let a = (v) => normOpt({ type: 'hierarchy', [k]: v })[k]
            assert.strictEqual(a(226), 226)
            assert.strictEqual(a('226'), 226)
            assert.strictEqual(a(' 226 '), 226)
            assert.strictEqual(a('1e3'), 1000)
            assert.strictEqual(a(min), min)
            assert.strictEqual(a(max), max)
            for (let v of [min - 1, max + 1, String(min - 1), String(max + 1), 1, 20, 30, 50, 0, -5, -226, 226.5, '226.5', Infinity, 1e21, '1e21', '0x100', 'abc', '', true, null, undefined, [], {}, [226]]) {
                assert.strictEqual(a(v), def, `${k}=${String(v)} 應視為未給`)
            }
        }
    })

    // 規格: mode 僅 'p2' 為 p2, 其餘(含已不提供之 p3、p4)視為 p1; boxStyle 僅 'card' 為 card, 其餘視為 band; compact 僅 true 為 true
    it('mode、boxStyle、compact 之非預期值', function() {
        let n = (o) => normOpt({ type: 'hierarchy', ...o })
        assert.strictEqual(n({ mode: 'p2' }).mode, 'p2')
        for (let v of ['p1', 'p3', 'p4', 'P2', 2, true, {}]) {
            assert.strictEqual(n({ mode: v }).mode, 'p1')
        }
        assert.strictEqual(n({ boxStyle: 'card' }).boxStyle, 'card')
        for (let v of ['band', 'Card', 'x', 1, true, {}]) {
            assert.strictEqual(n({ boxStyle: v }).boxStyle, 'band')
        }
        assert.strictEqual(n({ compact: true }).compact, true)
        for (let v of ['true', 1, 'y', 'false', false, null, undefined, {}]) {
            assert.strictEqual(n({ compact: v }).compact, false)
        }
    })

    // 規格: 不改動呼叫端之 opt, 未宣告之鍵忽略, 各鍵只讀取一次(檢測之值即使用之值, dspec K4)
    it('不改動 opt、忽略未宣告之鍵、各鍵只讀一次', function() {
        let frozen = Object.freeze({ type: 'circles', startAngle: '-45', unknown: 1 })
        let r = normOpt(frozen)
        assert.strictEqual(r.startAngle, -45)
        assert.strictEqual(Object.prototype.hasOwnProperty.call(r, 'unknown'), false)
        let reads = {}
        let o = {}
        let getter = (k, v) => () => {
            reads[k] = (reads[k] || 0) + 1
            return v
        }
        for (let [k, v] of [['type', 'hierarchy'], ['startAngle', 5], ['mode', 'p2'], ['boxStyle', 'card'], ['nodeWidth', 200], ['width', 300], ['height', 400], ['compact', true]]) {
            Object.defineProperty(o, k, { enumerable: true, get: getter(k, v) })
        }
        assert.deepStrictEqual(normOpt(o), { type: 'hierarchy', startAngle: 5, mode: 'p2', boxStyle: 'card', nodeWidth: 200, width: 300, height: 400, compact: true })
        assert.deepStrictEqual(reads, { type: 1, startAngle: 1, mode: 1, boxStyle: 1, nodeWidth: 1, width: 1, height: 1, compact: 1 })
    })

})
