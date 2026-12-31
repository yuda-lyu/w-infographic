# w-infographic
A package for infographic.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-infographic.svg?style=flat)](https://npmjs.org/package/w-infographic) 
[![license](https://img.shields.io/npm/l/w-infographic.svg?style=flat)](https://npmjs.org/package/w-infographic) 
[![npm download](https://img.shields.io/npm/dt/w-infographic.svg)](https://npmjs.org/package/w-infographic) 
[![npm download](https://img.shields.io/npm/dm/w-infographic.svg)](https://npmjs.org/package/w-infographic) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-infographic.svg)](https://www.jsdelivr.com/package/npm/w-infographic)

## 定位
由資料產製圓形放射、六邊形與層級樹資訊圖PNG

## 何時用 / 不適用
- 適用:由中心主題與數個項目產製圓形放射圖或六邊形資訊圖
- 適用:由樹狀資料產製層級圖(組織、架構、分類)
- 適用:在 Node 端批次產圖放入簡報或報告
- 不適用:六邊形圖超過 10 項者(每側至多 5 項,超出即拋錯)
- 不適用:節點間有任意連線之流程圖請用 `w-flowchart`,甘特圖請用 `w-ganttchart`
- 不適用:網頁上可互動之統計圖表請用 `w-echarts-vue` 或 `w-highcharts-vue`

## API 一覽
<!-- wpt:api:start -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WInfographic | inp, opt, opt.type, [opt.startAngle], [opt.mode], [opt.boxStyle], [opt.nodeWidth], [opt.width], [opt.height], [opt.compact], [opt.debug], [opt.funLog] | 產製資訊圖 PNG |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-infographic
```

### 瀏覽器(Chromium)之取得與啟動

本套件以無頭之 Chromium(Playwright 之 headless shell)渲染,**一律經自有套件 [w-playwright](https://www.npmjs.com/package/w-playwright) 啟動**;不使用真 Chrome、Edge 或完整 Chromium,故不需安裝 Google Chrome。使用端不需、也不應另裝 `playwright` 或 `playwright-core`。

1. **安裝即帶入**:`npm i w-infographic` 會帶入 `w-playwright`,其依賴 `playwright-core` 精確 `1.64.1`。
2. **受管瀏覽器之取得**:請在首次產圖前執行一次 `await wpw.ensureChromium()`(使用端專案須自行 `npm i w-playwright` 才能 `import`;本套件所用版本為 `^1.0.1`)。**不要用 `npx playwright install`**(依賴樹中他版被提升時會下載到不同版本之瀏覽器)。**自動安裝預設關**:未安裝而產圖即 reject,其 `code` 為 `E_BROWSER_MISSING`(訊息附 `ensureChromium` 用法)。
   ```js
   import wpw from 'w-playwright'
   await wpw.ensureChromium() // 下載並安裝 headless shell(已安裝則不重複下載)
   ```
3. **離線**:於可連網之機器以同版 w-playwright 執行 `ensureChromium()`,把 Playwright 之瀏覽器資料夾(Windows 預設 `%LOCALAPPDATA%\ms-playwright` 內之 `chromium_headless_shell-*`)複製至目標機,並以環境變數 `PLAYWRIGHT_BROWSERS_PATH` 指向該資料夾;**此變數須在載入本套件前設定**。
4. **守門參數(一律加入)**:w-playwright 於每次啟動之命令列**恰給一個** `--disable-features`,內容為 Playwright 預設清單加上 `AutofillAiWalletPrivatePasses`。原因:Windows 上 Chromium 153 起,每啟動一個新的瀏覽器根行程,即以無效密碼替目前使用者呼叫一次 `LogonUser`(錯誤密碼次數 +1,本機原則 10 分鐘內 10 次即鎖定帳號);停用該功能即不再發生。本套件之 headless shell 本不觸發,仍一律加入以保持與其他自有套件一致;不提供停用選項。
5. **不支援之環境變數**(w-playwright 會使守門失效,一律拒絕為 `E_ENV`):`PWDEBUG` 為 inspector 模式之值、`SELENIUM_REMOTE_URL`。
6. **啟動失敗之錯誤**:reject 帶 `code` 之 `Error`(`E_BROWSER_MISSING`、`E_LAUNCH`、`E_LAUNCH_TIMEOUT`、`E_ENV`、`E_PW_VERSION` 等,見 w-playwright 之 README),訊息為固定詞彙,不再是 Playwright 之原文(原文含完整命令列)。

## 用法
取自 `src/WInfographic.mjs` 之說明範例(精簡)。
```alias
import fs from 'fs'
import WInfographic from 'w-infographic'

//前置條件: 已以w-playwright之ensureChromium()取得受管無頭瀏覽器; 本圖種(circles)不需連網
let inp = {
    center: { title: '產品開發' },
    items: [
        { label: '需求', icon: 'mdi:clipboard-text', notes: ['訪談', '規格'] },
        { label: '設計', icon: 'mdi:pencil-ruler', notes: ['架構', '介面'] },
        { label: '實作', icon: 'mdi:code-tags', notes: ['開發', '審查'] },
        { label: '測試', icon: 'mdi:test-tube', notes: ['單元', '整合'] },
    ],
}

let buf = await WInfographic(inp, { type: 'circles' })
fs.writeFileSync('./circles.png', buf)
console.log(buf.subarray(1, 4).toString())
// => PNG
```

## Example

```js
import fs from 'fs'
import WInfographic from 'w-infographic'

// 圓形放射圖(circles)與六邊形資訊圖(hexagon)輸入相同
let inp = {
    center: { title: '產品\n開發' },
    items: [
        { label: '需求', icon: 'mdi:clipboard-text', notes: ['訪談與分析', '規格撰寫'] },
        { label: '設計', icon: 'mdi:pencil-ruler', notes: ['架構設計', '介面設計'] },
        { label: '實作', icon: 'mdi:code-tags', notes: ['程式開發', '程式審查'] },
        { label: '測試', icon: 'mdi:test-tube', notes: ['單元測試', '整合測試'] },
    ],
}
fs.writeFileSync('circles.png', await WInfographic(inp, { type: 'circles', startAngle: -45 }))
fs.writeFileSync('hexagon.png', await WInfographic(inp, { type: 'hexagon' }))

// 層級樹(hierarchy): p1 為純 HTML/CSS, p2 為 d3-org-chart
let tree = {
    tree: {
        title: '總經理',
        subtitle: '營運總部',
        children: [
            { title: '研發部', desc: '產品設計與開發。', cls: 'blue', children: [{ title: '前端組', cls: 'teal' }, { title: '後端組', cls: 'teal' }] },
            { title: '業務部', items: ['客戶開發', '客戶維繫'], cls: 'green', icon: 'mdi:handshake' },
        ],
    },
}
fs.writeFileSync('tree-band.png', await WInfographic(tree, { type: 'hierarchy' }))
fs.writeFileSync('tree-card.png', await WInfographic(tree, { type: 'hierarchy', boxStyle: 'card' }))
fs.writeFileSync('tree-p2.png', await WInfographic(tree, { type: 'hierarchy', mode: 'p2', compact: true, nodeWidth: 226, width: 680, height: 880 }))
```

## Breaking changes

### 晚於 1.0.76

| 項目 | 改前 | 改後 | 使用端該怎麼改 |
| --- | --- | --- | --- |
| inp、center、items 各元素、tree 與其各節點之型別 | 類別實例與只有繼承鍵者亦收 | 只收一般物件(含 `Object.create(null)` 所建者),其餘拋 `invalid <名稱>: must be an object` | 以物件字面值傳入;由類別實例取資料者先展開為一般物件 |
| hierarchy p2 之 height 大於 640 時 | 不起作用,內容大小同 640 | 內容依所給之 height 放大(受寬度所限者不變),成品尺寸隨之改變 | 要維持原大小者不給 height,或給 640 |

除上列者外,成品不變.

### 晚於 1.0.75

| 項目 | 改前 | 改後 | 使用端該怎麼改 |
| --- | --- | --- | --- |
| opt 之型別 | 陣列、函數、類別實例及自原型繼承之鍵亦被讀取;字串等原始值視為未給 | 只收一般物件並只讀自有鍵,給了而非一般物件者拋 `invalid opt: must be a readable object` | 以物件字面值傳入 opt;由類別實例取設定者先展開為一般物件 |
| notes、items(節點之條列)、children 之未給 | notes 與 items 給 `false`、`0`、`''` 等視為未給;children 給 `null` 拋錯 | 只有 `undefined`、`null` 視為未給,其餘非陣列者一律拋錯 | 沒有內容時不給該鍵,或給 `null`、`[]` |
| nodeWidth、width、height 之範圍 | 任何正整數 | nodeWidth 80～1000、width 與 height 200～5000,超出者視為未給並改用預設;width 乘 height 超過 12500000 者拋錯 | 超出範圍者改給範圍內之值;需要告知時給 `opt.debug: true` |
| 內容之上限 | 無(過多時瀏覽器崩潰或逾時) | 層級樹至多 50 層、2000 個節點;整張圖至多 50000000 像素(含 2 倍解析度);超過者拋錯 | 內容過多者拆成數張圖 |
| 拋錯之訊息 | 中文敘述(如 `invalid inp.items, notes 須為陣列`) | `invalid <名稱>: must …`,名稱指到該處(如 `invalid inp.items[1].notes: must be an array`) | 比對訊息文字者改比對新訊息 |
| circles 落在正上方、正下方之外圓,其要點之位置 | 依浮點誤差置左或置右(`startAngle` 為 `-90` 與 `270` 時相反) | 一律置右側 | 不需改;原以 `270`、`630` 得左側者,該外圓之要點改在右側 |
| 放不下之文字 | 超出畫布被裁切,或蓋住圖形 | 於可用寬度內折行並調整版面(圓放大、要點改為左右直欄並以引線連回),成品尺寸隨之改變 | 不需改;依固定尺寸排版者改讀成品之實際尺寸 |
| circles 之陰影 | 貼近畫布者被夾斷,該側留白較窄 | 四邊留白一致,成品可能較大(至多約 50 像素) | 同上 |
| circles 多於 8 項 | 相鄰外圓相疊 | 放大環之半徑使外圓不相疊,成品較大 | 同上 |
| hierarchy p1 僅有根節點 | 根節點下方多一條懸空之連接線 | 不輸出該線,成品高度較小 | 不需改 |
| hierarchy p2 之 height 較小時 | 內容上下緣被裁切 | 內容縮放至該高度內 | 不需改 |
| hierarchy p2 之節點高度 | 依字數估算,多半高於盒:一般佈局之連接線與盒之間有空隙,`compact` 之連接線未對準盒之中線 | 依頁面實測,連接線與盒相接並對準中線,節點間距與成品尺寸略變 | 不需改;依固定尺寸排版者改讀成品之實際尺寸 |

除 hierarchy p2 外,原本放得下、未被裁切之內容,成品不變.

## Notes

- 產出 PNG Buffer,以 Chromium 渲染(經 w-playwright 啟動,見上〈瀏覽器(Chromium)之取得與啟動〉),解析度為 2 倍。圖內不畫圖名。
- 圖內字型固定為微軟正黑體,須於 Windows 或已安裝該字型之環境產製。
- hierarchy 之 p2 由 jsDelivr CDN 載入繪圖庫(版本精確鎖定),產製時須可連線;其餘不需網路。
- 測試(`npm test`)之網路需求:測試不連 CDN——p2 頁面載入之三個繪圖庫改由本地副本供應(清單 `test/tools/cdn.manifest.json` 釘 sha256,快取於 `test/_cache/cdn`,不入版控);首次執行須能連 jsDelivr 下載並校驗,之後可離線執行(環境變數 `W_CDN_OFFLINE=1` 強制離線,快取缺檔即報錯並列出缺檔名);測試中清單以外之外部請求一律中止並使測試失敗。
- icon 為 `'<svg'` 開頭之 raw SVG(原樣內嵌,內容由呼叫端負責)或 `'mdi:名稱'`(@mdi/js,kebab-case)。
- 節點與項目之色票鍵為 blue、green、teal、orange、purple、red、gray;circles 另可給 `#rrggbb`。hexagon 之配色固定為左右欄兩主色系。
- 放不下之文字(含無空白之長網址與識別字)於可用寬度內折行:circles、hexagon 之中心標題與標籤超出圓者放大該圓,要點會壓到圖形或彼此重疊者改為左右直欄並以引線連回;hierarchy 之節點盒寬固定,盒高依內容。任何文字皆不裁切,成品尺寸由內容決定。
- circles 與 hexagon 每項之 notes、hierarchy 節點之 items 與 children 須為陣列(可省略,`undefined` 與 `null` 視為未給),其餘非陣列者(含 `false`、`0`、`''`)拋錯;hexagon 每側至多 5 項,總計至多 10 項。
- 上限(由實測定,超過者拋錯):層級樹至多 50 層、2000 個節點,不得循環參照;整張圖至多 50000000 像素(含 2 倍解析度,例如 5000×2500 px 之畫布)。
- hierarchy p2 三個尺寸選項之範圍(px),超出者視為未給:

  | 選項 | 範圍 | 預設 | 依據 |
  | --- | --- | --- | --- |
  | nodeWidth | 80～1000 | 196 | 80 為含圖示之標題每行至少放得下一個全形字之最小值(實測須 73 以上);1000 時預設畫布下 3 個子節點之標題字約 6.7px,再大即難以閱讀 |
  | width | 200～5000 | 1300 | 200 時僅根節點之標題字約 10px;5000 約為單張圖之像素上限所及 |
  | height | 200～5000 | 640 | 同 width;兩者相乘至多 12500000 |

  內容等比縮放至放得進畫布為止,由寬、高中較緊之一方決定大小:樹較高者加大 height、樹較寬者加大 width,內容才會變大。

- 呼叫當下即讀畢 inp 與 opt 並取副本,其後再改動兩者不影響該次結果。
- 必要之輸入不合即拋錯:opt.type 與 inp 之必要欄位(center.title、items 與其 label、tree 各節點 title;inp、center、items 各元素與 tree 各節點須為一般物件),訊息為 `invalid <名稱>: must …`,指出是哪一處且不含輸入值。opt 須為一般物件,其餘鍵為非預期之輸入時視為未給、改用預設(例如 startAngle 非有效數字或絕對值超過 360000、nodeWidth 等超出範圍);給 `opt.debug: true` 時以 `opt.funLog`(預設 console.warn)告知哪些鍵被視為未給,同一鍵於同一行程只告知一次。
- hierarchy 之 p2 無法連線載入繪圖庫時,拋出指出缺哪個庫之明確錯誤,不會產出空白圖。
- hierarchy 之根節點只支援 title、subtitle、icon、children;給 cls、desc、items 者不顯示。
- hierarchy 之其餘節點之欄位:色帶版式(`band`,p2 亦同)支援 title、icon、items、desc、cls;卡片版式(`card`)只顯示 title、icon、desc、cls,不顯示 items。
- 流程圖請用 w-flowchart,甘特圖請用 w-ganttchart。

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-infographic/w-infographic.html).
