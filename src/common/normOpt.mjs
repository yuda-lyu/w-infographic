import getOptReader from 'wsemi/src/getOptReader.mjs'

const TYPES = ['circles', 'hexagon', 'hierarchy']
const MODES = ['p1', 'p2']
const BOX_STYLES = ['band', 'card']
const KEYS = ['type', 'startAngle', 'mode', 'boxStyle', 'nodeWidth', 'width', 'height', 'compact']
const MAX_ANGLE = 360000 // startAngle 絕對值上限(度); 超出時三角函數運算會溢位為 NaN, 使外圓座標全失

// p2 三個尺寸選項之上下限(px); 數值由實測定, 量測表見 sgud/rule/rulebook.md R15 與 README
const MIN_NODE_WIDTH = 80 // 含圖示之標題每行至少放得下一個全形字
const MAX_NODE_WIDTH = 1000
const MIN_SIDE = 200 // 僅根節點時標題字仍有 10px
const MAX_SIDE = 5000 // 單邊上限; 寬乘高另受畫布像素上限限制(render.mjs 之 MAX_PIXELS)

// normOpt: 正規化 opt(未給、null、undefined 視為未給; 給了而非一般物件即拋錯), 只讀自有鍵, 各鍵只讀取一次, 不改動 opt
//   type 必給, 不合即拋錯; 其餘鍵為非預期之輸入視為未給, 改用預設(dspec 輸入參數之檢測機制 K3), opt.debug 為 true 時告知
function normOpt(opt) {
    let rd = getOptReader('w-infographic', opt, { keys: KEYS, known: KEYS }).assertOpt()
    let type = rd.strictEnum('type', null, TYPES)
    if (type === null) {
        throw new Error(`invalid opt.type: must be one of ${TYPES.map((v) => `'${v}'`).join(', ')}`)
    }
    let side = { min: MIN_SIDE, max: MAX_SIDE }
    let descSide = `an integer between ${MIN_SIDE} and ${MAX_SIDE}`
    return {
        type,
        startAngle: rd.num('startAngle', -90, { min: -MAX_ANGLE, max: MAX_ANGLE }, `a number between -${MAX_ANGLE} and ${MAX_ANGLE}`),
        mode: rd.enum('mode', 'p1', MODES),
        boxStyle: rd.enum('boxStyle', 'band', BOX_STYLES),
        nodeWidth: rd.int('nodeWidth', 196, { min: MIN_NODE_WIDTH, max: MAX_NODE_WIDTH }, `an integer between ${MIN_NODE_WIDTH} and ${MAX_NODE_WIDTH}`),
        width: rd.int('width', 1300, side, descSide),
        height: rd.int('height', 640, side, descSide),
        compact: rd('compact', false, (v) => typeof v === 'boolean', 'a boolean', 'false'),
    }
}

export default normOpt
export { MAX_ANGLE, MIN_NODE_WIDTH, MAX_NODE_WIDTH, MIN_SIDE, MAX_SIDE }
