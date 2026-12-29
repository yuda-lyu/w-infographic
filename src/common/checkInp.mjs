import isestr from 'wsemi/src/isestr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import cloneData from 'wsemi/src/cloneData.mjs'

// checkInp: 檢核繪圖數據並回傳其副本; 全程同步, 呼叫後呼叫端再改動 inp 不影響本次結果, 檢核與繪製用同一份
//   訊息為固定詞彙 'invalid <名稱>: must be <種類>'(dspec 輸入參數之檢測機制 V19), 名稱帶索引或鍵名, 不回顯輸入值(V20)
//   選填之陣列(notes、items、children)只有 undefined 與 null 視為未給, 其餘非陣列者(含 false、0、空字串)一律拋錯

const MAX_DEPTH = 50 // 層級樹之層數上限(根節點為第 1 層); 實測 p1 約 90 層時瀏覽器分頁崩潰, 量測見 sgud/rule/rulebook.md R15
const MAX_NODES = 2000 // 層級樹之節點總數上限(同一節點被引用多次者逐次計)

const invalid = (name, desc) => new Error(`invalid ${name}: must ${desc}`)

const isGiven = (v) => v !== undefined && v !== null

// checkOptArr: 選填之陣列
function checkOptArr(v, name) {
    if (isGiven(v) && !Array.isArray(v)) {
        throw invalid(name, 'be an array')
    }
}

// checkText: 必給之文字
function checkText(v, name) {
    if (!isestr(v)) {
        throw invalid(name, 'be a non-empty string')
    }
}

function checkObj(v, name) {
    if (!isobj(v)) {
        throw invalid(name, 'be an object')
    }
}

// checkCenterItems: 檢核 circles 與 hexagon 共用之數據 { center: { title }, items: [{ label, notes? }] }
function checkCenterItems(inp) {
    checkObj(inp.center, 'inp.center')
    checkText(inp.center.title, 'inp.center.title')
    if (!Array.isArray(inp.items) || inp.items.length === 0) { // 是否為空以長度判定(wsemi isearr 視 [{}] 為空)
        throw invalid('inp.items', 'be a non-empty array')
    }
    for (let i = 0; i < inp.items.length; i++) { // 以索引走訪, 空位亦檢核
        let it = inp.items[i]
        checkObj(it, `inp.items[${i}]`)
        checkText(it.label, `inp.items[${i}].label`)
        checkOptArr(it.notes, `inp.items[${i}].notes`)
    }
}

// pathOf: 節點於 inp 之位置, 如 inp.tree.children[0].children[2]
function pathOf(e) {
    let r = ''
    for (let p = e; p.up !== null; p = p.up) {
        r = `.children[${p.i}]${r}`
    }
    return `inp.tree${r}`
}

// checkTree: 檢核層級樹之各節點; 以迴圈走訪(不遞迴), 循環參照必超過層數上限而拋錯
function checkTree(tree) {
    let stack = [{ n: tree, up: null, i: 0, depth: 1 }]
    let num = 0
    while (stack.length > 0) {
        let e = stack.pop()
        let n = e.n
        if (!isobj(n)) {
            throw invalid(pathOf(e), 'be an object')
        }
        if (!isestr(n.title)) {
            throw invalid(`${pathOf(e)}.title`, 'be a non-empty string')
        }
        for (let k of ['items', 'children']) {
            if (isGiven(n[k]) && !Array.isArray(n[k])) {
                throw invalid(`${pathOf(e)}.${k}`, 'be an array')
            }
        }
        num++
        let cs = isGiven(n.children) ? n.children : []
        if (cs.length > 0 && e.depth >= MAX_DEPTH) {
            throw invalid('inp.tree', `have at most ${MAX_DEPTH} levels and no circular reference`)
        }
        if (num + stack.length + cs.length > MAX_NODES) {
            throw invalid('inp.tree', `have at most ${MAX_NODES} nodes`)
        }
        for (let i = cs.length - 1; i >= 0; i--) {
            stack.push({ n: cs[i], up: e, i, depth: e.depth + 1 })
        }
    }
}

// checkInp: 依圖種檢核 inp 之副本並回傳該副本; 樹於複製前先檢核層數(複製為遞迴, 過深者會用盡呼叫堆疊)
function checkInp(inp, type) {
    checkObj(inp, 'inp')
    let isTree = type === 'hierarchy'
    let r
    try {
        if (isTree) {
            checkTree(inp.tree)
        }
        r = cloneData(inp)
    }
    catch (err) {
        // 讀取時拋錯(存取器)或其他欄位過深而無法複製者, 不外露原錯誤
        throw err instanceof Error && /^invalid inp/.test(err.message) ? err : invalid('inp', 'be a readable object')
    }
    if (isTree) {
        checkTree(r.tree)
    }
    else {
        checkCenterItems(r)
    }
    return r
}

export default checkInp
export { MAX_DEPTH, MAX_NODES }
