## 2026-12-21 变量行拖动：轻微动态避让 + 抓着光标 + 落点线从中间展开

- `EditorView.varAvoidStyle`：拖变量行时按落点线（before = 在目标行上方；after = 下方）算每行离线的层数 n；位移 `4px × 0.65ⁿ`、延迟 `min(72ms, 12ms × n)`，紧挨线的上下两行各让 4px（向线两侧）。`--avoid / --avoid-delay` 写在 tr 上。实测 row0 -2.6px/12ms、row1 -4px/0ms、row2 +4px/0ms、row3 +2.6px/12ms、row4 +1.7px/24ms。
- WebKit 注意：**td 上的 transform 被忽略**（直接 inline 设也无效），所以把 transition/transform 放到 `tr.rt-var`；`body.is-var-dragging` 时全页 `cursor: grabbing`；原 `td` 的 inset box-shadow 落点线换成 `td::after` 的 2px 强调线，`varDropLine` 140ms 从 scaleX(0) 展开到 1（每格从自己中心展开）。`prefers-reduced-motion` 下不位移、落点线直接显示。
- 验证：`#/e/400` 真 WebKit，拖动前 6 行；拖第 1 行到第 3 行上方后顺序变为 `Entry 1 | Sj-2-64b | Entry 3…`，落定后 body class / 位移清掉；规则、延迟、cursor、`varDropLine` 都测到。`check` 108 / `check:types` 0 / build 过。

## 2026-12-21 变量行拖动排序 + 右键安全三角 + 圆角 token + anime 微动效

- 变量表：每行左端有拖动把手（`⠿`，锁定隐藏），HTML5 drag 松手前后半格决定插到上方/下方；只改 `conds` 数组顺序，Entry 默认序号 / 结果都跟着走，`notify()` 存盘。落点用 `.is-drop-before/after` 顶部/底部一条强调色线；拖动中行淡到 0.35。已验证把首行拖到第 3 行下方后标签变 `Entry 1 | Entry 2 | 原首行 | …`，API 里的 conds_json 已按新序存。
- 右键子菜单：加 `lib/safetriangle.js` 的 `insideTriangle`（带单测）。`ContextMenu` 现在记住进子项时的指针，离开主菜单时：指针在「顶点→子菜单靠菜单这条边」的三角里就不收；移到三角外才 130ms 后收；划过别的行不再把子菜单切掉。另补键盘 → 打开子菜单、← 关掉并回父项；↑↓ 只在当前层移动（之前会冲进子菜单）。
- 圆角：`:root` 加 `--r-xs 4 / --r-sm 6 / --r 8 / --r-lg 12 / --r-pill 999`，把全站 `border-radius` 的 4 / 6 / 999px 字面值换成 token（视觉不变）；试剂库行 hover 底色改铺在首尾 td 上并给首尾 6px 圆角（行长条不再直角截断）。没做 squircle —— 这台 WKWebView 的 `CSS.supports('corner-shape','squircle')` 是 false。
- anime.js：装 `animejs@5.1.0`，只在试剂库「单个核对成功」后 **dynamic import** 调 `animate`，给对应行 `backgroundColor` 950ms 轻闪；`prefers-reduced-motion: reduce` 跳过，失败吞掉。实测点 dioxane 的 ✓ 后 5.16s 回来行背景为 `rgba(214,236,222,.894)` 再淡出。
- 验证：`check` 108 / `check:types` 0 / build 过；隔离副本 + WKWebView 跑拖动、拖后存盘、安全三角（stayInCone true / closedOutside true）、键盘 →←、anime 闪。`check:pages --id 400` 受记录后来改过影响：980→1062 第 1 页，没 update 基线。

## 2026-12-21 变量表 Enter = 下一行同一列

- `EditorView.onVarKeydown` 的 Enter：先 `blur()` 提交本格（触发 change / 当量规整），等 `nextTick` 后在 `tr.rt-var` 的下一行找同一个 `cellIndex` 的第 `sub` 个可见输入框并聚焦；下一行这格没有输入框（比如 MW 已算出来）就继续往下找，到最后一行只提交退出。多槽时按格内第几个输入框对位。
- ⌘↩ = 加一条变量 / ⌘⌫ = 删一条 不变。投料表原本的 Enter 行为不动（仍是提交退出）。
- 验证：副本 `/e/400`（6 行）：Entry 列 0→1 行同列、名称列 0→1 行同列、当量列 0→1 行同列；最后一行回车后焦点离开；无 console error。`check` 106 / `check:types` 0 / build 过。

## 2026-12-21 试剂库加「结构」列：每行一个可点大的结构缩略图

- 服务端 `/api/reagents` 每行多带 `smiles`：从 lookup 缓存按 `name → full_name → cas` 匹配读取（只读本机缓存，不在列表里发网络请求）；当前 32/32 行都有 SMILES。
- 新增 `components/ReagentStructure.vue` + `lib/structureview.js`：用 `analyzeSmiles` 本地画 SVG（不是拉 PubChem 图），同 SMILES 缓存、同时最多画 2 张；表格第一列「结构」58px，点缩略图开 600px 大图弹窗。没有 SMILES 的行显示 `—`。
- `colw:reagents` 多了一个 `structure` 键；老列宽偏好没这一键时会回新默认（沿用出 `full_name` / `cas` 时的迁移）。
- 验证：live 页面 32 行 / 32 张结构图都出来，1,4-dioxane 的图是六元环带两个红 O；点图弹窗标题是「1,4-dioxane」，Esc 可关。`check` 106 / `check:types` 0 / build 过；4780 已重启加载带 smiles 的接口。

## 2026-12-21 试剂库：打到一半的空壳试剂不再列出来

- 现象：投料表里输入 `Pd(OAc` 停了一下，autosave 把它记进 `reagent_lib` / `reagent_uses`，随后补成 `Pd(OAc)2`；旧行 `used=1`、`live=0`，但 MW / 全名 / CAS / 密度全空，仍以「缺 MW / 缺密度」的空壳出现在「全部」和「钯催化剂」里。
- 改：`reagentLibRows` 加 `live_all`（全局在用，不看当前课题筛选）并按条件过滤：`live_all=0` 且 `mw / full_name / cas / density` 全空的行不返回。数据不删，以后真的再用到或补出信息会照常出现。摘要里的「（输入过的都留着）」同步去掉，避免和新过滤矛盾。
- 验证：live 数据 30 → 29 条（`Pd(OAc)` 消失、`Pd(OAc)2` 仍在）；带课题筛选也 29 条；页面摘要的「缺实际名字 / CAS」「查不到」指标同步归零。`check` 106 / `check:types` 0 / build 过；4780 已重启加载新查询。

## 2026-12-21 试剂分类侧栏行：计数对齐，⋯ 不另占一格

- 旧：自定义分类行右边另占 24px 的「⋯」按钮，导致该行 `.side-pane-item` 宽 284px、计数右边缘 500px；「全部」行计数右边缘 525px，数字不齐，hover 经过「⋯」还会把高亮切断。
- 改：`.side-pane-row {position:relative}`；`.side-pane-item` 全宽，统一 `padding-right:32px` 留出编辑位；`.side-pane-edit` 绝对定位在行右端（24×24、right:5px），hover / focus-visible 时提亮并给淡底色；hover 高亮改挂 `.side-pane-row:hover .side-pane-item:not(.is-on)`，不再被按钮切断。
- 验证：1440 宽实测两行计数右边缘都 501px（改前 525 / 500）；点「钯催化剂」剩 3 行、回「全部」28 行，⋯ 仍打开「编辑分类规则」弹窗（2 条规则）。`check` 106 / `check:types` 0 / build 过。

## 2026-12-21 试剂库「未分类」可删：按用户口径，除「全部」外都能删

- `未分类` 没有分类规则可删，所以「删除」= 从试剂库侧栏隐藏这个桶；没命中任何分类的试剂仍在「全部」里，试剂和规则都不动。删时若正在筛「未分类」，回「全部」；之后可从侧栏空白处或「全部」的右键菜单恢复「未分类」。
- `GET /api/reagent-cats` 加 `hideUncat`；`PUT` 可以只带 `hideUncat`（此时**不能**顺手把 `items` 清空，只有显式带 `items` 才 normalize 保存）；状态存 settings 的 `reagent_hide_uncat`。前端 `api.reagentCatsState()` / `saveReagentUncatHidden`，`loadCats` 读回，模板 `v-if="!hideUncat"`；「未分类」右键菜单有「删除分类…」的确认。
- 验证：隔离副本 + WKWebView：确认框标题「删除「未分类」这个分类？」，确认后侧栏只剩「全部」、`hideUncat:true`；重载后仍隐藏，空白菜单出现「恢复『未分类』」，恢复后回来、`hideUncat:false`；试剂 29 行不变。`check` 106 / `check:types` 0 / build / `check:pages` 过。服务端改了，已重启 4780 的 node 进程（新接口才会生效）。

## 2026-12-21 侧边栏右键补齐：试剂分类 / 设置模块与课题树 / 素材栏 / 导航

- 试剂库分类侧栏：`SidePaneItem` 每项各挂 `@contextmenu` ——「全部」给查看全部 / 刷新 / 全部核对 / 新建分类，「未分类」给只看未分类 / 新建分类 / 刷新，自定义分类多出编辑规则和删除（确认沿用原删除流程）；`SidePane` 空白处给侧栏自己的菜单（新建分类 / 刷新 / 全部核对 / 检索站点）。搜索框里仍是原生菜单；不再冒泡到页面菜单。
- 设置页侧边栏：`.set-mod` 模块右键给打开 / 展开或收起子功能；`.set-sub` 给打开该子节（切到模块再滚）；课题组头右键给设为新建目标 / 该课题下新建实验·化合物分类 / 重命名 / 编号前缀 / 删除。分类树行的改名 / 删除上一轮已有。
- 排版板素材栏：实验记录、化合物记录复用 `experimentMenu` / `compoundMenu`，筛选表给打开 / 复制标题；空白给刷新素材 / 收起素材栏。左侧导航每个 `.nav-item` 给打开 / 新标签页打开 / 复制链接。
- 验证：隔离副本 + WKWebView 实测：全部 / 含钯 / 未分类 三种菜单、空白侧栏菜单、搜索框仍原生；`只看「含钯」` 后行数 29 → 3；模块菜单可切到「课题与分类」、子节菜单、课题组头设为新建目标；素材栏三个 tab 的记录菜单与空白菜单；导航打开「实验记录」跳 `#/list`。`check` 106 / `check:types` 0 / `build` 过 / `check:pages` 过。

## 2026-12-21 续：右键收尾、弹窗共用件、打印基线更新

- 右键补完：`ResultBlock` 的 TLC 缩略图（看大图 / 设为结果区板图 / 换哪几张）、`TlcBoard` 的圈与小卡（设 / 取消主化合物、删掉这一圈）、`ReagentTable` 的投料行（按 PubChem 重查 / 设为变量 / 删除该行；输入框内仍原生菜单）、`EditorView` 平行书签（打开 / 按这条新建平行 / 复制编号）、工作台搜索结果、设置页分类树（改名 / 删除）。
- 弹窗：`CategoryPickDialog`（附件 / 化合物文件的改分类弹窗）、`PathImportDialog`（从路径导入）收成共用组件；`AppModal` 加 `#footer` 插槽（自定义底栏可换掉默认按钮）。顺手补上 `CompoundDetail` 漏掉的 `FilePreview` import —— 之前点化合物文件只会静默失败（Vue 未解析组件），现在能开预览。
- `ContextMenu`：打开后把焦点放到第一个可用项，↑↓ / Home / End 移动，Esc 关闭并把焦点还给原元素；键盘触发的 contextmenu（坐标 0,0）贴着目标元素弹出。
- 基线：看了 #206 / #400 的第 1、2 页截图后更新 `test/print-baseline.json`：206 → 980/831，400 → 980/954；`npm run check:pages` 恢复通过（默认最新 #400）。
- 验证：`check` 106 / `check:types` 0 / `build` 过；隔离副本 + WKWebView 实测以上新菜单、两个弹窗、化合物文件预览、键盘菜单；全路由 smoke 0 console warn / error。

- 回归对照（2026-12-21）：把 `b815505d` 和当前版各配一份同数据副本、各起一个服务端，用同一套 WKWebView 脚本跑：11 个主路由正文一致（只差构建时间戳），`/list`、`/compounds` 的搜索 / 视图切换 / 排序 / 勾选 / 分类段头一致，`/reagents` 搜索 / 行菜单 / 页菜单 / 新建分类弹窗一致，`/e/375` 翻页 / 附件页 / TLC 点数 / 试剂库选一行一致，工作台搜索跳转、设置搜索与分类树一致；`/list`、`/compounds`、`/e/375` 三张默认截图 sha256 完全相同。唯一有意的差异：化合物文件预览（旧版漏 import 打不开，新版能开）；新增的元素右键与键盘操作都是追加。

## 2026-12-21 右键按元素给 + 公共件再抽一轮

- 右键：实验 / 化合物表格整行直接走各自的 `experimentMenu` / `compoundMenu`；记录页附件行、化合物档案的核磁行 / TLC 图 / 附件行、记录页 TLC 缩略图共用 `lib/filemenu.js`（打开 / 改分类 / 删除；锁定=只读时禁用）。分类菜单和「新建分类」收进 `lib/catmenu.js`：中栏段头、卡片墙组头、页面菜单共用；未分类组头也有「筛选 / 在此新建」，化合物中栏卡片补上分类上下文。
- 菜单状态：`lib/ctxmenu.js` 加 `seq`，试剂库异步补全菜单项前后不是同一次就不覆盖；`lib/pagemenu.js` 的 `keepNativeMenu` 放行 `a[href]` / `select` / `img`（复制链接、下拉、存图走原生菜单），TLC 图用 `images:false` 仍接管自己的菜单（看大图 / 删除）。谱图库页菜单的「全部课题」原本没接回调，已补 `setProject('')`。
- 公共组件：`TableHead`（两张表的勾选 / 排序 / 列宽）、`SearchBox`（8 处）、`GridGroupHead` + `GridDropLine`（两张卡片墙）、`LibraryShell`（`/list` 与 `/compounds` 的公共壳，`#tools` 插槽）、`AppButton` 铺到全站 77 处（新增 `danger-solid` 变体给 AppModal 的危险确认，Modal 底栏也用它）；`ReagentTable` 的「从试剂库选」改用 `ReagentPick`；`PrintPanel` 与 `snapshot` 共用 `cloneSheet` + `syncFields`；`ScreeningTable` 与 `sctsnapshot` 共用 `lib/sctlabels.js`。新 lib：`tablesort` / `rowpick` / `csv`（带单测），分类 / 文件菜单各一份。
- 验证：`check` 106 绿 / `check:types` 0 / `build` 过；隔离副本（`ELN_DATA_DIR=.cache/verify-eln/data`，4790）+ WKWebView：两张表的整行右键、分类段头/组头、附件与 TLC 右键、导出 CSV/MD（无报错）、表头排序 / 勾选 / 拖列宽、搜索框、试剂库弹窗选一条插行，全 0 console error。`check:pages --id 206` 的旧基线（2026-11-14：1078/327）已对不上（现 980/831），不是本轮布局改动（只动了工具栏按钮），未 update；#400 还没有基线。
- 没并的：ExpListPane ↔ MobileHome 的分组摘要、ExpGrid ↔ CmpGrid 的拖拽、ScreeningTable ↔ sctsnapshot 的单元格 view-model、CatPick / ProjPick 等「点外面关闭」还有多份；动这些先补对照验证再并。

## 2026-12-21 试剂分类侧栏按「化合物」侧边栏对齐：336px + 顶部搜索行

- `.rl-panes` 的 `--panes-w` 从 288 → 336（和无卡片组的化合物侧栏同一个 `.panes` / `.listpane` 宽度）；侧栏 header 用和 ExpListPane / CmpListPane 同款的 `.searchrow + .searchbox`，把试剂搜索框从主区 `.rl-tools` 挪进去；`＋ 新建` 用共用的 `AppButton` 放在搜索框右边。`SidePane` 加 `head` 插槽（无 title 时只渲染槽内容）。
- `.side-pane-head` / `.side-pane-body` 的 padding 改回 `.listpane-head` / `.listpane-body` 默认值；删掉旧 `.rl-search` 样式。
- 验证副本：侧栏 336px、显示搜索框（占位「搜试剂名 / CAS / 角色…」）；输入 `P(Cy)3` 后表里剩 1 行，分类计数不动。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 统一按钮基件 AppButton

- 项目没有整套外部 UI 框架（Element Plus 只给 AppModal / toast / confirm 用）；按钮的公共样式一直是 `01-base.css` 的 `.btn` + `.btn-sm/.btn-primary/.btn-ghost/.btn-danger`。之前试剂库自己起了 `.rl-allcheck` / `.side-pane-add` / `.rl-rule-match button` 等几套，所以不统一。
- 新增 `components/AppButton.vue`：包住 `.btn` design token，支持 `variant`（primary / ghost / danger）、`size`、`active`（加 `.btn.is-on`）；试剂库的页头按钮、分类「＋ 新建」、弹窗里的任一/全部条件、＋条件、删除分类、站点编辑按钮都改用它；删掉旧的自造按钮 CSS。表内状态点 / 固液钮 / `×` 这类图标控件仍保留专用样式。
- 验证：页头按钮 class 统一成 `btn btn-sm`，侧栏新增 `btn btn-sm btn-ghost`，弹窗条件按钮 `btn btn-sm is-on`，打开分类弹窗正常。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 试剂库侧栏加宽到 288px；抽出 SidePane / SidePaneItem 基组件

- 新增 `components/SidePane.vue`（`.listpane` 骨架 + 标题 / actions 插槽）和 `SidePaneItem.vue`（选中态、记数、可编辑行），分类侧栏改用它；侧栏宽度 288px（与设置页二级侧栏一致），标题 19px serif、行样式用 `.set-mod` 同一套 hover/选中质感；顶部 chip 条和旧 `.rl-cat-*` 样式全删。
- 清掉以前保存的旧版 `colw:reagents`（没有 `full_name` / `cas` 的宽）→ 用回新默认列宽；否则新列会被旧宽度挤歪（实测回收后 actual 308 / alias 96 / cas 96，行高回到 53/73/95/115）。288px 侧栏时表宽 1010。
- 验证：sidepane text `分类 | ＋ 新建 | 全部 29 | 含钯 4 | 配体 3 | 未分类 22`，点分类筛选正常；`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 试剂库分类改成左侧边栏

- 去掉顶部 `rl-catbar`，页面改成 `.panes.rl-panes`：左边 220px `.listpane.rl-cat-pane`（标题「分类」+＋新建 / 全部 / 各分类计数 + ⋯编辑 / 未分类），右边保留 `.single > .inner`；复用其他页面 `.panes` + `.listpane` 的骨架。
- 验证副本：侧栏 220px，表宽 1078px；「含钯 4 / 配体 3 / 未分类 22」计数正常。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 中文输入法 Enter 不误提交；试剂库自定义分类 + 规则筛选

- 试剂库就地编辑的 Enter 改走 `onInlineEnter(it, ev)`：`ev.isComposing || ev.keyCode === 229` 直接 return（让输入法自己去选字），不再 `.prevent.stop`。正常 Enter 仍保存，Esc 取消。
- 试剂库顶部加分类筛选条：全部 / 未分类 / 自定义分类（计数），`＋ 分类` 弹窗：分类名 + 任一条件 / 全部条件 + 多条（字段：别名 / 实际名字 / CAS / 角色；关系：包含 / 不包含 / 等于 / 开头是；值）。分类存 settings `reagent_cats`，新增 `GET/PUT /api/reagent-cats`；`ReagentLibView` 本地按规则算出每条试剂命中哪些分类，点 chip 只筛显示，不改试剂。
- 验证副本：合成 composition Enter（keyCode 229, isComposing）不关闭输入框、不落库；接着正常 Enter 才改成 `P(Cy)3test`。建两个分类（name 含 Pd / full_name 含 pallad → 4 条，role=配体 → 3 条），未分类 22 条；UI 弹窗新建 CAS 分类成功后 API 有 3 条规则。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 试剂库行高压矮；尽量补完剩下的实际名字 / CAS

- 行高：`.rl-table td` 上下 padding 9→6；`.rl-vars` margin/gap 收紧、用法签 font 10 / line-height 17；每个试剂只先显示前 5 个用法签，多出的收成 `+N` 按钮（点开显示全部 / 收起）。1600 视口实测多数行 62→53、82→73、86→73，Pd2(dba)3 125→115。
- `verifyReagent` 首条命中但缺 CAS / SMILES 时，会再拿原别名 / 全名试一遍并补齐；`LAB_ALIAS` 补 `pd(opiv)2 → palladium pivalate`、`dcpf → 1,1'-bis(dicyclohexylphosphino)ferrocene`。
- 副本补完：LDA → CAS 4111-54-0，LAH → 16853-85-3，Pd(OPiv)2 → 全名 + 106224-36-6；Dcpf 供应商 CAS 146960-90-9 手填。剩 `Pd()` 查不到（无来源），留空。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 试剂库双击就地改；改名同步到实验记录条件组

- `ReagentLibView`：单击行延迟 220ms 复制（双击会吃掉单击计时）；双击 实际名字 / 别名（简写）/ CAS / 分子量 / 密度 直接变当前格的 `input`，Enter / blur 保存，Esc 取消。别名走 `api.reagentRename`；其他字段走 `api.reagentPatch`；MW/密度空串=null、非数字拦下。
- 服务端新增 `renameReagentInConds()`：改名时除了 `reagents.name` / uses / variant_uses，还遍历 `experiments.conds_json` 的 `conds[].vars` 把同名变量格一起改；`PATCH /api/reagents/:key` 和 CAS→别名自动改名两条路都调它。
- 验证副本：把 P(Cy)3 双击改名为 `PCy3_test`，`reagents` 10 行、`conds_json` 1 条一起变，旧名 0；`full_name` 双击改成 `tricyclohexylphosphane test` 保存成功；双击 MW 改成 281.5 同步写 `reagents.mw` 且 `manual=mw`。单击非字段区仍走复制（无头浏览器里只因没剪贴板权限提示「复制不了」）。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 输入 CAS 不再把 CAS 当别名：自动查常用别名和全名

- `pubchemLookup` 从 synonyms 里取第一个可读同义词当 `alias`（剔掉 CAS / 分子式 / InChIKey / MFCD 等货号 / 全大写代码 / 带 ; 的系统名）；加 `aliasVer` 让老缓存重查一次。`/api/lookup` 也带回 `alias`。
- `verifyReagent` 输入是 CAS 时：无条目就用这个别名当 `name` / key 建库（full_name=PubChem 全名，cas=输入）；旧行 name 是 CAS 就改名为别名，已同名的别名行存在时并入它并给旧 CAS key 记墓碑；字段、`reagent_uses`、`reagent_variant_uses` 一起迁移。
- 变量格 watcher 传 `ph`：verify 成功后若 `display_name` 跟输入 CAS 不同，把这一格换成别名（同时 `CondCand` 监听 modelValue 清旧候选）；`ReagentTable.lookupName` / `recheck` 也把 CAS 的输入换成 display_name。
- 验证副本：`/e/400` 变量格填 `106224-36-6`，约 1.5s 后变 `palladium(II) pivalate`；试剂库里 `name` 同、`full_name=bis(2,2-dimethylpropanoate);palladium(2+)`、`cas=106224-36-6`；重复再输 CAS 也回到别名且无 verify 循环。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 试剂库右键菜单：统一按整行

- 去掉 `fieldMenu` / 逐列 `contextmenu`；只在 `<tr>` 上挂 `rowMenu`。右键实际名字 / 别名 / CAS / 角色任何一格，都是同一张行菜单（改别名 / 实际名字 / CAS、删除、外链、检索站点）。
- 验证：四个单元格右键的 `.ctx-menu` 文本一致。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 试剂库一键补全实际名字 / CAS

- 顶部加 `补全实际名字 / CAS（N）` 按钮：挑 `full_name` 或 `cas` 空的条目，每批 8 个走 `/api/reagents/verify-all`（`force:false`，只补空、不覆盖手填值），按钮显示 `补全中 done / total`，摘要多加 `缺实际名字 / CAS N 个`。
- 验证副本 34 条缺 → 跑完 26 条填上；剩 8 条：`Pd(OPiv)2`、`LDA`、`LAH`、`Dcpf`（全名有但 PubChem 没给 CAS）、`Pd()`、`Pd(OPiv)`、`Pd(OT)`、`Pd(TFA)`（查不到）。按钮会留着数字，再点一次可以重试；查不到的用右键手填。
- `check` 103 / `check:types` 0 / build 过。

## 2026-12-21 「重查」= 所有信息一起重新核对

- `verifyReagent` 的 `force` 现在不只是 MW / 密度：实际名字 `full_name`、`cas` 也用这次结果覆盖（非 force 仍只补空）；手填过的 MW / 密度也服从手动重查。
- 重查查找顺序改成 `full_name` → 简写 `name` → `cas`，旧全名查不到还能拿简写 / CAS 翻案，不会白 check。
- 记录页「按 PubChem 重查」改走 `api.reagentsVerify(key, true, role)`：一次拿回实际名字 / CAS / MW / 密度 / 固液并写回试剂库；行里的 MW 也改用服务器算出来的 280.43（不再被 nameInfo 的 280.4 盖回去）。
- 验证副本：把 P(Cy)3 的 `full_name` / `cas` / `mw` 改旧（旧实际名 / 000-00-0 / 123）后点「核对 → 按 PubChem 重查」，回来是 `tricyclohexylphosphane` / `2622-14-2` / `280.43`；HFIP 手填密度 9 重查后回 `1.4625`。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 试剂库页放宽：实际名字列加宽，少折几行

- `ReagentLibView` 的 `.single` 加 `rl-single`：左右 padding 48 → 24，`.inner` 上限 1600（不再吃全局 `--docw` 的记录宽度上限）。
- COLDEFS 把宽度让给第一列：`full_name` 200 → 320；别名列 110 → 100，角色 92 → 84，密度 100 → 90，折算 96 → 90，次数/在用 44 → 40，最近 96 → 90。
- 1600 视口实测表宽 1330，`实际名字` 列 250 → 396；P(Cy)3 的用法标签从 3 行压到 2 行。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 试剂库三列：实际名字 / 别名（简写）/ CAS；按字段右键

- 试剂库表头从「试剂」一列拆成 **实际名字（`full_name`）/ 别名（简写，`name`）/ CAS（`cas`）** 三列；空值显示 `—`。原 `name` 仍是记录里的显示值 / key。
- 右键 `实际名字` / `别名（简写）` / `CAS` 三个单元格，各出「改这个字段 / 复制这个字段」两项；右键其它列仍是整行菜单（改三项 / 删除 / 外链）。行尾 `⋯` 菜单同步改成「改别名（简写）/ 改实际名字 / 改 CAS 号」。
- 验证副本：表头 `实际名字 / 别名（简写）/ CAS / 角色 / …`，P(Cy)3 行三列分别 `tricyclohexylphosphane` / `P(Cy)3` / `2622-14-2`；三种单元格右键菜单只有对应两项，其它列整行菜单正常。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 试剂库：实际名字 / 简写显示名 / CAS，输入按简写和 CAS 找

- `reagent_lib` 加 `full_name`、`cas`（ensureColumn）；`name` 仍是记录里显示、保存和 key 用的简写。试剂库行尾菜单加「改显示名（简写）/ 改实际名字 / 改 CAS 号」，名字下方显示实际名字和 CAS；搜索匹配 name / full_name / cas。`verifyReagent` 成功后把 `info.name`、`info.cas[0]` 填进这两个空字段（不会覆盖已有值），并且输入 CAS 时也能找到库里已有那条（不会另建一条 CAS 名）。
- `bootstrap.reagentDict` 带 `full_name` / `cas`；`CondCand`、`ReagentTable.dictHits` 候选按三者搜，选中一律填 `name`（简写）；`onName`、`mwOfName` 也认 `full_name` / `cas`。
- 验证副本：给 P(Cy)3 补 `full_name=tricyclohexylphosphane`、`cas=2622-14-2` 后，`/e/400` 变量格输入 `2622-14-2` → 候选 `用过 | P(Cy)3 | MW 280.40`，点选后值变回 `P(Cy)3`；`/reagents?q=2622-14-2` 行内显示实际名和 CAS；核对 `bis(...)` 行后自动补出 `cas=106224-36-6`。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 CAS 输入：别再被 PubChem IUPAC 名反查坑掉；补 ChemicalBook 链接

- 症状：`bis(2,2-dimethylpropanoate);palladium(2+)` 名字出来了，但双击报「查不到结构」。根因是上一条把 CAS `106224-36-6` 失焦换成 PubChem 的 IUPAC 名；这个带 `;` 的名字走 name 路径反查失败，而 CAS 查是成功的（缓存里也有 `smiles`）。
- 撤销外部 CAS 的「改写成 name」（`CondCand.onBlur`、`ReagentTable.lookupName`）；本地库按 CAS 命中的 name 替换仍保留。`lookupInfo` 在 name 查不到时扫 `.cache/lookup` 里同名且仍新鲜的 `info` 兜底（旧记录里已写进去的 IUPAC 名也能查回结构）。
- `varCard` 底部加 `PubChem ↗` / `ChemicalBook ↗` 链接（CAS 优先）。ChemicalBook 没公开接口，仍只跳转到它的搜索页，不抓它填 MW/结构。
- 验证副本 `/e/400`：原来那条 `bis(...);palladium(2+)` 双击能出 SVG、`C10H18O4Pd · MW 308.67`、`CAS 106224-36-6`，两条链接的 href 带该 CAS。`check` 103 / `check:types` 0 / build 过。

## 2026-12-21 试剂/变量名：结构卡显示 CAS，输入框支持 CAS

- `bootstrap.compoundDict` / `/api/compounds` 的 SELECT 加 `c.cas`，化合物库搜索 q 也查 `c.cas`；变量格的 `mwOfName` / `openVarCard` 按 CAS 认化合物。
- `EditorView.varCard` 新增 `cas`（库里的 `cas` / 外部 `info.cas[0]`），结构卡多一行 `CAS 2622-14-2`；`ReagentTable` 的本地/外部结构卡也带 CAS。
- `CondCand` 候选按 CAS 匹配；输入 CAS 失焦：库里有就换成库里的 name，没有就 `nameInfo(CAS)` → 用 PubChem name。`ReagentTable` 的 `isOwnName` 也认 CAS，`lookupName` 会把 CAS 解析成 name。新增 `lib/lookup.js` 的 `isCasLike`。
- 验证副本：`/api/compounds?q=1794-48-5` → 苯基溴丙炔；`/e/400` 变量格输入本地 CAS 出候选，点选 → name；输入 `2622-14-2` 失焦 → `tricyclohexylphosphane`；双击出卡显示 `C18H33P · MW 280.43` + `CAS 2622-14-2`。`check` 103 / `check:types` 0 / build 过。

## 2026-12-20 TLC 点板：四角可改框大小，选框不再顶跳卡片

- `TlcBoard` 给选中的框加四个 `.tlc-mark-handle`，`startResize(shot, i, corner, ev)` 按角拖改 `x/y/w/h`（对边不动，夹在图内，不小于画框阈值）；拖动 2px 才生效，松手才 `emit('change')`。
- 跳动是「无选中 → 有编辑条」及有无结构缩略图让编辑条高 133→149。现在 `openBoard` / 切图会 `ensureSelection` 默认选第一个点；`.tlc-dlg .tlc-mark-edit` 设 `min-height:150px`。选中另一个框时编辑条保持 150，callout 顶部 490/550/610 不动。
- 验证副本 `/e/129`：自动选中第 1 点，4 个手柄；拖第二个点右下角 +24/+16px：`w 0.2375→0.3234`（右边界夹在 1）、`h 0.0942→0.1237`，再拖一次 `h 0.1237→0.1532`，都写进 `spots_json`；选另一个点时 callout top 490/550/610 不变。`check` 103 / `check:types` 0 / build 过。

## 2026-12-20 TLC 点板：框支持拖动移动

- `TlcBoard` 新增 `startMove(shot, i, ev)`；已有框的 `@mousedown.stop` 从 `select` 改走它。拖动超过 4px 才改 `x/y`，`w/h` 不变，位置夹在图片内；松手 `emit('change')` 走原来的 500ms 保存。`.tlc-mark` 光标改 grab，并加 title「拖动移动这个框」。
- 验证副本 `/e/129`：第一张图第 1 个框 `left 63.49% / top 20.47%` → `72.5% / 26.01%`（40×30px 拖动，x 被右边界夹住）；点还是 2 个，`spots_json` 已存新坐标；引线左端跟着从 (218,141) 变到 (240,171)。`check` 103 / `check:types` 0 / build 过。

## 2026-12-20 TLC 点：右侧空白区展示对应点的结构式 / 产率 / 描述，引线连回框

- `TlcBoard` 的 `.tlc-dlg-main` 改成「图列 + side 列」：side 列上面是选中点的编辑条，下面是 `tlc-callouts`。每个点一张卡：结构缩略图、名字、产率、`note`；点卡等同选中那个框。
- `.tlc-wires` 绝对定在 main 上，`collectWires()` 按 `.tlc-mark[data-tlc-i]` 的右中点到 `.tlc-callout[data-tlc-i]` 的左中点画 SVG 线，选中的线加粗；onUpdated + window resize 重算，窄屏 side 换行时线也跟着走。
- 验证副本 `/e/129`：打开点板 2 个 callout / 2 条 wire；选中点后编辑条出现，线 y 终点从 27 → 172（跟着卡下移）。「描述」写「主产物」后，框上标签变「主产物」、右侧卡多一行描述、`spots_json` 里 `note:"主产物"`；`check` 103 / `check:types` 0 / build 过。

## 2026-12-20 TLC 点：给每个框选点加「描述」

- `TlcBoard` 编辑条加「描述」输入（存 mark 的 `note`）；`server/lib/normalize.js` 的 `normalizeTlcSpots` 认 `note`（≤120 字），测试同步。
- 图上点框的小标签优先显示 `note`，否则还是 `name`；后面带产率；右侧 `name` 仍保留在编辑条。
- 验证：`check` 103 / `check:types` 0 / build 过。

## 2026-12-20 TLC 点板：选中的点编辑条从图下移到图右侧

- `TlcBoard` 把图包进 `.tlc-dlg-view`；`.tlc-dlg-main` 改横向 flex（可换行），`.tlc-mark-edit` 在右边吃掉剩余宽度（`flex:1 1 260px; min-width:260px`），窄了自动落回图下。
- 验证副本 `/e/129`：选中第一张图的点 → `.tlc-dlg-view` 右 819、编辑条左 837，宽 398，和图并排；`check` 103 / `check:types` 0 / build 过。

## 2026-12-20 TLC 缩略图单击 → 对应那张的点板

- `TlcBoard.openBoard(shotId)` 可带图片 id（`defineExpose({ open })`），`EditorView` 的 `tlcBoardRef` 从 TLC 缩略图点击传 id；打开后左侧标签和画布都定位到这张图。只有 TLC 的 `TlcStrip.on-open` 换了，照片 / 文献图仍是 `openAttachment` 大图预览。
- 验证副本 `/e/129` 第 2 页：点 `/api/files/102`（反应时间 6h）→ 弹窗 active tab 是「反应时间 6h / 1 个点」，canvas img 是 `/api/files/102`，FilePreview 没有打开。`check` 103 / `check:types` 0 / build 过。

## 2026-12-20 TLC 区：缩略图叠出框选，工具条收成一行

- `TlcStrip` 新 `marks` prop；TLC 区传入。缩略图外套 `.tlc-thumb`（宽度跟图片自身比例走，不用 104px 外盒，避免 contain 白边让百分比定位偏掉），把 `spots` 按原坐标画成橙框；主化合物框加粗。打印时沿用 104px 图高，框跟着缩。
- `EditorView` 把 `TlcBoard` 与 `.block-head` 收进 `.tlc-toolbar`：展开剂行在左，「N 张图 · N 个点 / 打开点板」在右；`10-tail.css` 去掉那条通栏边框，打印时还原 `.block-head` 的边线。`/e/129` 第 2 页的 TLC 区从 269px 缩到 232px。
- 验证副本 `/e/129` 第 2 页（1600×1200）：2 个 `.tlc-thumb`、2 个 `.tlc-thumb-mark` 跟保存的 x/y/w/h 一致；print 下框跟着 46.1×104 的缩略图缩放。`check` 103 / `check:types` 0 / build 过。

## 2026-12-20 排版板：素材单击=选中是有意交互，只改掉过时注释

- 复核 2026-12-19 用户原话「单击的时候选中然后一并拖拽过去」：`onDrawerClickCapture` 的单击=选中、多选一起拖是有意设计，不改回单击落块。
- 更正 `BoardV2View` 四处仍写「点一下就放到纸上 / 单击放到视口正中」的注释，无行为变化。

## 2026-12-20 变量：1 个试剂槽 + 1 个字段槽时数值列失效

- `EditorView.varRows` 的 `single` 原来按「所有变量槽总数 = 1」取；现在按「试剂类槽数 = 1」取。这样 `[L]` 配一个 `[T]` 时，MW / 当量 / mmol / 用量和「核对」仍走这一槽，不写进 `varEq['']`。
- MW 自动查询的 watcher 改为遍历 `molSlots`，两槽以上也会按槽查名字。
- 验证副本 `/e/206`：只有 `[L]` 时当量 `20%`、MW `456.54`、用量 `0.0183 g`；加一个 `[T]` 后同样（修前当量空、MW/用量为「—」）。`/e/370` 两槽仍是 `5% / 20%`、MW `915.7 / 280.43`。`check` 103 / `check:types` 0 / build 过。

## 2026-12-20 实验记录：续页序号只数实际显示的块

- 用户确认修：`EditorView` 的 `p2SecNo` 按 `procedure / workup / tlc / conclusion` 里当前 `sheetPrefs` 为真的块顺序编号；关掉「后处理」时 TLC 是「二」、讨论是「三」。
- 验证副本：`/e/375`（条件筛选）→ 一 / 二 / 三；`/e/338`（通用全显示）→ 一 / 二 / 三 / 四；`/e/330`（原料，隐藏讨论）→ 一 / 二 / 三。`check` 103 / `check:types` 0 / build 过。

## 2026-12-20 实验记录：TLC 点板条挪到标题下；去掉 TLC「读图」

- 用户截图红框（`1 张图·1 个点 ｜ 打开点板`）：「那个挪到上面，然后读图去掉，然后先把目前的推送上去」。
- `EditorView`：`<TlcBoard>` 挪到 `h2「三 TLC 点板」` 正下方（`block-head` / TlcStrip 之前）；节点顺序 h2 → .tlc-board → datalist → .block-head → .tlc-strip。
- 删 `<TlcOcr :shots="tlcShots" scope="attachment" @pick="applyTlcOcr" />`，同时删 import 与 `applyTlcOcr` handler（实验页不再有读图按钮；化合物页的 TlcOcr 保留）。
- AGENTS 第 110 行改：TlcOcr 现在只有化合物页在用。
- 验证 `/e/348?p=2`：sec 内含 `.tlc-board` 且它在 `.tlc-strip` 之前；`sec.innerText` 无「读图」；截图标题下就是 3张图·0个点 + 打开点板，再往下 TLC 行+图片。check 103 / types 0 / build 过。随后提交并 push。

## 2026-12-20 实验记录：TLC 点板补上编号「三」，讨论改「四」

- 用户：要像「三 讨论与结论」那样，自己单独出一个标题。
- `EditorView`：TLC 点板 h2 加 `<span class="num">三</span>` → **三 TLC 点板**；原「三 讨论与结论」→ **四 讨论与结论**（紧跟 TLC 之后）。仍是原 `.sec-title` 样式（白底/下划线），无卡片/颜色/提示。
- `sheetprefs.SHEET_BLOCKS`：`tlc: '三 · TLC 点板'`、`conclusion: '四 · 讨论与结论'`；`AGENTS.md` 第 2 页顺序改为 一 操作与现象 / 二 后处理 / 三 TLC 点板 / 四 讨论。
- 验证 /e/348?p=2 截图：标题左边有 三 / 四，顺序正确；`secClass=sec sec-tight sec-tlc sec-tlc-board`，含 `.tlc-strip` 与 `.tlc-board`。check 103 / types 0 / build 过。

## 2026-12-20 实验记录：TLC 点板块改回原 ELN 的 `.sec-title` 样式（撤掉自造彩色卡）

- 用户圈「一 实验操作与现象」：「是这样一个块，不是你那种变颜色，不要擅自做这种推断，和我之前的 eln 一致，你读取那个文档了吗」。
- 复核 AGENTS §121/§122（纸白、极淡描边，版式克制）与 §51 第2页顺序（一 操作与现象 / 二 后处理 / TLC / 三 讨论）：TLC 原本是无编号小节。
- 撤掉上一轮 `.sec-tlc-board` 自造的 `background:#fbfaf7` / border / radius / padding / margin 改名、hint 句、accent 按钮。保留同节（TlcStrip+TlcBoard）与 `<h2 class="sec-title">TLC 点板</h2>`（不加编号，不动一二三）；只保留 `.sec-tlc-board .tlc-board-bar .lbl{display:none}` 防重复标签。
- 截图 `/e/348?p=2`：白底，TLC 点板块 = 普通 sec 标题 + TLC 行 + 图片 + `3张图·0个点`/打开点板，和「一 实验操作与现象」同一种无底/无框版式；与前后块靠原 `.sec` 间距+标题下划线区分。check 103 / types 0 / build 过。

## 2026-12-20 实验记录：TLC 点板 + TLC 图片合回同一个独立块

- 用户纠正：「TLC点板和那个点板的图片放一起，分成一个块，和其他块分开」。
- `EditorView`：把上一轮搬出去的 `TlcBoard` 放回 `section.sec.sec-tight.sec-tlc`（TlcStrip 后），整节同时加 `sec-tlc-board`；`h2.sec-title`「TLC 点板 + hint」搬到这一节顶部；删掉独立的 `section.sec-tlc-board.noprint`（TLC 图片要打印，不能整节 noprint；TlcBoard 自身有 noprint）。
- `10-tail.css`：`.sec-tlc-board` 的浅底卡片边界现在罩住整个 TLC 块（title + 展开剂输入 + TlcStrip + TlcBoard 的 `3张图·0个点/打开点板`），`.sec-tlc-board .tlc-board { margin-top: 10px; }`；`tlc-board-bar .lbl` 仍隐藏（避免重复 TLC 点板）。
- 验证 `/e/348?p=2` 1225×1137：`section.sec-tlc.sec-tlc-board` 的 h2=「TLC 点板 圈点后主化合物产率会同步到筛选表」，同节含 `.tlc-strip` 与 `.tlc-board`；截图整块一个浅底卡，内外清晰分区；不再有单独的点板段。check 103 / types 0 / build 过。

## 2026-12-20 实验记录：TLC 点板「单独一段」再加一层可见区分

- 用户看截图：「怎么没看到变化这边稍微优化一下」——上一轮只是挪了位置+加了 `h2.sec-title`，视觉差别不大。
- `EditorView` 的 `sec-tlc-board` 标题加 `<span class="hint">圈点后主化合物产率会同步到筛选表</span>`。
- `10-tail.css` `.sec-tlc-board` 改成浅底小卡：`margin-top:8px; margin-bottom:20px; padding:12px 14px 10px; border:1px solid var(--line-2); border-radius:8px; background:#fbfaf7`；标题间距收短；`打开点板` 按钮改成 accent 描边/hover accent-soft。
- 验证 `/e/348?p=2` 1225×1137：在 TLC 图片区下面现在是一张独立浅色卡，标题行「TLC 点板 + 提示」右对齐，bar 只留 `3张图·0个点` 与按钮；与「三 讨论与结论」之间有清楚间距/边界。check 103 / types 0 / build 过。

## 2026-12-20 实验记录：TLC 点板单独成段

- 用户截图圈 TLC 区 + 底下的「TLC 点板」条：「这个可以单独做一段吗，感觉可能不太好」。
- `EditorView`：把 `<TlcBoard>` 从 `section.sec.sec-tight.sec-tlc` 里搬出来，新开 `section.sec.sec-tlc-board.noprint`（`v-if="sheetPrefs.tlc && tlcShots.length"`），有正经 `<h2 class="sec-title">TLC 点板</h2>`；点板只编辑时看，打印不出现空标题所以 section 带 noprint。
- `10-tail.css`：`.sec-tlc-board .tlc-board { margin-top: 0 }`；`.sec-tlc-board .tlc-board-bar .lbl { display: none }`（组件自己的「TLC 点板」标签隐藏，避免和段标题重复）。段内保留 `5 张图 · 2 个点` 与「打开点板」按钮。
- 验证 /e/348：`.sec-tlc-board` 1 个、h2「TLC 点板」、内含 `.tlc-board`、前一节是 `sec sec-tight sec-tlc`、noprint true。check 103 / types 0 / build 过。

## 2026-12-19 排版板素材：化合物拆块 / 筛选表补上悬停预览

- 用户：「还有那个悬浮显示一些信息的不要忘了」。
- `sctsnapshot.js` 新导出 `SCT_SNAP_PREVIEW_CSS`（= SCT_SNAP_CSS 从 `.sctsnap {` 起，去掉 html/body reset）。
- `BoardV2View` peek 扩两种：
  - `peekCompound(c, part, ev)` → `{kind:'cmp',cmpId,part,code,head:part.label,...peekAt(360|460)}`。peekHtml：structure → `<img src="/api/compound-files/id">`；其它 → `compoundPartText(c,part)` 的 pre-wrap 文本。
  - `peekScreening(sc, ev)` → `{kind:'scr',scrId,version:sc.updated_at,code:'筛选表',head:title,...peekAt(760)}`；`loadPeekScreening(p)` 取 `api.screening` + `screeningSnapWithSchemes(d)`，缓存 `peekScrCache`（key=id:updated_at）；watch(peek) 先等它再量高度；peekHtml = `<style>${SCT_SNAP_PREVIEW_CSS}</style>${p.html}`；加载中显示「读取中…」。
  - 头部第二行用 `peek.head` 兜底。compound chips 和 screening 的 `表格` chip 都有 `@mouseenter` / `@mouseleave="unpeek"`。
- 验证 /b/16：hover `cmp:90:structure` → `.bd-peek` 有 `2 结构` + 结构图 src `/api/compound-files/276`；hover `cmp:90:smiles` → 显示 `2 SMILES` + SMILES 文本；mouseleave 后消失；hover 筛选表 chip → 约 1.8s 后 `.bd-peek` 有 `.sctsnap table`、10 行、内嵌样式。check 103 / types 0 / build 过。

## 2026-12-19 筛选表入板快照：和实际 ScreeningTable 对齐

- 用户：「筛选表那个生成的表，要和实际的筛选表一致」。
- 改 `src/lib/sctsnapshot.js`：
  - 改成和页面上同序：title →（每组标题）→ scheme → 每节列头（subhead）→ rows。没 groups 一份 head；有 groups 每节重复列头，不再一个全局 thead。
  - Code 列加 `exp.title`（灰字 .ttl）与 condLabel：`SJ-2-62 · SJ-2-62a　PhC3C-Pd-[cAdd]`，跟表里一致。
  - 所有字段列头都挂 `[b]` 上标（不是只带单位的列），`showStd/hasStd` 用 schemes 是否真有；unit 挂 `[b]` 等与 live 同口径；manual 标记。
  - 分组第一段不出 top rule，后续段有。
- 验证：临时 board62 入筛选表，解码快照 2520×1338：标题、标准条件反应式、列头（含 [b]）、8行 Code 带灰 title、Variations、Yield、脚注全与 /s/48 一致。62 已删；16 未动。check 103 / types 0 / build 过。

## 2026-12-19 排版板：化合物拆成可单独拖的块 + 素材单击选中、多选一起拖

- 用户纠正「拆分」：截图圈「结果」→「能分别导入类似这样」；并要「单击的时候选中然后一并拖拽过去」。
- **化合物拆块**：`cmpChipsOf(c)` → 编号 / 结构(有 structure_id) / 信息 / 分子式 / MW / SMILES / 性状 / TLC(有 tlc_rf)。`addCompoundPart(c, part, at)`：structure 走原结构图 + caption（240px）；其它走 text 块（`compoundPartText`：信息两行 code·name / kind·formula·MW，SMILES 等带标签）；busy key 变成 `cmp-${id}-${part}`。compound 卡里原来的单个结构按钮改成 `v-for part in cmpChipsOf(c)` 的 `.bd-chip`。
- **单击=选中**：`pickedMat = ref(new Set())`；`onDrawerClickCapture` 对 `[data-matkey]` 不再执行 add，而是 `togglePickedKey(key)`（Set 替换，触发 class `.is-picked` 深色填充 / TLC 描边）；header 下出现 `已选 N 项 拖到画布 / 清除` bar（`clearPicked`）。去掉了旧各按钮上的 @click add（单击不再直接放）。
- **多选一起拖**：所有素材按钮加 `:data-matkey`（block:id:key / tlc:expid:tlcid / cmp:id:part / scr:id）；`materialSpecFromKey` 统一解析；mousedown 若拖的是未选中的素材 → 只选它（单拖）；若已选中 → 拖 `[...pickedMat]` 全部。`dropSelectedMaterials(specs, at)` 依次 `spec.run(at)`，按添加前后的 element id 差量取每组新增元素，量各自 bbox 后把它们按高度竖排（GAP 24）居中到落点，一次性 updateScene 选中全部；拖后 `clearPicked()`。drag ghost 多选显示「N 项素材」。
- 验证临时板 61（无其它改动）：化合物 tab 第一张 has「分子式」「MW」等 6 chips；依次 `.click()` 两项 → 已选 1/2 项、`.is-picked` 2 个、API scene elements 仍 1（单击未添加）；从 分子式 拖到画布 -> ghost「2 项素材」→ scene [rectangle,text('分子式 C9H7Br'),text('MW 195.06')]，y 568/610 各自 bbox 竖排不重叠，selected-shape-actions 在 DOM，picked bar 消失；单独 `block:375:title` click 也选中不添加。61 已删；16 未动。check 103 / types 0 / build 过。

## 2026-12-19 排版板化合物素材：按化合物库分类拆分

- 用户：「然后化合物库那边拆分一下」。
- `BoardV2View` 新 `cmpSections` computed：把 `shownCmp` 按 `c.category_name` 分段（未命名 / 未分类放最后，和 `drawerSections` 同一种 `.bd-sec-head` 段头）；cmp tab 模板改 `v-for sec in cmpSections` 内再 `v-for c in sec.rows`，段头显示分类名+数量；空提示不变。
- 验证 /b/16 切「化合物 12」：段头 `标准底物合成 8` / `产物 1` / `底物 3`，卡片仍 12 张，结构图/code/name/formula 正常。check 103 / types 0 / build 过。

## 2026-12-19 排版板素材栏：可拖拽到画布（落在松手处），新放入的块自动选中

- 用户：「这边可以拖拽进去吗，这样的话就能通过单击来实现选中效果了」。
- `insertSkeletons`：`updateScene` 同时 `appState:{selectedElementIds:{<新元素>:true}}` → 无论单击素材还是拖入，新块立刻带选择框（实测 DOM 有 `.selected-shape-actions`）。
- 拖拽入口：aside `@mousedown="onDrawerMouseDown" @click.capture="onDrawerClickCapture"`；按钮带 `data-mat`（block/tlc/cmp/scr）+ id/key。mousedown→window mousemove/mouseup（阈值 6px，window blur/Escape 取消，dragstart 阻断）→ 跟手标题条 `.bd-drag-ghost`（Teleport）→ 松手时 client→Excalidraw 场景坐标 `(client-rect)/zoom - scroll`，只在 `.bv2-canvas` 内 accept。
- `addBlock/addTlc/addCompound/addScreeningBlock` 都加可选 `at`：`placePos(at,w,h)` 用松手点做中心、没有 at 仍走 `nextPos`（点击→视口中心）。拖动后 400ms 内 capture 吞掉那次 click，不会重复放置（单击未移动仍走原 @click）。新增元素自动选中。
- 验证临时板 60：切「化合物」拖第一张「结构」→ ghost `2 苯基溴丙炔`→ 落在画布 55% 处 → board scene 3 elements（纸+image 240×133 + caption text），只加一次；DOM 有 selected-shape-actions、截图见选框。60 已删；16 未动。check 103 / types 0 / build 过。

## 2026-12-19 排版板素材栏：加「实验 / 化合物 / 筛选表」三个来源

- 用户截图圈 /b/16 左侧素材栏：「侧边栏这边能加化合物库和筛选表那边吗」。
- `BoardV2View`：新 `matTab`（exp/cmp/scr）、`compounds`、`screeningList`（`loadDrawer` 里按 board.project 拉 `api.compounds({project})` 与 `api.screenings(project)`）；`matTabs` 计数、`matCountText`、按 source 的搜索 `shownCmp` / `shownScr`；切 tab 清 q。
- 模板顶部 `bv2-mattabs`（实验 18 / 化合物 12 / 筛选表 1 小 tab，`is-on`）；实验旧列表用 `<template v-if="matTab==='exp'">` 包住；新 `cmp` 卡（结构缩略图、code、kind、name、formula·MW，`结构/信息` 胶囊）和 `scr` 卡（标题、条数·列数、`表格` 胶囊）。
- **化合物入板** `addCompound(c)`：有 `structure_id` → `addFile('/api/compound-files/id')` → 240px 宽 structure image + `captionSk(code · name · formula)`，编一组；没结构就落 text 块。
- **筛选表入板** `addScreeningBlock(s)`：`api.screening(id)` → 新 `src/lib/sctsnapshot.js` 的 `screeningSnapshotHtml(d)`（跟 ScreeningTable 同源的 screeningSections/autoValue/sctFootnotes：分组标题、基准 [a]、ND/NR/Trace 文字产率、` / ` 分隔、脚注；另含标准条件反应式）→ `POST /api/snapshot/png` (840px, 3x) → 600px 宽图放上板（`SCT_SNAP_CSS` 三线表样式）。
- 验证（临时板 58，不动 16）：三 tab 计数 18/12/1，化合物列表 12 张、结构图 src `/api/compound-files/276` 等；筛选表 1 张「全显示 8条·2列」。点「结构」→ 场景 3 elements: 纸+image(240×133)+text；再点「表格」→ 4 elements/files 2，末尾 image 600×235；截图/独立 snapshot 确认表图可读（标题、8行、Variations、Yield、[a]/[b] 脚注）。58 已删；16 没动。check 103 / types 0 / build 过。

- 2026-12-19 补：`screeningSnapWithSchemes(d)` 用 screeningSections/condModel/schemeParts/composeSchemeSvg（与 ScreeningView.buildStandards 同源）为每个有 baseRow 的组画标准条件反应式；`screeningSnapshotHtml(d, schemes)` 在组头后插 `<tr class="scheme">` 内嵌 SVG data URI；CSS img max 82%/110px。验证临时板 59：加筛选表后 image 600×318（无 scheme 时 235 高），截图可见反应式。59 已删；16 未动。

## 2026-12-19 筛选表：双击 Entry 数字直接挂角标（不弹窗）；表下双击写/改脚注

- 用户：「就是直接给那个entry上挂一个角标什么的。然后双击下面就是添加或者修改」。
- 之前 @add-row-footnote → openRowFootnote（开弹窗）不对。改 `quickAddRowFootnote(r)`：用 sctFootnotes 当前值，取下一个未用字母（`nextFnMark`），`extra.push({id, mark:'[c]', text:'', row:rkey(r)})`，直接写回 s.value.footnotes + save() — 不打开 modal。
- 抽取 `nextFnMark(list)` / `newFnExtra(mark,text,row)` 供 `addFnExtra`（脚注弹窗）和 quickAdd 共用；`addFnExtra` 行为不变。
- 双击新出现的 `[c]`（`.sct-note-item`）→ 已有 inline textarea，填字 Enter/blur 保存即写入同一条 extra。行右键「给这一行加脚注」仍是打开弹窗完整模式；双击已有 sup 仍是编辑（单条）/弹窗（多条）。
- 验证临时 54（48 副本）：双击 348:1 的 Entry 数字 → 无弹窗，DOM marks 348:0:[a] 348:1:[c]；双击表下空 [c] → textarea 出现，填 text 保存 → API extra {mark:'[c]',text:'Double-clicked this row footnote.',row:'348:1'}；表下文字出现。54 已删，48 没动。check 103 / types 0 / build 过。

## 2026-12-19 筛选表：双击 Entry 数字给这一行加脚注

- 用户：「entry那边双击添加角标呢」。
- `ScreeningTable` `<span class="sct-entry-no" title="双击给这一行加脚注" @dblclick.stop="emit('add-row-footnote', r)">`；新 emit `add-row-footnote` → ScreeningView 模板 `@add-row-footnote="openRowFootnote"`（= openFootnotes() + addFnExtra(rkey(r))，新角标自动用下一个未用字母，位置 select 预选这行）。
- 已有 `.sct-base-fn` 的 dblclick 仍旧走 dblclickRowFn（单条→inline 改文本；多条→开脚注弹窗）；Entry 号本体双击 → 加一条新的行脚注。
- 验证临时 53（48 副本）：双击第 2 行 `.sct-entry-no` → modal 出现、anchor=348:1、mark=[c]；填 text 保存 → API extra {mark:'[c]',text:'Entry double-click footnote.',row:'348:1'}；DOM marks 348:0:[a], 348:1:[c]，表下 [c] 说明出现。53 已删，48 没动。check 103 / types 0 / build 过。

## 2026-12-19 筛选表：双击脚注 / 角标直接改，双击空白脚注区加脚注

- 用户圈 Entry `1[a]` 和表下 `[a] Standard conditions…`：「双击这边，能直接修改或者添加角注吗」。
- `ScreeningTable` 新 `rowFnItems(r)`（std / 按行锚定的 extra 的 mark+text+key），`rowMarks/rowMarkTitle` 改用它。
- 脚注文字：每条 `.sct-note-item` 双击 → 行内 `<textarea class="sct-fn-textedit">`（`fnDraft`），Enter/blur 提交、Esc 取消；`.is-editing` 时该条 `display:block`，textarea 宽 100%/max760，下划线外观。emit `edit-footnote(key,text)` → ScreeningView `applyFootnoteText`：改 `sctFootnotes(...)` 的 std / yield / extra 对应 text，回写 `s.value.footnotes` + `save()`。
- Entry 号后的 `.sct-base-fn` 加 `@dblclick.stop="dblclickRowFn(r)"`：该行只有 1 条脚注（基准的 [a]、或一条挂到这一行的 [c]）→ 直接进同一条文 textarea；多于 1 条 → emit `open-footnotes` 开脚注弹窗。`title` 后缀「· 双击编辑脚注」。
- 添加：`<p class="sct-note">` 双击空白（`@dblclick.self`）→ emit `open-footnotes` 开现有脚注弹窗（可「＋ 添加脚注」/改位置）；行右键「给这一行加脚注」照旧。
- 验证临时 52（48 副本）：双击 std 脚注 → textarea 出现（值=默认文字）→ 改成 `Standard conditions: see Scheme 1.` Enter → API footnotes.std.text 保存，表下文字更新；双击首行 [a] → textarea 出现，Esc → 消失；截图确认逐条 block 排版。52 已删，48 没动。check 103 / types 0 / build 过。

## 2026-12-19 筛选表：Enter 保存后页面不再跳（写操作后的重读不再亮「正在打开…」）

- 用户：「为什么每次输入 enter 之后就是页面跳一下」。
- 原因：`setYield` / `applyEntryRename` 等保存完 `await load()`，`load()` 先 `loading.value=true` → 模板整张表被 `v-if=loading` 的「正在打开…」顶掉再挂回，页面闪/跳（用 MutationObserver 确认 `.sct-table` 会短暂消失）。initial 路由加载这样做没问题。
- `ScreeningView.load(silent = false)`：`silent` 时不改 loading；`onMounted(() => load())` / `watch(id, () => load())` 仍非静默；写后刷新全部 `load(true)`（addRows / doMerge / setYield invalid & end / applyEntryRename / onNavChanged）。
- 验证：500 高视口 `.single.scrollTop=300`，填非法 yield 按 Enter 触发原 load 路径 → 修后 MutationObserver `sawNoTable=false`，scroll 仍 300（修前 true）。check 103 / types 0 / build 过。

## 2026-12-19 筛选表：Variations 里的条件分隔改 `/`

- 用户：「条件之间的分隔用/」。
- `ScreeningTable` 的 variation 显示：`varTokens(f, r).join(' · ')` → `.join(' / ')`（autoValue 内部仍 ` · ` 分隔，解析不变）。DOM 验证 /s/48：
  `− Pivalic acid / CsOPiv 1.0 eq`、`Pd2(dba)3 5 mol% / HFIP`、`HFIP / Pd(OPiv)2 20 mol% / P(Cy)3 40 mol%`。其它列不变。check 103 / types 0 / build 过。

## 2026-12-19 筛选表：Yield 输入框也收 ND / NR / Trace

- 用户截图：Yield 填 ND 弹「产率需为数字（%）」；「需要能填入 ND 或者 NR 或者 Trace」。
- `src/lib/sctfields.js` 新 `parseYieldInput(raw)`（带 test）：数字（可带 % 尾）/ empty / 文字 / invalid。
  - 文字认：nd、n.d.、not detected、未检出/未检测 → `ND`；nr、n.r.、no reaction、未反应 → `NR`；trace、tr、痕量 → `Trace`（大小写不敏感，空格点自动忽略）。
- ScreeningView `setYield(r, raw, fkey)`（模板 emit 多传 `f.key`）：
  - 文字：写进这一行 `entry.cells[fkey]`（临时表自己的，不改共享记录）→ `await saveNow()`；同时把对应 `yield_pct`（cond 或实验）写 null，避免旧数值还留在记录里。
  - 数字/清空：若原来有文字覆盖就删 `cells[fkey]` 并 `saveNow()`，再写数字/null。
  - invalid：toast「产率填数字，或 ND / NR / Trace」后 `load()` 还原显示。
- `ScreeningTable` 的 `cell(f,r)` 在 `f.source==='yield'` 时优先读 `r.cells[f.key]`（数字仍走 autoValue，自动加 `%`）；文字不再拼 `%`。
- 验证：临时新建 duplicate exp 399 + screening 51（避免动用户记录）：依次输入 nd → cell='ND', yield_pct=null；trace→'Trace'；NR→'NR'；77.5→cell 清空, yield_pct=77.5；空→null。DOM 和 API 一致，无 toast。51、399 已删并清回收站，48 没动。check 103 / types 0 / build 过。

## 2026-12-19 筛选表：Variations 列正文试左对齐

- 用户：「你先试试，然后这列左对齐会不会比较好」。
- `ScreeningTable` 的 td 加 `is-var` class（`f.source === 'variation'`）；CSS `.sct-table tbody td.is-var { text-align: left; }` 盖过之前全局 tbody 居中；表头 th 保持居中，其它列不变。
- 截图 /s/48：8 行 variation 文本左侧对齐，长条 "Pd2(dba)3 5 mol% · HFIP" 等不再居中散开。check 102 绿 / check:types / build 过。

## 2026-12-19 筛选表：给单个实验加行脚注（extra footnotes 加 row 锚点）

- 用户：「所以怎么对单个实验添加脚注」——之前 extra 脚注只能整表，挂不到具体一行。
- 数据：`footnotes.extra[]` 可带 `row`（= rowKey `exp_id:cond`）。server PUT 保留 `row`（≤80），`sctFootnotes` 读出 `row`（无则 `''` = 通用），`saveFootnotes` 写回。
- 入口：行右键新增「给这一行加脚注」→ `openRowFootnote(r)` = `openFootnotes()` + `addFnExtra(rkey(r))`；自动取下一个未用字母（如 `[c]`），草稿里该条 `row` 预选此行。
- 弹窗：每条补充脚注增加 `<select class="sct-fn-anchor">`「通用（不绑行）/ 1 · SJ-2-62 · SJ-2-62a …」可改挂哪一行；弹窗宽 620→760，grid 列变 `96px 70px minmax(0,1fr) 155px auto`。
- 表格：`ScreeningTable` 新增 `extraByRow`、`rowMarks(r)`、`rowMarkTitle(r)`；Entry 号后的 `.sct-base-fn` 改为显示 `rowMarks(r)`（基准的 `[a]` ＋ 本行脚注标，合在一起仍绝对定位，不挤数字居中）；表下 extra 脚注照常显示。
- 验证临时 50（48 副本）：右键 348:1 → 菜单有「给这一行加脚注」→ 弹窗 anchor=`348:1`、默认 mark `[c]` → 填 text 保存 → API extra={mark:'[c]',text:'Only this experiment: isolated side product.',row:'348:1'} → DOM `348:1` entry = `2[c]`、348:0=`1[a]`、footer 有 `[c]` 说明；刷新仍在。50 已删，48 没动。check 102 绿 / check:types 0 / build 过。

## 2026-12-19 筛选表：删掉写死的 Table caption；就地改名输入框改成随字宽的下划线

- 用户截图：双击 A 后的输入框是一条大框；「输入框好看一点，如果用那个作为表名的话，那个标题就不需要了吧，删掉一个」。
- **删掉一条标题**：`ScreeningView` 传给 `ScreeningTable` 的 `:index="1"` / `:caption="'Optimization of reaction conditions'"` 去掉 → ScreeningTable 顶部 `<p class="sct-cap">` 不再渲染（Table 1. + 英文表题 + 它上面的 [a] 上标都没了）；最上面的筛选表名（现在是「全显示」）保留为唯一表名；A/B 是分节名，基准 Entry 号的 [a] 和表下 [a] 脚注仍在。
- **输入框样式**（`.sct-inline` group/field/entry、`.scr-title-input`、`.sct-nav-edit`）：去掉白底 + 四周方框 → `border:0; border-bottom:1px solid var(--line-2); border-radius:0; background:transparent`；聚焦只把下划线换 `--accent`。
- 宽度随字数：各 inline input 加 `:size="Math.max(…, [...draft].length + 1)"`（group 1/field4/entry4/title4/nav4），CSS `width:auto`；不再是 min(300px) / 100% / 12em 的大框。
- 验证：截图（临时 49 给 48 的副本、重新分了 2 组）双击 group 名 → 输入框只是「A__________」一行下划线、窄；caption 不在了；检查 49 已删，48 没动。check 102 绿 / check:types 0 / build 过。

## 2026-12-19 筛选表：所有简单改名改成就地编辑（不再弹 prompt）

- 用户：「简单改名这种为什么还要出弹窗，直接就地修改不好吗」。
- 表名：`ScreeningView` 标题 h1 双击 → 原位 input（`.scr-title-input`，「改名」按钮也进同一状态）；Enter/blur 提交、Esc 取消；提交后照旧 `save()`+800ms 刷侧栏。`commitScreenRename`；已无 prompt 引用（prompt import 删了）。
- 子表名（A/B）：`ScreeningTable` 新增 `editingGroup/groupDraft` + `beginGroupRename/commitGroupRename/cancelGroupRename`；双击 `.sct-group-name` 或右键「修改分组名」→ 原处 `<input class="sct-group-input">`；提交 emit `rename-group(sec, v)` → `ScreeningView.applyGroupRename` 写 `g.title`+save。
- 字段名：表头「改」/ 右键「改字段名」→ `editingField` 表头文字变 `<input class="sct-th-input">`（多组时各 copy 同步）；提交 emit `rename-field(f,label)` → `applyFieldRename` 写 vars。
  **顺带修了旧 bug**：`labelOf` 之前永远优先 `EN_LABEL[source]`，改字段名后看不出；现在 `labelOf(f) = f.labelCustom ? f.label : EN_LABEL[f.source] || f.label`，改名保存 `labelCustom:true`。
- Entry 名：右键「修改 Entry 名」/ 双击 Code 里的条件名 → `.sct-entry-input`，emit `rename-entry(r,v)` → `applyEntryRename`（原逻辑写回记录 conds[i].label）；清空 = 默认名。
- 侧栏表名：`ScreeningNav` 右键「修改表名」→ `.sct-nav-edit` input 就地改（Enter/blur 保存，Esc 取消），不再 prompt。
- 验证临时 47（+46 误建的也删了）：titleInput true 且 dialogCount 0，标题保存；groupInput true，组名「第一组」保存且 DOM 更新；field input 2 份、改名 `labelCustom:true` 落盘、表头显示新名；双击 Entry 名出现输入、Esc 取消（没去改共享实验结果）；侧栏改名 input + save，nav/页面标题同步「侧栏改名测试」。46/47 已删，39 未动。check 102 绿 / check:types 0 / build 过。

## 2026-12-19 筛选表：拖拽落点放宽 / 不跳；子表名可双击改；Yield 输入不再变色

- 用户：「拖拽时候会跳一下；拖拽必须到某个下面，不然不换位置；里面的子筛选表也需要能修改名字；产率输入框学习一下其他的，不要变那个颜色」。
- **拖拽不跳**：`.sct-row-ghost` 作为 ghost 自己的 tbody 唯一一行，会被 `.sct-table tbody tr:last-child td { border-bottom: 2.5px }` 命中多出一条粗线、高度比原行多 1px，改成 `.sct-table.sct-row-ghost tbody tr td { border-top:0!important; border-bottom:0!important }` 并显式 `ghost.style.height = r.height`（实测 ghost 行 39.296 = 原行 39.296）。真误碰边界时落点也加 110ms hold（pointdrag 的 hold）不再中线来回弹。
- **拖拽落点放宽**：同组内按**拖动方向**——往下拖进下面一行任意位置=到它后面，往上拖=它前面（不再等过中线；原来向下拖下一行的上半区=before=原位，不换位）。跨组仍中线分 before/after。快照带 group+idx 判方向。
  验证临时 45（39 副本，[375,374,348:0,348:1,348:2]）：把 375 拖到 374 的 top+3px（原来 before 不动）→ 亮 `.is-drop-after`，等 180ms 后松手 → API 顺序 [374,375,348:0,…]；base 保持 374。
- **子表名**：A/B 那行 `sct-group-name` 加 `title="双击修改分组名" @dblclick="emit('rename-group',sec)"`，ScreeningView `@rename-group="renameGroup"`；原有右键「修改分组名」仍在。临时 45 双击 → 弹「分组名」prompt → 填「第一组」→ 数组更新、API 标题=第一组。
- **Yield 输入框**：按 `.rtable input` 的经验——focus/hover 不再改底色/边线：`.sct-cell:hover{border-color:transparent}`、`.sct-cell:focus{outline:none;border-color:transparent;background:transparent}`（Yield 的两个 override 同改）；文字仍 ink 14px/600 居中，4.2em 宽。focus 实测 bg/border 全透明、color rgb(23,24,26)。
- 45 已删；39 未动。check 102 绿 / check:types 0 错 / build 过。

## 2026-12-19 筛选表：脚注可添加/删除；拖拽改手柄并照 pointdrag 经验升级

- 用户：「怎么添加角注，能不能做完善一点……拖拽是要拖拽手柄，看一下之前的拖拽的经验把这边的拖拽优化一下」。
- **脚注添加**：`sctFootnotes` 返回 `extra: [{id,mark,text}]`（老数据没有 extra = []）；server PUT 收 `extra`（≤30 条，mark≤40/text≤2000，空行滤掉；id 缺省 xN）。
  - 弹窗底部「＋ 添加脚注」→ `addFnExtra()` push `{id:'fn'+时间, mark:下一个未用字母（默认 [c]）, text:''}`；每行右边「删除」`removeFnExtra(id)`；`fnDraft.extra` / `saveFootnotes` 落库；说明 `v-for` 排在 [a][b] 后面（`.sct-note-item`）。
  - 弹窗小字：`在单元格文字里写 ^{[c]} 可在文字右上角标出该角标。`（`splitScript` 本来就支持 `^{…}`，可用来引用新脚注）。
  - 验证临时 44：加脚注默认 `[c]`、填 `Determined by HPLC after 24 h.` 保存 → API extra 1 条、`.sct-note` 第 3 条显示 `[c] …`，刷新仍在；`sct-fn-hint` 显示。44 已删。
- **拖拽手柄**：Entry 列内新增 `<button class="sct-row-grip" title="拖动排序">⠿</button>`（绝对定位在左、hover 变亮，不挤数字居中）；`@mousedown` 从 td 移到这个 button，td 不再可拖。
  - 照 `pointdrag.js` 的经验重写：移动 ≥6px 阈；拖起来时克隆一张整行 table 作 `.drag-ghost.sct-row-ghost`（复制原 colgroup 保列宽）跟手 translate3d；**起拖几何快照**（不再 elementFromPoint 实时测，落点不因布局抖）＋滚动量补偿；目标行中线判 before/after，源行淡出、目标上下 2px 强调线（td inset box-shadow）；
  - **边缘自动滚**：rAF 里距 scrollParent（.single）上下 64px 内每帧 ±16px，滚了重算 hit；`dragstart` capture 里 preventDefault（WebKit 原生拖救命门）；window blur/Escape 取消；body.is-row-reordering 禁选/抓cursor；结束清光 ghost、类、raf。
  - 验证临时 44：按手柄拖（ghost 1、`is-row-dragging`、`.is-drop-before`、body 类都对）；348:2 拖到 348:0 前 → API 顺序 `375,374,348:2,348:0,348:1`；500 高视口边缘自动滚 0→511，松手后 body 类清掉、ghost 移除。44 已删；39 没动。
- `check` 102 绿 / `check:types` 0 错 / build 过。

## 2026-12-19 筛选表：按住 Entry 列数字拖动排序（拖到别组行上就归那组）

- 用户截图圈 Entry 列：「这边需要支持排序」。
- `ScreeningTable`：`td.sct-c-entry`（`title="拖动排序"`，`cursor:grab`）`@mousedown="startRowDrag(r,$event)"` → window mousemove / mouseup；
  移动 ≥4px 才进拖拽；`document.elementFromPoint(...).closest('tr[data-sct-row]')` 找目标行，以目标行中线分 before / after；
  class `.is-row-dragging`（行淡出）/ `.is-drop-before` / `.is-drop-after`（td inset 2px 强调线）；`body.is-row-reordering` 全程 grabbing + 禁选字。
  （写的时候踩了 `rows.value` 在这个组件不存在，应 `props.rows`——不加这修会 mousemove 抛错、只亮拖拽不出落点。）
- emit `reorder-row {from,to,after}`（rowKey = `exp_id:cond`）→ `ScreeningView.reorderRow`：splice 取出 → 找 target → 按 after 插回；
  **目标行隔组时把这一行的 `group` 改成目标组的 group**（即拖到 B 组的行上就归 B 组，可跨组移动）；如果有组被搬空，从 `s.groups` 过滤掉；然后 `save()` + `buildStandards()`。
- 验证（临时 42 = 39 副本）：组内把 375 拖到 374 上（before）→ 顺序 374/375 → 375/374，拖拽期间 `is-row-dragging` 1 个、dropBefore 1 个；
  再把 375 拖到 348:2 之后（跨组）→ rows 顺序 374,348:0,348:1,348:2,375，375 group 变成 B 组的 id；API 落盘一致，A/B 分组仍在。42 已删，39 未动。
- 排序前 `pinDefaultBases()`：把 base=null（= 默认第一行）的组，先固定成当前 baseRow 的 `{exp_id,cond}` —— 排序后基准不会跟着换人（临时 43 实测：A 组 base null→{374,null}，375 排到 374 前，基准仍在 374）；跨组把基准带走时原组 `screeningBaseRow` 会退回新的第一行。
- `check` 102 绿 / `check:types` 0 错 / build 过。

## 2026-12-19 筛选表：Yield 输入框收窄居中 + 输入字体跟表内正文统一

- 用户截图 Yield 输入框（正在输入、宽度 100% 的整格大框）：「产率那边输入框改一下，然后字体都统一」。
- `.sct-yield-in`：`width:100%` → `display:block; width:4.2em; max-width:100%; margin:0 auto`，文本仍居中；输入框仍只在 hover/focus 出边框。
- 字体：`.sct-cell`（手填列 / Yield 都用的输入类）由 11.5px、400、`ink-2` → **14px、600、`ink`**，跟表里 `.sct-var` 的 14px/600 一致；
  `.sct-yield-in` 也补了 font-weight:600 / color:ink；family 还是 `--sct-serif`（Times/Songti）。实测 input 14px 600 20.3px line-height，w 59。
- 验证 1568×1044 截图；check 102 / check:types / build 全过。

## 2026-12-19 筛选表：Yield 输入框内容居中；左侧筛选表右键加「合并到当前表…」「修改脚注」

- 用户截图圈 Yield 列：「这边都需要居中对齐」，并说「侧边栏那个右键菜单处理一下」。
- `.sct-table .sct-cell.sct-yield-in` 还写着 `text-align:right; width:74px`（td 虽然 center 但 input 自己覆盖）→ 改 `text-align:center; width:100%`；
  实测 /s/39 的 yield input computed textAlign=center（td 90，input 62 在 content box 内居中），其它列不变。
- `ScreeningNav` 的 `defineEmits` 扩为 `['changed','merge-request','footnotes']`；`onItemMenu` 里 `isActive = activeId===t.id`：
  - active 的这一项右键多「修改脚注」→ `emit('footnotes')` → ScreeningView `@footnotes="openFootnotes"`；
  - 不是 active 的另一项（且 activeId 非 0）右键多「合并到当前表…」→ `emit('merge-request', t.id)` → ScreeningView `onNavMerge(sid)` → `openMerge(sid)`（合并弹窗、来源预选好）。
  - `openScreeningMenu` 加可选 `onMerge`（只有传了才出那条）。其余原来的：设置基准条件 / 取消全部基准 / 取消全部分组 / 修改表名 / 删除表 都在。
- 验证：/s/39 侧栏 active 右键 = 设置基准条件 / 取消全部基准 / 取消全部分组 / **修改脚注** / 修改表名 / 删除表，点修改脚注开 `.sct-fn-edit`；
  临时 41 作为另一张表时其它项右键出现 **合并到当前表…**，点后合并弹窗里的 radio 预选 41。41 已删，39 未动；check 102 / types 0 / build 过。

## 2026-12-19 筛选表：分组分隔线跟表头顶线同一套（1px solid ink-2）

- 用户：「这边线的粗细一致一点」——分隔线是 1px 但颜色 `line-2` 浅灰，看上去比每节表头的 1px 顶线（`ink-2` 深灰）细。
- `.sct-group-row td { border-top: 1px solid var(--ink-2) }`（与 `.sct-subhead th` 的 border-top 完全一致；首节 `is-first` 仍无顶线；表头下 2px 中线和表尾 2px 粗线没动）。
- 验证 /s/39：group 第二行的 border-top = `1px solid rgb(92,91,87)`，head 也是 `1px solid rgb(92,91,87)`；第一组 `0 none`。build 过 / check 102 绿。

## 2026-12-19 筛选表：分组之间改实线

- 用户截图圈了 A/B 之间的分隔线：「实线」。`.sct-group-row td { border-top: 1px dashed var(--line-2) }` → `1px solid var(--line-2)`；首节 `is-first` 仍无顶线。
- 验证：/s/39 的分组头 computed border-top-style = `none` / `solid`（第一节不画、后面的节是实线）。`check` 102 绿 / build 过。

## 2026-12-19 筛选表：脚注角标 [a]/[b] 和脚注说明都能自己改

- 用户：「那个角标能自己设置和角标的描述」。
- 数据：新列 `screenings.footnotes_json`（`ensureColumn`，TEXT `''`）→ `parseScreening` 的 `s.footnotes`；PUT 收 `footnotes`（`std` / `yield` 两组，mark ≤40、text ≤2000）→ 写 `footnotes_json`；`screeningPayload()` 带上 `footnotes`（之前漏了，前端改了存不进去，补上）。
- 新 `src/lib/sctfootnotes.js`：`SCT_FN_DEFAULTS`（std mark `[a]`；yield mark `[b]` + 默认说明）+ `sctFootnotes(saved, grouped)` —— `mark` 空串 = 隐藏该角标、`text` 空串 = 不显示该脚注；没存过/没字段 → 沿用原来的默认英文，并保留 grouped 的「with each group」/「above」差别。
- `ScreeningTable` 里所有 `[a]`/`[b]`（caption 上标、Entry 号旁、Yield/Selectivity 表头右上、表下脚注）都读 `footnotes.std / footnotes.yield`；`showStdFn` / `showYieldFn` = 有反应式/有单位列 && 说明非空；说明空则那一整条不显示。
- 编辑入口：表头新「脚注」按钮 → AppModal（620px）：两行（标准条件 / 产率·选择性）= 名称 + 角标 input + 说明 textarea；由 `openFootnotes` 用 `sctFootnotes(... grouped)` 预填，`saveFootnotes` 写 `s.value.footnotes` → 600ms 后 PUT。表空白右键多「修改脚注」（`openScreeningMenu` 加可选 `onFootnotes`；`ScreeningNav` 的菜单不传所以不出现）。
- 验证（临时 40 = 36 副本）：默认预填 `[a]` / 原文；把 std mark 改 `[†]`、text `Standard conditions: see the scheme above.`；yield mark 改 `[c]` → API footnotes 保存成功，刷新后 caption `[†]`、base `[†]`、表头 `[c]`、脚注文字全变；右键菜单有「修改脚注」。40 已删。`check` 102 绿 / `check:types` 0 错 / build 过。

## 2026-12-19 筛选表：列头跟着每一节走（A → 标准条件 → 列头 → 数据行；B 同样）

- 用户：「不能按照我给你的截图吗，就是表头放下来吗」——即分组时那块 Entry/Code/… 表头要下放到每组自己的反应式后面，而不是只在最上面一次。
- `ScreeningTable` 模板去掉了一个全局 `<thead>`；在每个 `sections` 循环里（分组行 / 标准条件行之后、数据行之前）放 `.sct-subhead` 的列头行（`<tr class="sct-subhead"><th data-col=…>`）。
  - 没分组（一张表）时也只是走这一个循环 → 上方截图里原样（caption → scheme → header → rows）。
  - 分组时：A → 该组反应式 → 列头 → 数据 → 虚线 → B → 该组反应式（若有）→ 列头 → 数据 …；`thead` 不再是唯一表头，**CSS 的 `thead th` 规则扩到 `tr.sct-subhead th`**（居中 / 三线上下线 / padding / hairline、hover 的改/×、has-colw 的 white-space）。
  - 列宽拖拽的 startColResize 改从 `th[data-col]` 取每列第一份（多组会重复表头）再测宽；不是 `thead th` 了。`.sct-table tbody tr.sct-group-row td {text-align:left}` 保住字母 A/B 在左。
- 验证（1566×952）：/s/36 两节各自出现列头，A 的列头在第 1 行上方、B 的列头在 5 号行上方；`/s/32` 单表截图不变；临时 38（32 副本）拖 f-var 60px → `49/159/267/102/129/28 → 49/159/325/44/129/28`（总 734 → 现在 733.999? 不变），has-colw 生效，6 个 col。临时 38 和 `colw:sct38` 都清掉；32/36 没动。
- check 102 绿 / check:types 0 错 / build 过。

## 2026-12-19 筛选表：加「合并表」入口（一键并另一张已有表）；分组头 A/B 回左对齐

- 用户：分组截图（A/B 居中）+「不是，这样好丑，还有为什么不能两张表合起来」。
- 丑：上一轮 `tbody td { text-align:center }` 把 `.sct-group-row` 的 A/B 也居中了 → 加 `.sct-table tbody tr.sct-group-row td { text-align:left }`（比 `.sct-table tbody td` 更具体）→ 分组字母回到最左。组头仍 Times 斜体粗 14、虚线分节不变。
- **真·合并表**：`ScreeningView` 表头新「合并表」按钮 → AppModal 列同 project 其他筛选表（标题 + 条数）→ 选一张 → `doMerge()`：
  - `api.screening(src)` 后按 `screeningSections` 遍历来源的节；用 `exp_id:cond` 做 key 全局去重（重复行跳过，不覆盖目标的手填 cells）。
  - 来源还有新行的节：新 group id、title 沿用来源、base 带过来（`none` 保留；来源基准行若在 fresh 里 → `{exp_id,cond}`；否则 base null 以新组首行为默认）。
  - 目标原无 groups：先把原全部行收成 A 节（base = 原 screening.base），再接来源的组；新行 append；`await saveNow(); await load();` toast「已合并：新增 N 行，跳过 M 行重复」。
  - 不删来源、不联动；「从此行起另起一组」仍保留（手动切/改）。
- 验证（临时 37=32 副本，来源 36）：弹窗两条（5条 / 8条）→ 选 36 → 新增 1 行（311 SJ-2-15），跳过 4 行重复；37 变 9 行 2 组：原 32 的 8 行 base `{348,cond0}` + 来源 B 311 base `{311,null}`；基准上标 `1[a]` / `9[a]`；A/B computed text-align left。toast 内容正确。37 已删，**32 / 36 没动**。
- `check` 102 绿 / `check:types` 0 错 / build 过。

## 2026-12-19 筛选表：Entry 数字 + Code 列全加粗

- 用户：「那边都加粗看着会不会更清晰一点」。
- `.sct-table td.sct-c-entry { font-weight:600 }`（原来只有 is-base 那一行粗，`1` 粗、2–8 细，不一致）；
  `.sct-table .sct-c-fix { font-weight:600 }`（编号、`· Entry 名`、记录标题 `.sct-title` 一起粗；文字照旧 ChemText）。
- 1566×952 截图：Entry、Code 两列都统一到半粗；其余列 / 三线表 / 居中不动。`check` 102 绿 / build 过。
- 同一轮用户问「就是[]这个角标呢」→ 也把 `[a]` / `[b]` 上标统一到 600、颜色 ink-3 → ink-2（`.sct-cap-fn` / `.sct-th-fn` / `.sct-note sup` / `.sct-base-fn` 四处；实测 6 个上标全 600）。

## 2026-12-19 筛选表：Entry 数字自己居中（[a] 不再挤偏）、Code / 标题也走上下标

- 用户截图圈了 Entry 列：「这边再调一下，然后支持上下标什么的，就是类似文献那个」。
- 原因：`1[a]` 的 `[a]` 是居中文本的一部分，把这一行的数字往左挤了（2–8 行的数字在同一位置，只有 1 偏了）。修法：
  Entry 数字包 `.sct-entry-no`（inline-block）+ `.sct-base-fn` 改 absolute（`left:100%`，不占文本宽度），数字中心回到 `centerDelta=0`（实测 1–4 行全部 0）。
- 上下标还没铺到 Code 列：`sct-title`（如 `PhC3C-Pd-[cAdd]`）、`exp.code`、`condName` 现在也包 `<ChemText>`（仍用 splitScript；原来的 variation / 自动列保持）。
  实测 `.sct-title sub` 8 个 → 都是 `C₃C` 的 3；`1[a]` 的 sup 位置正确，仍指向表下标准条件脚注。
- `check` 102 绿 / `check:types` 0 错 / build 过；1566×952 截图核对数字对齐、下标出现。

## 2026-12-19 筛选表：行内容全列居中；standard conditions 文字撤掉 → Entry 号旁 [a]

- 用户截图圈了 Entry / Code / Variations：「行内容也要居中对齐吧，然后那个标准条件那个不要写题」。
- CSS：`.sct-table tbody td { text-align: center }`；把之前的 `td.sct-c-entry` 左对齐、`td.sct-num` 右对齐都改 center；
  `.sct-c-entry` 的 `padding-right: 22px` → 0（不然居中会偏），第一列 `padding-left:0` 保留。表头仍居中、三线表/行 hover 不变。
- 基准：Variation 列里的斜体 `standard conditions` 文字删了（`.sct-base-flag` 的标签和样式都删）；基准改在 **Entry 号旁挂脚注上标 `[a]`**
  （`.sct-base-fn`，title「基准条件」），跟表下原有的 `[a] Standard conditions are shown above; …` 对上。基准行的变化列回到 `—`。
- 验证（1503×904，`/s/32`）：前两行 6 个 td 的 computed text-align 全 center；tbody innerText 不再含 `standard conditions`；
  `.sct-base-fn` 1 个，文本 `[a]`；**check 102 绿 / check:types 0 错 / build 过**。

## 2026-12-19 筛选表：文献感收尾（英文 Table 标题、斜体 standard conditions、黑体变化列）

- 用户：「就这个筛选表做成类似文献的那种感觉」。
- `ScreeningView` 的 caption → `Optimization of reaction conditions`（原来写死中文「条件优化」）；仍是 `Table 1.` 起头。
- 基准行在 Variation 列里的棕色 `基准` 小标 → 衬线斜体 **standard conditions**（无底色无边框，像论文里的 standard conditions 一行）；
  `.sct-var` 从强调色改 `var(--ink)` 600 字重（仍醒目，但黑白印刷感）；分组头字母改 Times 斜体粗 14px（原来 sans 10px）；
  表内 baseline 上的彩色块全部去掉。
- 「Table 1.」标题、脚注、表头还是三线表（细顶线 + 表头下粗线 + 表尾粗线）；行 hover 淡底保留（用户要求）。图见 /tmp/eln-sct-paper.png（临时截图）。
- `check` 102 绿 / `check:types` 0 错 / build 过；`/s/32` 截图复核：标题英文，standard conditions 斜体出现在第 1 行，黑体变化列，sub 下标还在。

## 2026-12-19 筛选表：多基准分节（大表套小表）+ 行/列/组右键 + hover + 下标 + 列宽拖拽

- 用户：「筛选表可以大表套小表吗…合并到一起看，但是需要多个基准」「行要 hover」「行内容 / 表内容 / 其他内容右键菜单要变」「基准标记位置合理点」「化合物下标处理」「支持拖拽字段宽度」「不要再加口语化描述」。
- **多基准 / 分节**：新列 `screenings.groups_json`（`ensureColumn`）= `[{id,title,base}]`；`entries_json` 每行加 `group` = 某节 id（`normalizeEntries` 保住它，GET 行带 `group`，PUT 收 `groups`）。老表 groups 空 = 原样（整表一个 `screening.base`）。
  - `sctfields.screeningSections(screening, rows)` → 每节 `{key,title,base,rows,baseRow}`（本节自己的 `screeningBaseRow`；baseNull = 本节第一行；不设 = baseRow null）。`ScreeningTable` 用它算 `rowBase`，逐行 `autoValue(source, exp, 本节基准, ...)`；
    `hasBase` = 有任意一节的基准，“不设基准”那一节的变化列输出 —、不画该组反应式；所有节都无基准才隐藏 Variation 列。
  - 一个表一个 `<thead>`，一个 `<tbody>` 里插 `.sct-group-row`（叶子字母 A/B/C，虚线 `border-top:1px dashed` 只在非首节）和 `.sct-std-row`（该节的基准反应式，`stdSvgs` 按节 key 传，
    `ScreeningView.buildStandards()` 逐节 `schemeParts(condModel(...))`，带 seq 防串）。`stdSvg` 单值版删除。
  - 操作都走右键：行 →「设为基准条件 / 取消本组基准」「修改 Entry 名」「从此行起另起一组」（组首行 disabled；新组 base=null → 第一行是基准；组内行从该行到本节末尾）；
    分组头 →「修改分组名」「设置本组基准」「取消本组基准」「并入上一组」；表空白 →「设置基准条件」「取消全部基准」「取消全部分组」「修改表名」「删除表」。
    `screeningSections` 分节 + `newGroupId`；`ungroupAll` 回 `base = 第一组.base` 并清掉各行 `group`。
- **行 hover**：`.sct-table tbody tr:not(.sct-group-row):not(.sct-std-row):hover td { background:#f8f5ef }`（基准行也 hover；分组头/反应式行不算）。
- **右键按对象分流**：`ScreeningView` 的 `setPageMenu` 按 target 找 `tr[data-sct-row]`（`rowByKey`）→ 行菜单；`tr[data-group-id]` → 分组；`th[data-field]` → 列菜单（修改字段名 / 删除这一列）；
  其他 `sct-detail-card` 内 → 表菜单。新的公用件在 `src/lib/sctmenu.js`（`openScreeningMenu / RowMenu / GroupMenu / FieldMenu`）；`ScreeningNav` 也换成同一套：它传 `flat`、分组前缀 `A · 2 · …` 的 rowLabel、`hasGroups`、`onUngroup`，改完 `emit changed` → `ScreeningView.load()`。
- **基准标**：从 Entry 格挪到 Variation 列（基准行在变化列里显示小标 `基准`; 之前挤在行号下面还会换行）；`.sct-group-row` 首行无虚线上边。
- **下标**：新 `src/components/ChemText.vue` 复用 `scheme.splitScript`（字母/右括号后的数字→`<sub>`，+/-→上标；`5 mol%` / `12 h` / `-78 ℃` 不动；`_{3}` / `^{2}` 可强制）。
  `ScreeningTable` 的 variation 文字、自动列文字（投料等）包 `<ChemText>`；**input 里仍是原字符**（原生 input 不能混排，编辑时不处理）；数据/复制/导出不变。`Me3SiOTf`、`Pd(OPiv)2`、`P(Cy)3`、`Pd2(dba)3` 渲染 6 个 `<sub>`（/s/34 实测）。
- **列宽拖拽**：`ScreeningTable` 自管，不走 `lib/colresize`（那边的 order 在创建时固定，字段会增删）；表头每列右侧 `.sct-col-grip`（hover 出竖线），`<colgroup>` 只在全部列都有宽度时用（`.sct-table.has-colw {table-layout:fixed}`）。
  `mousedown` 时把当前 `thead th` 宽度全固化成 %，在相邻两个数据列间搬（最后一列吃左边，x 列不参与）；最小 44px。宽度存 uiprefs **`colw:sct<id>`**（`UI_PREF_KEY_RE` 放宽成 `colw:[a-z0-9_-]{1,40}`），1.2s 后同步。
  实测（/s/34）：拖 f-var 右边界 70px → `35/181/267/102/129/20 → 35/181/325/44/129/20`（总 734 不变），`has-colw` 有、`<colgroup>` 6 列；刷新后宽度仍在，boot 的 `uiPrefs['colw:sct34']` 有值。
- **文案规则**：AGENTS §5 加「界面文案（2026-12-19 用户定）」——别写无信息量 / 口语化说明；必要就图标 / hover title 或一句严谨事实，不复述按钮。顺手把 TlcBoard 弹窗里的长说明压成「拖框圈点；『主化合物』同步到筛选表 Yield。」、空态等改成短句；`这张表还是空的…` → `空表。点「加实验」添加行。`。
- **其他页面右键检查**：`SpectraView` 的 `setPageMenu` 在 `openCtxMenu()` 后 `return false`，结果 `openPageMenu()` 又落回通用菜单把它覆盖（右键永远是「刷新当前列表…」）→ 去掉 `return false`，现在谱图库右键是「刷新谱图库 / 导入谱图… / 全部课题」。其余：/reagents（刷新试剂库 / 全部核对 / 检索站点…）、/trash（刷新回收站 / 清空回收站）、/list 和 /compounds 的卡片菜单都正常；通用页面菜单其余页仍在。
- 验证：`check` 102 绿（新增 `screeningSections` 测试）/ `check:types` 0 错 / build 过；WKWebView 1440×900 实测 34（UI 拆组：3+5 行，两节各 1 基准、2 个 .sct-group-row、2 个 .sct-std-row、2 个基准标；B 组取消基准 → 标剩 1、B 组行变 —；
  给 B 第 5 行设基准 → API base {370,1}、基准标移到第 5 行）/ 35（截图）/ 取消全部分组后 0 组、base 保留第一组、8 行）。临时 34、35 已删，`colw:sct34` 已从 ui_prefs 清掉；**32 没动（base {348,0}、groups []、8 行）**。

## 2026-12-19 TLC 点板 → 弹窗（左选图、右画板；记录页只留一行）

- 用户（截图 `/e/129` 第 2 页）：「不要这样竖着展开，或者就单独放置一页，或者用弹窗的形式」。
- **记录页不再竖着摊**：`TlcBoard.vue` 只留一行 `.tlc-board-bar`（`TLC 点板` + `N 张图 · M 个点` + 「打开点板」按钮，仍 `noprint`）；
  去掉 `open` / `isOpen` / `toggle` 和原来的 `.tlc-board-item` 列表结构。
- 点开 **`AppModal`**（`width="min(920px, 94vw)"`、`:show-footer="false"`、自己的「完成」）→ `.tlc-dlg`：
  - 左边 196px `.tlc-dlg-tabs`：每张 TLC 一条（`labelOf(shot)` + `N 个点`，当前项强调色底 / 边），点一下改 `activeId`；
  - 右边 `.tlc-dlg-main`：只画 `activeShot` 一张（弹窗里 `.tlc-board-canvas` 240px 宽、`display:block;width:100%`，不然百分比 img 只有 78px；
    原 inline 是 220px）；拖框 / 选 mark / 编辑条照旧，`:disabled="locked"` 照旧；`tlc-mark-edit` 撑满右栏；
  - `openBoard()` 先挑「有圈的那张」，没有就第一张；`.tlc-dlg { max-height:82vh; overflow-y:auto }` 防小屏溢出；
  - 提示那句话搬到弹窗最上面（`.tlc-dlg-hint`），记录页看不到；`.tlc-dlg*` 新 CSS 在 `10-tail`，旧 `.tlc-board-item` 那两条删掉。
- 验证（WKWebView：`/e/129?p=2`，1440×900 与 1260×931）：记录页一行 bar、`.tlc-board-item` 0；弹窗 920×716；
  5 个 tab，打开先落在有圈的；切 tab → `img.src` 换成 `/api/files/80`；
  画板 240×542（1260×931），图片 rect 对齐；点 mark → 编辑条出现；拖框能出 `.is-draw`（不 mouseup，不写库）；
  点「完成」→ overlay 消失。`check` 101 绿 / `check:types` 0 错 / build 过；`check:pages --id 129` 第 1 页 1003、第 2 页 865（无基线）。
- ⚠ 验证过程里发现附件 79（SJ-2-15 的「1.和氢化环化对比」）多了一个无名圈：`{x:.6349,y:.2047,w:.275,h:.1126}`（整条记录变成 2 个点）。
  没敢删——不确定是不是用户自己刚点的；若不是，请跟用户确认再回滚这一条 spots。

## 2026-12-19 筛选表：右键接管 + 表头居中 + 变化列改文字 + 行尾 × 收起来

- 用户（截图 `/s/32`）：「筛选表那边的右键菜单也接管一下，设置和取消基准，然后修改名字和删除……1 去掉、2 表头文字居中、3 文字不要胶囊、4 稍微改一下」。
- **右键菜单**：新 `src/lib/sctmenu.js` 的 `openScreeningMenu(ev, { rows, baseNone, onBase, onNoBase, onRename, onDelete })`
  →「设置基准条件」子菜单（每行 `3 · SJ-2-62 · SJ-2-62c`）/「取消基准」（已经 `{none:true}` 时灰掉）/「修改名字」/「删除」。
  - 详情页 `ScreeningView` 用 `setPageMenu` **只在 `.sct-detail-card` 里**接管（onBeforeUnmount 解绑）→ 改 `s.value.base` + `save()`（600ms 防抖）+ `buildStandard()`；改名 / 删除复用原函数。
  - 左侧 `ScreeningNav` 每个 `.sct-nav-item` 加 `@contextmenu`：先 preventDefault，再 `api.screening(id)` 取 rows → 同一个菜单；改基准 / 改名后 `load()` + `emit('changed')`，`ScreeningView` 收到同一张就重读；删当前这张 → `router.replace('/screenings')`。删表前确认。
- **1 去掉**：详情页说明段（`.page-desc`）和「基准条件」下拉整块（`.scr-base*` CSS）删掉；基准只走右键菜单（「基准」小标的 title 写着「表上右键可改 / 取消」）。
- **2 表头居中**：`thead th { text-align:center }` + `.sct-th { justify-content:center }`；隐藏的「改 / ×」`.sct-th-acts` 改
  `position:absolute`（不参与 flex，以前会把 Yield 等表头挤偏 / 换行撑高）；Entry 表头补 padding 居中；产率 / 选择性的**数字**仍右对齐。
- **3** 变化列不再用 `.sct-var-chip`：`varTokens.join(' · ')` 一段文字（`--accent-ink` 600 字重）；`.sct-var-chip` CSS 删。
- **4** 行尾 × 平时 `opacity:0`，悬停这一行 / `focus-within` / `focus-visible` 才出现（`hover:none` 的设备仍显示）；
  `.sct-c-x` 居中并收紧 padding（列宽 44 → 20）。
- 验证（WKWebView 1440，`/s/32`）：6 个 th 的 text-align 全 center；3 个 `.sct-th-label` 中心偏差 0px；表头高 38；
  `sct-var-chip` 0 个；正文右键 menu = 设置基准条件 › / 取消基准 / 修改名字 / 删除，子菜单 8 行，左侧 nav 右键同一套；
  点第 3 条 → API base `{exp_id:348,cond:2}`、基准标到第 3 行；取消 → `{none:true}`、反应式没了、Variation 列消失、取消项 disabled；
  选第 2 条还原 `{exp_id:348,cond:1}`。临时表 33：左侧菜单改名 → 标题 / 左栏 / 详情都变；左侧选基准 → `{exp_id:370,cond:1}`、
  第 5 行带基准；取消、删除（确认框）→ 404、hash 回 `#/s/32`、临时表已删。原 32 恢复 base `{exp_id:348,cond:1}`，8 行。
- `check` 101 绿 / `check:types` 0 错 / build 过（只改前端；未重启服务）。

## 2026-12-19 TLC 点表 → **TLC 点板**：图上拖框圈点，一圈 = 结构 + 产率 + 归属

- 用户：「这边不好，类似画板…可以圈定点的区域，然后圈定出来之后对应一个结构和产率」；
  追问回答：「可以圈一行和圈单条」「从化合物库选，也可手填名字」。
- 新组件 `src/components/TlcBoard.vue`（**替换掉上一轮那张 TlcSpots 字符表**，`TlcSpots.vue` 已删；
  EditorView 里 `<TlcBoard :shots :columns="tlcEntryCols" :locked @change>`）。
  每张 TLC 图可以展开当画板：**在图上用鼠标拖一个框** → 新增一条 mark；宽 / 高 < 1.5% / 1.2% 的误点不算。
- `attachments.spots_json` 的 shape 换成：`{x,y,w,h,name,compound_id,yield,entry,main}`（x/y/w/h 是 0–1 归一化坐标）。
  `server/lib/normalize.js` 的 `normalizeTlcSpots` 跟着改（坐标夹 0–1 四位小数；无效框丢掉；yield 0–100 一位小数；
  entry = null 或下标；main 0/1；name ≤80；compound_id 可空），`fill/refreshAttachments/saveNow` 的
  `decorateAttachments` 把旧 shape（没有 x 的 `{name,main,ys}`）过滤掉。
- 选中一圈 → 图下面一块编辑条：结构（**名字输入 + 从化合物库 select**；库里按名字 / 编号匹配就带 compound_id，
  显示 34px 结构缩略图，查不到就只留手填名字）；产率（数字，%）；**归属** select：
  `整行（全部 Entry）` / `Entry 1..n`（用 cond.label 或默认 Entry 名；`tlcEntryCols` 现在无条件组时返回 `[]`）；
  「主化合物」checkbox；「删掉这一圈」。图上 mark 的画法：1.5px 强调色框 + 选中红框 + 左上角小签（`★ 名字 · 55%`）。
- 同步（`EditorView.syncTlcMainYield`）：主化合物那圈——
  归到某 Entry → `conds[i].yield_pct = yield`；**整行 → 所有 conds 同值**；无条件组的记录 → `fields.yield_pct`；（再 notify 自动保存）。
  `normalizeTlcSpots` 测试改成新 shape。`check` 101 绿 / `check:types` 0 / build / 服务重启。
- 实测（临时副本 397 + 上传 TLC 图；398 = API 直接写的已存圈点）：拖框 → mark 位置 `20% / 29.75% / 35% / 20.02%`；
  name「产物点」+ yield 55 + 归属 Sj-2-64a + 主 → API conds `[55,null,null]`；改「整行」→ `[55,55,55]`；
  从化合物库选 1 号 → name 丙炔基氨基环丁酮 / compound_id 80 / 结构图 `/api/compound-files/292`；
  398 reload 后 mark 位置、tag「★ 产物点 · 42%」、name / yield / entry=1 / main / 结构图都对。无 console 报错。
  临时记录已删（18 实验 / 0 回收站；用户 14:50 建的 screening 32 没动）。
- ⚠ 记住：改这个板块时页面上的 `page` 可能在**第 1 页**（`.sheet-p2.is-hidden`），在隐藏页里
  `getBoundingClientRect()` 是 0×0 —— 要测画板得用 `/#/e/:id?p=2`（或先切到第 2 页）。

## 2026-12-19 条件筛选页改两栏：左栏 = 我的筛选表列表，右边 = 直接看筛选表

- 用户（截图是旧 /screenings）：「这个要不就放在侧边栏吧，然后内容区就直接放筛选表」。
  追问后：「左侧栏就直接是筛选表吧，然后内容区就是筛选表的内容部分」。
- 新组件 `src/components/ScreeningNav.vue`（`.listpane`）：标题「条件筛选」+「＋ 新建筛选表」+
  我的筛选表列表（title / N 条 · M 列；当前那张 `aria-current` 虚线圈）；点一项 → `/s/:id`；
  新建走 ExpPick → createScreening → 跳 `/s/<新 id>`。
  ⚠ `api.screenings(project)` **直接返回数组**（不是 `{items}`）；写成 `d.items` 导致左栏空、也不跳（踩过）。
- `ScreeningsView` 重写：`.panes.sct-panes` = `<ScreeningNav>` + 空壳内容；onMounted 有筛选表就
  `router.replace('/s/<最新>')`，没有就一句提示（store.project 变了也照做）。
  **原来这页的「我的筛选表整张摊开 + 下面条件组卡片列表（存成筛选表 / 收成平行组）」整块撤掉**（按用户：左栏只放筛选表）。
- `ScreeningView` 外面套 `.panes.sct-panes`（左边 `<ScreeningNav :active-id="id">`）；改名后 800ms 让 nav reload；
  删除后回 `/screenings`（自动跳到剩下一张 / 空页）。
- CSS 09-screening：`.sct-nav*` 列表项（白卡 + 投影、当前态虚线圈）、`.sct-panes > .single { min-width: 0 }`。
- 验证（临时 screening 30 / 31，挂了 370 / 348，验完删；screenings 回到 0 张，与用户截图一致）：
  `/screenings` → 自动 replace 到 `#/s/31`（最新），左栏 2 项、当前项 aria-current=true、右面 Table 1 内容；
  点第 2 项 → `#/s/30` 标题 / 当前项切换；点「新建筛选表」弹 picker；删光后 /screenings 显示空提示。无 console 报错。
  `check` 101 绿 / `check:types` 0 错 / build 过。

## 2026-12-19 TLC 点表（一张 TLC 图一张表）+ 筛选表 Yield 列直接填

- 用户：「产率可以在这边添加…或者可以弄一个 tlc 对应一个表格，然后内部是对应化合物点的产率」。
  追问确认：行 = 化合物点（自己设，不自动识别）；列 = 这条板上的泳道 / 对应 Entry；格子填产率；
  「主化合物」那一行按列同步到筛选表 Yield；主要给试反应 / 条件筛选用，原来的结果块产率留给原料。
- 数据：`attachments.spots_json` 新列（db `ensureColumn`），`[{name, main, ys:[50,30,…]}]`；
  `server/lib/normalize.js` 的 `normalizeTlcSpots`（name ≤80、ys 夹 0–100 留一位小数、空 = null）；
  `PUT /api/attachments/:id` 收 `spots`。
- UI：新组件 `src/components/TlcSpots.vue`（记录页 TLC 区下面，`noprint`）。每张 TLC 图一行摘要
  （图注 / 文件名 + N 个点）→ 点开是点表：化合物点名输入；列 = 条件组每个 Entry 的名字
  （`cond.label || entryName 默认格式`；没条件组的记录就一列「产率 / %」）；每格产率；「主」radio；＋加点 / × 删点。
  改一下 debounce 500ms → `api.updateAttachment(id, { spots })`。
- 同步（`EditorView.syncTlcMainYield`）：主化合物那行 `ys[i]` → `conds[i].yield_pct`；
  没条件组的记录 → `fields.yield_pct`；然后 notify()（autosave）；筛选表 `autoValue('yield')` 本来就读这个字段。
- 筛选表 Yield 列：`editable` 时从只读 span 改成 input（`sct-yield-in`，衬线 14px 右对齐），
  `@change` → `ScreeningView.setYield(r, val)`：cond 行 → 读整条 experiment、改 `conds[cond].yield_pct`、PUT `{conds}`；
  记录行 → PUT `{yield_pct}`；然后 `load()` 刷表。`ScreeningTable` 加 emit `yield`。
- ⚠ 坑：`saveNow()` 的响应 `exp.value = { ...exp.value, ...e }` 里的 attachments 是原始行（带 spots_json、
  **没有 spots 数组**）→ 自动保存一次后 TLC 点表就变回「0 个点」（reload 实测）。修：saveNow 之后
  `exp.value.attachments = decorateAttachments(e.attachments)`；`fill` / `refreshAttachments` 也过同一个
  `decorateAttachments`（JSON.parse spots_json → spots 数组）。
- 验证（临时副本 395 / 396 + 临时筛选 29，验完已删，18 实验 / 0 回收站）：395（3 cond）列 = `Sj-2-64a/b/c`；
  加点 / 名「产物点」/ 50,30,20 / 设主 → API conds yield_pct `[50,30,20]`、spots_json 存住；reload 后又显示
  `产物点 / 50,30,20 / 主=✓`；筛选表里 Yield 显示 50 / 30 / 20，把第一格改 66 → API cond yield 66。
  396（无 conds）列 = 「产率 / %」，填 42 设主 → 记录 `yield_pct=42`。370 没动（yield 仍 null，spots_json ''）。
- `check` 101 绿（新增 normalizeTlcSpots 1 条）/ `check:types` 0 错 / build 过 / 服务重启过（db 加了列）。

## 2026-12-19 换页回来保留视图状态：主滚动容器的 scrollTop

- 用户（截图是 /list 表格视图）：「在切换页面的时候视图状态需要保留」。
- 查：表格视图 / 排序 / 搜索词 / 分类状态筛选 / 列宽本来就留着（store / uiprefs；实测点进记录再后退，`table0=true`、
  排序列还是 `日期 ↓`、搜索框值还在）。**只有主滚动容器（`.editor` / `.single`）的 scrollTop 回了 0**——
  滚动在内层容器上、window 不滚，vue-router 的 scrollBehavior 管不到。
- 改法：新增 `src/lib/scrollkeep.js`，`router.js` 末尾 `installScrollKeep(router)`：
  `beforeEach` 用（还是旧页面的 DOM）读 `.editor` / `.single` 的 scrollTop 记到 `from.fullPath`；
  `afterEach` 后 setTimeout(0) 试放回，每 60ms 一次、最多 2.5s（等异步内容把页撑起来），
  放上了或用户一滚轮 / 一碰屏就停（不与用户抢滚动）。
- 实测（WKWebView）：/list 表格滚到 388 → 点记录（/e/375）→ 浏览器后退 → `scrollAfterBack=388`（之前 0），
  表格视图 / 排序 仍在；/e/370 滚 300 → 去 /list → 后退 → `scrollBack=300`。无 console 报错。
- `check` 100 绿 / `check:types` 0 错 / build 过（前端改动，服务不用重启）。

## 待办（2026-12-15 交接，下一轮从这里起）

- ~~变量签要「拼多一点」~~（2026-12-14 已做：`换添加剂 3 个`，三处文案统一，见下条）。
- **核对加冷却（只给自动核对）**：`reagent_lib.checked_at` 3 天内且状态没变就不再请求；
  **用户手动点「核对 / 查 MW」不算冷却，永远真去查**（`force` 那条路保持现状）。
- **「移除 XXX」= 0 当量**（用户定的语义）：变量格里填「移除 xxx」时，把投料表里那一行按 0 当量处理
  （用量显示 0 / 划掉），不是只在文字上写一句。
- ~~变量候选下拉删掉~~（2026-12-14 已删，见下条交接）。

## 2026-12-19 筛选表：变化列做醒目小签 + 可设基准条件 / 不设 + 详情页整块卡片

- 用户（截图是 /s/28「Table 1. 条件优化」）：「这边的条件变化明显一点」「筛选板内容区弄成卡片形式」「支持自己设置基准条件或者不设置」。
- **变化列**（`ScreeningTable` + `sctfields`）：
  - 以前只有整记录行跟第一行比；条件组行（cond）只写自己的槽值（`Pivalic acid 2.0` / `Pd(OPiv)2 0.1 · P(Cy)3 0.4`，还不折 %）→ 跟别的行口径不一致。
    现在**所有行都跟基准比**：新增 `condModel(exp, cond)`（变量槽按 cond.vars/varEq 换进去、字段变量按 label 换）→
    `variations(condModel(base), condModel(cur))`。例：选 SJ-2-62a 当基准后，64b 那一行变成 `HFIP · P(Cy)3 40 mol%`，64c 变成 `HFIP · Pd(OPiv)2 20 mol% · P(Cy)3 40 mol%`。
  - `variations` 的当量比较改用 `eqNum`：`10%` 和 `0.1` 是同一个当量，不再当改动（修掉 64b/64c 多冒的假 `Pd(OPiv)2 10 mol%`；`eqSame` 只按数值）。
  - 渲染：每个变化拆成 `.sct-var-chip` 强调色小签（font-weight 600），基准行 / 没变化显示 `—`；Entry 列挂「基准」小标；
    `rows` 的 `:key` 补上 cond（同一条记录几个条件时不再撞 key）。
- **基准条件**：`screenings.base_json` 新列（`ensureColumn`）：NULL = 老口径（第一行）/ `{exp_id,cond}` = 自己选的 / `{none:true}` = 不设。
  - 详情页多一个「基准条件」下拉（`不设基准` + 每条 entry）。**不设** → 不画标准条件反应式、隐藏 variation 列（5 列 → 4 列 + ×）；
    选某行 → 上面的「标准条件」反应式按那一行的 `condModel` 重画（选 SJ-2-64a 后箭头变成 Pd2(dba)3 5 mol% / P(Cy)3 20 mol% / CsOPiv 10% / HFIP 2.0 eq）；
    表格里那一行有「基准」标。默认没设过（base null）还按第一行，和以前一样。
  - 服务端：`/api/screenings/:id` 的 reagents SELECT 补 `variable`（原来没查这个字段 → condModel 换不动槽、全判 same）；
    `parseScreening` 出 `base`；PUT 收 `base`（null / {none:true} / {exp_id,cond}）；列表接口的 `screening()` 也带着 base。
  - ScreeningsView 列表的作用式也按 base 行（condModel）画。
- **卡片**：详情页整块内容（标题 + 描述 + 基准下拉 + 表）套 `.page-card.sct-detail-card`。⚠ **别叫 `.scr-card`**——
  `01-base.css` 里已有同名卡片（横向 flex）样式，撞过一次：标题 / 选择器 / 表格横着铺开、表格被挤出屏幕。
- 验证（WKWebView，/s/28，验完把 base 复原成 null）：默认 base=第一行、8 行 13 → 12 个 chip（修 eqSame 后）、基准标在 Entry 1；
  下拉选第 4 条（SJ-2-64 cond0）→ API `base={exp_id:370,cond:0}`、base 标移到 Entry 4、`stdText` 变 `Pd2(dba)3 (5 mol%), P(Cy)3 (20 mol%)…HFIP (2.0 eq)`；
  选「不设基准」→ API `{none:true}`、chips 0、列数 6→5、`hasStd=false`；再 PUT `{base:null}` 复原。
  无 console 报错；`check` 100 绿（新增 condModel / screeningBaseRow / autoValue 相对基准 / eqNum 同值 4 条）/ `check:types` 0 错 / build 过 / 服务重启。

## 2026-12-15 Entry 默认名字可以设格式（{code} / {n} / {letter}）

- 用户：「可以设置默认格式吗」。以前变量行没起名时写死 `Entry N`；现在全局一个格式（uipref `entryFmt`，默认
  `Entry {n}`），占位符：`{code}` 实验编号、`{n}` 序号（从 1 起）、`{letter}` a、b、c…（26 以后 aa、ab…）。
  比如 `{code}{letter}` → `SJ-2-64a` / `SJ-2-64b`。
- 设置位置：`设置 › 05 记录页 → 变量行的 Entry 默认名字 → 默认名格式`（输入框 `@change` 保存，清空 = 回默认）。
  纯函数在 `src/lib/entryname.js`（`entryName` / `entryLetter`）；`sheetprefs.js` 的 `entryNameFmt` 走
  uiprefs（`UI_PREF_KEY_RE` 加了 `entryFmt`）。
- 读取方：`EditorView.entryDefault(row)`（输入框默认值 / title / 「打回默认 = 存空」判断）、
  `ScreeningTable.condName`、导出 Markdown（`experimentToMarkdown` 新参数 `entryFmt`，两条导出路由从
  `readUiPrefs()` 读；`server/export.js` 有一份同套的 CJS 版本——服务端引不到 ESM）。
  自己起过名字的行（`conds[].label`）不受影响。
- 实测（临时副本 393，验完已删，18 实验 / 0 回收站 / 筛选表 1 张）：设置页改成 `{code}{letter}` →
  本地 + 服务器 uiPrefs 都是 `{code}{letter}`；清掉临时行 label 后 Entry 显示 `SJ-2-65a/b/c`
  （默认值聚焦仍全选）；导出条件组同样 `SJ-2-65a/b/c`；临时筛选表 `.sct-cond` 是 `· SJ-2-65b`。
  测完把格式恢复默认 `Entry {n}`。
- `check` 96 绿（新增 entryname 2 条 + 导出 1 条）/ `check:types` 0 错 / build 过 / 服务重启过。

## 2026-12-15 Entry 名字：修编辑体验（草稿 / 输入法）+ 导出 / 筛选表也能读到

- 用户：「再优化一下，还有点问题，然后就是确保这些能被读取」。
- **编辑**（`EditorView`）：原来 `:value` + `@input` 直接绑 `c.label`——
  ① 清空名字时当场跳回默认「Entry N」，想删掉重打会吃字；② 中文输入法组字时每次 input 都写模型，`:value`
  会把候选词冲掉；③ 自定义名字聚焦也全选，改一个字就得重打。现在：编辑期走草稿 `entryEdit`（聚焦开始、
  失焦 / 回车 `onEntryCommit` 落回 `c.label`，中间清空不跳默认；输入时照旧实时存，关页不丢），
  `compositionstart/end` 期间不写模型；只有显示默认值时才 `select()`。
- **读取**：
  - 导出 Markdown（`server/export.js`）：`eqText()` 修当量列——`5%` / `10%` 这类带 `%` 的值以前被
    `num()` 读成空（370 导出投料表催化剂 / 配体 / 碱当量全是空白），现在原样出来，`0.1` 按页面口径折 `10%`；
    新增 **`## 条件组`**：每行 Entry 名字（`label` 或 `Entry N`）+ 各变量槽的值 / 当量 + 产率 / 选择性 / 质量 / 备注
    （不写出来，变量行的当量在投料表里是空的，导出就读不到）。
  - 筛选表（`ScreeningTable`）：编号后 `· N` 有名字时读条件名（`· 基准`），没名字回落 `· N`。
    API 里 `cond_value` 早就带着 label，只是前端没用。
- 实测（临时副本 392 + 临时筛选 26，验完已删，18 实验 / 0 回收站 / 筛选表 1 张）：
  默认值聚焦选中 7 字、自定义名字聚焦光标 (8,8) 不全选；清空时框里空着、失焦回 `Entry 1`；
  模拟组字 `jizhun` 中间态不进模型、compositionend 落 `基准`，API labels `["","基准",""]`；
  370 导出条件组三行（`Sj-2-64a` / `Entry 2` / `Entry 3`）+ 投料表 `5% / 20% / 10%`；
  临时筛选表里 `.sct-cond` 显示 `· 基准`。
- `check` 93 绿（新增导出 2 条）/ `check:types` 0 错 / build 过 / 服务重启过（export 是服务端）。

## 2026-12-15 变量行的「Entry N」可以自己起名字（存在 conds[].label）

- 用户：「就这个 entry 可以自己设定名字吗」。原来变量行第一格写死 `Entry {{ i + 1 }}`，
  `conds[].label` 只有「没开变量（自由写法）」那一支才显示。
- 改法（`EditorView`）：**开了变量时**第一格改成 input，值 = `c.label || 'Entry N'`，
  空着 / 打回默认写法「Entry N」按空存，自定义写进 `c.label`（服务端 `normalizeConds` 本来就保留 label ≤200）；
  聚焦全选；打印 / 导出读 input 的 value，所以默认的「Entry N」也印得出来（不是靠 placeholder 灰字）。
  未开变量的自由写法行不受影响。
- CSS（10-tail）：`.var-idx-in` 9.5px mono、无内边距；默认显浅灰（ink-4），自定义深一点（ink-2）。
- 实测（临时副本 391，生产 4780）：3 行初始 `Entry 1/2/3`；第 1 行改成 `A`（class `is-custom`）、
  第 2 行打回 `Entry 2`、第 3 行改成 `基准`；自动保存后 API `conds[].label = ["A","","基准"]`，
  刷新页面仍是 `A / Entry 2 / 基准`，控制台零报错。临时记录已删（18 实验 / 0 回收站）。
- `check` 91 绿 / `check:types` 0 错 / build 过。

## 2026-12-14 抬头「温度 / 湿度」输入自动带单位（20.4 → 20.4 ℃、24 → 24%）

- 用户截图圈了抬头表格里的温度 `20.4`：「这边自动带单位」。
- 改法（`EditorView.ambientStored(key, raw)`）：纯数字补单位——温度 `${n} ℃`、湿度 `${n}%`；
  已经是带单位 / 非数字（`rt`、`干燥`）的原样。用在三处：`@blur` / `@change` 归一、`fill()` 读记录时归一
  （老记录 `20.4` 一打开就显示成 `20.4 ℃`）、`payload()` 落库前归一（下次保存就写成带单位）。
  没往输入框里塞固定后缀小字——抬头格很宽，单位直接跟在数字后面（跟用量 / 条件文本一个读法）。
- 实测（临时副本 390，生产 4780，验完已删，18 实验 / 0 回收站）：初始显示 `20.4 ℃` / `24%`；
  输 `25` → 失焦 `25 ℃`，输 `50` → 失焦 `50%`，API 存 `"25 ℃"` / `"50%"`；
  `rt` 原样、清空为空；控制台零报错。374 的库值未动（仍是 `20.4` / `24%`，打开即显示带单位）。
- `check` 91 绿 / `check:types` 0 错 / build 过。
- 同一轮用户问的「操作 / 现象自由写」「按单条记录开关板块」：用户说「算了，还是保持目前这样吧」——没做。

## 2026-12-14 催化剂 / 配体当量：纯数字直接按 mol%（20 → 20%）

- 用户：「所以 20 和 30 不能直接变成百分比了吗」。上一条只把 `<1` 的折百分比，`20` / `30` / `40`
  还是按 20 / 30 / 40 当量算（催化剂 20 eq、mmol 4.0 明显不对）。
- 规则：`normalizeEqInput(v, role)`（`reagent.js`）——**只对 `催化剂` / `配体`**（含别名 `lig` / `ligand`）
  且是 >1 的纯数字 → `20%`（`round(x,3)`）；已带 `%`、≤1（`0.2` 就是 20%）、别的组分（碱 / 添加剂 / 试剂…）
  一律不动：实测碱 `2` 还是 `2.0`、HFIP `3` 还是 `3.0`（这些组分常有 1.2 / 2 / 3.5 当量）。
- 用在：变量格失焦 `onVarEqBlur`；`fill()` 读记录时归一（老数据里的纯数字也按百分比显示）；
  `payload()` 落库前归一（打开就会把老纯数字存成 `%`）；`onVarPicked` 试剂库默认当量也过一遍；
  投料表 `ReagentTable.onEq()` 同一规则（跟变量格保持一致）。
- 全库扫过 18 条：催化剂 / 配体里纯数字 >1 的只有 370 的变量格 `20` / `30` / `40`；其它组分的 1.2 / 1.6 / 2 / 3.5 不受影响。
- 实测（临时副本 388 / 389，生产 4780，验完已删，18 实验 / 0 回收站）：变量格加载显示
  `5% / 20%`、`20% / 30%`、`10% / 35%`，mmol 分别 0.01/0.04、0.04/0.06、0.02/0.07；输入 `25` 失焦变 `25%`
  （mmol 0.05）、`45` → `45%`（0.09），API 已存 `%`。投料表催化剂 `10%` → 打 `20` → `20%`（mmol 0.04），
  配体 `20%` → 打 `30` → `30%`（0.06）。控制台零报错，370 只读核对未改。
- `check` 91 绿（新增 normalizeEqInput 用例）/ `check:types` 0 错 / build 过。

## 2026-12-14 变量格当量改不动 + 报 `undefined.length`：`applyNumeric` 传错参数（事件 vs target）

- 用户报：「当量改完还是不变，点击的时候就有这个报错 `Cannot read properties of undefined (reading 'length')`」。
  两个症状是同一处：`EditorView.onVarEqInput()` 写成 `applyNumeric(ev, '%')`。
  `applyNumeric(el)` 期望的是**输入框元素**，它先读 `el.value`，事件对象上没有这个属性 →
  下一行 `el.selectionStart ?? before.length` 在 `before.length` 上崩（报错其实是打字触发 `input` 时出的）。
  崩在 `setVarEq()` 之前，所以 `varEq` 从来没被改写；失焦 `notify()` 触发重渲染，输入框又按旧值画回 `5%`。
- 改法：`applyNumeric(ev.target, '%')`（跟 `ReagentTable.onEqInput` 一致）；其余 14 个调用点本来都是 `ev.target` / `el`。
- 实测（临时副本 387，生产 4780）：输入 `15` → 失焦变 `15.0`；API `conds[0].varEq.Cat = "15"`；
  输入 `5` → `5.0`；控制台零报错。dev 5173 同样验过；临时记录已删（18 实验 / 0 回收站）。
- `check` 90 绿 / `check:types` 0 错 / build 过。

## 2026-12-14 变量格当量格：跟投料表同一套格式化 / 输入清洗

- 用户截图圈了 Entry 2 的当量 `10`：同一列里上面是 `5%` / `20%`，这里却是 `10` / `20`——
  变量格的当量格**只显示原文**，没走投料表的 `eqDisplay()`。
- 改法（`EditorView`）：新增 `varEqText(row, ph)`，规则照抄投料表 `eqDisplay`：
  带 `%` 的原样；`0<x<1` 写百分数（`0.1` → `10%`）；其余一位小数（`10` → `10.0`）；
  有 `varEqEditing` 标记（聚焦那格）时留原文，避免边打边变光标乱跳。
  输入走 `onVarEqInput()` → `applyNumeric(ev, '%')`（只留数字和 %，跟 `onEqInput` 一样），失焦再 `notify()`。
- 实测（SJ-2-64 副本，3 条 Entry）：显示从 `5% / 20%`、`10 / 20`、`20 / 40` → `5% / 20%`、
  **`10.0 / 20.0`**、**`20.0 / 40.0`**。
- **注意语义没变**：`10` 就是 10 当量（mmol 2、用量 0.6173 g），投料表也是这个口径；
  10 mol% 要写 `10%`（或 `0.1`，会显示成 `10%`）。要「不带 % 的 10 自动当 10%」得另说——
  那样跟投料表不一致，没做。
- `check` 90 绿 / `check:types` 0 错 / build 过；临时记录验完删干净（18 实验 / 0 回收站）。

## 2026-12-14 变量格：槽标签 [Cat] 挪到名字后面，名字框与投料表左缘对齐

- 用户：「不能 [] 和试剂名分开吗，试剂名对齐上面」。上一版把 `[Cat]` 放在名字**前面**，名字输入框
  被顶到右边（758），跟投料表的试剂名输入框（724）差 34px。
- 改成：`CondCand` 在前、`[Cat]` / `[L]` 小签挪到名字**后面**（`.var-val` 里顺序调换），
  多槽时 `.cond-cand` 最大宽 150 → 104px，给小签留位置。
- 顺手修：`.sheet .rtable tr.rt-var .var-vals { align-items: center }` 这条特异性更高，
  把 `.var-vals.is-multi { align-items: flex-start }` 盖掉了——第二行名字被居中偏了 6px。
  补一条 `.sheet .rtable tr.rt-var .var-vals.is-multi { align-items: flex-start }`。
- 实测：投料表试剂名输入框左缘 **724**，变量两槽的名字输入框也都是 **724**；
  `[Cat]` / `[L]` 小签在 847（名字后面）。
- 临时记录验完删干净（18 实验 / 0 回收站）。`check` 90 绿 / `check:types` 0 错 / build 过。

## 2026-12-14 回退「Entry 并进名字格」：改成压窄组分列（变量名字仍对齐试剂列）

- 上一条把 Entry 并进了名字格（colspan 2），结果变量名字框**跑到「试剂」列外面**（跨到组分列），
  用户圈了「试剂」列：变量名字得跟投料表的试剂列**对齐**。
- 现在：**撤销并格**（`td.var-idx-cell` 回来，名字格 colspan 1 / 6），改**压窄 `c-role` 列**：
  06-v2.css 里最后生效的那条 `.c-role { width: 66px }` → **56px**（实测 48px 时组分输入框
  clientWidth == scrollWidth 刚好贴边，56 留余量，不截「Base」）。
- 量到：组分/Entry 列 91 → **78px**，试剂列左缘 733 → **721**，投料表名字格和变量名字格
  **都是 721**（对齐）；变量行 Entry 字 9px 贴左，名字从 758 起。列数还是 9。
- 之前那条「当量右对齐」保留（`justify-content: flex-end`，右缘 1046）。
- `check` 90 绿 / `check:types` 0 错 / build 过；临时记录验完删干净（18 实验 / 0 回收站）。

## 2026-12-14 变量行：Entry 并进名字格（往左挤）+ 当量/数值右对齐投料表

- 用户：「那个 [Pd] 框什么的可以向左一点，积压一点 entry，然后其他对齐上面投料表」。
- 查下来两处：
  ① 变量行的 Entry 单独占一整格（投料表「组分」列宽 91px），名字框压在「试剂」列上（左缘 733）。现在
  **把 Entry 1 并进名字格**：`td.var-name-cell` colspan 1→2（字段变量 6→7）、删掉 `td.var-idx-cell`，
  名字格左缘 733 → **642**；Entry 小字（`.var-idx-inline`，9px / 间距 0）贴着名字框，名字从 696 → **687** 起。
  列数还是 9 格（grip + 2 + MW/当量/mmol/用量 + 说明 + ×）。
  ② **当量输入框没右对齐**：`.var-eq-pair` 是 flex 容器，`justify-content` 默认 `flex-start`，
  52px 的输入框挤在格子左边。加 `justify-content: flex-end` 后输入框右缘 **1046**，
  跟投料表当量输入框（970→**1046**）对齐；MW 文字右缘 **964** 跟投料表（**964**）本来就对得上。
- 验证：临时记录（SJ-2-65 副本）量到的就是上面这些数；`.rt-var` 高 57px、2 行都对。
  验完删干净（18 实验 / 0 回收站）。`check` 90 绿 / `check:types` 0 错 / build 过。

## 2026-12-14 变量行对齐投料表：说明格补 note + 「核对」挪进说明格

- 用户：「字段尽量和投料表那边对齐，还有核对那些按钮什么的，也要和投料表那边的行为一致」。
- 量过一次列宽：变量行的 9 格跟投料表**逐列对齐**（组分→Entry、试剂→名字、MW、当量、mmol、用量、说明、×），
  所以问题不在列宽，在**说明格缺东西**：
  ① 投料表 `td.note-td` 是「note 输入框 + 右侧一颗核对」；变量行原来没有 note 输入框，核对还在名字格里；
  ② 现在补：`row.c.note` 输入框（`input.note-cell`，跟投料表同一个 class），核对按钮挪进说明格——
  多槽时每槽一颗、按槽竖排（`.var-chk-line`），单槽时跟投料表一样绝对定位在说明格右侧；
  ③ 核对浮层（`ReagentCheck.vue`）本来就是同一张 `.check-menu`（密度 / 固液 / 按 PubChem 重查 / 去试剂库），
  挪过来后它的定位锚点也变成说明格（`.var-note-cell { position: relative }`）。
- 原来说明格里那颗「查 MW」（`var-look`，只在单槽 + 缺 MW 时出现）去掉了——投料表的说明格没有这颗按钮；
  缺 MW 时后台仍有自动查（`varRows` 的 watcher → `lookupVarName`），核对浮层里也有「按 PubChem 重查」。
- 实测（临时记录 2 槽）：`.rt-var .note-check` 4 颗（2 行 × 2 槽），点第一颗弹出
  `Pd2(dba)3 MW 915.70 密度 按固体记（不折体积） 形态 固体/液体 按 PubChem 重查 去试剂库`；
  `input.note-cell` 在。验完删干净（18 实验 / 0 回收站）。
- `check` 90 绿 / `check:types` 0 错 / build 过。

## 2026-12-14 变量格多槽：松一松（「感觉有点挤」）

- 用户贴了 [Cat] + [L] 两槽的截图：「这边稍微优化一下，感觉有点挤」。
- 改动（纯排版，逻辑没动）：
  ① 当量列**去掉 `[Cat]` / `[L]` 标签**——名字那一行已经有同样的标签了，并把 `cond-eq` 从 46px 放到 52px；
  ② 行高：`.var-numline` / `.var-eq-pair` 1.55 → **1.85**，`.var-vals.is-multi` gap 1 → **3px**，
  `.var-eq-pair + .var-eq-pair` 加 3px 上边距，变量行 `td` 内边距 2 → **4px**；
  ③ 两槽时一行 Entry 高约 **57px**（原来更紧），MW / mmol / 用量 / 当量 四列各自两行、跟名字对齐。
- 量到：`.rt-var` 2 条、第一条高 57px；cells 对齐正确（915.7 / 280.43、0.01 / 0.04、0.0092 g / 0.0112 g）。
  临时记录验完删干净（18 实验 / 0 回收站）。`check` 90 绿 / build 过。

## 2026-12-14 变量格对齐投料表（续）：逐槽双击出卡、每槽一行数值、单击不弹候选

- 用户：「就是相当于原来的行挪到了下面…逻辑不要变，然后单击什么的就不要那个窗，就是要双击的那个窗」
  「上下双击的时候出来的是一个框」。
- 三条改动：
  ① **单击（聚焦）不弹候选**：`CondCand.onFocus` 什么都不做，只有真的在打字才出 `.cmp-pick`
  （跟投料表 `onNameInput` 那条路一致）。
  ② **双击绑到每个槽的框上**：`.var-val @dblclick.stop="openVarCard(row, v.ph)"`，双击 `[Cat] Pd2(dba)3`
  出 Pd2(dba)3 的卡、双击 `[L] P(Cy)3` 出 P(Cy)3 的卡（以前是 td 上一颗 dblclick，多槽时永远出第一个）。
  td 上那颗去掉了；自由写法那个 input 自己挂 `openVarCard(row)`。
  ③ **每槽一行数值**：`varSlotInfo(c, slot)` 按槽算 MW / 当量 / mmol / 用量（跟投料表同一套
  `derive` / `amountText`，**role 用这一槽自己的组分**——配体 / 催化剂不按密度折体积，跟 `VOLUME_ROLES` 一致），
  `varRows.slotInfos` 给模板，多槽时 MW / mmol / 用量 三格各按槽竖着排一行（`.var-numline`），
  以前多槽时这三格是「—」。
- 实测（临时记录，两槽 [Cat] + [L]）：`Pd2(dba)3 915.7 / 0.01 mmol / 0.0092 g`、
  `P(Cy)3 280.43 / 0.04 mmol / 0.0112 g`；单击变量格 `.cmp-pick` 数 0；双击第一槽出
  `C51H42O3Pd2 · MW 915.73`、第二槽出 `C18H33P · MW 280.43`。验完删干净（18 实验 / 0 回收站）。
- `check` 90 绿 / `check:types` 0 错 / build 过。

## 2026-12-14 变量格输入行为对齐投料表名字格（候选下拉改回来）

- 用户：「这边的行为需要和投料表那边单元格的一致，之前弄错一个会话去改动了」。
  指的是我之前那轮把 `CondCand` 削成了光板输入框（「候选菜单删掉」）——**那是误删**，投料表名字格
  是有候选下拉的，变量格也该有。
- 现在 `CondCand.vue` 自己弹 `.cmp-pick`：
  - 候选 = 化合物库（按名字 / 编号）+ 「用过的试剂」（同一份 `compoundDict()` / `reagentDict()`，跟投料表一个来源）；
    同组分（这一槽是配体 → 配体）排前面，最多 8 条；结构缩略图 + 编号 / 用过 + 名字 + 分子量；
  - 打字出、失焦 / 点外面收；↑↓ 选、Enter 选、Esc 关；Enter 会 `stopPropagation`，别让外层「回车退出」先跑；
  - 双击出结构卡（`.cmp-pop`）还是原来那套。
- **顺带修一个类名撞车**：`10-tail.css` 里对照页留下的全局 `.cmp-pick` 胶囊样式跟投料表候选下拉的
  `.cmp-pick` 同名，会把下拉压成 `inline-flex`、把**名字那一列挤没**（实测下拉只剩「用过 / MW …」）。
  对照页早撤了，那条死样式删掉（`.cmp-picks` / `.cmp-pick-title` / `.cmp-pick-x` 在模板里全无引用）。
- 另外注意到**另一个会话**在同一时间给变量格加了 `ReagentPick.vue` / `ReagentCheck.vue`
  （「从试剂库选一个 / 核对」两个按钮 + `onVarKeydown` 键盘行为），`HISTORY` 里没记——我**没动**它们，
  这次只补了「候选下拉 + 对齐」。
- 验证：临时记录（复制 SJ-2-64）里在变量格打 `Pd` → 下拉 2 条（`Pd2(dba)3 MW 915.70 · 催化剂`、
  `Pd(OPiv)2 MW 308.67 · 催化剂`），名字可见；点外面 / 失焦收；验完删干净（18 实验 / 0 回收站）。
- `check` 90 绿 / `check:types` 0 错 / build 过。

## 2026-12-14 变量可以同时开好几个（不再「一次只筛一样」）

- 用户：「如果我要同时改两个条件怎么办」。以前是硬规则——`onReagentVarToggled` / `toggleFieldVar` 会把
  别的变量收掉，`condVars` 也只取第一个槽。现在放开了：**几个变量同时开着，互不打扰**。
- 改法：

  - `condVars` 按「先投料行（表里顺序）→ 再字段变量」全部返回；`onReagentVarToggled` / `toggleFieldVar`
  不再收别的变量。新开的槽会把该行的「标准条件」值补进**每一行**（`seedVarSlot`）。
  - 变量头每个槽一颗 `[L] ×` 胶囊，点 × 只取消这一槽（`dropVariable(ph)`，值也从各行里摘掉）；
  只有一个槽时取消才收掉空候选行（`pruneOrphanConds` 逻辑没动）。
  - 每行名字格里每槽一个输入框、前面带 `[L]` / `[A]` 标签，多个变量时**一格一行**（`.var-vals.is-multi`）；
  当量那列每个试剂类槽一个输入框（`[L] 20%` / `[A] 2.0`）。
  - 多个变量时 **MW / mmol / 用量 显示「—」**（一行两种物质，没法只算一个数）；单个变量时跟以前一样算。
  - 双击出结构卡：多槽时取第一个有值的。
  - 新变量占位符用 `freeVarSlot()` 挑一个没被占的（同角色第二行不会也叫 `[A]`）；
  **同角色新行不再自动继承变量**（`inheritedVar()` 恒返回空，否则会撞槽）。
- 注意：连开 3 个时，变量行会变高（每槽一行），反应式上会同时写 `[Cat] [L] [A]`；
  侧栏/条件筛选的「改了什么」会同时列出几条（`换配体 2 个、换添加剂 3 个`）——这是数据的真实样子。
- 验证：临时记录上通过 UI 点了「设为变量」加出第二、第三个槽，3 行 Entry 的输入框 / 当量都对
  （`[Cat] [L] [A]` → `Pd(OPiv)2 10%` / `P(Cy)3 20%` / `Pivalic acid 2.0` 等）；验完删干净（16 实验 / 0 回收站）。
- `check` 90 绿 / `check:types` 0 错 / build 过。**前端改了，build 已同步**。

## 2026-12-14 结果块：候选表整张拿掉，回到一行产物

- 用户接着上一条：「或者说就是直接去掉这个表格」。理由是**条件已经在上面的「变量」块里一行一条写着了**，
  这张表把同一批 Entry 又复述一遍、四列全空，看着像没加载完。
- 关法：`ResultBlock` 里加 `const CAND_TABLE = false`，`candMode = computed(() => CAND_TABLE && …)`。
  **要回来只改这一行**（模板、`cands` prop、`rollup()` 都还在，没删）。候选的逐条质量 / 产率**仍存在
  `conds_json` 里**，只是暂时没有界面入口了。
- 顺手修：单行那套的「质量 / g」占位原来**写死成 `2.3975`**（不知道哪一版留下的，灰字看着像已经填了数），
  改成 `—`。
- 结果块现在是一行：`产物名称 | 性状 | 产物 MW | 质量 / g | 产率 / % | dr·ee`（+ TLC 列，有板的时候）。
- 验证：临时记录里 `.res-table.is-cand` 数到 0、`.res-table` 就 1 张、一行 8 格；验完删干净（16 实验 / 0 回收站）。

## 2026-12-14 结果块：删掉「理论产量 … g（x mmol）」那一行

- 用户：「就下面这个可以删除吗」——指的是结果块最底下那行复述。删了：数和算式本来就在表里
  （质量 → 产率 / `base_mmol × 产物 MW`），这行只是把同一个数又说一遍。
- **只保留一种情况**：称到的质量 > 理论产量（`info.over`）时冒一行红字警告——不然会算出一个 >100% 的产率还没人发现。
  「不计产率」那句也一并没了（表头那颗 `∅ / 不计` 开关本身就说明了状态）。
- 单行模式（非候选表）同一条 `res-note`，所以两边都清掉了。
- 验证：临时记录里 `.res-note` 数到 0、表格到 Entry 3 就结束；验完删干净（16 实验 / 0 回收站）。

## 2026-12-14 结果块候选表：四格占位统一成 `—`

- 用户又贴了那张表：「这边可能需要改一下」。看上轮改过头了——把 `自动` / `> 20:1` 两个冒充数据的占位删掉之后，
  一行只剩**两颗**横杠（质量、备注），中间 产率 / dr·ee 两格空着，看起来像表格缺了东西。
- 改成四格都是 `—`（`placeholder="—"`，`.rtable input.n` 右对齐）：
  `Entry 1  Pivalic acid · 2.0 eq    —  —  —  —`。
- 注意：**别再加回 `自动` / `> 20:1`**（那两行灰字看着像已经填了数，上一轮就是为这个删的）；`—` 读作「空」是安全的。
- 验证：复制 SJ-2-23 成临时记录截图（三行都是 `[—] [—] [—] [—]`），验完 `DELETE` + 清回收站，回到 16 实验 / 0 回收站。

## 2026-12-14 试剂库：变量格里的试剂也算「用过」

- 用户圈了 `Dcpf` / `Pivalic acid` 两行：「这边没有显示用量」。查下来不是折算列没算，而是**这两条只出现在变量格里**
  （`conds[].vars`），以前保存记录时只登记投料表那几行 → `reagent_uses` / `reagent_variant_uses` 里没有它们，
  所以用法小签空着、次数 0、在用 0、最近使用「—」，看着像没用过。
- 改法三条：
  ① 保存记录时把条件组里的值也走一遍 `touchReagentLib`（新函数 `touchCondVarUses()`，从 `conds_json`
     取 `vars` + `varEq`，角色用「变量槽 → 投料行里 `variable` 相同的那个角色」）——于是小签变成
     `20%×1` / `2×1`、次数 1；
  ② 「在用 / 最近使用」原来只查 `reagents` 表，改成 `IN_USE_SQL`：**投料表里有这一行 或 条件组里写着它**
     （`json_each(conds_json, '$.vars')`，JSON1 带 `json_valid` 兜底，48 行量到 2 ms）；
  ③ 老记录一次性回填 5 条（SJ-2-8 两个配体候选、SJ-2-23 三个添加剂候选），并在 `server/db.js` 里加了
     **幂等迁移 `migr:condvar_uses`**，以后从备份恢复也能自愈。
- 结果：`Dcpf` 次数 1 / 在用 1 / 最近使用 SJ-2-8 2026-11-10；`Pivalic acid` 次数 1 / 在用 1 / SJ-2-23 2026-12-10；
  试剂库顶部「当前在用」22 → **25**。
- 注意口径：`used`（次数）是**历史累计**（`reagent_uses` 只在删库条目时清），`live`（在用）是当前还有几条记录用着；
  两者不一致是正常的（比如 TsOH 次数 2 / 在用 0，那两条记录已删）。
- `check` 90 绿。服务端改了，重启过 4780。

## 2026-12-14 试剂库：进库就把信息查准，固/液判对

- 用户：「进入试剂库的话，必要信息需要查询好，然后就是固体和液体需要正确，不要出现后期需要频繁修改的情况」。
  照着查了一圈，真正的病根有五个，逐个修掉：
- **① 中文名根本查不到**（甲苯 / 苯甲醛 → 12 秒后 miss）。改两处：
  `LAB_ALIAS` 补了常见中文俗名（苯甲醛 / 甲苯 / 二氯甲烷 / 四氢呋喃 / 乙酸乙酯…）和 Buchwald 配体
  （`RuPhos` / `SPhos` / `PCy3` / `PPh3`），**按名字查时先翻成英文再敲 PubChem**（中文名它基本不认，
  英文名那条能一次把 MW / 熔点 / 密度 / 性状全带回来）；含中文的名字，备用源顺序改成
  **Wikidata 先、OPSIN 后**（OPSIN 只认系统命名，拿中文去问必然白等 7 秒）。实测甲苯 / 苯甲醛 **1.5 s 出结果**。
- **② Wikidata 会认错「包含查询词」的条目**：查「苯甲醛」第一条给的是「4-羟基苯甲醛」（C7H6O2，MW 122），
  差 16。现在要求**标签或别名跟查询词完全相等**才收，否则宁可 miss——错数会一路进投料表的用量，比查不到糟得多。
- **③ 「查不到」被写进 30 天缓存**：一次网络抖动就把 DCM 存成 miss，之后每次都要手点重查（这就是「频繁修改」的主因）。
  现在只缓存**查到的**结果；顺手清掉了 `.cache/lookup/` 里 64 条历史负缓存。
- **④ 固/液判定只有熔点一条证据**，PubChem 不给熔点的（P(Cy)3 / TsNH2）一律默认成液体。改成按证据强弱：
  **熔点 → 性状那句（`Crystalline powder` / `Clear colorless liquid`，`descPhase()`）→ 溶剂默认液体 → 否则「未知」**。
  判定未知时**不写密度**（结晶密度折体积就是 TsCl 4.29 g → 3.22 mL 那个老坑），新条目未知存 `NULL`，
  界面上是虚线框的「?」，点一下就能定；表头多了「固液待定 N 个」。
- **⑤ 核对会把已经对的值来回翻**：HFIP 手头是 1.62，PubChem 给 1.46，每核一次就翻一遍。
  现在**已经有数、新数又差 >15% 就不覆盖**（只当细化：差 15% 以内才写）；手动点「核对」（`force`）是显式意图，照写。
  另外「查不到」的条目只要库里已有 MW 就不再显示 `!`。
- 顺带：**自动核对放宽**到「没核过就核」（以前还要求这一行没填 MW，于是填了 MW 但固液没查的永远停在待核对）；
  1–2 个字符的名字不自动查（PubChem 会把 `Ho` 认成钬、写出 164.93 的假 MW）。
- **溶剂密度常识表**（`SOLVENT_DENSITY`，20 条）：DCM / 甲苯这种 PubChem「实验性质」那一节是空的，
  查不到密度投料表就只能写克；只在联网一条密度都没给、且确认是液体时才用。
- **数据侧改完的样子**（27 条）：DCM 83.95→**84.93** + ρ1.3255；甲苯补上 92.14 / ρ0.8623；苯甲醛补 106.12；
  RuPhos 456.54→**466.63**（原来被认成一条磷连二硫化物，MW 差 20）；P(Cy)3 280.4→280.43 且**改成固体**；
  TsNH2 从 `miss`→ok 且固体；Cs2CO3 / TsCl 清掉了固体上残留的结晶密度；CsOPiv、Pd(OPiv)2 标成固体
  （查不到熔点，PubChem 也没有它们）；删了 5 条垃圾条目（`Ho` 钬 164.93 / `Pd` 钯 / `ZZ-FP` / `ZZ-FP2` /
  `临时-缩写缓存测试`，都不在任何记录里）。
  **现在：27 条 = 11 固 / 16 液 / 0 未知，无缺 MW，液体无缺密度，表头「都核对过了」。**
- 验证：`check` 90 绿 / `check:types` 0 错 / build 过；接口逐个核过（`/api/lookup` + `/api/reagents/verify`），
  `/reagents` 在真 WebKit 里量到 11 个「固」签、0 个「?」。**服务端改了，重启过 4780**（不设 `ELN_OPEN`）。

## 2026-12-14 组员行「改了什么」：`[L]` / `[A]` 改成「换配体 2 个」

- 用户截图圈了组员行上两颗光秃秃的签（`[L]`、`[A]`）：「这边拼出来的有点简陋」。这正是交接待办第一条。
- 现在变量行（投料表里 `variable` 有值的那一行，签名里是 `[A]` / `[L]` 占位符）写**角色 + 候选数**：
  `换配体 2 个` / `换添加剂 3 个`；只有一个候选就只写 `换添加剂`；当量也变了才尾巴带 `3.0 eq`。
  反方向（基准在筛、这条固定成某个试剂）写 `固定添加剂 HFIP`；变量被撤掉写 `不筛添加剂`。
- **三处文案一起改**（待办要求一致）：
  ① 侧栏中栏列表 `src/lib/expDiff.js` 的 `listDiff`；
  ② 条件筛选页 / 筛选表 `server/index.js` 的 `diffItems`（`varChangeText()`）；
  ③ 文献式筛选表 `src/lib/sctfields.js` 的 `variations`（`varMapOf()` 认变量行，`nCands` 数候选）。
- **候选数从哪来**：列表 SQL 加了 `cond_count`（`CASE WHEN json_valid(e.conds_json) THEN
  json_array_length(e.conds_json) ELSE 0 END`），两条查询都要加——`listExperiments`（侧栏）和
  `listGroupTables`（条件筛选）；筛选表那边用的是完整 exp，直接数 `cur.conds.length`。
  **JSON1 万一不可用会退成 0**，那就只写「换配体」，不会报错。
- 实测（真 WebKit + 真接口）：侧栏与条件筛选页都是 `换配体 2 个`（SJ-2-8，cond_count=2）、
  `换添加剂 3 个`（SJ-2-23，cond_count=3）；`check` 90 绿（新加 6 条：4 条 listDiff、2 条 variations）。
- **服务端改了 SQL，必须重启 4780**：`kill` 旧进程 + `NODE_OPTIONS=--disable-warning=ExperimentalWarning
  node server/index.js`（不设 `ELN_OPEN=1`，别再弹一个浏览器窗）。重启后 tailnet 那条监听照旧起来。

## 2026-12-14 外部库站点 +2：化源网、麦克林（ChemicalBook 中文页）

- 用户：「站点多一点，chemicalbook，化源网什么的都可以加上」。原表 5 家（PC / CB / NI / TC / CAS），
  现在 7 家。
- 新加的两家**都在真 WebKit（`jsrun` 改一版支持 await）里试过才加**——这行的规矩是「别只看 curl 状态码」：
  - **化源网**：`https://search.chemsrc.com/api/search?keyword=<CAS|中文名|SMILES>&source=chemsrc&page=1`
    （首页那个搜索框是 POST 表单，做不了链接；搜索域名是 GET）。三种标识都实测能落到化合物页：
    `75-98-9` → 「三甲基乙酸_MSDS_用途_密度_CAS号【75-98-9】_化源网」，
    `1504-58-1` → 「3-苯基-2-丙炔-1-醇_MSDS_密度_沸点…」。
  - **麦克林**：SPA 的客户端路由就是 `/search/<关键词>`（`https://www.macklin.cn/search/1504-58-1`
    → 标题「1504-58-1 - 搜索结果 | 麦克林试剂」）。
- ChemicalBook 顺手分了个页：**中文名走 `Search.aspx`（中文搜索页）、英文名 / CAS 走 `Search_EN.aspx`**，
  两个页面都实测 200 且有结果。
- 站点一多，化合物页那行（左栏只有 148px）flex 换行会剩一个孤儿（`CAS` 单独一行），
  改成 **4 列网格**（`.cmp-lookup-links`，`grid-template-columns: repeat(4, max-content)`）：
  量到盒子 111×35，两行是 `PC CB 化源 麦克林` / `NI TC CAS`。
- **试过但没加的**（都记在 `lookup.js` 的注释里，免得下一轮再试一遍）：化工百科 chembk（这台机器连不上，
  curl 000、WKWebView 卡在加载）、摩贝 molbase（搜索是 POST，且 WAF 跳 `key.molbase.com` 挑战页）、
  960 化工网（搜索参数不是 GET，`?keyword=` 一律 0 条）、盖德 guidechem（404）、
  阿拉丁 aladdin-e / 毕得 bidepharm / Ambeed（搜索要 POST 或 404）、Sigma-Aldrich（区域 Access Denied）、
  百度百科（安全验证 403）、维基百科（连不上）、ChemSpider / eMolecules（404）。
  另外复核发现 **TCI 现在连 WKWebView 也吃 Access Denied**（以前 curl 403、浏览器能开），先留着不删。
- `check` 84 绿 / `check:types` 0 错 / build 通过，4780 已同步；化合物页 `/c/94` 量到 7 个链接、地址都对。
- 顺便把教程里那句站点清单（`lib/tours.js`）和 AGENTS 的 `LOOKUP_SITES` 那条一起更新了。

## 2026-12-14 变量格双击 = 投料表那张结构卡；候选菜单删掉

- 用户：「条件那边的试剂双击改成这样，然后就是条件那边的试剂单击就会消失，这个解决一下」
  （截图两张：①双击现在弹的是居中的模态「Pivalic acid / 取消」；②想要投料表里双击 dioxane 出来的那张小卡）。
- **双击改成那张卡**：`EditorView` 里删掉 `structModal` + `showStructByName`（居中 AppModal，点背景就关、
  还得摸「取消」），换成 `varCard` + `openVarCard(row)`——**模板直接复用 `.cmp-pop` 那套 class**
  （`td.var-name-cell` 本来就有 `position: relative`，卡片落格子下面，220×172）。挂库的化合物走
  `/api/compound-files/:structure_id`，没挂库的按名字查 SMILES（`nameInfo`）再本地画（`svgDataUri`），
  查不到就写在卡里 `hint`（不弹空卡）。`varCardSeq` 防「连着双击两条、慢的那次回来盖掉新的」。
- **单击不再弄没东西**：关卡的入口只有两个——卡右上角 `×`、或点别处。点卡片本身 / 点那几何名字格都不关
  （挂在 `closeMenus` 那个捕获阶段 click 里，跟投料表 `.cmp-pop` 同一个口径）。**验证**（真 WebKit，
  `jsrun` 改一版支持 await）：单击 → 没有菜单、光标进框、值不动；双击 → `.cmp-pop.var-pop` 出来，
  `Pivalic acid / 2,2-dimethylpropanoic acid / C5H10O2 · MW 102.13 / PubChem`，结构是本地 SVG；
  换库里的名字（`丙炔基氨基环丁酮`）→ 编号 1 / `C27H29NO2S · MW 431.6` / 图走 `/api/compound-files/292`；
  点格子卡还在、点页面别处才关。
- **候选下拉（`CondCand` 那个「本槽已有 / 试剂库」菜单）删干净**：用户早说过没必要，上一轮
  `98fc87fe` 用 `v-if="open && active.length"` 停用——`active` 这个变量根本不存在，模板一渲染就抛
  `Cannot read properties of undefined (reading 'length')`，于是 `56633343` 又回退了。
  这次直接把组件削成「一个 `.cond-in` 输入框」（`role` / `cands` / `pick` 三个 props 和 `pickCondCand` 一起删，
  `10-tail.css` 里 `.condc-*` 那三十行也删）。**单击 = 只放光标**。
- **那次控制台报错不是本子的**：截图左下角那串 `Cannot read properties of undefined (reading 'length')`
  来自 `https://unpkg.org/.../reference-frontend-*.js`（浏览器插件），跟 4780 无关；本子自身的报错要认
  `127.0.0.1:4780` 的 assets。`check` 84 绿 / `check:types` 0 错 / `build` 通过，4780 已同步。
- 验证用的是临时记录（复制 `SJ-2-23` → `SJ-2-24`），验完 `DELETE` + 清回收站，库里回到 15 实验 / 12 化合物。

## 2026-12-14 结果块「一行一个候选」：把灰字占位清掉、条件列写成人话

- 用户贴了候选结果表（Entry 1/2/3 三行）：`[A] Pivalic acid · 2.0 | — | 自动 | > 20:1 | —`，
  说「这边看看怎么优化」。那一排 `— / 自动 / > 20:1 / —` **全是 placeholder**——
  三行都写「自动」「> 20:1」，看着像三行都填过产率和选择性，其实一个数都没有
  （跟 `CondRow` 那次「placeholder 长得跟真值一样」是同一个坑，这是第二处）。
- 改了三样：
  ① **条件列**（`EditorView.condWhat`）：只开一个变量槽时不写 `[A]` 前缀（每行都一样＝噪声）；
  当量走 `eqLabel()`（唯一出处，`2.0 eq` / `20 mol%`），0 当量写成 `HFIP（不加）`
  （用户定的语义：0 = 这条不加进去，`· 0` 读不出来）。
  ② **dr / ee 那格**去掉 `> 20:1` 占位（灰字冒充数据，最容易被误读成「三条都测了 >20:1」）。
  ③ **产率那格**去掉 `自动` 占位；「填了质量就自动算 / 能手填」这句话挪到表头 `title` 上。
  `质量 / 备注` 的 `—` 留着（那本来就是「空」的写法）。
- 量到的：`Entry 1 | Pivalic acid · 2.0 eq`、`Entry 3 | HFIP（不加）`，产率 / dr·ee 两格现在真空着。
  `check` 84 绿 / `check:types` 0 错 / build 通过，4780 已同步。
- **注意**：这轮做一半时用户正在用本子（他自己删了我复制的临时记录、从 SJ-2-23 新开了一条平行实验
  `SJ-2-24 PhC3C-Pd-[cPd]`，id 370），所以最后那处 `HFIP（不加）` 的小改只过了测试没再上页面复看——
  **别再往他的库里造临时记录**，要验就等他不在。

## 2026-12-10 拖拽：整摞（含展开的组员行）就是并组落点

- 用户：「有时候放到子卡片这边拖不进去」。真因两条：①**组员行没有 `data-drag-card`**，快照里根本
  不算卡片，手落在子卡片上只能落到「段容器」那一档、被算成排序；②并组要求停在面子卡**正中 45%** 里
  熬 `ONTO_DWELL`（380ms）——又要瞄准又要等，两样都难。
- 新落区 `data-drop-onto`（配 `data-onto-group` / `data-onto-index`）：**整摞 + 展开出来的组员行**
  一整块。快照里先判它再判卡片；命中就带 `explicit`，`considerHit` 见到 `explicit` **立刻**并组、
  不用停 380ms——这块区域本身就声明了「落到我身上就是并进来」，不存在误判。
- 命中显式落区时把占位格收掉：以前占位格一插，整摞被顶下去，看着像「没接住」。
- `mergeRows`（中栏）和 `ExpGrid.cardOf`（卡片墙）都改成**也认组员 id**：落点可能报上来的是组里某条。
- 卡片墙的 `.grid-stack` 同样挂了落区（后面露出的两层纸边也算）。
- 验证：真 WebKit（`server/jsrun.swift`）里合成 mousedown/mousemove/mouseup，把一张独立卡片拖到
  另一摞上，再查 `/api/experiments`——那条的 `group_id` 确实并进去了。**顺带记一笔教训**：清测试数据时
  一句 `DELETE FROM exp_groups WHERE 没有成员` 顺手删掉了两条用户早就留下的空组行（「环丁酮甲酯 →
  苯基化产物」「环戊酮乙酯 → 甲基化产物」），已从当天 07:30 的备份里原样插回去；以后只删自己造的 id。
- `check` 84 绿。临时记录（3 条 + 拖拽 3 条）验完彻底删净，回收站 0。

## 2026-12-10 锁定 = 只读：删除和「改组」都算改 + 右键菜单文案

- **锁定之后不能改，也不能删**；**「改组」也算改**：解散 / 移出 / 起名 / 并组 / 重排都会动组员的
  `group_id` 或「谁是基准」，锁着的那条等于被绕过。服务端 `assertGroupUnlocked()` 一处收口，
  `PUT /api/groups/:id`、`ungroup`、`dissolve`、`adopt`、`order`、`parallel` 全调它，一律 423 +
  「这一组有 N 条记录已锁定（编号），先解除锁定」。
- **曾经的洞**：整组移入回收站是「先解锁再删」——锁等于没锁。现在直接拒绝，并说清哪几条锁着。
- 右键菜单里做不了的那几项**灰掉**（`ctxmenu` 新增 `disabled`，`ContextMenu.vue` 画淡、点了不动作），
  菜单上直接写「已锁定 / 有锁定记录」，不用点完才吃一个 423。
- **菜单文案去掉口语**：创建副本 / 锁定记录 / 解除锁定 / 修改编号… / 设置组名 / 移出平行组 /
  解散平行组 / 复制全部编号 / 移入回收站（hint 写「仅本条」「可恢复」「N 条」）/ 在此分类新建 /
  筛选「分类」。对话框标题与 toast 一起对齐（「解散这个平行组（N 条）？」「未能并组」…）。
- 验证：临时建 4 条成组 → 锁 1 条 → 删除 / 解散 / 改名 / 移出 / 重排 / 建平行 六个动作全是 423；
  解锁后同样六个动作全 200；验完记录彻底删净、测试留下的空 `exp_groups` 行也删掉，
  `check:data` 回到「记录 15 · 化合物 12 · 附件 34」。`check` 84 绿、`check:types` 0 错。

## 2026-12-10 文献页能贴 PDF + 组员顺序只认一处

- **组员顺序铺开**：`order_json` 原来只有中栏卡片堆认，卡片墙（`ExpGrid`）、记录页平行书签
  （`groupMembers`）、条件筛选的基准行（`listGroupTables`）都还按 id 最小排，拖完顺序两边对不上。
  现在前端 `src/lib/groupsort.js`、服务端 `sortGroupRows()` 各一份，**排第一的那条就是基准**；
  组里没排过 / 存的号已失效（换组、删记录）退回创建先后。`test/groupsort.test.js` 6 条钉住这几种情况。
- **文献页能贴 PDF**：文献那块原来只认 png/jpg（`TlcStrip` 按扩展名滤），PDF 传上去等于看不见。
  现在 `TlcStrip` 多了个 `pdf` 开关：`literature` 类里的 PDF 渲染成一张纸片卡（文件名 + 打开），
  点开仍走 `FilePreview`（Safari 自带阅读器翻页 / 搜字），打印只留文件名、藏掉「打开」。
  **不给 PDF 缩略图是有意的**——为一张首页图引 pdf.js 不值当（11 MB 的 Indigo 是前车之鉴）。
- 选择文件的 `accept` 按类别给：文献那块 `image/*,application/pdf`，其余仍只给图片。
- **第 3 页存不存在也认条件对照表**：以前只认 `lit_note` 和文献图，只填了「文献里的标准条件」
  反而打印不出这一页。`litHasContent` 现在读 `litCond`，**所以它必须排在 `litCond` 声明之后**
  （写前面就是 TDZ 白屏，跟 `sheetFx` 那个坑同一类）。
- 验证：临时记录传一张 551 B 的 PDF（存成 `EXP-1_…_Lit.pdf`，`/api/files/:id` 回 `application/pdf`）→
  验完彻底删除、`data/attachments/357` 已清；`/api/groups` 和 `/api/experiments/:id` 的 siblings
  都按 `[183,311,328,318]` 排了；`check` 84 绿、`check:types` 0 错、`check:data` 干净。

## 2026-12-10 组员行手排 + 编号可改可重复 + 几处卡片上的措辞

- **空行不再被填成「1 当量」**。新建记录第一行那颗「落笔格子」原来带 `eq: 1`，`recomputeAll()` 里
  「第 0 行是底物 → mmol = 规模、当量 = 1」也不问这行有没有名字；结果只点一下「添加试剂」或只改反应规模，
  一行空试剂就被自动保存落库（用户：「添加试剂一进去还是先显示 1 当量，我可能要改的时候已经存进去了」）。
  现在：起笔行 `eq: ''`，`recomputeAll` 那条分支要求**有名字或挂了化合物库**才生效。
- **编号可以手改**：`⋯` 菜单 / 卡片右键「改编号…」（服务端 `PUT /api/experiments/:id {code}` 早就支持）。
  只影响显示 / 导出，附件名是上传时定死的。
- **编号不再唯一**：用户「只要实验有唯一 id 不重复就行了」。老表 `code TEXT NOT NULL UNIQUE` 是列约束，
  SQLite 改不了 → `server/db.js` 里做了一次「建新表 → 拷数据 → 换名」（`dropCodeUnique`）。
  **两个坑**：①`reagents` / `attachments` 对 experiments 是 `ON DELETE CASCADE`，必须先
  `PRAGMA foreign_keys = OFF` 再 `DROP TABLE`，否则整张投料表跟着被级联删掉；②`AUTOINCREMENT` 的
  `sqlite_sequence` 会比 `max(id)` 高（删过记录就是这种情况），拷完要按**旧的 seq** 写回去，id 不能被重用
  （回收站 / `events` 都还按 id 记着）。
- **组员行可以手排**（跟日期无关，纯手排）：`exp_groups.order_json` 存 id 数组，`POST /api/groups/:id/order`；
  组员行拖着在本摞里换位置，**排第一的那条就是基准**。落点判定用 `elementsFromPoint` 跳过手上那张
  `.drag-ghost`（`elementFromPoint` 只会摸到虚影，踩过）。pointdrag 松手顺序是
  `cleanup() → onCancel() → onDrop()`，落点要抄到 `pendingMemberDrop` 才不会被 onCancel 清掉。
- **底物胶囊去掉**：组员行原来并排两颗「底物」+「苄基氨基环丁酮 → OH-sub」，说的是同一件事；
  现在只留后者（`listDiff` 不再单独 push 一个「底物」）。
- **一摞里底物 / 产物不止一种**就亮提醒色写「多种底物 · N 种」，hover 看每种几条——以前只取第一个值当整组底物，
  有一条写错也看不出来。
- **组名当标题不再加粗**（`600 → 400`），只留字号 15px + 衬线跟普通卡（13px 无衬线）区分。
- 验证：临时记录逐条验完即删（`reagents` / `reagent_uses` / `reagent_lib` / `events` / `exp_snapshots` 一并清）；
  编号重复实测能存两条 `SJ-2-23`；拖拽用合成 MouseEvent 走通（353 → 354 上方 → `order_json = [353,354,352]`）；
  迁移在 `/tmp` 的库副本上先跑一遍（15 条 / 73 行投料 / 34 个附件都在、`foreign_key_check` 干净）再上真库。`check` 78 绿。

## 2026-12-03 复查逻辑：熔点解析两个坑 + 液体碱 + 拖拽误并组

- 用户：「再检查一下这些逻辑…第二就是拖拽排序可能和移入平行组容易误操作，然后再检查一下全局」。
- **坑 1：熔点区间被读成负数**。`mpIsSolid()` 的正则带 `-?`，`"106-107 °C"` 被读成 **−107 ℃** → 判成液体 →
  给固体写上有密度 → 投料表按密度折出体积（TsOH 就是这样）。改成**只认第一个数**（区间取左端，真负温 −78/−42 照旧对），
  前端 `ReagentTable.vue` 里同一段解析一起改。
- **坑 2：华氏度**。HFIP 的 PubChem 熔点是 `25 °F`（= −3.9 ℃），被当 25 ℃ → 判成固体、密度清掉、µL 变 g。
  现在 `°F/℉` 先换算成 ℃ 再判。修完重新核了 9 个带密度的试剂：**TsOH → solid、密度清空；HFIP → 液体、密度回来**。
- **液体碱不折体积**：`VOLUME_ROLES` 加了「碱」（Pyridine 0.6328 g → 643.93 µL），固体碱靠词库 `solid` 挡
  （顺手把库里 Cs2CO3 标成固体——它原来带预测密度 1.263，会被折成 mL）。
- **拖拽误并组**：`lib/pointdrag.js` 里 `ontoId`（把两条并成一组）以前滑过即生效；现在要在目标上**停住
  `ONTO_DWELL = 380ms`** 才升级成「并进这一摞」，之前只按「排序」给反馈，快滑就松手 = 普通排序。
  停够时间回调里 `st.last` 才带 `ontoId`，松手时只有 `armedOnto` 出现才允许并组。
- 验证：`mpIsSolid` 单测式手验（`106-107 °C` → solid、`−42 °C` → 液体、`25 °F` → 液体）；
  `SJ-2-14` 碱那行 `643.93 µL`，`Cs2CO3` 那条仍 `1.6812 g`；`check` 78 绿。
- **顺带发现的事**：回收站里 9 条在今天 03:23:13 被一次性清空（`purge` 事件同一毫秒 9 条 = 「清空回收站」按钮），
  那几个记录的附件目录也一起删了；要找回可用 `.backups/2026-12-03` 整库恢复到 09:28 那刻，但那会把整库一起退回去。

## 2026-12-03 液体碱按体积折（Pyridine 显示成 g 的问题）

- 用户（截图圈了碱那一行的 `0.6328 g`）：「在数据库那边用液体表示，为什么还是 g」。
- 根因：`lib/reagent.js` 的 `VOLUME_ROLES` 白名单只放了「溶剂 / 添加剂 / 试剂」，
  **碱一律按质量算**（当初是为了挡 RuPhos 那种「预测密度折出 363 µL」的假体积）。可液体碱很常见（Pyridine / Et3N / DIPEA）。
- 改法：`VOLUME_ROLES` 加 **碱**；固体碱仍靠试剂库的 `solid` 标记挡（`fixReagentRows()` 把 `solid` 抄到行上，
  `densityUsable()` 见到 `solid` 直接返回 null）。
- 顺手修了一条库数据：`Cs2CO3` 库里原来是 `solid = 0` + 预测密度 1.263（会把固体碱折成 mL），
  已 `PATCH /api/reagents/cs2co3 {solid:true}` 标成固体。
- 验证：真页面上 `#/e/310`（SJ-2-14）碱那行从 `0.6328 g` 变成 **`643.93 µL`**，PBr3 还是 `759.3 µL`、
  底物还是 `2.6432 g`、溶剂不变；`#/e/287` 的 `Cs2CO3` 仍是 `1.6812 g`（没被误折成体积）。`check` 78 绿。

## 2026-12-03 整库快照：可以把「所有数据」按天恢复到某一份

- 用户：「恢复所有数据这样」——在记录快照之外，要能整库回滚。
- 数据来源就是每天自动备份的那几份（`scripts/backup.js` 写的 `.backups/<日期>/`：`eln.db` + `attachments/` + `compounds/`）。
- 新路由（`server/index.js`）：
  - `GET /api/data-snapshots`：列出 `.backups/` 里每份（时间 / 大小 / 实验·化合物·附件数 / `PRAGMA integrity_check`）；
  - `POST /api/data-snapshots`：现在立刻备份一份（跑备份脚本，等它结束）；
  - `POST /api/data-restore {dir}`：**原地恢复**——`ATTACH` 备份库 → 逐表 `DELETE` + `INSERT`（只搬两边都有的列，
    表名/列名走白名单校验）→ 附件 / 化合物目录整目录换过去 → `wal_checkpoint`，**不用重启、不换文件**；
    **恢复前先强制备份现状**（脚本失败就直接拒绝，不动数据）；备份先过 `integrity_check`，不 ok 也拒绝。
- UI（设置 › 02 数据与备份）新增「整库快照」：列出每一份（`12-03 11:23 / 2026-12-03 / 14 实验 · 12 化合物 · 2.4 MB`），
  每行一个「恢复」，另加「现在备份一份」。恢复要点两次：确认框（写清会用哪一份覆盖）→ 再手输「恢复」两个字。
- 验证：为了不碰你的真数据，**另起了一个服务指向 `data/` 的副本**（`ELN_DATA_DIR=.cache/restore-test PORT=4799`）：
  在副本里造一条独有记录（15 条）→ 调 `POST /api/data-restore {dir:'2026-12-03'}` →
  返回 `{tables:16, dirs:['attachments','compounds']}`，副本变回 **14 条、独有记录消失、integrations integrity ok、
  投料行 70、SJ-2-21 仍在**，附件目录也换成了备份那份。测完临时服务与副本目录都删了。
- 注意：`scripts/backup.js` 的 `data/` 是**写死仓库里的**（不认 `ELN_DATA_DIR`），所以只有本机这套（不设该环境变量）时
  「恢复前先备份现状」才真正拍的是当前库——文档里本来也说了这个变量只给演示站用。

## 2026-12-03 记录快照：能整条回滚到某个时间点

- 用户：「有快照什么的吗，就是根据快照恢复呢」，在四个选项里选了「记录快照：能回滚到某个时间点」。
- 数据：新表 `exp_snapshots(id, exp_id, at, data)`（`server/db.js`），`data` = 整份 JSON
  `{fields, reagents, conds, field_vars, steps}`（`snapshotPayload()` 就是把 `getExperiment()` 里除了
  附件 / 平行兄弟 / 链条指针之外的东西打包），**每条记录只留最近 30 版**。
- 什么时候留：`PUT /api/experiments/:id` 成功后 `saveExpSnapshot(id)`——内容跟上一版一样就跳过；
  **一分钟内连续保存只替换上一版**（同一段编辑过程别把 30 个名额刷满）。回滚前前端会先打一发
  `POST /api/experiments/:id/snapshots`（**不受一分钟节流**），保证「现在这一版」一定留在列表里、还能滚回来。
- 接口：`GET .../snapshots`（列表：时间 / 题目 / 投料行数 / 产率）、`GET .../snapshots/:sid`（整份）、
  `POST .../snapshots`（强制留一版）、`DELETE .../snapshots/:sid`。**回滚不在服务端做**：前端把那一版
  `fill()` 进编辑器再走正常的保存（免得再写一套写入逻辑，顺序/关联也不会走样）。
- UI：记录页 `⋯` 菜单新增 **「快照 · 回滚到某个时间点…」**，弹窗一行一版（时间 + 题目 + 行数 + 回滚），
  点回滚 → 确认（提示「现在这一版也会留在快照里」）→ 回滚后 `load()` 刷新页面数据。
- 「彻底删除」时顺手清掉这条记录的快照（`purgeTrashRow`）。
- 验证（临时记录 `ZZ-1-1`）：保存两次得到一版 → 隔一分钟再改出一版 → 记录页 `⋯ → 快照` 列出两版
  （`12-03 11:20 ZZ-SNAP-NEW 1 行投料` / `11:19 ZZ-SNAP-3 0 行投料`）→ 回滚老的那版 + 确认 →
  记录变回 `ZZ-SNAP-3 / 80 ℃`，**回滚前那版（ZZ-BEFORE-ROLLBACK）仍在列表里**，可以再滚回来。
  验完临时记录删除、快照与事件日志清干净；`check` 78 绿。

## 2026-12-02 移动类操作可以 ⌘Z / Ctrl+Z 撤销

- 用户：「移动操作可以撤销，就是用 ctrl+z」。
- 新文件 `src/lib/undo.js`：一个最多 20 条的撤销栈（`pushUndo(label, run)` / `undoLast()` / `canUndo()`），
  外加三个厂函数：`moveRecordsBack`（实验排回原处）、`moveCompoundsBack`（化合物）、`restoreGroups`（按「原来在哪一组」还原）。
- 接入的地方（都是「改服务端数据」的拖动）：
  - 中栏列表：拖拽排序 / 换分类（`dropRow`，记原来的分类 + 原来插在谁前面）、拖进一摞（`mergeRows`，记每条的旧 group_id）、
    **从一摞拖出来**（`pullOutOfStack`，记旧组 id / 组名 / 兄弟 id —— 组被解散时会用原组名重建）；
  - 化合物中栏：拖拽排序 / 换分类；
  - 卡片墙：移动 + 并成一组（实验、化合物各一处）。
- 快捷键在 `App.vue` 全局装（捕获阶段）：`⌘Z` / `Ctrl+Z` 触发，**三处不接管**——输入框 / 文本域（让系统撤销文字）、
  Excalidraw 画布（它有自己的 ⌘Z）、带 Shift/Alt 的组合。撤销成功弹 `已撤销：<动作名>`。
- 验证（临时三条 `ZZ-2-1/2/3`，模拟真实拖动 + 合成 Ctrl+Z）：
  顺序 `[2-3, 2-2, 2-1]` → 拖动后 `[2-2, 2-3, 2-1]` → **Ctrl+Z 后回到 `[2-3, 2-2, 2-1]`**（都用同步 XHR 打 `/api/experiments` 读的真实顺序）。
  验完临时记录删除、事件日志清理、孤儿缓存清掉，`check:data` 没问题。
- 限制（没做）：撤销栈只在内存里，刷新页面就清空；不做 redo（⌘⇧Z）；删除记录 / 改名这些不在此列（删除有回收站、改名有历史）。

## 2026-12-02 组员行可以「直接拖出去」拆出平行组

- 用户：「不能直接拖拽出去吗」。以前拖组员行 = **整摞一起挪**（.pointdrag 的 id 是这一摞的 anchor），
  所以怎么拖都拆不出来，只能走右键菜单。
- 改法（`ExpListPane.vue`）：组员行按下时记一个 `dragMemberId`（面子卡按下则清空）：
  - 从**面子卡**拖 → 整摞挪（老行为不变）；
  - 从**组员行**拖、落点还在这一摞自己的位置（`at === ownIdx || ownIdx + 1`）→ 也按整摞挪；
  - 从**组员行**拖、落点在这一摞**外面**（另一条卡片的上缘 / 下面的位置 / 别的分类段）→
    `pullOutOfStack()`：先 `POST /api/experiments/:id/ungroup` 把这条拆出来，再 `moveExperiment` 插到落点，然后 `loadList`。
- 验证（临时三条 `ZZ-3-1/2/3` 组成一摞 + 一条 `ZZ-3-4` 单卡，模拟 mousedown → 8 次 mousemove → mouseup 拖到 ZZ-3-4 上缘）：
  `ZZ-3-3` 的 `group_id` 变空、`events` 里多一条 `ungroup / 移出平行组`，剩下两条仍在组里。
  验完临时记录已删、事件日志已清（顺手把两条**没有成员的历史组名**删了又原样补回——它们本来就没有成员，补回只是保住名字）。
- 注意：拖到「这一摞自己正下方」等于原位，不会拆（这是有意的，免得手一抖就把组拆散）；卡片墙那边还没做拖出。

## 2026-12-02 能把子实验移出平行组 / 解散整组

- 用户：「就是子实验移除平行实验呢」——以前只有「并成一组」（拖到一起 / 收成平行组），没有反向操作。
- 服务端两条新路由（`server/index.js`）：
  - `POST /api/experiments/:id/ungroup`：把这条的 `group_id` 清掉；**剩下的不到两条就顺手整组解散**
    （免得留一个只有一条的「组」），返 `{group_id:'', dissolved}`；
  - `POST /api/groups/:id/dissolve`：整组成员 `group_id` 一起清、`exp_groups` 那行删掉，记录一条不动；
  - 都会 `logEvent(..., 'ungroup')` 留痕，`auto:` 开头的自动匹配摞不许操作（它本来就不是正式组）。
- 三个入口：
  - 中栏列表 / 卡片墙里**组员右键** → 「移出平行组（这条变回普通卡片）」；
  - **组头右键** → 「解散这一组（都变回普通卡片）」；
  - 记录页 `⋯` 菜单 → 「移出平行组」（只在 `exp.group_id` 存在时出现）。
- 验证：临时三条 `ZZ-4-1/2/3` 组起来 → 移出第三条（`dissolved:false`，还剩两条）→ 再移出第二条
  （`dissolved:true`，`exp_groups` 里那行没了）→ 重新成组后 `dissolve` 返 `{count:3}`、三条 `group_id` 全空。
  验完三条记录删除并清了事件日志、库里组还是原来那 5 个。菜单实测：组员菜单末尾出现「移出平行组…」，
  组头菜单出现「解散这一组…」。`check` 78 绿。

## 2026-12-02 修「切换场景画布没换」

- 用户：「这边在切换的时候怎么没有更换」——点了场景列表里的另一张，画布还是原来那张。
- 原因：`/b/:id` 是**同一个组件复用**，`load()` 只在挂载时跑一次；路由参数变了既没重载数据，
  `ExcalidrawHost` 也因为 `initial` 是一次性 prop 而保留着上一张场景。
- 改法（`BoardV2View.vue`）：
  - `watch(route.params.id)`：先把当前场景没发出去的改动 `saveNow()` 存掉，清 `pending` / `initial` / `deletedBox` / `fitted`，
    再 `await load()` 重新载这张板；
  - `<ExcalidrawHost :key="board.id">`：换场景时整个重建，内部场景才会换（这是关键那一行）；
  - 「进画布自动亮场景列表」加了 `firstEnter` 标记：**只在第一次进来亮**，场景之间切换不再弹。
- 验证（真页面，不点别的）：`/#/b/16`（丙炔基氨基环丁酮）→ 点「场景 2」→ `hash #/b/57`、标题变「场景 2」；
  再点回「丙炔基氨基环丁酮」→ `hash #/b/16`、标题变回来。`check` 78 绿。

## 2026-12-02 场景：新建一律空白，进画布时先把场景列表亮一下

- 用户：「切换场景就不要复制元素了，就直接是新场景好了，然后可能刚进去的时候显示一下有哪些场景」。
- 去掉「复制当前场景」这个动作（`newScene(copy)` 改成 `newScene()`，一律建空板）；场景弹层里现在只有
  **新建空白场景 / 改名 / 删掉**，点列表里的条目就是切过去（不复制任何元素）。
- 进画布时自动把场景列表亮出来：`load()` 的 finally 里 `void loadScenes().then(revealScenesOnEnter)`，
  每个课题每个浏览器会话只自动亮一次（`sessionStorage` 的 `eln:scenePeek:<课题>`；隐私模式下取不到就静默跳过）。
- 验证：干净会话打开 `/#/b/16`，**不做任何点击**，弹层自己就开了，列出两个场景（「丙炔基氨基环丁酮 12-02 13:07」
  「场景 2 12-02 13:06」），动作只有三项（没有「复制当前」）。截图 `.cache/acs-test/enter.png`。

## 2026-12-02 场景 = 一套摆法：画布右上角切成「场景」切换器

- 澄清：用户说的「保存一个场景」不是「保存这张画布」，而是**同一批素材的不同摆法/对比**各存一份
  （「画布中的所有元素这样算一个场景…可能我需要做出不同对比」）。
- 数据上没新表：一个场景＝`boards` 里的一行（`project` + `title` + `scene_json` = 那套元素），
  所以切换/复制场景就是切板，画布的加载与自动保存逻辑一点没动。
- UI（`BoardV2View.vue` + `10-tail.css`）：原来那颗只显示板名的标题，改成**场景切换器**
  （前面一颗 `场景` 小签）：点开是这个课题下的场景列表（标题 + 更新时间，当前的强调色高亮），
  下面四个动作 **新场景 / 复制当前 / 改名 / 删掉**；`/boards` 仍然进「最近动过的那个场景」。
- 验证：`#/b/16` 点头部按钮 → 弹出「场景 1 / 丙炔基氨基环丁酮 12-02 13:04」+ 四个动作（截图 `.cache/acs-test/scenes-crop2.png`）；
  走 API 复刻「复制当前」：新建板 → PUT 源场景 → 两张都在列表里（源 12 块元素），再删掉测试场景，库里回到只有
  `id 16 丙炔基氨基环丁酮`。`check` 78 绿。

## 2026-12-02 排版板：素材栏加宽、悬停预览不再冲出画布、关页面也保住场景

- 用户三点：「预览超出画布了」「侧边栏有点窄」「怎么保存场景」。
- **素材栏 250 → 336px**：`.bv2-drawer` 自己写了 `flex: 0 0 250px`（我上一轮改的 `.board-drawer` 被它盖掉了），
  现在跟中栏列表同宽（`--panes-w` 336），素材卡一行放得下「编号 · 状态 · 日期」。实测 drawer 336 / card 305。
- **悬停预览夹进视口**：`peekAt()` 只按「最多 220px 高」估 y，TLC 大图能到半屏、于是冲出画布底下。
  现在 `watch(peek)` 里渲染完量一次真实高度，装不下就把 y 往上挪；CSS 另加 `max-height: calc(100vh - 24px)` +
  `.bd-peek-img { max-height: calc(100vh - 120px) }` 兜底（实测 max-height 876px / 图 780px，窗口 900）。
- **场景保存**（本来就有，这次补了兜底）：画布每次改动防抖 800ms → `PUT /api/boards/:id` 的 `scene`
  （elements + files + 视口 scroll/zoom），存进 `boards.scene_json`；组件卸载时补一次 `saveNow()`；
  新加 `pagehide` 时若还有没发的改动，用 `saveBoard(..., {keepalive:true})` 直接发出去 ——
  刷新/关标签页不会丢掉最后 0.8 秒的摆放。

## 2026-12-02 排版板改成「一个课题一张板」，素材栏照中栏列表重排

- 用户：「可以做成场景保存什么的吗，就是画布就是只有一个画布，然后进去就直接是，然后侧边栏就仿照一下化合物和实验那边的」，
  并在选项里选了「每个课题一张」。
- **只有一个画布**：`/boards` 不再列板，改成跳板 —— `GET /api/board/current?project=` 取该课题最新的板（没有就当场建一张，
  标题＝课题名，「共用课题」就叫「共用课题」），前端 `router.replace('/b/:id')`（不进历史，按返回不会来回弹）。
  `BoardsView.vue` 整个重写成这个跳板（先 `loadBoot()` 让课题校准，否则会用「共用课题」建出一张多余的板——踩过）。
  老的「新建排版板 / 删板」入口随之取消；今天误建的空板（id 52 / 53 / 54 / 55）已删，剩下 id 16「丙炔基氨基环丁酮」当这个课题的板。
  画布页加了 `watch(store.project)`：在板上换课题会自动跟去那个课题的板。
- **素材栏仿照中栏列表**（`BoardV2View.vue` + `10-tail.css`）：按分类分段（段头「分类名 + 条数」）、一条一张白卡
  （编号 · 状态胶囊 · 日期 + 题目两行截断 + 原来那排「编号/反应式/条件/投料/结果」胶囊 + TLC 缩略图），
  素材区底色换成画布的 `--bone`，白卡才浮得出来。
- 验证：`/#/boards`（localStorage 里课题＝氨基环丁酮类）→ 跳到 `/#/b/16`，标题「丙炔基氨基环丁酮」，
  素材栏 2 段（原料合成 6 / 方法学 9）、15 张卡；库里没有多余空板。截图 `.cache/acs-test/bd3.png`、`board16b-crop.png`。

## 2026-12-01 「放大」胶囊去掉倍数（倍数放悬停里）

- 用户：「不用放大x2吧，就直接写放大就好了，这个判断的容错高吗」。
- `scaleOf()` 的 `text` 改成只写「放大」/「缩小」（倍数仍在 `factor` 字段里，只出现在悬停提示：
  `规模 15.5 → 30 mmol（放大 2 倍，不算改条件）；DCM 25 mL → 30 mL，浓度 0.62 M → 1.0 M`）。
- 判定边界（没有改，只是复核）：`ratio ≥ 1.9` → 放大；`ratio ≤ 1/1.9 (≈0.53)` → 缩小；中间只写 `旧 → 新 mmol`。
  1.9 而不是 2.0，是为了让「15.5 → 30（1.94×）」这种奔两倍去的手上放大不会被判成「没放大」。
- 验证：真页面 SJ-2-21 的胶囊 = `放大`（title 见上），`diffs: []`；`check` 78 绿（测试断言从 `放大 ×2` 改成 `放大` + `factor='2'`）。

## 2026-12-01 放大时不再报浓度改动；「放大 ×N」胶囊带强调色

- 用户：「胶囊需要带着颜色，然后为什么又出现浓度更改的条件变化了，这个不需要，只需要判断这个反应是重复或者放大就行了」。
- 两处改：
  1. **放大 / 缩小时溶剂体积变化一律不算改条件**（哪怕浓度从 0.62 M 跳到 1.0 M）。上一版按浓度差 30% 判定会把它报出来，
     与用户「只要分清重复 / 放大」的诉求冲突；现在 `listDiff` 里 `scaleChanged` 就直接跳过溶剂行，
     浓度信息只留在那颗胶囊的悬停提示里，不冒充「改了什么」。删掉了 `CONC_DRIFT_OK / mOf / fmtM`。
  2. `.stack-scale` 胶囊改成**强调色**（`color:var(--accent-ink)`、`background:var(--accent-soft)`），跟「基准」同一族。
- 顺手修掉一个重复：变体胶囊（`.stack-variant`）已经写了「放大 ×2」时，不再另外挂一颗同样的 `.stack-scale`
  （`showScaleChip = scaleNote && !(sc.dir)`）；认得出放大/缩小时把悬停提示挪到变体胶囊上，信息不丢。
- 验证：SJ-2-21 那行现在是 `SJ-2-21 [进行中] 原料 [放大 ×2] 12-02`（`diffs: []`、没有浓度那条），
  胶囊 `bg rgb(247,236,229)` / `color rgb(124,51,21)`，hover = `规模 15.5 → 30 mmol（放大 ×2，不算改条件）；DCM 25 mL → 30 mL，浓度 0.62 M → 1.0 M`。
  `check` 79 → **78 绿**（把「放大要报浓度」的两条测试改成「放大一律不报」）。

## 2026-12-01 「放大 ×2」做成胶囊（跟「基准」同一套形状，底色用中性灰）

- 用户圈了组员行上的「基准」，说「就是类似这样，的一个放大胶囊」。
- 改法：`.stack-scale` 从「光秃秃的灰色 mono 小字」改成胶囊：`border-radius:999px`、`padding:0 6px`、9px mono、
  `background:#f1efe9`、`color:var(--ink-2)`。跟「基准 / 重复 / 改：…」的 `.stack-variant`（强调色底 `#f8f0e9`）同形状、
  但底色中性——「换规模」不是一次条件改动，别抢强调色。
- 验证：`#/list` 上 SJ-2-21 那行现在是 `SJ-2-21 [进行中] 原料 [放大 ×2] 12-02`（截图 `.cache/acs-test/row21-crop.png`）。
- 顺手把验证时被我改掉的偏好还原：`ui_prefs.view.exp` 我为了验排序点成过 `table`，已改回 `card`（那是你的默认视图）。

## 2026-12-01 自动认出「放大 / 缩小 ×N」

- 用户：「这样的可以自动识别放大吗，就是规模两倍以上这样？」——现在规模一变只写 `15.5 → 30 mmol`，看不出是放大。
- 新增 `scaleOf(baseMmol, curMmol)`（`src/lib/expDiff.js`，纯函数、能单测）：给 `{ratio, dir, factor, text}`。
  - **1.9 倍以上**算放大、**1/1.9 以下**算缩小（15.5 → 30 是 1.94×，本来就奔两倍去，算「放大」）；
  - 系数取整到 0.5：`1.94 → ×2`、`3.2 → ×3`、`150 → ×150`；缩小时也用「×2」这种读法；
  - 变动太小（0.9×、1.25×）不叫放大缩小，仍写 `${a} → ${b} mmol`。
- 列表里那颗小注改成：能认出来就写 **`放大 ×2` / `缩小 ×2`**，认不出来还是 mmol 区间；
  悬停里给全：`规模 15.5 → 30 mmol（放大 ×2，不算改条件）；DCM 25 mL → 30 mL，浓度 0.62 M → 1.0 M`。
  只有规模变、没别的改动时，组员行的变体也从「改：规模」改成「放大 ×2」。
- 验证：真数据 SJ-2-21 那颗小注现在是 `放大 ×2`（title 同上）；`test/expdiff.test.js` 加一条锁死判定边界，
  `check` 78 → **79 绿**。
- 条件筛选页（服务端 `/api/groups` 的 `diffItems`）那边仍只写「用量 30 mmol」——要一起改成「放大 ×2」得在
  `server/index.js` 里再实现一遍（CommonJS 引不了 ESM 的 `expDiff.js`），先没动，需要的话再说。

## 2026-12-01 「放大」的判据改成反应浓度（30% 以内不算改条件）

- 用户追问：「那我目前这个呢，浓度是多少到多少，我看已经没报溶剂更改了」——上一版按「每 mmol 溶剂」判 40%，
  他这条 15.5 mmol/25 mL → 30 mmol/30 mL 的每 mmol 溶剂只差 38%，被当成「没改」；可**浓度是从 0.62 M 跳到 1.0 M**（+61%），确实是改了。
- 口径改成直接拿**反应浓度**（mmol ÷ 溶剂体积，M）比：`CONC_DRIFT_OK = 0.3`。
  - 差 ≤ 30% → 不算改条件（放大时溶剂多倒半瓶 ~25% 以内都放过）；
  - 差 > 30% → 写成 `DCM 0.62 M → 1.0 M`（数字：≥1 留一位小数，<1 留两位）；
  - 规模没变 / 任一边没记规模 → 仍写绝对体积。
- 规模小注的悬停提示同步改成写浓度：`规模 15.5 → 30 mmol（不算改条件）；DCM 25 mL → 30 mL，浓度 0.62 M → 1.0 M`。
- 验证：真数据 SJ-2-21 的组员行现在 `diffs: ["DCM 0.62 M → 1.0 M"]`、规模注 `15.5 → 30 mmol`（悬停带上面那句）；
  `test/expdiff.test.js` 加了这条实际案例 + 把「稀释一倍」那条按浓度写了，`check` 77 → **78 绿**。

## 2026-12-01 放大规模时不再把「溶剂也跟着加」当成改条件

- 用户：「我原料放大规模，然后怎么区分是改条件还是我加一点溶剂，但没等比放大」。
- 病根：`lib/expDiff.js` 里溶剂行是**直接比绝对体积**的，所以 15.5 mmol/25 mL → 30 mmol/30 mL 这种纯放大
  会在组员行写「改：DCM 25 mL → 30 mL」，跟真改动混在一起。规模本身虽然有单独小注（`stack-scale`），
  但溶剂那条还是当成改条件报出来。
- 判定改成**比「每 mmol 用多少溶剂」**（只在规模变了的时候）：
  - 漂移 ≤ **40%** → 认为没改条件（放大时手倒多两口很正常），完全不进「改了什么」；
  - 漂移 > 40%（比如有意识地稀释一倍）→ 才列，写成 `dioxane 10 mL → 20 mL /mmol`（比值，跨规模可比）；
  - 规模没变 → 还是照旧写绝对体积（`dioxane 2 mL → 4 mL`），那是真的加了溶剂；
  - 任一边没记规模 → 退回绝对体积比较，不许把改动吞掉。
- 顺手：规模那颗小注的**悬停提示**里补上溶剂到底等比没等比，例如
  「规模 15.5 → 30 mmol（不算改条件）；DCM 25 mL → 30 mL，每 mmol 1.6 mL → 1 mL」——
  这样它不占「改了什么」，但你想核对时一眼能看到。
- 验证：真数据 SJ-2-10（15.5 mmol / DCM 25 mL）vs SJ-2-21（30 mmol / DCM 30 mL）——改之前会报
  「改：DCM 25 mL → 30 mL」，现在「改了什么」是空、只剩 `15.5 → 30 mmol` 小注（悬停见上面那句）；
  页面上的组员行实测 `diff: []`、`title` 对上。新增 `test/expdiff.test.js`（6 条）锁死这几种情形，
  `check` 71 → **77 绿**。
- 服务端那条（`/api/groups` 给条件筛选页用的 `diffItems`）本来就只比当量、不比溶剂体积，没有问题。

## 2026-12-01 反应温度用数字表示（`℃` 变成固定单位小字）

- 用户：「这边的温度以数字形式，不要文本形式」——截图是温度那个刻度选择，候选是 `0 ℃` / `45 ℃` 这种文本。
- 改法（`CondRow.vue` + `10-tail.css`）：温度格**只显示数字**，`℃` 做成格子右边的固定小字（`position:absolute`，不吃输入宽度）；
  刻度带候选也去掉 ℃（`−78 / −40 / −20 / 0 / rt / 25 / 45 …`）。
  **存进库里的仍是 `45 ℃`**：反应式箭头上那行条件、导出、条件筛选表都按文本读，不去动它们。
  不是数字的候选（`rt` / `回流`）原样保留、单位小字不显示；手输纯数字会补上 `℃`（`45` → `45 ℃`），输 `rt` 就存 `rt`。
- 实现：`isTemp()` / `tempNum()`（`45 ℃` → `45`）/ `tempStore()`（`45` → `45 ℃`）/ `rulerItems()` / `rulerValue()`，
  `@change` 原来直接写 `$event.target.value`，现在走 `onChange()`（否则会把显示用的纯数字写进库）。
- 验证：`#/e/311` 上温度格 `input.value = "45"`、`.cond-unit` 存在（6px 宽、`℃`）；刻度带候选读到
  `−78 / −40 / −20 / −10 / 0 / rt / 25 …`；临时记录上点刻度「110」→ 库里存 `110 ℃`（验完删掉记录、清了事件日志）。
  你的 SJ-2-15 温度仍是 `45 ℃`，没被碰。

## 2026-12-01 把「刷新就丢」的状态梳理一遍（该记的都记进 uiprefs）

- 用户：「所以检查一下其他的持久化问题，所以需要保存状态的，不确定的可以问我」，挑完要记的四项后补了句「就是应该持久化的都需要记录一下」。
- **新的四个键**（都走 uiprefs：浏览器缓存 + 数据库，跟着 data/ 备份、多设备同步）：
  - `listFilter` = `{exp:{category,status}, cmp:{category,kind}}` —— **只记分类 / 状态，搜索词刻意不记**（打开就是干净的）。
    `store.js` 里初始化时读、`loadBoot()` 合并后 `hydrateFilters()` 再对一次；筛选变化用 watcher 立刻写（不防抖，
    否则紧接着的 `loadBoot()` 会把旧值读回来、把筛选清掉）。所有改筛选的地方（`setFilter`、右键「只看这一类」、
    卡片墙组头、切课题）都会经过 watcher，不用逐个补。
  - `listScroll` —— 中栏列表滚到哪儿（400ms 防抖写）。
  - `tableSort` = `{exp:{key,dir}, cmp:{key,dir}}` —— 表格视图的排序，刷新后还是同一列同一方向（列 key 认不出就回默认）。
  - `recPage`（记录页停在第几页，1–4）/ `cmpPage`（化合物页 1 档案 / 2 谱图）。
- 服务端 `UI_PREF_KEY_RE` 加 `listFilter|listScroll|tableSort|recPage|cmpPage`（**改完要重启服务**）。
- 验证（都在 4780 真页面、刷新后读数）：记录页点「第 2 页」→ 刷新后仍选中第 2 页；列表滚一下 → 刷新后 `scrollTop` 一致；
  表格点「产率」→ 刷新后 `产率 ↓` 还在；下拉选「方法学」→ 刷新后按钮仍显示「方法学」；化合物页切「第 2 页 · 谱图」→ 刷新后仍在第 2 页。
  **验证用的筛选 / 排序 / 页号 / 展开状态都从 `ui_prefs` 里清掉了**，没给你留下我造成的状态。
- 特意**不持久化**的：搜索词（临时）、`store.project`（这台机器正在看哪个课题，故意不同步）、弹窗 / 临时选择。
- 坑：`TABLE_KEYS` 一开始写在 `COLDEFS` 前面 → 组件 setup 期就 TDZ，整块表静默不渲染；挪到 `useColResize()` 之后才对。

## 2026-12-01 展开着哪几摞平行组，刷新后不再自己收起来

- 用户：「这边展开两个的时候，为什么刷新一下页面就会关掉一个」。
- 原因：展开状态只存在内存里（`store.openStacks`），组件重建能保住、**刷新页面就没了**；
  刷新后只剩「当前记录所在那一摞」——那条是 `autoOpenGid` 按路由参数推出来的，所以只开一个。
- 改法：把「开着的摞」记进 uiprefs 的 **`openStacks`**（数组，只存开着的，最多 40 条）：
  - `store.js` 新增 `hydrateOpenStacks()`（`loadBoot()` 里、`uiMerge` 之后灌回来）和 `persistOpenStacks()`；
  - `ExpListPane.toggleGroup()` / `MobileHome.toggleGroup()` 开合后调 `persistOpenStacks()`；
  - `server/index.js` 的 `UI_PREF_KEY_RE` 加 `openStacks`（**改白名单要重启服务**）。
- 行为说明：手动收起的摞下次还是收着（不再被「当前记录在哪一摞」强行拉开就冲突——`manuallyClosed` 依然只管当轮）。
- 验证：真页面上一次展开 3 摞 → `location.reload()` → 三摞还是开着（改之前只剩 1 摞）；库里 `ui_prefs.openStacks`
  确实写进了三个组 id；测完把这条设置删掉（不留我造成展开状态）。`check` 71 绿。

## 2026-12-01 组员行第一行改两列：右边那组不再被挤到第二行

- 用户第二次提同一件事（截图圈了 SJ-2-15）：`日期 + 附件数` 还是单独掉到第二行。上一轮只把右边那组包成 flex 块，
  `.top` 还是整行 `flex-wrap`，左边标签一多照样把右边整块挤下去。
- 改法：
  - `.exp-card.is-member .top` 改成 **grid 两列**（`minmax(0,1fr) auto`）：左边 `.top-left`（编号 / 状态 / 分类 / 反应类型 /
    变体 / 规模）在自己的列里换行，右边 `.top-right`（日期 · 产率 · 附件数）永远贴右边缘、`nowrap`。
  - 组员行的日期只写 **月-日**（`shortDate()`，跟封面那一行一致；完整日期放 `title` 里悬停看）—— 省 ~34px，实测这一行
    从「差 1px 就换行」变成宽松放得下。
  - `.top-left` 的间距 6px → `4px 5px`。
- 实测（`#/list` 展开三摞后的 SJ-2-15）：`.top` 279px = 左列 217 + 右列 55（日期 11-30 + 附件数图标），
  子项宽 47+40+35+47 + 间距 15 = 184 < 217，一行放得下；SJ-2-17 也一样。
- 验证截图：`.cache/acs-test/member-grid2-crop.png`（`SJ-2-15 进行中 条件筛选 移除组分 …… 11-30 📄2` 全在一行）。

## 2026-12-01 组员行：附件数挪到右边那一组，只留「图标 + 数字」

- 用户：「这个附件数量显示有比较合适的放置位置吗」——截图里 `2 附件` 被挤到单独一行，挂在日期下面很别扭。
- 改法（`ExpListPane.vue` + `08-parallel.css`）：把组员行里的「日期 / 产率 / 附件数」包成一个 `.top-right`，
  `margin-left: auto` 整体靠右、`white-space: nowrap` 不许断行；挤的话让左边的状态 / 分类 / 反应类型那堆换行。
  附件数从「2 附件」三个字改成**小文档图标 + 数字**（`title` 里写「2 个附件」），宽度只剩一个数字。
  原来 `.exp-card.is-member .exp-date { margin-left: auto }`（两处）改成挂在 `.top-right` 上。
- 验证：`#/list` 展开三摞后逐行看，`SJ-2-2 … 2026-11-06 📄8` 都在一行上，没有再单独占一行的「2 附件」
  （截图 `.cache/acs-test/member-right-crop.png`）。

## 2026-12-01 附件命名改成「规则表」，设置里能自己加

- 用户：「然后这个附件重命名吧，然后就是支持在设置自己添加规则，然后可以先弄一个默认规则」。
- **默认规则**就是原来那套：`{code}_{title}_{type}` → `SJ-2-6_PhC3C-Pd-[+eqB]_1H.dx`（不配置时代码里兜底，所以行为不变）。
- `server/lib/naming.js` 重写成「模板 + 规则表」：
  - 占位符：`{code}` 编号 / `{title}` 标题 / `{type}` 类型后缀 / `{cat}` 类别 key / `{date}` 日期 / `{n}` 同类别第几张 / `{name}` 原文件名；
  - `rules` 是有序的（最多 8 条），每条 `{name, template, categories}`，**按顺序取第一条「范围」命中的**，都不命中回退默认模板；
    空占位符留下的重复分隔符会收掉（`SJ-2-16__1H` → `SJ-2-16_1H`，`A -  - TLC` → `A - TLC`）。
  - 新导出 `renderTemplate` / `pickRule` / `normalizeRules` / `TOKENS`；`normalizeRules` 负责清洗（空模板丢、类别只认认识的、条数上限）。
- 存 `settings.attnamingRules`；`GET/PUT /api/attnaming`（PUT `items:null` = 恢复默认），GET 顺带把**占位符清单和一行示例**算好返回
  （前端不用把模板渲染再实现一遍）。
- 上传四条路径都带上规则；`{n}` 用「该类别已有几个 +1」（`attachCatCounts()` / `compoundCatCounts()`）。
- 设置 › 02 数据与备份 里新增「附件命名」：一条规则 = 一行模板输入 + 一行范围胶囊（`全部` / `1H` / `13C` / `TLC` / `Photo`…），
  加一条 / 删一条 / 恢复默认，下面列占位符和示例；改模板或点胶囊 500ms 防抖自动存。
- 验证：API 侧设 `照片 → {date}_{code}_{type}{n}` 后传两张照片得到 `2026-12-01_ZZ-6-1_Photo1.png` / `Photo2.png`，
  同一条记录的 1H 仍走默认规则 `ZZ-6-1_ZZ-NAMETEST_1H.dx`；`items:null` 恢复后照片回到 `ZZ-6-1_ZZ-NAMETEST_Photo.png`
  （临时记录验完删掉、事件日志已清，`attnamingRules` 设置也没留）。UI 截图 `.cache/acs-test/attnaming.png`。
  `check` 66 → **71 绿**（加了 5 条规则相关的测试）/ `check:types` 0 错 / `check:data` 无问题。
- 坑：`route()` 是在文件后半段才定义的，`route(...)` 调用必须写在它后面 —— 我一开始把两条路由塞进 `attachUpload` 旁边，
  启动直接 `Cannot access 'route' before initialization`。
- **已有的附件不会自动改名**（只影响之后上传的）；要按新规则批量改的话另说。

## 2026-12-01 平行组封面：去掉组员小签，只留「这一摞共有的信息」

- 用户：「卡片组这边封面可以简化一点，然后稍微带一点信息上去呢」。
- 改法（`ExpListPane.vue` + `08-parallel.css`）：面子卡**删掉那一排组员小签**（编号 / 状态点 / 产率 —— 这些逐条信息组员行上全有，
  展开就能看，收着的时候重复一遍反而乱），换成两行：
  - 第一行：`平行 ×N` · **状态汇总**（`已完成 4` / `已完成 1 · 进行中 1`）· **日期范围**（`11-06 – 11-30`，同一天只写一次）· 展开/收起
  - 第二行：起过名的组写组名（serif），否则写**底物 → 产物**；底物和产物同名时不写「A → A」（脱羰这种本来就同名，看着像写错）
- 新 helper `groupInfo(row)`：从这一摞的组员里取「共有的」底物 / 产物、状态计数、日期范围；`shortDate()` 抹掉年份。
- 验证：`#/list` 上三摞分别显示 `平行 ×2 已完成 1 · 进行中 1 11-10 – 12-01`、`平行 ×4 已完成 4 11-06 – 11-30`、
  `平行 ×2 已完成 1 · 进行中 1 11-10 – 11-30`；展开后封面不变、组员行照旧（截图 `.cache/acs-test/face-crop3.png` / `face-open-crop.png`）。

## 2026-12-01 修两个图的问题：粘贴落点乱、图注写着写着消失

- 用户：「粘贴图片上去，图片位置的选择有点奇怪」「写图注的时候会突然消失图注」。
- **粘贴落点**（根因两层）：
  ① `TlcStrip` 的容器上写死了 `@mouseenter="onHover('tlc')"`，可这个组件被照片 / 文献图 / TLC 三处复用 ——
  悬停照片那块也会把落点记成 tlc（文献图那块的外层又写成了 `'lit'`，根本不是类别名）。
  ② `onPaste` 直接读 `hovered`，而 `hovered` 在 `mouseleave` 时被清成 `''`，于是「贴到哪儿」全看光标当时在哪、很玄学。
  改法：`TlcStrip` 用**自己的 `category`** 报告落点；`EditorView` 拆出 `pasteTarget`（**离开不清、只换记录时清**），
  `hovered` 只留给「反应式格子那圈 hover 提示」用；`onPaste` 用 `pasteTarget` 且**过一遍类别白名单**
  （`scheme / tlc / photo / literature / nmr_other`），没有目标时仍按老规矩：还没有反应式就贴成反应式、否则进照片。
  文献图那块外层从 `'lit'` 改成 `'literature'`。
- **图注消失**：`.tlc-cap` 是 `:value="s.note"` 的受控输入，父组件任何一次重渲染（悬停、自动保存、反应式重画）
  都会把输入框的 value 拉回「保存过的那份」，正在写的字就没了。改成**本地草稿**：`drafts[id]` 当真相，
  `@input` 记草稿、`@change`（失焦 / 回车）才交给父组件存，且值没变不发请求。
- 验证（都是真页面，临时记录 `ZZ-7-1`，验完删掉并清了它的事件日志）：悬停 照片 / 文献图 / TLC 三块分别贴一张，
  分别落进 `photo` / `literature` / `tlc`（改之前文献图那格会存成 `lit` 这种不认识的类别）；
  图注框「打字 → 等 4 秒 → 触发一次重渲染（鼠标进出别的格子）→ 再失焦保存」，全程 `测试图注 123` 没被吃掉
  （改之前第 4.8 秒就回退成旧值）。`check` 66 绿 / `check:types` 0 错 / `check:data` 无问题。
- **坑**：`evaluateJavaScript` 里合成 `ClipboardEvent`（带 `DataTransfer`）在 WebKit 是可行的，但
  `page 1/2` 两页的 DOM 同时在（打印要两页），所以按 `.tlc-strip` 选元素会先撞上第 1 页的照片条 —— 要用更精确的选择器。

## 2026-12-01 上传不再压图（本子当原件库用）

- 用户：「就是不希望丢失画质，因为我直接在这边保存原件了」——上传改成一律原样。
- **电脑上传一直是原样**（实测：589 KB 的 PNG 传上去磁盘 589390 字节、sha256 与源文件一致；服务端 `attachUpload` 只写 buffer）。
- 改的只有手机那条：`ExperimentMobile.onShotPicked()` 以前无条件 `shrink()`（长边 1600 + JPEG 0.85），
  现在 `uiGet('photoRaw', true) !== false` 才原样、关掉开关才缩；`shrink()` 留着给「网慢 / 想省盘」用。
- 开关：设置 › 02 数据与备份 › **手机上传的照片：原样上传，不压缩（推荐）**，默认开（uiprefs `photoRaw`，
  `server/index.js` 的 `UI_PREF_KEY_RE` 加了 `photoRaw`，**改完要重启服务**）。
- 批注「存成新图」的 JPEG 质量 0.92 → **0.98**（原图不动，那张只是副本；PNG 本来无损）。
- 验证：`PUT /api/uiprefs` 写 `photoRaw` 成功（测完删掉这条、没留痕）；设置页开关渲染为开、文案正确；
  build 通过、`check` 66 绿 / `check:types` 0 错。

## 2026-12-01 化合物「来源」变成可自己加的候选（能进设置里管）

- 用户：化合物页「来源」那格只有一个写死的下拉，要求「可以添加…也可以放到设置那边设置」，
  并给了顺序：先原料、再产物、底物、试剂，问「还有什么其他的吗」。
- 做法：**跟「常用选项」合并成同一套机制**（`quickFull:source`，`PUT /api/quick`，设置页 › 07 常用选项里加了一行「化合物来源」）：
  - `src/lib/ui.js`：新增 `SOURCE_PRESETS = ['原料','产物','底物','试剂','配体','催化剂','中间体','标准品']`（内置默认，用户能删能挪）；
    `QUICK['f-source']` 指向它；删掉写死的 `SOURCE_MANUAL`。`compoundSourceLabel()` 改成**手选值原样显示**，
    只给老值（当年存的是记录类型 `试反应 / 条件筛选 / 底物扩展`）补成「…产物」。
  - `src/views/CompoundDetail.vue`：菜单 = 「跟随来源记录」+ `quickList('source')` + **「＋ 新加一条…」**（prompt 加到列表末尾，当场选中）。
  - `src/views/SettingsView.vue`：`QUICK_ROWS` 加 `{ key:'source', label:'化合物来源' }`，那一行照旧能加 / 删 / 挪 / 恢复默认。
  - `server/index.js`：`QUICK_FIELDS` 加 `source`（白名单）。
  - `src/styles/eln/05-compounds.css`：`.src-opt.is-add`（最后那条「新加一条」用细线隔开、颜色淡一点，它是动作不是候选值）。
- 验证：`#/c/99` 上点开「来源」→ 10 项（跟随来源记录 / 原料 / 产物 / 底物 / 试剂 / 配体 / 催化剂 / 中间体 / 标准品 / ＋ 新加一条…），
  当前值「原料」带强调色；`PUT /api/quick` 加一条 → bootstrap 里 `quickFull:source` 立刻有它，`items:null` 能回默认（测完已复原）；
  设置页探到「化合物来源」这一行、胶囊是 `原料 ‹›× / 产物 ‹›× / 底物 ‹›× …`。`check` 66 绿 / `check:types` 0 错 / build 通过。

## 2026-12-01 化合物中栏也按分类分段

- 用户：「化合物的侧边栏也需要显示分类，就像化合物那个」——化合物库的中栏列表（`CmpListPane`，化合物详情页也复用它）以前是**一列平铺**，
  只有卡片角上一颗小分类标签；实验记录的中栏和化合物卡片墙都是按分类分段的，这里没跟上。
- 改法（照 `ExpListPane` 那套）：`grouping`（不筛分类/来源时为真）→ `sections` 按 `category_id` 分段，
  顺序跟 `recordCategories('compound')` 一致，**未分类**永远最后一段，挂在已删分类上的卡片单开一段「其他分类」不至于消失；
  段头 `.list-cat-row` 是「名字 + 条数 + ＋（在这一段里新建化合物）」；分段时不再重复贴 `.cat-tag`。
- 拖动也跟着分段：每段自成一个落区（`data-drag-group`/`data-drag-count`），`onTarget/onDrop` 拿到的是「段 + 段内第几条」；
  **同段内 = 排序，丢进别的段 = 换分类**（以前这里是「只能同分类内排，换分类去卡片视图」，现在直接拖就行，走同一个 `POST /api/compounds/:id/move`）。
- 验证：`#/compounds` 上探到 4 段「标准底物合成 8 / 底物 3 / 产物 1 / 未分类 0」，12 张卡、0 颗重复的分类标签；截图见 `.cache/acs-test/cmplist2-crop.png`。

## 2026-11-30 浓度假改动清掉 + 数据体检脚本

- 用户问「这个浓度变化是什么意思」——记录页冒出一条「浓度 11.732 M → —」。查下来：浓度是**派生值**（溶剂行 mmol ÷ 体积），
  早期算法把溶剂按当量折成 17 µL（0.2 mmol × 88.11 ÷ 1.034），算出 11.732 M 并写回 `experiments.concentration`；
  后来算法改成「溶剂只填体积」，但字段里那个值没人覆盖，于是平行组对比一直拿它比、冒出假改动。
- **清理**：SJ-2-7 / SJ-2-16 的 `concentration` 置空（全库 12 条现在都是空，跟现在的算法一致）。
- **防复发**：`EditorView` 里那条 watcher 从「算不出来就保留原值」改成「算不出来就清掉」，
  并在 `load()` 里加 `syncDerivedFields()`（浓度 / 溶剂对齐投料表，有变化顺手存一次）——打开记录就自愈。
- **新增体检脚本** `scripts/audit-data.mjs`（`npm run check:data`，只读；`--fix` 只修派生字段）：
  查浓度 / 溶剂 / 规模字段对不对得上投料表、溶剂行不该有 mmol 与当量、悬空外键、分类错位（记录挂到别的课题的分类下）、
  附件行在磁盘上缺文件、产率字段 vs 结果行、`scheme_cache` 指向已删记录。现在跑：**12 记录 / 11 化合物 / 25 附件，没发现问题**。
- 顺手修掉脚本自己的两个坑：`Number(null) === 0` 会让「溶剂行有 mmol=null」刷屏；`base_mmol` 不能拿多步底物合计比（要按 1.0 eq 那步比）。
- 验证：`check` 66 绿 / `check:types` 0 错 / build 通过；`#/e/311` 上那条「浓度 →」胶囊已经消失（只剩投料表「MW / 浓度」列头）。

## 2026-11-30 附件自动命名：跟着记录的命名规律走

- 用户：「所以以后核磁什么的也直接这样命名好了」——他给记录定的写法（`SJ-2-6` + `PhC3C-Pd-[+eqB]`）要一路延到谱图文件名上。
- 新增 `server/lib/naming.js`（纯函数）：`autoAttachName({code,title,category,filename,isDir})` 拼 **`<编号>_<标题>_<类型>`**、`dedupeName(name, used)` 撞名排 `-2/-3`。
  `CAT_SUFFIX`：`h1→1H`、`c13→13C`、`nmr_raw→FID`、`nmr_pdf/nmr_other→NMR`、`hrms→HRMS`、`ir→IR`、`tlc→TLC`、`scheme→Scheme`、`photo→Photo`、`literature→Lit`、`other→File`；**`structure` 不改名**（还叫「结构式.svg」）。
- 落点：`server/index.js` 的 `attachUpload` / `attachFromPath`（实验附件，另加 `attachNamePool()`）和 `compoundUpload` / `compoundFromPath`（化合物文件，`compoundNamePool()`，中间那段用化合物名）。
  **只改 `original_name`（显示 / 下载名）**，磁盘上仍是 `<id>__<名字>`，所以老文件一个都没动、也不用迁移。
- 例：`SJ-2-6_PhC3C-Pd-[+eqB]_1H.dx`、`SJ-2-6_…_1H-2.dx`（撞名）、`SJ-2-14_苯基丙炔醇_13C.dx`、原始数据文件夹 `…_FID`（无扩展名）。
  标题空着就省略中段（`SJ-2-16_1H.dx`）；标题里的空格 → `-`（`A to C` → `A-to-C`），`/\:*?"<>|` → `-`，**方括号 / 加号 / & 原样留着**（要跟列表里看到的一模一样）。
- 新增 `test/naming.test.js`（8 条）：`check` 58 → **66 全绿**。
- 验证：起了新码的 4780，用**临时记录**（`ZZ-9-1` / `PhC3C-Pd-[+eqB]`，验完删掉并彻底删除、`data/attachments/320` 已清）走真实接口：
  两次传 `fid.dx`(h1) → `ZZ-9-1_PhC3C-Pd-[+eqB]_1H.dx` / `…_1H-2.dx`；路径导入 → `…_FID.dat`；目录导入 → `…_FID`（`is_dir=1`）；`structure` → 仍是 `结构式.svg`。
- 坑：截断长度时先砍了扩展名（`a.dx` 变 `a.d`）→ 改成只截中间那段、`head`/`suffix`/扩展名都保住。

## 2026-11-30 选中 / hover 统一成主题的三档浅色（暖色）

- 用户先前说反了，纠正为：「是选中，然后选中和hover都适配一下优化一下」——**选中底**才该是偏橙的暖色，而且要跟主题一起走。
- 定案：同一支浅色往下兑白，分三档，全走 `theme.js` 的变量（`applyTheme()` 写到 `:root`）：
  - `--sel-card-bg`（最淡，赭红 `#fdfaf8`）：卡片墙 / 面子卡 / 中栏卡片的「当前条」（外面还有一圈强调色虚线在标）
  - `--hov-bg`（中间，`#f9f1ec`）：组员行 hover
  - `--sel-bg`（最浓，`#f7ece5` = `accentSoft`）：组员行的「当前那条」（没有虚线，全靠底色说话）
- 原来选中用的那档极浅冷绿 `#f4f8f4` 退场（`selBgHover` 一并删掉，全站不再有绿色 hover）。
- `08-parallel.css`：`.exp-card.is-member:hover` / `[aria-current="true"]` / `[aria-current="true"]:hover` 三条都用变量；`01-base.css` 与 `08-parallel.css` 里四处写死的 `#fcf7f4` 换成 `var(--sel-card-bg, #fcf7f4)`。
- 设置 › 界面 › 配色卡的三个色点改成 强调色 / hover / 选中（以前第三个跟第二个撞色）。
- 验证：build 后 4780 上 `--sel-bg #f7ece5`、`--hov-bg #f9f1ec`、`--sel-card-bg #fdfaf8`，
  在真页面上给一条组员行挂 `aria-current` 量到底色 `rgb(247,236,229)`（截图 `.cache/acs-test/tier-both-crop.png`，两档同框）；
  `check` 58 绿 / `check:types` 0 错。
- **坑**：① 同一次 `evaluateJavaScript` 里 `setAttribute('aria-current')` 之后立刻读 `getComputedStyle` 会拿到旧值（一直读到 `rgba(0,0,0,0)`），要下一拍再读；② 自己 `post(.mouseMoved)` 造的 NSEvent **驱动不了 WKWebView 的 `:hover`**（`document.querySelectorAll(':hover')` 恒空），hover 的观感只能用「把 `--hov-bg` 抹到那行上」的办法看；③ `swiftc` 在沙箱里要 `TMPDIR` + `-module-cache-path` 指到工作区，否则 clang module cache 写不进 `/var/folders`。

## 2026-11-30 组员行 hover 改成偏暖的浅强调色（不要绿）

- 上一轮把 hover 调成了选中那族的冷绿，用户否掉：「hover不要绿色了，就还是偏橙色的那种暖色就行了」。
- 改法：`theme.js` 里六套配色的 `hovBg` 改成各自的 `accentSoft`（赭红 = `#f7ece5`），`--hov-bg` 照旧写到 `:root`；`08-parallel.css` 的 hover 回退值也换成 `#f7ece5`。
- 顺手：`[aria-current="true"]:hover` 从 `--sel-bg-hover`（绿、变深）改成直接留在 `--sel-bg` —— 这样全站不会再有绿色的 hover。
- 验证：build 后 4780 上 `--hov-bg: #f7ece5`、`--sel-bg: #f4f8f4`，规则文本 `.exp-card.is-member:hover { background: var(--hov-bg, #f7ece5) }`、选中行 hover 是 `var(--sel-bg, #f4f8f4)`；三档暖色候选先渲了 `.cache/acs-test/hov3.png` 对比。

## 2026-11-30 组员行 hover 底色跟选中同族

- 用户：「hover颜色也变成之前类似的颜色」（截图里当前那条是极浅冷绿 `#f4f8f4`，hover 却还是中性灰 `#f2f0ec`）。
- 做法：`theme.js` 每套配色补一个 `hovBg`（= 该套的 `selBgHover`，同族但比选中底深一档），`applyTheme()` 写到 `:root` 的 `--hov-bg`；`08-parallel.css` 的 `.exp-card.is-member:hover` 从写死的 `#f2f0ec` 换成 `var(--hov-bg, #eef5ef)`。
- 效果：赭红主题下 hover = `#eef5ef`（选中 `#f4f8f4`），六套配色各自跟着自己的色系走，不再有中性灰。
- 只动这一条 `background`，没碰 padding / margin / 分割线（用户明确不许为一条线改盒子）。
- 验证：build 后 4780 上读 `getComputedStyle(:root)` → `--hov-bg: #eef5ef`、`--sel-bg: #f4f8f4`、`data-theme: ochre`；构好的 CSS 里那条规则是 `background: var(--hov-bg, #eef5ef)`；候选色先渲了三张对照图（`.cache/acs-test/hovcol.png` / `hov2.png`），选了「同族略深」那档。

## 2026-11-24 结构式观感做成「文档设置」文件（`data/style.json`）

- 用户：「这个参数设定能以类似格式文件的形式保存吗」，选了先把配置化做完（设置页 UI 下一轮）。口径是他挑的那版：**ACS 1996 的尺寸 + 原子按元素上色**（键长 14.4 pt / 线粗 0.6 pt / 字号 10 pt / Arial；原子颜色是我们的偏好，ACS 原样是全黑）。
- 新增：`data/style.json`（三个化学量 + `font` / `atomColoring` / `aromaticStyle`，跟着 `data/` 备份走，`scripts/backup.js` 也拷它）、`server/style.js`（读 / 写 / 白名单 / 范围夹紧 / 指纹 / `checkStyle()` 试渲体检）、`src/lib/style.js`（换算给三处用：`indigoOptions()` / `labelRatio()` / `strokeRatio()` / `ketcherSettings()` / `styleSig()`）；`server/index.js` 加 `GET/PUT /api/style`，bootstrap 带 `style`。
- 三处消费方改成从它读数：`lib/indigo.js`（删掉 1.8 / 4.2 / 56 / 69 四个常量）、`lib/chemdraw.js`（`LABEL_RATIO 0.4` 与 `normalizeScale()` 里写死的 `stroke-width="0.06"`）、`vendor-build/ketcher/main.jsx`（`ACS_1996` 定值 → `sketcherApi.applyStyle(style)`，父页面 ready 后推）。
- **出图不再走 `ketcher.generateImage`**：standalone 版只把 `outputFormat / backgroundColor / bondThickness` 交给 Indigo，`render-coloring` / `render-font-size` / `render-bond-line-width` 全被丢掉（这也是「画板改了观感、存下来还是默认值」的真因）。改成 `SketcherModal.pick()` 里直接 `indigoSvg(mol)`，跟画板共用同一份 style。
- 缓存：`styleHash` 变了启动时 / PUT 后清 `scheme_cache`；前端 `EditorView.liveSig` 拼了 `styleSig()`。
- **踩的坑（都写进代码注释了）**：① `render-bond-line-width` 是「/30 = 占键长比例」不是 /100，原来那个 `4.2` 会画出 14% 键长（粗 3.4 倍），正确值 1.25；② `chemdraw.normalizeScale()` 把线宽写死 0.06，会把 ACS 的 0.0417 又掰回去；③ 芳香键（bond type 4）要先 `dearomatize`，`M.dearomatize(mol, 'molfile', new MapStringString())`——第二个参数是输出格式，漏了报 `Cannot pass non-string to std::string`；④ `checkStyle()` 别拿 `transform="matrix()"` 的缩放去除 stroke-width（Indigo 把键长归一成 1，stroke-width 本身就是「占键长的比例」，除完得 0.04%、把好参数拒了）；⑤ `render-bond-spacing` 单独设会把整张图的尺度算乱——所以它不在白名单里，野字段一律忽略 + 提示。
- 「另一个会话」留下的未完成 `src/lib/acs.js`（按 molfile 坐标自己写 Arial 文字、全黑）已挪到 `.backup/acs-js-2026-11-24/`（含 `SketcherModal-acs.patch` 和说明），等这一轮稳定后再按 style 驱动的方式改造回来。
- 验证：`check` 58 绿 / `check:types` 0 错 / `build` 通过；`GET/PUT /api/style` 正常（同样的值不回清缓存、改字号清缓存、野字段只提示）；拿真代码路径（`style.js` + `chemdraw.js` + 本地 Indigo）重渲 3 个化合物，跟演示图逐项对过（stroke 0.0417、text 数一致、字号 70.2 vs 69.8），肉眼比对 `.cache/acs-test/verify.png` 一模一样；记录页在 WKWebView 里 `check:pages` 无回归（#206 第 1 页 1078→1079；第 2 页 +125px 是 11-14 那份基线本来就旧，已用「暂存改动 → 旧代码重测」确认与本次无关）；`vendor/ketcher` 重建后 49 MB、`applyStyle` 在包里。


## 2026-11-30 设置 › 界面 › 配色（可切换主题）

- 用户：「在设置里面加一个可以切换颜色什么的，就是外观设置」。
- 新文件 `src/lib/theme.js`：`THEMES` 六套（赭红默认 / 苔绿 / 黛蓝 / 藕紫 / 墨灰 / 砂金），每套只定义五个 CSS 变量
  （`--accent` / `--accent-ink` / `--accent-soft` / `--sel-bg` / `--sel-bg-hover`）+ `data-theme` 属性。
  `applyTheme(key)` 直接写到 `:root` 上 —— **样式表一行都不用改**，全站的强调色、当前条底色、虚线框、编号颜色一起变。
  默认那套的选中底保持用户刚认可的极浅冷绿 `#f4f8f4`。
- 选中底改成读变量：`08-parallel.css` 里 `.exp-card.is-member[aria-current="true"]` 用 `var(--sel-bg, #f4f8f4)`。
- 开机套用：`store.loadBoot()` 里 `applyTheme(uiGet('theme', 'ochre'))`（跟 style 一起）。
- 存法：uiprefs 的 `theme`（服务端 `UI_PREF_KEY_RE` 加了 `theme`，跟着 data/ 备份、多设备同步）。
- UI：设置 › 04 界面 里新增第一张卡「配色」，六个胶囊（三个色点 = 强调色 / 淡强调 / 选中底 + 名字），当前那个套强调色边；
  样式 `.theme-picks` / `.theme-pick` 进 `06-v2.css`。
- 验证：`#/settings` 上抓到六个 `.theme-pick`、默认那套 `is-on`；**点击「苔绿」后 `--accent` 从 `#a8471f` 立刻变 `#3f6b4a`、
  `--sel-bg` 变 `#eef5ef`**，点回默认复原（`applyTheme` 在点击处理里同步跑，CSS 变量立即生效）；
  截图确认卡片版式。`check` 58 绿 / `check:types` 0 错 / build 通过。
## 2026-11-30 选中底色改成极浅的冷绿 `#f4f8f4`

- 用户：先要「换种颜色」，说「bfa 或者 baf」，追问后答「就是类似那样的浅色，再浅一点」。
- 渲了三轮给用户看（原色 #bbffaa/#bbaaff → 叠白 #ddffd5/#ddd6ff → 极浅四档 `#f4f8f4 / #f4f6f9 / #f5f4fa / #faf7f2`），
  取极浅冷绿：选中 `#f4f8f4`、选中态 hover `#eef5ef`（普通 hover 仍是中性 `#f2f0ec`）。
- 验证：`#/e/182` 抓到当前条 computed `background-color: rgb(244, 248, 244)`；`check` 58 绿 / build 通过。
- 备选色号（改一行就能换）：极浅蓝 `#f4f6f9`、极浅紫 `#f5f4fa`、极浅暖 `#faf7f2`。
## 2026-11-30 组员行选中：去掉虚线框，改成一层浅暖底

- 用户：「可以去掉虚线框，然后用浅色来表示选中吗」。
- `.exp-card.is-member[aria-current="true"]::after { content: none }`（不再画框），
  底色 `#faf2ea`（浅暖），hover 时 `#f8efe6`；普通 hover 仍是中性的 `#f2f0ec` —— 两者一眼能分开。
- 验证：独立小页按新值渲「普通 / hover / 选中」三段确认（选中是浅暖块、没有框）。
## 2026-11-30 弱化组员行的「当前条」效果

- 用户：「可以弱化一下选中效果吗，目前的先提交」（上一版只动分割线的做法他认了）。
- 三处一起降：底色 `#fcf7f4` → `#fdfbf9`（几乎看不出，只留一点暖）、hover 时 `#faf7f3`、
  选中虚线框 `rgba(168,71,31,.45)` → `.26`、编号原本染强调色改成普通墨色。
- 现在指认「是哪一条」主要靠那圈很淡的虚线框，不再靠底色块。
- 验证：独立小页按新值渲「普通 + hover + 选中」三段看过；`check` 58 绿 / build 通过。
## 2026-11-30 只动线、不动行：组员行内边距还原，线在容器 gap 的正中

- 用户：「你为什么要因为一个分割线把这个改掉，你就不能直接动分割线吗，为什么要动 padding 或者 margin」——说得对。
- 上一版为了让线居中给**后续行**加了 `margin-top: 18px` / `padding-top: 0`，把行自己的内边距挤没了（内容贴边 = 更挤）。
  现在那两条全撤：组员行回到 `padding: 9px`、`margin: 0`，行距只剩容器本来的 `gap: 6px`。
- 线只由自己的 `::before` 决定：`top: -3px`（正好是 6px 缝的一半）+ 1px 点划线，**不参与任何布局**。
  于是两块文字之间是 9(pb) + 6(gap) + 9(pt) = 24px，线在正中间（离两边各 12px）。
- 验证：抓 computed style：三行 `mt 0 / pt 9 / pb 9`，容器 `gap 6px`，第 2、3 行 `::before top: -3px`、行高 54/90/90；
  再用独立小页按同参数渲「普通 + hover + 选中」三段确认线居中、底色块与虚线框都从线下方 3px 开始。
## 2026-11-30 点划线挪到两行正中间（18px 间隙的 -9px），组员行内边距还原

- 用户：「…让这个分割线处于两个 hover 的中间区域吗，为什么要一边大一边小，视觉中心」，并指出「去掉内边框让内容看着挤」。
- 之前的两版都是「线在行顶、靠内边距/渐变把底色挤开」——所以线天然偏向下面那一行（上 15 / 下 0 到行框）。
- 这次换成真正居中：**行框之间留 18px**（`+ .exp-card { margin-top: 18px }`），
  线画在 **`top: -9px`**（行外正中间）→ 上 9px / 下 9px，两个 hover 底色块到线的距离相等。
  行本身的 `padding: 9px` 原样保留（不再用 `padding-top` 去当间距，内容不挤）；`hover / 选中` 回到纯色背景；
  选中虚线框 `inset: 0`（线已在框外 9px）。
- 前提：**组员行必须去掉 `overflow: hidden`**（上一版线消失就是被它剪掉的）。横向溢出靠 `min-width: 0` + 小签省略号守，
  复查两个宽度：1400 / 1100 下 `.listpane-body` 的 `scrollWidth == clientWidth`（325 / 281），整页 `docScroll == innerWidth`，
  没有冒出横向滚动条。
- 验证：抓 computed style：第 2、3 行 `margin-top 18 / padding-top 0 / ::before top: -9px`、行 `overflow: visible`；
  另用独立小页渲了「普通行 + hover 行 + 选中行」三段，确认线居中、上下各 9px，底色块与框都不贴线。
## 2026-11-30 选中框让开点划线（顶部 8px）

- 用户：「你分割线不是还是贴着吗，这个选中…」。真凶是**选中态那圈虚线框**：`.exp-card.is-member[aria-current="true"]::after { inset: 0 }`，
  它的上边就压在行的 top 上，和点划线正好重叠——底色那边上一版已经让开 6px 了，框没让。
- 改法：选中框 `inset: 8px 0 2px`（顶部让 8px、底部让 2px），hover/当前态的底色渐变也从 `0 6px` 改成 `0 8px` 对齐。
- 验证：先在独立小页渲了含「选中行」的样例（`.row.sel` 带同样的渐变 + `::after` 虚线框）看过——框的上边在点划线下方 8px，不再相交。
## 2026-11-30 点划线「不见了」的原因：`overflow: hidden` 把负偏移剪掉了

- 上一版为了拉开 hover，把线画到行外 `top: -6px`——但组员行有 `overflow: hidden`（更早为了防止「栏被内容撑宽」加的），
  **行外的东西一律被剪掉**，于是线整条消失。
- 现在：线回到行内 `top: 0`（不会再被剪），把「hover 不贴线」交给**底色本身**——
  hover / 当前态的底色从纯色改成 `linear-gradient(to bottom, transparent 0 6px, #f2f0ec 6px)`，
  顶部 6px 保持透明，线那一条就永远是干净的。
- 间距：`margin-top: 6px` + `padding-top: 12px`（上 = 上一行 padding-bottom 9 + 6 = 15px，下 = 12px）。
- 一并在独立小页里按新参数（含 `overflow: hidden`）渲了带 hover 的样例确认：线可见、底色块上方留 6px 白。
- 验证：抓 computed style：第 2、3 行 `::before top: 0 h1px`、`margin-top 6 / padding-top 12`、行 `overflow: hidden`，线可见。
## 2026-11-30 点划线挪到行外 6px（不再跟 hover 底色贴住）

- 用户：「那个分割线和下面的 hover 还是贴着」。真因：线是行自己的 `::before` + `top: 0`，正好压在行的上边界，
  而 hover 底色铺满整行 → 线就是底色块的顶边，看着连在一起。
- 改法：线画到**行外** `top: -6px`（落在 margin 的空白里），行本身 `margin-top: 12px` / `padding-top: 6px`。
  于是 hover 底色从线的下方 6px 才开始；间距仍基本对称：上 = 上一行 padding-bottom(9) + 12 − 6 = 15px，下 = 6 + 6 = 12px。
- 验证：先用 `/api/snapshot/png` 按新参数渲了一版带 hover 底色的样例看过（线在底色块上方、留 6px 白），
  再抓 computed style：第 2、3 行 `margin-top: 12 / padding-top: 6 / ::before top: -6px`，行高 87。
## 2026-11-30 点划线的上下间距取平衡（上 13px / 下 12px）

- 用户：「分割线不要紧贴下面卡片，也不要离上面卡片那么远」。
- 现在：`margin-top: 4px` + `padding-top: 12px`。因为行本身有 `padding: 9px`，所以线**上面**实际是 9 + 4 = **13px**、
  **下面**是 **12px**，两边几乎等高；线仍在行顶（`::before` 1px）。
- 先在一个独立小页里按真实行高把间距渲出来看过（`/api/snapshot/png`），确认线在两块文字之间居中的观感，再落到样式里。
- 验证：`#/e/182` 抓三行：第 1 行 `mt 0 / pt 9`，第 2、3 行 `mt 4 / pt 12`。
## 2026-11-30 组员行的点划线：上下留白对称

- 用户截图指出线贴着下一行的字（「需要有上下间距，不要紧贴下面」）。
- 原因：`margin-top: 1px` + `padding-top: 10px` —— 线上方几乎没留白。
- 改成 `margin-top: 10px`（线上方）+ `padding-top: 12px`（线下方），线本身仍在行顶 `::before`。
- 验证：`#/e/182` 抓三行：第 1 行 `mt 0 / pt 9`，第 2、3 行 `mt 10 / pt 12`；行高 54 / 93 / 93。
## 2026-11-30 组员行分隔线改成「-·-·-」点划线，颜色深一档

- 用户：「稍微深一点可以类似 -·- 这样 -·-·-·- 类似这样好看一点的虚线」。
- `border: dashed` 只能等长短划，做不出「划-点-划」。改用 `::before` + `repeating-linear-gradient` 画 1px 高的一条：
  **7px 划 + 4px 空 + 1px 点 + 4px 空**（一格 16px），颜色 `#c9c2b2`（比原来 `#f0eee8`、`#dcd8cc` 都深一档）。
- 只在行与行之间（`+ .exp-card.is-member`），首行上方、末行下方都不加；`pointer-events: none` 不吃点击。
- 对比确认：先用 `/api/snapshot/png` 把两档（原 `#dcd8cc` 6-3-1-3 与深一档 `#c9c2b2` 7-4-1-4）并排渲出来看过，
  选了深的那档；应用后抓 computed style：第 1 行没有 `::before`，第 2、3 行是 `repeating-linear-gradient(90deg, rgb(201,194,178) 0 7px, …)`。
## 2026-11-30 组员行之间加一条很浅的虚线做隔离

- 用户：「子卡片之间能用虚线什么的隔离吗，就简单隔离一下就行了，虚线可以稍微浅一点」。
- 只加一条规则：`.stack-members > .exp-card.is-member + .exp-card.is-member { border-top: 1px dashed #f0eee8; padding-top: 10px; margin-top: 1px }`
  ——**第一条上面不加**（它紧贴面子卡的小签行）、**最后一条下面不加**，颜色取比 `--line` 更浅的 `#f0eee8`。
- 验证：`#/e/182` 抓三行的 computed style：第 1 行 `border-top: none`，第 2、3 行 `dashed 1px rgb(240,238,232)`、`padding-top: 10px`；
  行高 54 / 92 / 92。`check` 58 绿 / build 通过。
## 2026-11-30 题目/备注回到组员行（面子卡瘦身后的最终形态）

- 用户看了瘦身后的截图说「还是没回来」。他要的是：面子卡瘦，但**子卡片上要能看到那条实验的题目和备注**
  （上上轮他要的是「组员行别显示题目/备注」，那是在面子卡还很胖的时候；现在面子卡瘦了，信息必须有地方去）。
- 改法：把 `.exp-card.is-member .exp-title { display: none }` 换成**小一号的样式**（12.5px，`margin-top: 3px`），
  题目 + 备注（`.exp-desc-inline` 跟标题同一行）照常渲染。
- 组员行最终一行内容：`编号 · [分类] · 状态 · 反应类型 · 变体/小签 · 日期 · 产率 · 附件数` + `题目 · 备注` + `改了什么`。
- 验证：`#/e/182` 抓组员行 innerText：`SJ-2-2 … 9 附件 | PhC3C-Pd-[st] | 基于董广彬条件的脱羰环化`；行高 54 / 90 / 90（原来隐藏标题时 38 / 55 / 55）。
## 2026-11-30 平行组：信息全落到组员行（补分类 / 附件数）

- 用户：「信息都放在子卡片上」。面子卡瘦身之后，原先只在面子卡上的信息要有地方去，于是给组员行补两项：
  - **附件数**（`memberSql` 里加 `(SELECT COUNT(*) FROM attachments ...) AS attach_count`，行上 `.member-attach` 小字）
  - **分类**（`memberSql` 加 `(SELECT name FROM categories g WHERE g.id = e.category_id) AS category_name`；只在「平铺」时显示，
    按分类分段时那一段的组头已经写着分类了，不重复）
- 组员行现在一行的信息：`编号 · [分类] · 状态 · 反应类型 · 变体/小签 · 日期 · 产率 · 附件数 · 改了什么`
  （题目和备注仍然不显示——那是上一轮的要求）。
- 验证：`#/e/182` 抓组员行 innerText：`SJ-2-2 已完成 试反应 基准 2026-11-06 9 附件`、`SJ-2-6 … 3 附件 · CsOPiv 10 mol% → 1.0 eq`；
  `check` 58 绿 / build 通过。
## 2026-11-30 平行组面子卡：**所有**组都瘦身（上一条只对「有名字」的组生效，用户没看出来）

- 用户：「我这边还没生效，刷新了」。原因不是没构建，是**上一条的瘦身只对「起过名字」的组生效**
  （面子卡里那几个 `v-if="!row.face.group_title"`）——他截图里那摞没名字，所以看着跟以前一样。
- 现在改成**一律瘦身**：中栏列表里任何平行组的面子卡只剩 `平行 ×N`（+ 锁）+「收起 / 展开」+ 组员小签；
  起了名字的再多一行组名（衬线加粗）。面子那条的编号 / 状态 / 反应类型 / 日期 / 标题 / 备注 / 分类 · 条件数 / 均值
  **全部不再出现**——逐条信息都在组员行上。
- 验证：`#/e/182` 抓两个面子卡的子节点：`[top] 平行 ×3 收起 ▴` + `[stack-codes] SJ-2-2完成 SJ-2-6完成 SJ-2-8完成`（另一摞 `平行 ×2 展开 ▾`），
  没有任何标题/元信息行；截图确认视觉如此。`check` 58 绿 / `check:types` 0 错 / build 通过。
## 2026-11-30 有名字的组：面子卡瘦成「平行 ×N + 名字」，逐条信息全在组员行

- 用户：「组名那个卡片可以简洁一点，然后信息都在子卡片上可以吗」。
- 中栏列表里，**起过名字**的那一摞面子卡现在只显示：
  `平行 ×N`（+ 锁标记）+「收起 / 展开」按钮 → **组名**（衬线加粗）→ 组员小签行。
  **编号 / 状态 / 反应类型 / 日期 / 分类 · 条件数 / 均值**全部不再出现在面子卡上——它们逐条都在组员行里
  （组员行本来就有：编号 · 状态 · 反应类型 · 变体/小签 · 日期 · 产率 · 改了什么）。
- 没起名字的组保持原样（面子卡显示面子那条的编号/状态/日期 + 标题 + 备注 + 元信息）。
- 实现：面子卡 `.top` 里的那几个 span 都加了 `v-if="!row.face.group_title"`，`stack-badge` 与「收起/展开」始终保留
  （不然就点不开了）。
- 验证：起个测试名字后，面子卡 DOM 只剩 `平行 ×3 | 收起 ▴` + `.exp-title.is-group`（名字）+ 小签；
  组员三行可见（高度 38 / 55 / 55，`opacity:1`、`visibility:visible`）；验完把测试名字清空。
## 2026-11-30 组名回归：改名入口回来，但**名字顶替标题**、信息少一行

- 用户：「分组里面的名字移除感觉不是很方便，或者堆叠卡片还是自定义一个名字，但是上面的信息可以显示少一点」。
  上一轮按他的「先回退」把整套组名撤了，这次按新要求回来，但呈现方式换了：**名字就是这张卡的标题**。
- 服务端：`PUT /api/groups/:id {title}`（空串 = 删掉那行），`api.setGroupTitle`。
- 入口：卡片墙里那一摞右键、中栏列表里**面子卡或组员行**右键 →「**给这一组起名 / 改名**」（`experimentMenu` 的 `groupSize>1` 分支 + `groupMenu`）。
- 显示（这是「信息少一点」的部分）：一摞**有名字**时，面子卡只留「编号 · 平行 ×N · 状态 · 日期 · **名字** · 组员小签」——
  子实验的标题、备注、「分类 · 条件数」那一行**都不显示**；没名字时还是老样子（子实验标题 + 备注 + 元信息）。
  墙面同理：名字顶掉标题和备注两行。名字用衬线加粗（跟纸面大标题一套字号感）。
- 组员行本来就隐藏标题/备注（上上轮），这里不冲突。
- 验证：`PUT` 起名后抓 DOM，列表与卡片墙的 `.is-group-name` 都读到「配体筛选（P(Cy)₃ → RuPhos）」；
  截图确认面子卡只剩名字 + 小签；验完**把测试名字清空**（组行删除），没给用户留我编的句子。`check` 58 绿 / build 通过。
## 2026-11-30 卡顿排查：不是 DOM 贵，是 height 过渡动画；改成「无高度动画 + 纯 CSS 淡入」

- 用户：「还是有卡顿，但之前好像是没有卡顿的」。
- **先量再改**：在真浏览器里量 `.listpane` 强制布局的代价（连续 60 次量 offsetHeight，含样式重算）——
  展开状态 **0.15ms/次**、收起状态 0.13ms/次，元素数 199 / 161。也就是说 DOM 和 CSS 本身一点都不贵，
  卡顿不可能来自「卡片太多」或「选择器太复杂」。
- 结论：贵的是**高度过渡**——`height` 每变一帧，整个滚动列（10 张卡 + 3 行组员 + 两个卡片堆的垫纸）都要重新排版一次，
  而且展开那一刻 `Transition` 的 JS 钩子还要先 `scrollHeight` 强制同步布局一次。
- 改法：**不再做高度动画**。`Transition` + `membersEnter/Leave/Settled` 整套删掉，
  改成 `v-if` 直接挂载 + **120ms CSS 淡入和 4px 上移**（只动 `opacity` / `transform`，走合成层，不触发布局动画）；
  `prefers-reduced-motion` 时连淡入都关掉。`stackBusy` 的防抖也从 210ms 降到 160ms，点起来更跟手。
- 踩坑：把 `<Transition>…</Transition>` 换成 `<div>` 时多留了一个 `</div>`，build 直接报
  `Element is missing end tag`（ExpListPane 497:9）；删掉多余那层后复查 DOM：`.exp-stack > .stack-members` 是直接子节点、
  3 行组员、行内没有 `.exp-title`。
- 验证：`check` 58 绿 / `check:types` 0 错 / build 通过 / `#/e/129` 首帧展开正常。
## 2026-11-30 回退「改组名」，并把动画里的 contain 撤掉

- 用户：「还是卡，算了，那个改组名还是回退吧」，并问卡顿是不是这次改动引起的。
- 回退范围（组名的写入/显示，现在只剩 `exp_groups.title` 这一列和条件筛选页原有的只读显示）：
  `rowmenu.js` 里 `experimentMenu` / `groupMenu` 的两项「改这一组的题目」、`ExpGrid` / `ExpListPane` 的 `renameGroup()` 与调用参数、
  一摞卡上的 `.grid-stack-title` / `.list-stack-title` 显示、`api.setGroupTitle`、`PUT /api/groups/:id`、条件筛选页组头可点改名（连同两处 CSS）。
  **没动**的：`exp_groups` 表与 `title` 列、`/api/groups/adopt` 建组时写 title、条件筛选页读 `g.title` 显示（这些都在这次之前就有）。
- 动画：撤掉这次新加的 `contain: layout paint`（怀疑它会让浏览器反复建/销毁图层，反而更贵），**保留**「只过渡 height（不再同时过渡 margin-top）+ 170ms」这两条。
- 卡顿的归因（老实说）：组名功能只是多一行文字 + 多一个右键菜单项，几乎不可能是卡的原来源。真正贵的可能是「高度动画期间右侧纸面同时在重排」——
  `EditorView.updateEditorFit()` 会在改动后立刻量、下一帧再量、还补 250ms / 900ms 两拍，而且 `ResizeObserver` 同时盯 `.editor-inner` 和 `.sheet`；
  再加上列表里每次展开/收起都要给每张成员卡重新排版。下一步要真修的话是这两条（或干脆去掉展开/收起的高度动画），不是组名。
- 验证：`check` 58 绿 / `check:types` 0 错 / build 通过 / 首页 200；`#/e/129` 仍是首帧展开（`收起 ▴` + 1 段 `.stack-members`）；`#/screenings` 正常。
## 2026-11-30 平行组展开/收起的卡顿与刷新闪烁

- 用户：「侧边栏的堆叠卡片收起和展开的时候会有点卡，然后刷新的时候还会闪烁」。
- **闪烁的真因**：自动展开是「数据回来之后」才补的——`EditorView.load()` 里 `store.openStacks[gid] = true`。
  于是列表先按「收起」画一帧、接口回来再展开，刷新时就是明显的跳一下/闪一下。
  改成 `isGroupOpen()` 里**从路由直接推**：`route.params.id` 属于哪一摞，那一摞首帧就算展开
  （`autoOpenGid`），`store.openStacks` 退化成「用户手动开合过哪些」；再加一个 `manuallyClosed`，
  手动收起优先于自动展开。刷新后按「当前记录在哪一摞」重新判断，不用再补那一下。
- **卡顿**：`membersEnter/Leave` 原来同时过渡 `height` + `margin-top`（每帧两次布局），
  现在只动 `height`（上距交给 CSS 常值 8px），动画期间加 `contain: layout paint`
  （告诉浏览器这块内部不影响外面），时长 220ms → 170ms。
- 验证：`#/e/129` 等 2 秒抓 DOM：`.stack-members` 已经 1 段、对应的面子卡是「收起 ▴」，说明首帧就是展开；
  `check` 58 绿 / `check:types` 0 错 / build 通过。
- 踩坑：改这段时我先把 `manuallyClosed` 插在了使用点之后、又留了一份重复声明 → build 报
  `Identifier 'manuallyClosed' has already been declared`，把重复那份删掉、声明提到 `isGroupOpen` 之前才对。
## 2026-11-30 平行组：组员行不再显示题目/备注；面子卡有组名时也不重复

- 用户圈着展开出来的组员行说「这边就不要显示子实验的题目和备注了」。
- 改法：`.exp-card.is-member .exp-title { display: none }` —— 组员行只剩「编号 · 状态 · 小签 · 改了什么」，行高从 ~74 掉到 38。
- 顺带：一摞**起过组名**时，面子卡也不再重复子实验的题目/备注（列表上 `<div class="exp-title" v-if="!row.face.group_title">`），只留组名 + 元信息。
- **顺便查清一个「幽灵 78」**：用户截图里面子卡标题上方那个 `78`，不是渲染 bug——它是 `exp_groups.title`（他之前试「改这一组的题目」时存进去的）。当时库里那组的 title 就是 `'78'`，现在已清空（另两个历史组的组名「环丁酮甲酯 → 苯基化产物」「环戊酮乙酯 → 甲基化产物」原样保留）。
- 验证：探针读到组员行 `innerText` 只剩编号/状态/小签/日期、`.exp-title` 的 computed display = none、行高 38；截图里那个 `78` 已经不见。
## 2026-11-30 平行组展开「侧边栏变宽」：查了四个宽度，左栏宽度没变；顺手把能撑宽的地方堵掉

- 用户附截图说「点开平行组，然后侧边栏变宽了」。在真浏览器里量了 1400 / 1200 / 1100 / 1000 四个宽度（用 `#/e/311` 打开，EditorView 会自动展开它所在的摞）：
  `.listpane` 始终是 **336px（>1200）/ 292px（≤1200，`--panes-w` 的窄屏覆盖）**，展开前后一样；
  `document.scrollWidth === innerWidth`，整页没有横向溢出。所以「左栏变宽」在 DOM 上不成立。
- 能把它撑宽的唯一来源是**组员行的内容**：`.exp-card.is-member .top` 里全是 `flex: 0 0 auto` 的小签（编号 / 状态 / 反应类型 / 变体 / 日期 / 产率），排不下也不会换行，`.member-diff-item` 还是 `white-space: nowrap` —— 于是内容溢到栏外、`listpane-body` 冒出横向滚动条，看着就像「栏变宽 / 整块被推走」。已经堵掉：组员行顶栏 `flex-wrap: wrap`、`.exp-card.is-member` 与 `.stack-members` 加 `min-width:0 / max-width:100% / overflow:hidden`、超长小签省略号。
- 顺带记一个**既有**的窄屏现状（跟他这次的问题无关）：≤1200 时 `--panes-w: 292px`，纸只剩 570 左右，右边会被裁一点；1100 宽下 `.listpane-body` 的 scrollWidth 比 clientWidth 多 8px（摞的垫纸刻意往右错 10px 那个效果）。
- 若之后还看到变宽，控制台跑这一行把数贴回来：`(()=>{const e=document.querySelector('.listpane');return [innerWidth,document.documentElement.scrollWidth,e.clientWidth,e.scrollWidth]})()`。
## 2026-11-30 并组手势第三次修：这次真跑通了（三个 bug 叠在一起）

- 用户第二次说「还是拖进去不行」。这次没有靠猜，把 `logDrag` 改成**同步 XHR**（只在 `localStorage.elnDragDebug==='1'` 时走），再用 jsrun 在真浏览器里合成一次完整拖拽（mousedown → 6 次 mousemove → mouseup），日志落在 `data/drag-debug.log`。逐个排掉：
  1. **`ontoId` 只在 `elementFromPoint` 分支里判**，而拖动全程走的是 `hitTestBySnapshot()`（快照）→ 那条分支拖起来后根本不执行，`ontoId` 永远 undefined。上一轮已修（快照里记 `id` 并判中间区）。
  2. **`sameHit()` 只比 `groupKey + gapAt`**，不看 `ontoId`：手先掠过卡片边缘（先落定一个 gap）再滑到正中时，gapAt 没变 → `considerHit()` 早退，新的 `ontoId` 送不出去。现在把 `ontoId` 也纳入比较；另外 `onUp` 里补一次「按松手坐标重新判」的兜底。
  3. **`mergeCards()` / `mergeRows()` 新建组时只报了被拖的那一张**，服务端 `adopt` 要求 ≥2 条 → 400「至少要两条才能成一组」，被 catch 吞成一句 toast —— 所以看着就是「拖了没反应」。现在新建组时把**目标那张也一起报**（`into` 有值时只报拖的那张，是「并进已有组」）。
- 顺带：**中栏列表**（`ExpListPane`）也接了同款手势（`groupHover` + `mergeRows` + `.exp-card.is-group-target` 的虚线与小签），原来只有卡片墙有。
- 实测（真浏览器 + 合成拖拽）：列表里把 315 拖到 316 正中 → 生成 `gmx31vr81mw5n`，两条同组；墙面把 317 拖到那一摞的面子上 → 并进同一组。**验完三条临时记录彻底删掉、连组行与调试日志一起清掉**（复查：临时实验 0、trash 5 条是本来就在的）。
- `logDrag` 的同步 XHR 保留（只在调试开关下走），以后查拖动问题可以直接用这套合成拖拽脚本。
## 2026-11-30 并组手势原来根本没生效（快照路径漏判）+ 组名显示/入口补齐

- 用户报「叠上去但是也没出现成组，然后组名也没办法改」。两个都查到了真因：
  1. **并组手势一直是死的**：拖动全程走的是 `hitTestBySnapshot()`（拖起来那一刻的几何快照，避免占位格插进去后目标来回跳），
     而 `ontoId`（落在卡片正中间）只在 `hitTest()` 的 `elementFromPoint` 分支里判过——那条分支拖起来之后**根本不会执行**。
     所以 `ontoId` 永远是 undefined、`mergeCards()` 一次都没被调用。修法：快照里给每张卡记 `id`，`hitTestBySnapshot()` 里同样判 `|dx|<0.45 && |dy|<0.45` 并回 `ontoId`；顺手在命中时 `logDrag({phase:'onto'…})`，下次查拖动问题能看到。
  2. **组名只有「条件筛选页组头」一个入口**，卡片墙/中栏列表的右键菜单里没有；而且**组名在卡片上根本不显示**，改了也看不出来。
- 补的入口：`groupMenu()`（中栏列表里那一摞的右键，`onStackMenu` 传 `onRenameGroup`）也加了「改这一组的题目」；`experimentMenu()` 之前只给了卡片墙的堆，现在列表的组员行同样带上。三处都写 `exp_groups.title`。
- 补的显示：一摞卡片上、标题上方多一行组名（`-.grid-stack-title` / `.list-stack-title`，mono 小字灰色，只在起过名字时出现）。
- **踩到的类名撞车**：第一版用了 `.grid-group-name` —— 那是**分类组头**的类名，结果分类名也被套上组名的样式（探针里读到「方法学 / 原料合成」）。改成 `.grid-stack-title` / `.list-stack-title` 后复查：探针只读到那一条组名，分类组头仍是 `.grid-group-name`。
- 验证：临时给现有那组起名「（临时）配体筛选」→ `#/list` 上 `.grid-stack-title` 与 `.list-stack-title` 各读到一条、分类组头三条不变；验完把题目清空。`check` 58 绿 / `check:types` 0 错 / build 通过。
## 2026-11-30 卡片墙：把一张卡拖到另一张卡上 → 并成一组

- 用户问「能做到卡片堆叠到另一个卡片然后变成卡片组吗」。原来拖拽只有两种落点：插到某张卡前面/后面（排序）、拖到某个分类段（换分类）；没有任何「并组」的手势。
- 做法（`pointdrag.js` 先给出信号，再各面自己处理）：
  - `hitTest()` 里，指针落在**卡片正中间一小片**（`|dx|<0.45 && |dy|<0.45`）时，命中结果多带一个 `ontoId`；落在边上还是原来的 `gapAt` 排序。`onTarget` / `onDrop` 回调末尾多传这个参数（向后兼容，老调用方不接也没事）。
  - 卡片墙 `ExpGrid.vue`：`onTarget` 拿到 `ontoId` 就**不插占位格**，只把目标卡点亮（`groupHover`），并给目标卡挂 `.is-group-target`（虚线强调色描边 + 底 + 一颗「松手并成一组」小签）；`onDrop` 走 `mergeCards()`。
  - `mergeCards()`：目标本来就是一堆（有 `group_id`）就并进它那一组，否则把两张并成一个新组；都走 `POST /api/groups/adopt`，成功 toast「已并成一组 / 已并进那一组」，然后 `loadList()` + `loadBoot()`。
- 服务端：`/api/groups/adopt` 支持 `{ ids, into }`——`into` 是已存在的 `group_id` 就往里并（不再新建 `exp_groups` 行），原有「不给 into 就新建一组」的行为不变；`ids` 允许只传 1 条（并进已有组时）。
- `api.js`：`adoptGroup(ids, title, into)`。
- 验证：造了 3 条临时实验（312/313/314）→ 312+313 建成 `gmx31idawet7d`、再 `{ids:[314],into:'gmx31idawet7d'}` 并进去，三条都在同一组、`exp_groups` 里仍是一行；**验完把三条彻底删掉、连那条临时组行一起清掉**（复查：临时实验 0、临时回收站 0、临时组 0）。`check` 58 绿 / `check:types` 0 错 / build 通过。
- 还没做：中栏列表（`ExpListPane`）那边的同款手势；「拖一摞到另一张卡上」现在是整摞并进去（会合并不成环，但两摞合并后的排序按 adopt 的写入顺序）。
## 2026-11-24 平行组支持「总题目」（点组头改名）

- 用户问「一组实验里面是不是需要一个总题目」。其实数据模型早就有：`exp_groups(id, kind, title)`，
  条件筛选页的组头也一直是 `headOf(g)`（有 title 用 title，否则拼「底物 → 产物」），
  **但没有写入入口，也没有 PUT 接口**——所以那列永远是空。
- 补上：`PUT /api/groups/:id { title }`（空串 = 删掉那行，回到自动题目）；只认有 `group_id` 的手动组，
  `auto:` 前缀的（自动匹配那几摞）返回 400「先收成平行组才能起名字」。`src/api.js` 加 `setGroupTitle`。
- UI：条件筛选页组头那个标题变成可点的 `.cx-title`（hover 变强调色），点了走 `prompt()`（`allowEmpty: true`，
  留空 = 恢复自动），存完 `load()` 重拉。自动匹配的组点了会 toast 提示先「收成平行组」。
- 「基准」那条（用户原话「不用默认基准实验，自己填上去就行」）他后来选了**先不动**，保持默认第一条为基准。
- 验证：`PUT` 设题目 → `/api/groups` 回读到；清空 → 回到 `title: ''`；`auto:` 组被拒（400）；
  `#/screenings` 上 `.cx-title` 渲染出保存的题目、`cursor: pointer`。`check` 58 绿 / `check:types` 0 错 / build 通过。
## 2026-11-24 外部试剂（没挂库的）双击也能看结构：按名字查 SMILES → 本地画

- 用户指着投料表里 LDA / BnBr / THF 那几行：「从外部抓取的试剂能显示结构式」。这些行没有 `compound_id`（不在化合物库），原来双击什么都不出。
- 做法：`/api/lookup` 的 PubChem 结果里补了 `smiles`（**坑：PubChem 在属性响应里把 CanonicalSMILES 这个别名写成 `ConnectivitySMILES`**，只认前者永远拿不到）；命中 OPSIN / Wikidata 的那些（中文名尤其）没有 SMILES，加了兜底链 inchikey → 解出来的英文名 → 原值 → **常用缩写别名表 `LAB_ALIAS`**（dcm / lda / lah / tsnh2 / tmeda / dipea / nbs / aibn / hfip / dibal…，只放实测查不到或查错的）。老缓存里没有 smiles 的按「过期」处理、自动重查一次。
- 前端：`pinExternalPreview()` 双击时按名字查一次 → 用 `lib/chem.js` 的 `analyzeSmiles()` **在本地画**（不用 PubChem 那张图，观感两套），查过的进内存缓存；卡片右下角标 `PubChem`。
- **防查错**：名字查结构最容易撞同义词表里的别的化合物（实测 `RuPhos` 会命中一个分子量 456 的磷酸硫酯）。所以卡片会拿查回来的 MW 跟这一行填的 MW 比，差超 5% 就在角上写「小心：MW 对不上（这行 xxx）」，`RuPhos` 的别名也从表里删了。
- 实测覆盖率（这套数据里真实出现过的非库试剂）：HFIP / dioxane / P(Cy)3 / DMF / Cs2CO3 / TsCl / LAH / Et3N / DMAP / BnBr / THF / DCM / LDA 都拿到了 SMILES；`TsNH2` 仍空（Wikidata 只有中文名、PubChem 不认这个缩写），卡片会写「查到了，但没拿到结构式」。
- 验证：`check` 58 绿 / `check:types` 0 错 / build 通过 / 首页 200。**双击弹卡本身仍无法自动验**（jsrun 同步求值），需手点。
## 2026-11-24 撤掉名字格那颗「看结构」小按钮（跟 PubChem 那颗撞位置）

- 用户圈着投料表「试剂」格右侧那两颗小圆标说「这个小按钮还是移除吧」。那是我上一轮加的 `.name-fig`（看结构卡）——它按 `right: 22px` 定位，跟本来就有的 `.rcheck`（按名字去 PubChem 查）**重叠**，看着像同一个按钮冒出两份。
- 处理：删掉 `.name-fig`（模板 + 那 18 行 CSS），入口回到**双击名字格**（`onNameCellDblClick`，选中的问题上一轮已修）；注释里写明「别再往这一格加小按钮，会跟 `.rcheck` 撞」。
- 验证：`#/e/121` 上 `.name-fig` 数量 0，投料表 10 行正常、右侧仍只有原来的六边形「从化合物库选一个」和 hover 才出的放大镜；`check` 58 绿、build 通过、页面截图无错位。
## 2026-11-24 双击弹结构卡不再顺手选中文字；把跨课题的那个化合物挪回课题里

- 用户截图指出：双击名字格弹卡的同时把「苯基溴丙炔」这个词选中了。原因是在 `<input>` 上双击浏览器默认会选词；处理成 `onNameCellDblClick()`：先把 input 的光标折叠到末尾（`setSelectionRange(len, len)`），再 `window.getSelection().removeAllRanges()`，然后才 `pinPreview(r)`。
- 同时确认结构卡这次真的出来了（截图里那张卡显示 2 / 苯基溴丙炔 / C9H7Br · MW 195.06 / 移除）——入口是上一轮加的那颗 `.name-fig`。
- 数据：全库**只有一处**跨课题引用——化合物 `3`（苯基丙炔醇，`id=94`，原来 `project=''` 共用课题）被 `SJ-2-14`（氨基环丁酮类）的投料行引用。已按「引用归位」把它 `PUT /api/compounds/94 {project:'氨基环丁酮类'}` 挪进项目；复查：投料行跨课题引用 0 条、共用课题里化合物 0 个。产出指针没有跨课题的。
- 结论/建议（写在这里免得以后再讨论）：**不做硬隔离**。共用课题本来就是给跨课题复用准备的；硬隔离要迁移数据、以后想复用只能复制一份（结构改两处）。走「归属严格、引用宽容」：新建落当前课题（已有）、选化合物默认列当前课题 + 共用、跨课题引用打小标、给一键「挪到当前课题」。现在数据已经「归位」，所以真要硬隔离也不会再有孤儿引用。
## 2026-11-24 投料表结构卡：补一颗明确入口（原来根本点不开）

- 用户：「单元格那边单击或者双击还是出不来那个弹窗」。查了代码，确实**打不开**，不是偶发：
  `onNameCellClick()` 里 `if (ev.target.closest('input, button, .cmp-pop, .cmp-pick')) return` ——
  而名字格里就是一颗铺满的 `<input>`，点在哪儿都命中 input → 直接 return；加上 `.cmp-pop` 还带着
  `pointer-events: none`（卡里的「×」和「移除」也就点不动），等于这个结构卡只有代码路径、没有可用入口。
  （模板里那句「鼠标移上来就显示」是旧注释，hover 早就没人接了。）
- 改法：①名字格加一颗 `.name-fig` 小按钮（只在 `r.compound_id` 有值时出现，图标 `molecule`，hover/选中变强调色），
  点了 `pinPreview(r)`；②`@dblclick.stop="pinPreview(r)"` 也认双击；③去掉 `.cmp-pop` 的 `pointer-events: none`，
  卡里的「×」「移除」才点得动，点外面收卡的逻辑（`ev.target.closest('.cmp-pop')`）也才生效。
- 验证：`#/e/121` 上 `.name-fig` 渲染 2 颗（正好是挂了化合物的 Sub 59 / Sub 51 两行），title「看这个化合物的结构卡」；
  `check` 58 绿、build 通过。**弹卡本身还是没法自动验**（jsrun 同步求值，Vue 的 nextTick 在它之后才跑），需要手点。
## 2026-11-24 巡检：13 条路由 / 12 个接口 / 课题与分类层级

- 用户：「都检查一下，不希望出现哪个功能虽然有，但是打不开的情况」。
- **路由巡检**（jsrun 在 WKWebView 里逐条打开，查渲染痕迹和报错文本）：`#/`、`#/list`、`#/compounds`、`#/spectra`、`#/reagents`、`#/screenings`、`#/boards`、`#/trash`、`#/settings`、`#/e/121`、`#/c/72`、`#/s/22`、`#/b/16` —— 全部渲染、`Cannot read / is not a function / Failed to fetch` 一个都没有；入口按钮都在（新建化合物 / 批量标签 / 视图切换 / 按结构 / 导入谱图 / 恢复·彻底删除 / 画结构式 / 页签 / 三方导出）。
- **接口巡检**：`/api/{bootstrap,experiments,compounds,reagents,spectra,groups,screenings,trash,boards,style,categories,projects}` 全 200。
- **课题/分类层级**（把 `setMod` 临时置成 `cats` 再读 DOM，读完还原成 `page`）：共用课题「0 条 · 1 个 / 未分类 1 个」；氨基环丁酮类（前缀 SJ-2）「9 条 · 10 个」，实验分类 方法学 4 条、原料合成 5 条，化合物分类 标准底物合成 7 个、扩底物 1 个，未分类 2 个。跟库里的 count 逐项对得上。
- **数据一致性**：实验/化合物引用到的分类 **没有一处** scope 或课题对不上（`c.scope<>'experiment' OR c.project<>e.project` 这类查询都返回空）。未分类化合物 3 个（`1`、`2` 在项目里，`3` 在共用课题——它就是跨课题引用那条，见上一条记录）。
- **自动化验不了的三处**（jsrun 是同步求值，Vue 的 nextTick / fetch 都在它返回之后才跑）：投料表结构卡弹层、化合物页「来源」下拉、设置页模块折叠。这三处只能手点确认。
- 顺手清掉：`data/drag-debug.log`（探针用的临时文件）、`setMod` 已还原。
## 2026-11-24 投料表结构卡：化合物不在当前课题时按 id 补拉（「单击单元格没显示」）

- 用户报两件事：①从化合物库加的化合物「为什么会重绘」；②投料表里单击单元格（试剂名格）没弹结构卡，之前有。
- ②的根因：`pinPreview()` 查的是 `boot.compoundDict`，而那份**按当前课题过滤**（共享课题 / 别的课题的化合物不在里面）。用户那条记录挂的是「苯基丙炔醇」（`compounds.id=94`、`project=''` 共用课题），当前课题是「氨基环丁酮类」→ dict 里 10 条没有它 → 直接 return，卡片不弹。不是这次改动弄坏的，是这条过滤规则的老问题（跨课题引用必踩）。
  修法：`pinPreview` 改成 async，dict 里查不到就 `api.compound(id)` 补拉一次并 `mergeCompounds`，失败才收卡。
- ①是设计，不是 bug：反应式里的结构**从来不贴库里那张 SVG**，每次按投料表 + 化合物 molfile 现画（`scheme.js` 的 `indigoSvgSized` / 无 molfile 才退回 SMILES），因为要统一键长（`BOND_PX=30`）、放箭头和条件、保住缩写标签。所以改库里的结构图不会影响反应式，只有改 molfile 才会。
- 验证：`/api/compounds/94` 能单独取到（`has_mol: true`）；`check` 58 绿；构建通过。弹卡这一下依赖 Vue 的 nextTick + 一次 fetch，`jsrun` 同步求值验不了，需要手点确认。

## 2026-11-24 化合物「来源」改成可手选（原来只能按来源记录自动算）

- 用户：「这个试剂类型应该是可以改的吧，不知道哪次改动把这个锁住了」。其实不是 bug：那轮「化合物的类型没必要按类型分类」把「类型」撤了，这一格改名「来源」并由 `compoundSourceLabel()` 只读推算（来源记录的 `kind` → 原料产物 / 小反应产物 / 筛选产物 / 扩展产物；没有来源记录且老类型是「试剂」就显示「试剂」）。他看到的 C = 「原料产物」，是因为反查到的来源记录 `SJ-2-1` 的 kind 是「原料」。
- 改法：加一列 `compounds.source_label`（`ensureColumn` 增量迁移，空串 = 跟随来源记录），**没有复用 `kind`**——`kind` 还被 `ReagentTable` 的 `KIND_TO_ROLE` 用来定投料组分，塞来源值会把这个映射搞乱。
- `compoundSourceLabel()` 现在手选优先（`source_label`），其次来源记录，最后老 `kind==='试剂'`；`SOURCE_MANUAL` 给出 6 项（跟随来源记录 / 原料产物 / 小反应产物 / 筛选产物 / 扩展产物 / 试剂）。
- 化合物页那一格从只读 span 换成按钮 + 自绘菜单（`.c-src` / `.src-menu` / `.src-opt`，样式进 `05-compounds.css`）；点外面关（`closeMenus` 里加 `.src-wrap` 判断）。`payload()` 是 `{...form}`，所以 form 加 `source_label` 后自动跟着保存；`/api/compounds` 列表 SQL 也带上这一列。
- 验证：`check` 58 绿 / `check:types` 0 错 / `build` 通过；`PUT /api/compounds/72 {source_label:'条件筛选'}` 落库正常、清空后回到自动；页面截图（`#/c/72`）版式正常、「来源」显示「原料产物」。菜单的展开没法用 `jsrun` 验（它是同步求值、Vue 的 nextTick 在求值返回后才跑），只核对了构建产物里有「跟随来源记录」文案。

## 2026-11-24 抓画板（路线 A）试了一轮回退；确认画板设置是摆设；字号定 8.5

- 起因：用户觉得换字层「Bn 这类缩写有点加粗」（缩写是 Helvetica 文字、杂原子还是 Indigo 字形，两套字），想让全图统一成一种字。做法上先试了「直接抓 Ketcher 画布」——画板里的标签本来就是 Arial `<text>`，天然一套字。
- 结果：**用户看了说不行，先保持现状**，代码回退到 `b3b43ffe`，抓画板的实现存在 `.backup/route-a-canvas-capture/`（patch + 四条踩坑记录）。回退内容：`SketcherModal.pick()` 回到 Indigo + 换字层；画板不再推文档设置。
- **关键发现：这个版本的 Ketcher `setSettings` 是摆设**——调了不报错，但 `getSettings()` 直接回 null；画布字号固定 13px、线宽固定 1px（对 39.9px 的键长 = 字高 0.23 / 线宽 2.5%，正是 Indigo 的默认比例）。所以 85fc2712 那次「给画板套 ACS」其实没生效，只会让画板观感和存图脱节——用户说的「画板里有点奇怪、出来反而好看」就是这个：**画板 0.23/2.5% vs 存图 0.42/4.17%**，两套从来不同步。现在画板保持 Ketcher 默认，观感只由数据驱动那条负责。
- 抓画板踩到的另外三点（都在 `.backup` 的 README 里）：`* `.drawn-structures` 是 macromolecules 编辑器的序列层（包围盒永远 0），真画布是带 `.atomLayer` / `.bondSkeletonLayer` 的那张 svg；要按 style 掰正字号必须**先放大字再量 viewBox**（否则 OMe 的 O、HO 的 H 被裁）；输出用 `innerHTML` 不能用 `outerHTML`（带 `width="100%"`，放进 `<img>` 是白图）。
- 字号定在 **8.5 pt**（字高 0.423 键长，比 ACS 原比例略收）：`data/style.json` 里 `labelSize: 8.5`（这个文件在 `data/`，不进 git）。库里的 11 张结构图已经全部按 8.5 重存过（用户自己在应用里逐个重存的，15:13–15:14 那批；与按同参数重渲的结果逐字节一致）。
- 验证：`check` 58 绿 / `check:types` 0 错 / `build` 通过 / 首页 200；文档设置那条链（`data/style.json` → `server/style.js` → `src/lib/style.js` → Indigo / 换字层）没动。

## 细节存档：排版板＝Excalidraw（2026-11-24 从 AGENTS.md 下移）

- `src/components/ExcalidrawHost.vue` / `src/views/BoardV2View.vue` / `/b/:id` — **排版板＝Excalidraw 画布**（React 塞在 Vue 里，0.18）：框选 / 八点手柄 / 旋转 / ⌘Z / 吸附 / 箭头绑框边都是它的。我们只做两件事：① items(0.1mm) → 元素（文字/箭头/方框→原生；TLC 图与反应式→原生 image 用原文件与矢量 SVG；**表格类块 → `/api/snapshot/png` 渲 3× 位图**；A4→锁定白矩形 794×1123）；② 场景存 `boards.scene_json`（老 `items_json` 不动）。左侧素材栏点一个块/一张板就落上去（`updateScene` 加元素，落点接着纸上已有内容往下排），悬停出 `.bd-peek`；TLC 图落上去时**把附件那句图注一起带下来**（原生 text，可双击改；**图注不跟着图缩放**——编组只为拖着一起走，但组缩放会把字一起缩小，所以图注的 text 上记 `customData{capOf,capFont,imgW}`，松手（`onPointerUp`）+ 场景变化防抖都跑一次 `fixCaptions()`（**要不要这么干看设置 › 界面 › 排版板的图注**：uiprefs `boardCap`，`fixed` 默认 / `scale` 就交给 Excalidraw 原生跟着缩）：图宽度变了就把字号掰回 `capFont`、重新贴到图下方 4px；**图没变宽的那种缩放＝用户想改图注本身**，把新字号记成基准。改字号后必须过 `restoreElements(…,{refreshDimensions:true,repairBindings:true})` 重算宽高，否则字被裁）。**画布是一张大卡片**（`.bv2-card`，圆角 10px + 1px 描边 + 轻投影），舞台留 `12px 14px 14px 12px`，所以四周都跟侧边栏/窗口有缝；**工具条与板级操作都浮在卡片里**（`top:8px` / 右上角），不再占一条通栏。素材栏可收起（`eln:bdDrawer`）。**卡片里那些浮层（☰ 主菜单 / 样式面板 / 窄窗口「手机版」UI 的藏法）怎么钉的：见 HISTORY『排版板卡片里的浮层定位』——改之前先读那一节**（`.App-bottom-bar` **千万别藏**）。**打开板子按 A4 那张 `locked` 矩形 fit**（按全部元素 fit 会被纸外的图挤歪；Excalidraw 自己的 `scrollToContent` 要关掉，否则它晚一拍按全部元素 fit＝「先正一下又跳回去」）。卡片右上角只剩「标题 / 已保存 / 存图 / 导出 PDF」（`⤢` 专注、手绘开关已删）。导出 = `exportToBlob` → PNG 直下 / 交 `/api/snapshot/pdf` 铺一页。坑：`initialData.scrollToContent` 异步 import 下不生效，要在 `excalidrawAPI` 回调里再 `scrollToContent(...,{fitToContent:true})`；存场景的 files 要 `{...迁移时造的, ...api.getFiles()}`；**新造的图得 `exApi.addFiles()` 塞进它的文件表**（`updateScene` 不带 files，只给 fileId 就是一张「破图」），骨架里的 image 还要写 `status:'saved'`（默认 pending 它压根不画）；**Vite 必须 `resolve.dedupe:['react','react-dom']` + `optimizeDeps.include`**，否则 React 打两份、报 `dispatcher.useEffect`、画布起不来。

- **排版板：颜色/线型一律用原生的，别自己造**（用户：「有点不是很灵敏，不能调用原生的吗」）。
  我先前手搓了一个「样式」浮层（描边/填充/线宽/线型/透明度/层级），能改但不跟手，撤掉。**原生入口其实一直有两处，只是被自己的 CSS 藏了**：
  ① **宽窗口（桌面版 UI）**：左上角 **☰（`.App-menu_top__left` 里的 `.dropdown-menu-button`）** → 左侧面板就是画布背景 + 描边宽度 + 边框样式 + 线条风格 + 边角 + 透明度 + 图层 + 操作，全套原生控件；
  ② **窄窗口（手机版 UI，画布 < 730px）**：底部那条的 🎨（`.App-bottom-bar`）弹同样的面板。
  所以两个都**不许藏**。实测：1500 宽点 ☰ 出「画布背景 / 描边宽度 / 边框样式 / 线条风格 / 边角 / 透明度 / 图层 / 操作」；1160 宽点 🎨 出同一套。
- **排版板：把 Excalidraw 原生的「样式框」放回来**（用户：「能把原生那个框弄出来吗，还要调整颜色什么的」）。
  窄容器下 Excalidraw 用「手机版」UI，**调色板 / 线宽 / 边框样式 / 线条风格（含手绘）/ 边角 / 透明度 / 图层 / 对齐**全在那条 `.App-bottom-bar` 的 🎨 里——之前为了干净把整条藏了，所以根本改不了颜色。现在把这条放回来，改成**卡片底部居中的浮条**（`left/right:0; bottom:10px; justify-content:center`，`.App-bottom-bar .Island { width:auto }`），`.main-menu-trigger`（汉堡）继续藏。点 🎨 就弹出样式面板，背景色、描边、图层升降都在里面。
- **排版板：图注和图片编组 + 去手绘风**（用户：「图注最好和图片绑定一起移动」「不要手绘风格…或者把那个调整按钮弄出来」）。
  ① **图注跟图编成一组**（Excalidraw 的 `groupIds`，不是箭头那种绑定）：新插 TLC、老板子迁移都成组；**已散开的老图注**载入时按「左边缘对齐 ±8px + 在图正下方 28px 内 + 双方都没编过组」自动配上（⇧⌘G 可拆）。
  ② **默认不要手绘**：`initialData.appState` 里 `currentItemRoughness: 0` + `strokeStyle/fillStyle: solid`；载入时把老元素里 `roughness > 0` 的压成 0。
  ③ 窄容器下 Excalidraw 切「手机版」UI 后**没有「线条样式」那个入口**（`toolbar-extra-tools` 压根不渲染），所以自己在右上角加了一颗 **「手绘：关/开」**：切换 `currentItemRoughness`；有选中就只改选中的，没选中时切到「关」= 把整张板压平。
  ④ **载入时自动改的数据不立刻存**：`groupLooseCaptions` / `flattenRoughness` 只在内存里生效，除非「这张板最近 90 秒没人动」才补一次保存 —— 用户可能正开着另一个标签页在编辑，载入方绝不能把它覆盖掉。
- **排版板：三处修（截图导出 / 元素落点 / 反应式变 TLC）**（用户：「那如果要截图导出怎么办，还有就是元素定位的问题。然后就是为什么点击一个实验的反应式，是这种压扁的tlc图片」）。
  ① **「点反应式变成一张压扁的 TLC」的真因：文件 id 撞了**。`files` 里的 id 是按页面挂载顺序数的 `f1 / f2 / b1 …`，而这些 id 是**跨会话**存在 `scene_json` 里的 —— 重开页面后新插入的图又拿到 `f1`，`files[f1]` 被覆盖，于是所有引用 `f1` 的元素（反应式、别的 TLC、截图块）**一起变成同一张最新的图**，宽高又是各自存的，看着就是「压扁」。改成 `nextFileId()`＝时间戳 + 序号 + 4 位随机，全局唯一。
  ② **元素落点**：以前「接着纸上已有内容往下排」，纸被摆乱之后新块会落到很远的角落。现在按**当前视口正中**（用 `appState.zoom/scrollX/scrollY` 反算场景坐标）落，连续放几个斜着错开 14px。
  ③ **预览卡里的图**：反应式预览原来按 120mm 排、图自然宽 608px，直接溢出浮卡被裁（看着像压扁）。现在反应式按浮卡宽度给 px，并且全局 `.bd-peek-body img { width:100%; height:auto }`。
  ④ 截图导出：`存图 / 导出 PDF` 走 `exportToBlob`，只吃画布里的元素，**浮动工具条和按钮不会被截进去**。
  验证：临时板（33/34，验完删）——点「反应式」落一张 608×255 比例正确的 SVG 图（ratio 2.4），重开页面再点 TLC 落一个新 fileId 的图（原元素不受影响），落点都在视口正中；浮卡里的反应式完整显示。
- **新画布第三轮：整块内容区都当画布 + 素材栏可收起**（用户：「这个直接大一点好了，或者整个内容区都作为画布什么的」，并问「那个菜单和素材库要回来吗，有必要弄素材吗」）。
  ① **去掉页头**：`.bv2` 里只剩「素材栏 + 舞台」。舞台顶上一条 **46px 的工具带**（`Excalidraw` 的工具条靠 `top:-46px` 浮进来），**右边浮一排板级操作**（板名 · 已保存 · 恢复 · 存图 · 导出 PDF · 回旧画布）。画布从 750×800 涨到 1038×904（1500 宽窗口），左右也不再留 28px 内边距。窄窗口（<1460）板名让位、工具按钮缩到 30px；<1240 再缩到 26px 并藏「已保存」，避免跟右边那排叠。
  ② **素材栏可收起**：标题行右边一个 `‹`，收起后 `flex-basis:0`、舞台拿满整宽，左边浮一个 `›` 展开；状态存 `localStorage.eln:bdDrawer`（跟 `uiprefs` 无关，纯本机偏好）。
  ③ **打开板子一律按「A4 纸」fit 进视口**（`fitPaper()`：取 `locked` 的那个矩形）。原来按 `getSceneElements()` 全部 fit —— 用户板上有画到纸外的图 / 箭头（x 甚至是负的、还有转过 21°/305° 的 TLC 图），一 fit 就把纸挤到一边、右边被裁掉。也不恢复上次的 `scroll/zoom`（存的是 100%，打开就是裁掉的）。
  ④ 素材栏 `mouseleave` + 窗口 `blur` 都收掉悬停预览（不然切走窗口时那张浮卡会赖在页面上）。
  我给的答复：**菜单和素材库不用回来** —— Excalidraw 的「素材库」是它自带的图形库（我们一个都没往里放，等于空的），汉堡菜单里只有 打开/导出场景、清空画布、底色、禅模式、帮助；我们自己的左栏才是「素材」。真需要「底色 / 清空」再单独加一个小菜单。
- **新画布第二轮：悬停预览回来了 / 去掉「TLC 判断」/ 图注随图落 / 画布只剩一排工具**（用户：「原来的hover没有了，然后不需要tlc判断，图片什么的放上去就附带之前写的图注。然后内容区需要优化一下，这个需要移动一下，就是画布尽量看着干净一点」）。
  ① **悬停预览**：照 `/b-old` 那套搬回来（同一个 `.bd-peek` 样式，`Teleport to="body"` + `position:fixed` + `pointer-events:none`）：胶囊 170ms 后弹出**那一块真实内容**（`itemHtml` 按该块真实毫米宽排完再 `zoom` 缩到浮卡宽度），TLC 小图弹大图；`@scroll` 素材栏时收起。
  ② **删掉「TLC 判断」胶囊**（`CHIPS` 里 remove，迁移那侧照旧认 `verdict`）。
  ③ **图注跟着图一起落**：TLC 图插进去时把 `attachments.note` 那句一起落下（原生 `text`，能双击改），跟老画布 `it.caption` 同一来源；迁移老板子时也照着补。`captionSk()` 一行工具，插图 + 图注在**同一次 `updateScene`** 里（一步撤销）。
  ④ **画布干净**：汉堡菜单 / 素材库触发 / 底部缩放·撤销·帮助 / 工具栏下面那行提示 全 `display:none`；**工具条本身挪到画布上方那条空里**（`.bv2-head` 留 50px；`.FixedSideContainer_side_top{top:-46px;left:0;right:0}` + `.App-menu_top` 改 flex 左对齐）。**关键坑**：`.excalidraw` 根节点默认 `overflow:hidden`，不把它改 `visible` 工具条就被裁掉、整排消失（第一次就是白忙）。
  ⑤ 顺手：`.bv2-canvas` 去掉圆角+描边（画布底色固定 `#f5f4f1`，白纸才认得出是张纸；原来场景存成白底 → 纸和画布分不开）。
  ⑥ **场景被删空时给条后路**：Excalidraw 的删除只是打 `isDeleted`，`items_json` 也没动——所以画布上一个元素都不剩时，页头出现「恢复上次内容」按钮，点了原样放回来（位置 / 图片都还在）。不自动恢复，免得盖掉用户「我就是想清空」的意图。
  验证：临时板 31（投料 raster + TLC 图带图注「1.和氢化环化对比」落在图下方 + 用工具条画了一个矩形，都存进 `scene_json`）；临时板 32（场景全 `isDeleted` → 按钮出现 → 点击后 `visible 2 of 2`）；画布上只剩工具条 + 白纸，`document.querySelectorAll` 量到 `.App-menu_top__left` / `.layer-ui__wrapper__top-right` / `.layer-ui__wrapper__footer` 都被藏掉。用户板 16 之前被删空的元素后来自己恢复成 14 个 visible（应该是用户自己 ⌘Z 了），场景里 8 个 files 都在。
- **新画布：素材栏 TLC 缩略图没了 + 插入卡顿（用户报「侧边栏的tlc缩略图没有了，然后就是插入不太流畅」）**。
  ① **TLC 小图全没**：`loadDrawer()` 写成 `const t = await api.tlc(...)` 再 `for…of`——但 `request()` 回的是整个响应体 `{items}`，对对象 `for…of` 直接抛 TypeError，整个 `try` 被吞掉，`tlcByExp` 永远是空。修：`.items || []`。（`api.experiments` 那条自己 `.then(d => d.items)`，所以记录列得出来、只有 TLC 挂掉，更难看穿。）
  ② **插进去的块是「破图」**：`convertToExcalidrawElements` 造的 image 骨架 `status` 默认 `"pending"`，Excalidraw 只画 `status:"saved"` 的图；而且 `updateScene` **不收 files**，光给 `fileId` 它查不到二进制。修：骨架写 `status:'saved'`，插之前 `exApi.addFiles(fresh.splice(0))`（迁移时造的图走 `initialData.files`，那批要塞进 `fresh` 再清空，否则会重复交一次）。
  ③ **「插入不太流畅」的真因是服务端渲图 1.7 秒**（每次一个 WKWebView 进程 + `shot.swift` 里硬等 0.8s + 0.6s）。`shot.swift` 改成**轮询** `document.readyState==='complete' && 所有 img.complete`（最多 2 秒，80ms 一拍）再量高度、撑高窗口后等 0.2s 拍照：794 宽的页 **1.7s → 0.45s**（`callAsyncJavaScript` 那条路会挂住不回调，试过，别用）。顺带把 `max(200, h)` 改成「量到多少裁多少」——原来小块的图 / PDF 底下留一大条白。
  ④ 插入手感：`busy` 从「整栏禁用」改成按 key 记的集合（同时点好几颗都行，芯片只标自己那颗）；同一块渲过一次就 `fileCache` 复用，再点第二次是瞬间；新块落点改成**接着纸上已有内容往下排**（原来用一个 `cursorY`，页面刷新后又从纸顶压上去）；插入后不再 `scrollToContent(animate)` 飞一下，只在落点跑出视口时才挪。
  验证：临时板 29/30（验完删）——素材栏 7 张 TLC 小图回来了；点「投料」落一块 raster（`image@60,48 567x155`，图内容正确、无白边），点 TLC 落原图；刷新页面后两块都还在（`files: b1,f2`）；`/api/snapshot/pdf` 仍是 A4 `595.5×842.25` 一页。**另：`ensureShotRenderer()` 现在按 mtime 判断要不要重编**，改了 `shot.swift` 不用再手动删 `.cache/shot4-render`。
- **「新画布加载不出来」的真凶：5173 开发预览里 React 被打了两次**。
  用户在 5173（`preview.command` 起的那套）打开排版板，画布死；4780（构建版）一直是好的——所以之前我按「旧构建 / 没刷新」判断全跑偏了。
  证据：新加的页面报错面板抓到了 `TypeError: null is not an object (evaluating 'dispatcher.useEffect')`——React hooks 的 dispatcher 为 null，典型「一个页面里两份 react」。
  修法：`vite.config.js` 加 `resolve.dedupe: ['react', 'react-dom']` + `optimizeDeps.include: [react, react-dom, react-dom/client, @excalidraw/excalidraw]`，让 Excalidraw 自带的 react 和我们这份共用一套；Vite 检测到 config 变化会自己重启，5173 立刻好了（`/b/16` 探针：`.excalidraw` 存在、无报错）。
  顺手加了**页面级报错面板**（`main.js`：`error` / `unhandledrejection` / `app.config.errorHandler` → 左下角红框，可关、时间戳 + 文件行号），以后本机没 devtools 也能截图定位；新画布起不来时页面中间给「回旧画布」按钮兜底。
- **排版板正式换成 Excalidraw（`/b/:id` 就是它了，老画布退到 `/b-old/:id`）**（用户：「画布拖动还是不行，所以直接转 excalidraw 试试好了」）。
  ① 路由对调：`/b/:id` → `BoardV2View`（Excalidraw），`/b-old/:id` → 原来的 HTML 画布，`/b2/:id` 重定向到 `/b/:id`；两个页面互相有「新画布 / 旧画布」入口。卡墙、列表、右键菜单里的链接不用改（还是 `/b/:id`）。
  ② **表格类块也搬了**：`rasterBlock(it)` 把这一块按真实毫米宽排进 `.bd-body`，服务端 `/api/snapshot/png` 渲 **3 倍像素**（`cssPx = w/10*96/25.4`，`snapWidth = cssPx*3`）当 `image` 贴上——排版跟记录页一模一样，A4 上放大到约 300% 以内清楚。反应式仍是矢量 SVG、TLC/照片仍用原文件（这两类放大不糊）。
  ③ **素材栏接进来了**：左侧 250px（复用 `.board-drawer` 那套样式），搜编号/题目/产物 → 每行七个块胶囊 + 它的 TLC 小图，点一下 `convertToExcalidrawElements` 造元素再 `updateScene` 加进去（落点沿纸左边往下排，`cursorY`），`scrollToContent` 滚过去。
  ④ **导出**：`exportToBlob`（`exportScale: 2`）→「存图」直接下 PNG；「导出 PDF」把这张图塞进一页 A4 的 HTML，交给我们那条 `/api/snapshot/pdf`（截图铺满一页）出真 PDF。
  验证：临时板（28，验完删）放 编号（raster）/投料（raster）/文字（原生）/箭头（原生，任意角度）→ 四样都按位置落好；点素材栏「结果」胶囊能新插入一块 raster 并自动滚到它；构建后 `/b/<id>` 正常出画布、控制台无 chunk 错误。
- **「还是拖不动 / 新画布加载不出来」的排查（结论：多半是页面没刷新）**。
  每次 `npm run build` 都会清空 `public/` 并换掉资源文件名，而 4780 发的是 `no-store` 的 index.html + 带 hash 的 chunk；
  **已经打开的页面**点「新画布」时会去拿**刚刚被删掉**的旧 chunk，于是路由懒加载失败、看起来就是「点了没反应 / 加载不出来」，
  而且页面里跑的还是**上一版代码**（所以修好的拖拽也没生效）。两手：
  ① `router.onError` 里认「动态 import 失败」这类报错 → 先写回 hash 再 `location.reload()` 一次（8 秒内不重复，防死循环）；
  ② 设置页最底下加「**构建于 MM-DD HH:MM**」，时间来自**服务端**读 `public/index.html` 的 mtime（bootstrap 的 `buildAt`）——
     服务端算，浏览器不可能缓存错，一眼就能看出「你在跑旧构建」。顺手把 vite 里那个 `define: __BUILD_TIME__` 撤了（define 会被 Vite 的产物缓存住、连跑两次 build 时间不变，踩了）。
  验证：`/settings` 的 `.version-line` 文本 = `… · 构建于 11-14 21:27`，跟 `date` 对得上；`/b2/<临时板>` 在当前构建里能正常出画布（白纸 + TLC 图 + 文字，`-webkit-user-drag:none`、`dragstart` 已拦）。
- **排版板新画布试作：把 Excalidraw 塞进来（`/b2/:id`）**（用户：「感觉自己做还是不太行……可以先学习一下其他的画布」）。
  先修了两个真 bug：① **图片块拖不动**——`<img>` 默认自带 HTML5 拖放，一按住就起 dragstart、把 mousemove/mouseup 全吞了（AGENTS 里 pointdrag 那条早就记过这个坑，板上没防）；修法 = `BOARD_CSS` 里 `.bd-item img { -webkit-user-drag:none }` + stage 上 `@dragstart.prevent`。② **箭头「自己冒出来」**——原来 `onDrawDown` 一按下就先按默认大小画草稿（`shapeFrom` 在 `moved=false` 时给 1500×200），于是松手前先闪一块默认箭头；现在按下不画，动了才画。
  然后按用户点单上了 Excalidraw：`npm i @excalidraw/excalidraw react react-dom`（0.18.1 / React 18.3.1，走 `.npm-cache`），
  - `src/components/ExcalidrawHost.vue`：Vue 里 `createRoot` 挂 React，只做「挂载 / 传初始场景 / 把 onChange 抛出去」。
  - `src/views/BoardV2View.vue` + 路由 `/b2/:id`：把老画布的 items **翻译**成元素 —— 文字 / 结论 → `text`；箭头 / 方框 → `arrow` / `rectangle`（老箭头没有 `up` 就按中线水平）；TLC 图 → `image` 用**原始文件**、反应式 → `image` 用**矢量 SVG**（所以放大不糊）；A4 纸 → 一张锁定的白矩形（794×1123 px，0.1mm×0.37795）。表格类块（投料 / 结果 / TLC 判断 / 对比表）**暂时跳过**，页头会写「还有 N 个没搬」。
  - 存储：`boards` 加一列 `scene_json`（`ensureColumn`），`GET /api/boards/:id` 多返回 `scene`，`PUT` 收 `{scene}`。**老的 `items_json` 一个字不动**，两页互切（板页头部「新画布」、新页「回旧画布」）。
  坑：① `initialData.scrollToContent` 在动态 `import()` 场景下不生效 → 在 `excalidrawAPI` 回调里再 `a.scrollToContent(a.getSceneElements(), { fitToContent: true })`；② 保存场景的 `files` 要 `{...迁移时造的, ...api.getFiles()}`——只取 `getFiles()` 时迁移塞进去的图全丢（第一次试运行场景里 4 个元素、0 个文件就是这么来的）。
  验证：临时板（26，验完删）——文字/箭头（带箭头头）/方框/TLC 图都按原位置、原比例落到 A4 白纸上，`scrollToContent` 之后整页在视口里；场景存进 `scene_json`（4 元素）后重开不重新迁移。构建 ：Excalidraw 那几个 chunk 1.8MB / 1.1MB，只在 `/b2/:id` 懒加载；入口 chunk 仍是 266KB。
- **导出全线改「截图 PDF」+ 画布第一轮（任意角度箭头 / 四角手柄 / 撤销 / 吸附）**。
  ① **导出**：用户「不想走会变 CSS 样式的那种 pdf，可以接受压信息，所有导出都是」。`shot.swift` 重写成**多页**（`shot <out> <宽> <snapWidth> <url…>`，`.pdf` 时每张截图铺满一页），`/api/snapshot/pdf` 收 `pages[]`（≤40）；`PrintPanel`（记录两页/三页）、`LabelBatchPanel`（标签多页）、`EditorView` 的汇报卡、板页全部改走它，CSS 末尾追加 `SNAP_NO_ZOOM`（`print.js`，把 `body{zoom:0.7498}` 压回 1，截图才按 794px = A4 出图）。`snapWidth` = 794×2 ≈190dpi。矢量 `print/pdf` 留着但界面不再用。
  ② **任意角度箭头**：原来只有「水平一根 CSS 三角」，现在画成 **inline SVG**（viewBox 用 mm，两端铺满）：`dir` 左右 + `up` 上下决定「尾 → 头」是哪条对角，箭头三角在 mm 空间里算，所以任意角度、粗细、放大都不糊。**老数据没有 `up`** → 按中线水平画（不这么兼容，历史板子里的箭头会全变斜）。
  ③ **手柄**：形状出四角（nw/ne/sw/se）、块和文字出左右两个（高度是内容撑的，上下拉没意义）。`startDrag(ev, it, mode, corner)`，`applyMove` 里按方位算 x/y/w/h；从左上/右上拉时 x/y 跟着走。
  ④ **撤销 / 重做**：整份快照栈（`undoStack`/`redoStack`，各 80 步），挂在 items 的 deep watcher 上、**400ms 归组**——一次拖动 / 连续几下键盘算一步；`restoring` 标记防止恢复本身入栈；⌘Z / ⇧⌘Z + 头部两个 ↶ ↷ 按钮。
  ⑤ **吸附**：除了纸边/纸中线，还能贴**别的块**的左中右、上中下（4.5mm 内取最近），出竖 / 横两条参考线（`.board-guide.is-h` 新加）。工具条的方向按钮改成 ⇄ / ⇅ 两颗。
  坑（**记一下**）：手柄名是方位（'ne'/'sw'…），第一版用 `corner.includes('r') / ('b')` 判断方向，'se' 里根本没有 'r'，结果拖角完全不动、查了半天——现在改成 `endsWith('e') / startsWith('n')` 这类方位判断。
  验证：临时板（24，验完删）——选中箭头出现 4 个手柄；拖 se 角 (+140,+170) 后 `width:190mm / height:169.6mm`、`svg viewBox 0 0 190 94.8`、line 从 (0,0) 斜到 (187,93)（任意角度成立）；⌘Z 回到 190×94.8、⇧⌘Z 又回到 169.6（撤销/重做对）；拖动方块时出现竖参考线、松手 `left:0mm`（吸到纸左边）；截图 PDF 两页测试 MediaBox `595.5×842.25`、内容正着。
- **排版板导出改成「截图做 PDF」+ 另给 PNG**（用户：「pdf 导出感觉不是特别需要了……那个 pdf 导出好像会出问题，感觉截图做成 pdf 更好」）。
  矢量那条路（`print.swift` 的 `createPDF` + PDFKit 合并）在板页上不稳，干脆不用了：
  ① `shot.swift` 加了一种输出——`out` 以 `.pdf` 结尾时，把**整页截图铺满一页 PDF**（页面尺寸按 CSS px 折 pt：A4 竖 595.5×842.25、横 842.25×595.5），另收一个 `snapWidth` 参数按像素出图（A4 宽 794 → 1588 = 2 倍 ≈190dpi，2382 ≈288dpi）。
  ② 两条新路由 `POST /api/snapshot/pdf`（截图铺满一页）/ `POST /api/snapshot/png`（多收 `snapWidth`），`api.js` 里加了 `snapshotPdf / snapshotPng`（共用 `binary()` 助手）。
  ③ 板页：`snapDoc()` 用 `boardHtml()` 出整页 HTML + `SNAP_CSS`（BOARD_CSS + 清边距，**不带 `body{zoom:0.7498}`**——那是给 595px 打印视口缩页的，截图按 CSS px 出图），宽度按纸张算（竖 794 / 横 1123）；「导出 PDF」= 2 倍像素铺满一页，「存图」= 3 倍 PNG。
  坑：**CGImage 画进 PDF 时别再翻**——按老经验 `translate + scale(1,-1)` 翻了一次，结果整页倒着（实测 `ctx.draw(cg, in:)` 直接就是正的）；另外 `shot.swift` 有缓存二进制（`.cache/shot*-render`），改了源就得把文件名换一个，否则还是旧行为（这次换成 `shot3-render`）。
  验证：`node` 里直接 import `src/lib/board.js` 造一张板 → 打这两个接口：PDF 200 / 80KB / MediaBox `595.5 842.25`（横版 `842.25 595.5`）、PNG 200 / 2382×3369；`sips` 转出来的 PDF 截图与 PNG 的排版一致、字是正的；UI 里点「导出 PDF」拿到 `PDF 好了（截图铺满一页）` 提示（临时板 23，验完删）。
- **排版板：框选 + 多选（PPT / ChemDraw 那种）**（用户：「需要框选工具，有类似的轮子吗」）。
  **结论：没有直接用现成库**——`selecto` / `moveable`（daybrush）确实是专门做这个的轮子，`fabric.js` / `konva` / `tldraw` 也能，但这块画布是「HTML 块 + 0.1mm 坐标 + 整纸 `zoom` + 内容统一走 `itemHtml()`」，换成 canvas 框架等于把渲染层重写（还会跟导出 PDF 那条路分叉）。所以按现有 mouse-event 体系自己写，一共 ~120 行。
  ① 选中从「一个 id」改成**一组 id**（`selIds`）：`isSel(it)` 给模板挂 `.is-sel`，`selItem` 只在恰好选一个时才有（缩放手柄也只在这时出现），`selItems` 给多选操作；`clearSel / selectOne` 收口。
  ② **框选**：纸面空白处 `@mousedown.self="onPageDown"` 起橡皮筋（`.bd-marquee`，`position:fixed` 贴鼠标的虚线框，挂 body），命中**按每块的真实 DOM 矩形**比——块的高度是内容撑的，只有 `getBoundingClientRect` 量得准；Shift 框选 = 加选；点一下空白 = 取消选择。
  ③ **整组操作**：多选里拖其中一块 → 整组一起挪（`dragGroup` 记每块的 `el` 和原坐标，拖动期间只改各块 transform，松手才写 left/top）；`clampDelta()` 把整组当一个矩形夹边界（别把组拉变形）；置顶/置底/⌘D 复制/Delete/方向键都支持整组。
  验证：临时板（22，验完删，塞了方框 / 箭头 / 远处文字三块）——框住前两块，`.is-sel` = 2、工具条显示「2 块 置顶 置底 复制 删除」；拖其中一块 +60/+40px，两块都跟着（15mm→40.6mm、y 同步 +17.1mm），第三块没动；⌘D 后 3→5 块且新的 2 块被选中，Delete 后回到 3 块。
- **排版板：工具改成「先拿在手上，再在纸上点 / 拖」（像 ChemDraw 的画布）**（用户：「点击那些工具不是马上添加，是鼠标在页面点击之后才能加，然后可以控制箭头位置什么的」）。
  ① **落笔状态**：`tool` 存当前拿着的工具（`'' | text | concl | arrow | box`），点 `＋文字 / ＋结论 / ＋箭头 / ＋方框` 只是 `armTool(kind)`（再点一次 / Esc / 右键收笔）；拿在手上时按钮 `.is-on` 高亮、标题右边出一句提示（`TOOL_HINTS`），整张纸 `.is-armed` 变十字光标（纸上的块也跟着变，不然看不出在落笔状态）。
  ② **画的关系**：`.board-page` 上挂 `@mousedown.capture="onDrawDown"` —— 落笔时把 `mousedown` 在捕获阶段吃下来（`stopPropagation`），块自己的拖拽 / 选中一律不触发。按下记起点（画布单位），拖到哪儿画到哪儿：**箭头**按横向拖的距离定长度、按拖动方向定箭头朝向（往左拖就是 `dir:'left'`、箭头在左头），**方框**按拖出的矩形定位置和长宽；**点一下不拖**（位移 < 1.2mm）就给默认大小（箭头 150mm / 方框 140×60mm）。文字和结论就是点一下落在点上。
  ③ **草稿**：拖的过程中先按 `itemHtml` 渲一块 `.is-draft`（透明度 .62、`pointer-events:none`），松手前就能看出粗细和朝向；松手才 `push` 进 `items`（防抖 700ms 自动存照旧）。工具**用完不收笔**，可以连着画好几根，Esc / 右键 / 再点按钮才收。
  坑（**这个必须记住**）：Safari 里 `zoom` 元素的 `getBoundingClientRect()` —— **位置要再乘一次 zoom、尺寸也是乘 zoom**（实测 zoom .619 时 `rect.left` 1170、纸上真实左边 724 = 1170×.619；`rect.width` 794、可视 491 = 794×.619）。`pointAt()` 里写 `(clientX - rect.left * zoom) * unitsPerPx()` 才对；只减 `rect.left` 会让整笔偏移好几百像素（第一版就是这样，箭头落到了纸外）。用 `elementFromPoint` 扫纸的真实边界核对过。
  验证：临时板（20、21，验完删）——点工具后按钮高亮 / 提示在 / 纸变十字光标；按住 200px 往左拖，出来的箭头 `left:40.5mm / width:85.4mm` 与按几何算的 40.5 / 85.5mm 一致，箭头头在左端（截图里对着按下点 / 松手点画的红蓝标记核过）；拖矩形出方框、点一下出默认大小的文字；Esc 之后提示和高亮都消失、光标回 `auto`。
- **排版板素材栏：搜记录里的字 + 悬停预览**（用户：「需要搜索内部文字，然后悬浮在某个胶囊或者图片上就能查看」）。
  ① **搜索**：抽屉头加 `.searchbox.bd-q`（复用中栏列表那个），`bdQ` → `q`；`hayOf(e)` 把「编号 / 题目 / 描述 / 底物 / 产物 / 分类 / 类型 / 溶剂 / 温度 / 试剂名 / TLC 注 / 详情正文」拼一串小写再 `includes`。**试剂名从 `reagent_sig` 拆**（列表接口没有 `reagents`，sig 是 `role:名字:当量:…|…`，取第二段）；**详情正文**（`procedure` / `workup` / `characterization` / `conclusion` / `notes` / `tlc_note` / `addition` / `steps_json`）要靠 `expCache`，所以输入后 220ms 补一把 `ensureExp`（`ensureExp` 现在按 id 去重 in-flight，边敲边搜不会一轮轮重发）。命中的不是编号 / 题目时，`hintOf(e)` 在编号下面标一行「结论 · …预搅拌30min以上」。
  ② **悬停预览**：胶囊 / TLC 小图 `@mouseenter` → 170ms 延迟后在素材栏右边弹 `.bd-peek`（`pointer-events:none`，纯看不吃点击；`@scroll` / `mouseleave` 收掉），标题是「编号 · 块名」，内容**还是走 `blockHtml`**（详情没到先给「读取中…」，别拿列表那份去画成「投料表是空的」）；块按真实毫米宽排完再 `zoom` 到卡片宽度（`peekZoom`，反应式和对比表不缩）；TLC 那张**不设卡片宽度**、让图自己定宽（`max-width:300px; max-height:56vh`）——踩过：写死 420 宽时竖构图板子只占一小条、右边一片白。
  坑：`img` 有一条全局规则带 `max-height:142px`，`.bd-peek-img` 得显式盖掉（`max-width/max-height` 都要写，只写一个会被裁成 60px 宽）。
  验证：临时板（id 19，验完删）搜「LAH」命中 1/9 并标出「试剂 · …LDA LAH THF」；搜「预搅拌」（只在 SJ-2-2 的结论里）命中 1/9，说明补拉详情那条路通了；悬停「投料」「结果」「条件」三种胶囊各有预览，TLC 小图出大图；1440×900 截图核对。
- **排版板：素材搬到页面级左栏 + 收集工具上顶**（用户截图圈着抽屉左边那片空地说「素材的话放在侧边栏，然后一些工具就放在内容区的顶部」）。
  ① **`.board-drawer` 从 `.inner` 里搬出去**，跟导轨并排：`flex: 0 0 288px`、通高、纸白底 + 右边一条 `--line` 淡分界，内部拆成 `.board-drawer-top`（「素材 · N 条记录」+ 对比表… / 成组摆放…）和 `.board-drawer-body`（自己滚）；`.board-single` 改成 `display:flex; padding:0`，留白挪到 `.board-single > .inner`（`34px 48px 16px`）。原来抽屉只有 196px 挤在内容区里，胶囊老折成两行、纸也被压扁；现在 288px 一行排得下（字号顺手从 10.5 提到 11–13，TLC 小图 38 → 46）。
  ② **收集工具（＋文字 / ＋结论 / ＋箭头 / ＋方框）从抽屉底部挪到内容区顶部**：`.board-head` 加了 `display:flex`（以前 `.page-head` 压根不是 flex，那些按钮其实是左对齐掉在说明下面一行），右边 `.board-head-acts` 两行——第一行 已保存 / A4 / 100% / 导出 PDF / 删除，第二行 `.board-palette` 那四颗。**不额外占一行高度**（正好顶在左边说明那两行的高度里），纸不会被挤小。说明文字顺手删掉了「（靠边 / 居中有吸附）」「拖右下角改宽」，不然和右边工具撞成两行。
  ③ **板页只留右边那条 `.doc-grip`**：内容区贴到素材栏边时，左边那条 34px 判定区会压在胶囊上抢点击，板上直接 `display:none`（双击右边那条一样回默认宽度）。
  坑：`.mv` 覆写 `BoardView.vue` 时报 `set owner/group: Operation not permitted`（外置盘），内容其实写进去了；`evaljs` 返回 Promise 会报 `unsupported type`，要测点击后的 DOM 就改用 `.cache/jssnap` 的 seed 里点、等 3 秒截图。
  验证：临时板（id 18，验完删）点「＋文字」「箭头」都能落到纸上、颜色条/粗细/方向都出得来，点素材胶囊能加块（`elementFromPoint` 命中 chip）；1440×900 与 1180×720 两个宽度截了图；用户板 16 只读、7 个块没动。
- **设置页侧边栏「更像侧边栏」+ 功能搜索**（用户：「更像侧边栏一点吧，然后加上功能搜索」）。
  ① 样子收敛到导轨那套语言：模块条目 13px、当前项 `#eae7e1` 实底 + 500 字重（原来是纸白卡 + 投影，看着像浮在内容上的卡片，没有「栏」的感觉）；侧栏头里塞了搜索框（`.searchbox`，跟中栏列表同款）。
  ② **功能搜索**：`SET_SEARCH` 是一张「设置项 → 模块 + 锚点」的索引（记录本标题 / 编号前缀 / 局域网 / 备份 / 课题分类 / 快捷键 / 书签预览 / 显示哪几块 / 块里的功能 / 反应式条件格式 / 挂几张板 / 用量小数位 / 常用选项），`kw` 里放英文别名。输入就先把侧栏换成命中列表（每条两行：设置项 + 所属模块），点一条 = **切到那个模块 + 滚到那一行 + `is-flash` 闪一下**（1.4s）。
  行上加了锚点 `set-blocks` / `set-fx` / `set-scheme` / `set-tlc-n` / `set-decimals` / `set-quick`（`scrollIntoView({block:'center'})`，滚动容器是 `.editor`）。
  验证：输 `tlc` 命中「结果表最右那格 · 挂几张板（记录页）」，点它 → 模块切到 05 记录页、页面滚到那一行；搜「备份」「产率」「编号」也各有命中；不输入时侧栏回模块列表。
- **设置页的二级侧边栏改成真的中栏**（用户：「这个二级侧边栏不要属于内容区域，干脆直接做成二级侧边栏，类似化合物或者实验侧边栏」）。
  上一版是塞在内容卡片里的一列字（sticky 的 `.set-nav`，还带灰底），看着像内容的一部分。现在整页换成 `.panes` 布局：
  **左边 `.listpane`（bone 底 + 右分隔线 + 自己滚，宽 208px）**，头是 serif 的「设置」，下面一列模块（编号 mono + 名称；当前块是**纸白卡 + 淡投影 + 强调色编号**，跟中栏列表的当前条一个调子）；
  **右边 `.editor > .editor-inner`**（跟别的页面同一套纸面留白），页头换成当前模块的名字 + 说明。`DocGrip` 从这个页面拿掉了（panes 布局不需要拖内容宽度）。
  窄屏（≤900px）：侧栏变成上方一条（标题 + 横向胶囊），正文在下面。
  验证：1400px 下左侧是独立的一栏（跟「实验记录」那根一模一样，只是窄）、模块切换只换右半边；880px 下侧栏收成顶部胶囊行。
- **「TLC 那列开关」和「挂几张板」合并成一个控件**（用户截了设置页那两行：「这两个是不是有点功能重复了」）——确实重复：关掉列时张数无意义，张数 > 0 又暗含列存在。
  改法：删掉 `SHEET_FX` 里的 `resTlc`（不再按记录类型各记一个开关），`tlcN` 的取值范围放到 **0–3**：**0 = 不挂这一列**、1–3 = 挂几张；设置页那一行改叫「结果表最右那格 · 挂几张板」，胶囊 `不挂 / 1 张 / 2 张 / 3 张`（`TLC_N_LABEL`）。`ResultBlock` 的 `showTlc` prop 去掉，`hasTlcCol = tlcMax > 0 && tlc.length`。
  验证：`tlcN = 0` → 结果表表头没有 TLC、缩略图 0 张；`= 2` → 有 TLC 列、2 张；设回 `1` 后 1 张。
- **设置页分模块 + 二级侧边栏**（用户：「设置这边开始有点复杂了，可以分模块然后做二级侧边栏」）。
  原来七张卡一竖排滚到底。现在左侧一列模块（`.set-nav`，sticky，纸面滚它不动），右侧只渲染当前那一块（卡片 `v-if="mod === 'xx'"`）：
  **01 记录本**（记录本信息）/ **02 数据与备份** / **03 课题与分类** / **04 界面**（快捷键 + 书签悬停预览）/ **05 记录页**（记录页显示 + 常用选项）。
  卡片上原来那些 `01`–`07` 大号数字去掉了（侧边栏已经编号，留着会跳号），页头那句说明改成**当前模块的说明**（`SET_MODS[].desc`）。
  当前块存 `uiprefs` 新键 `setMod`（服务端 `UI_PREF_KEY_RE` 同步加了）；**`onUiMerged` 里要再读一次**——bootstrap 的合并比组件 setup 晚一拍，
  不重读的话刷新后总是停在默认那块（踩过：本地缓存明明是 `page`，界面却回「记录本」）。
  窄窗口（≤900px）侧栏收成一行胶囊（`border-radius: 999px`），避免挤掉正文。
  验证：五个模块点着都能正确切换、内容只挂当前那块（`.set-nav-item.is-on` + 对应卡片），刷新后停在上次的模块（`localStorage` 与服务器 `ui_prefs.setMod` 一致）；880px 宽下侧栏变成横向胶囊、正文铺满。
- **反应式条件排版做成「格式」可选项：设一个，不满足就自动退到另一个**（用户：「设置一个格式，然后如果不满足这个格式的话就默认到另一个格式，这个格式也可以到模块定义那边」）。
  三种格式，全局一个（不分记录类型，整本子长相要一致）：
  `auto`（默认）——先按**单行**排，那一行字超过 **430px** 就退回**两行**（再宽整张图会被拉长、结构被缩小）；
  `single`——永远单行，箭头跟着字变长；
  `wrap`——最多两行（每行 340），箭头短、结构大。
  `composeChainSvg({ stages, background, fmt })` 多收一个 `fmt`；实现就是两套 `caps` 预算：`oneLine() = caps(above, 1, ∞)`、`twoLine() = caps(above, 2, 340)`，`auto` 量完 `widest(...)` 再决定。
  设置放在**设置页 06（模块定义那张卡）**：「反应式 · 箭头上那行条件」一排胶囊 + 当前格式的说明；存 `uiprefs` 新键 `schemeFmt`（服务端 `UI_PREF_KEY_RE` 加了这个 key，白名单和 `sheetprefs.js` 的 `sheetSchemeFmt` / `setSchemeFmt` / `SCHEME_FMT_OPTS` 一处都不能漏）。
  调用方全传上了：记录页实时那张、生成反应式附件那张、条件筛选清单的组头缩略图、我的筛选表表头；`liveSig` 里加了 `sf`（换格式要重画），`SCHEME_LAYOUT_VER` 3 → 4（老缓存清掉）。
  验证：206（条件那行 ~420px）→ `auto` 与 `single` 都是单行（viewBox 874×262、画到 570×171）；切 `wrap` → 两行（768×282、画到 570×209），第 1 页 `scrollHeight - clientHeight` 都是 0；设回 `auto`。
- **反应式铺满格子、条件强制单行、空白收紧**（用户：「条件单行，不要超出箭头，左右间距空白不要太大，不要缩成一小块、空白尽可能少，宽松一点但不要太散」）。
  量出来真正的毛病在 CSS：`.scheme-live svg` 是 `max-width:100% + max-height:190px + width:auto`，**高度先撞顶**——206 那条的图自然比例 710×290，被压成 465×190 塞在 572 宽的格子里，**左右各空 53px**（就是「缩成一小块 + 左右空白大」）。改成 `width:100%; height:auto; max-height:240px` → 570×171，宽度吃满、高度还矮了 19px（第 1 页更宽松）。打印那份 `max-height` 保持 190 不动（打印恒 2 页是硬规矩）。
  图内部（`lib/scheme.js`）：① **箭头上那行条件永远一行**——`above = caps(st.above, 1, 1e6)`，不再按 360 预算折两行；`MAX_ARROW` 提到 680、只当极端长的兜底；② **箭头跟着字长**：`arrowLen = max(110, 字宽 + 50)`（两头各留 25px，字绝不会画出箭头），节点宽 = 线长 + 26（原来是 `max(arrowLen, capW) + 26`，字贴着箭头边缘）；③ 空白收紧：`PAD 12→8`、每个分子自带的透明边 `EDGE 10→6`，`GAP 12→14`（结构之间略松一点，别太挤）。
  `SCHEME_LAYOUT_VER` 2 → 3（启动清 `scheme_cache`，否则老图继续贴）。验证：206 单段 → 图 570×171（格子 572），条件「Pd(OPiv)₂ (10 mol%), CsOPiv (10 mol%), [L], HFIP (2.0 eq)」一行落在箭头里、两侧各留 ~25px；287 两步反应 → 1157×262 缩进 570 宽、两根箭头的条件各自单行；三条记录第 1 页 `scrollHeight - clientHeight` 都还是 0。
- **变量行的数字跟投料表对齐**（用户截着 变量 [L] 那两行：「需要和投料表里面的接近一点，字体什么的还有格式」）。
  量出来差的正是四样：投料表那几格是 `<input class="n">` = **SF Mono / 11px / 500 / 强调色 `rgb(124,51,21)` / 右对齐 / `padding 4px 4px 4px 6px`**；
  变量行的 `td.n` 是 **11.5px / 400 / `--ink-4` 灰**（看着像「没填」），当量那格 `.cond-eq` 又是 SF Pro 12.5px 深色，名字格比上面小一号、td 内边距也差 1px。
  改法（末尾追加一段，不动原来那几条）：`tr.rt-var td.n` 对齐成 mono 11 / 500 / 强调色 / `0 3px`；`var-amt` 给 600（跟投料表「用量」一样粗）；`.cond-eq` 也按 `.n` 排（mono 11 / 500 / 强调色 / 右对齐）；`.cond-in`（名字）12.5px、内边距 `4px 6px`；`tr.rt-var > td` 左右各 3px。
  「—」不能跟着变强调色 —— 模板里改成 `<span class="var-na">—</span>`，单独压成 `--ink-4`、字重 400（跟溶剂行那个 — 一个调子）。
  验证（`getComputedStyle` 一行行量）：变量行的 MW / 当量 / mmol 现在都是 `SF Mono 11px 500 rgb(124,51,21)`、`padding 0 3px`，量与名字也对上了；截图里两行跟上面 HFIP / dioxane 那两行的数字粗细、颜色、右边距看着是一条线。
- **设置页 07「常用选项」：内置那几条也能删、也能挪了**（用户看着那一排 `−78 ℃ … 回流` 问：「要不内置也可以删？」）。
  以前内置的在 `lib/ui.js` 的 `QUICK` 里写死，设置页只给「只显示」，自己加的才带 `‹ › ×`；现在整行就是**一份完整列表**：
  动过之后存 `quickFull:<字段>`（连内置一起，删掉的就不在里面），读的时候它优先于「内置 + 以前自己加的」旧的 `quick:<字段>`；
  设置页多一颗「恢复默认」（`items: null` 删掉 `quickFull`，就回到内置那几条）——动过才出现。
  ① 服务端 `PUT /api/quick` 多收 `full`：`full:true` 写 `quickFull:<字段>`（**空数组也照存**，用户可以把一行删光），`items:null` 才是删掉这一份；
  ② `store.js` 新增 `quickFull(field)`（`null` = 没动过）/`quickList(field)`（完整列表，前端所有下拉都读它）；
  ③ `CondRow` 的候选和下拉里的 × 全改成 `quickList` + `full:true`（内置的也能在记录页就地删掉）；④ 设置页那排 chip 不再分「内置 / 自己加的」，一律带 `‹ › ×`。
  验证：删掉「时间节点」里的 **30 min** → `quickFull:duration` 落盘且列表里没有它、设置页出现「恢复默认」、其余四行照旧（没有 reset 按钮）；点「恢复默认」→ 该键被删、30 min 回来、按钮消失；`quick:temperature` 里自己加的「110 ℃」等旧数据不受影响（读路径会把它并进来）。
- **白边这轮翻回来了：定宽盒子 + 图注按盒宽排**（上一轮把盒子改成 `fit-content` 跟着图缩，用户看了实拍：「感觉还是允许白边吧，图注被裁剪掉了」）。
  窄板（562×1330，宽高比 0.42）跟着缩到 60px 宽时，下面那行图注「预搅拌时间不够」被输入框裁掉一半 —— 图注比板子宽是常态（「和氢化环化对比」7 个字就 63px 起）。现在 `.sec-tlc .tlc-shot.has-cap` 定宽 **104**、图 `width:100% + height:142 + object-fit:contain`（居中、两侧留白），图注 `width:100%`；照片 `.sec-shots` 同规定宽 **124**（文献图 200），打印高度 TLC 104 / 照片 120 不变。
  量过：129 那 5 块板和 5 条图注都是 **104 / 102px**，`scrollWidth === clientWidth`（一个字都没被截），第 2 页纸张仍 `over=0`。
- **条件组「变量」那几行的试剂名也能查分子量，查到的自动落进试剂库**（用户截了「变量 [L] Entry 1 RuPhos / Entry 2 Dcpf」：「这边也要可以查询，如果查不到就自己去找网站关联上」）。
  原本这两行只有本地字典（化合物库 → 试剂库）能找到 MW 才显示；而**变量行里的试剂名不在投料表里**，保存时不会走 `touchReagentLib`，所以永远不会进试剂库、也就永远查不到（RuPhos 恰好以前在投料表用过才有数，Dcpf 一直 `—`）。
  改法：① **服务端 `verifyReagent` 补了「库里没这条就插入」**——查到了才落一行进 `reagent_lib`（带 role、MW、密度、`checked_at`/`ok`），查不到不落（免得堆一堆空条目）；`POST /api/reagents/verify` 多收一个 `role`，记录页把变量槽的组分名（配体 / 催化剂…）报上去，试剂库里就归到对的一组。② **前端 `EditorView`**：抽出 `mwOfName(name)`（化合物库 → 试剂库）给 `varInfo` 和查询共用；`lookupVarName(name, {force, role})` 打 `/api/reagents/verify`，成功后 `loadBoot()` 重读字典 → 那一行的 MW / mmol / 用量 立刻算出来；变量值**停下来 900ms 自动查一次**（只在本地确实没有 MW、名字 ≥2 字时发请求），表里还留一颗小按钮（`查 MW` / `查中…` / `查不到`，红色、点了强制重查）可以手动触发。
  验证：`POST /api/reagents/verify {name:"XPhos"}` → `ok, mw 476.72` 且 `reagent_lib` 多一行（清理掉了）；假名字 → `miss`、库里不落行。打开 SJ-2-8（206）后两行自动关联上：**RuPhos → 456.54**、**Dcpf → 578.57**（都是「配体」，PubChem 里 Dcpf 是 1,1'-双(二环己基膦)二茂铁），表里 Entry 1 变成 `456.54 / 20% / 0.04 mmol / 0.0183 g`、Entry 2 `578.57`，行高仍是 26 / 27px。试剂库里也出现 RuPhos（组分 配体、ρ 1.26、用法签 20%×6）。
  坑：`watch` 的 getter 在 setup 里**立刻跑一次**，我第一版把它写在 `condVars` 之前 → TDZ 报错、变量行整块不渲染（页面其余部分照常，截图看不出来，靠 `document.querySelectorAll('.rt-var').length` 才发现）；移到 `condVars` 之后就好了。
- **图片盒子跟着图自己的比例走，去掉那圈白边**（用户截了第 2 页的 TLC 区：「这种图片什么的尽量不要白边」）。
  成因有两层：① `TlcStrip` 里照片 / TLC 的盒子都是**写死宽度**（`.sec-shots` 124px、我上一轮给 TLC 图注那版 112px）配 `object-fit: contain`，竖长条或横长的图就只能在框里居中留白——实测他这块板子是 562×1330（宽高比 0.42），塞进 112×142 的框里左右各留 26px 白；② 图注 `width: 100%` 让输入框**自带的 20 字符固有宽度（123px）**参与了 shrink-to-fit，把 60px 宽的板子撑成 123px 的白框（量出来 `fig=125 img=60` 才发现的）。
  改法：盒子只给「最大」尺寸，`display: block; width: fit-content; overflow: visible; background: transparent`，图 `height` 定住（TLC 142 / 照片 164 / 文献 140）、`width: auto` 按比例长，图注 `width: 0; min-width: 100%`（百分比不参与 shrink-to-fit，最后按父宽算）；打印另给一套（TLC 104 / 照片 120）。`@media print` 里那条 `.sheet .tlc-shot{height:116px}` 的硬高度照旧要 `height:auto !important` 顶掉，否则图注被裁。
  验证（只读看 129 / 182）：129 那 6 块板（74×167 到 84×168）和 2 张照片（109×167 / 132×167）现在都贴边、没有白圈，宽度各不相同、高度一致；182 那块 562×1330 从「112×142 里留一圈白」变成 `fig=62 img=60`（`getBoundingClientRect` 量的），第 2 页纸张 `scrollHeight - clientHeight = 0`。
- **结果表那几列可以关、TLC 那格能放 1–3 张**（用户：「这边那个 tlc 缩略图可以自选放置多少吗，然后结果那个字段也可以选择性显示」）。`SHEET_FX`（设置页 06 第三层，**按记录类型各记一套**）新增三条：`resAppear`（性状列）/ `resDrEe`（dr·ee 列）/ `resTlc`（TLC 板图列），默认全开；`ResultBlock` 多收 `showAppear` / `showDrEe` / `showTlc`，`<colgroup>` 的 `<col v-if>` 必须跟着一起挂（只挂 `<td>` 会错位）。张数是**全局一个数** `sheetTlcMax`（`uiprefs` 新键 `tlcN`，1/2/3，服务端 `UI_PREF_KEY_RE` 同步加了 `tlcN` 和之前漏掉的 `sheetFx`），设置页 06 用一排 `qchip` 选；`ResultBlock` 里 `refShot` 换成 `refShots`：明确引用的那张排第一，其余按 id 新→旧，`slice(0, tlcMax)`，那一列宽度按张数算（`n*28+10`）；每张各点各的看大图，「换」还是那个挑板弹窗（现在语义是「先挂哪张」）。验证：把「试反应」那一套的 性状 / dr·ee 关掉、`tlcN` 设 2 → 结果表只剩 产物名称 / MW / 质量 / 产率 / TLC，最右那格两张缩略并排；清掉测试偏好后回到 5 列 + 1 张（测试只写浏览器缓存，服务器的 `ui_prefs` 事后核对过没被改）。
- **第 2 页 TLC 板图能写图注 + 大图上能批注**（用户：「第二页那个 tlc 也需要图注，然后展开图可以加批注什么的吗」）。
  ① **图注**：`TlcStrip` 早就带 `captions` / `onCaption`（照片、文献图在用，注释里写着「TLC 不写」），这次把 TLC 也接上：`EditorView` 那段传 `captions` + `cap-placeholder="图注，如 2 h / 对照"` + `:on-caption="saveCaption"`，存进 `attachments.note`（跟照片同一份，`PUT /api/attachments/:id`）。**板子跟着长大**：base 的 `.tlc-shot` 是 `92×132 + overflow:hidden` 死高度，图注会被裁掉，所以 `.sec-tlc .tlc-shot.has-cap` 改成 `112px` 宽、`height:auto`、`overflow:visible`，img `112×142`、图注 `112px` 宽 9px 小字（96px 时占位文字被截得只剩半句）；打印另给一套（`height:auto !important` + img `104px`），比原来的 116px 还略矮，第 2 页没变高。
  ② **批注**：`FilePreview` 多收 `expId` / `category`（传了 `expId` 才有「批注」按钮，化合物页那种没有，保持原样）。点「批注」→ `.fp-shot` 里铺一张绝对定位的 canvas，红笔（`#c0392b`，2.4px）自由画圈 / 划线；笔画存**归一化坐标**（0–1），窗口缩放、换设备都不跑位；「撤销 / 清空 / 存成新图」。「存成新图」= 把原图和笔画合成一张：`canvas` 按**原图原始尺寸**铺（`k = naturalW / 显示宽`，线宽也跟着乘，另加 1.6px 下限——几十像素宽的小截图按比例算出来不到半像素）、`toBlob` → `FormData(file, category)` → **`POST /api/experiments/:id/attachments`**，名字 `原名-批注.png`（原图是 JPEG 就存 JPEG q0.92，否则一张 90 KB 的手机照会变成 1 MB+ PNG，排版板和 PDF 都要吃这个体积）。**原图一个字节不动**：合成图就是一张普通附件，打印 / 排版板 / 汇报卡 / 手机版全都不用改；`@saved` 让 `EditorView.refreshAttachments()` 刷一遍，新图立刻出现在 TLC 里（也立刻成为结果区那格的默认板）。
  ③ **批注时把图放大**：小截图（TLC 板常常只有 84px 宽）按原尺寸画根本圈不准，所以 `pen` 打开时弹窗固定 `min(620px, 92vw)`，并把 `.fp` / `.fp-shot` 从 `width:fit-content` 顶成 `100%`、img `width:100%`（`.fp.is-image` 那条是 shrink-to-fit，不改它 img 的 100% 也是缩着的，踩过）。
  验证（只读用户的 129 / 182，临时附件与文件都已删干净）：画一个圈 + 一条线 → 画布上有像素（737）、工具条出来、点「存成新图」后附件数 +1；合成图取回来与原图**同尺寸**、红笔位置对得上（84×168 那张、1200×1600 的 TLC 照片都试了）；JPEG 原图存下来 176 KB（PNG 版本 1.17 MB）；图注写进 `attachments.note` 后页面上真的显示，清掉后回到占位文字；第 2 页纸张 `scrollHeight - clientHeight = 0`（图注没把它顶出去）。
- **结果表最右一列挂 TLC 板图；「TLC 判断」五档和「选择性测定」两行撤掉**（用户截了结果区圈了三处：「放在这个里，然后这些好像不是很必要」，追问后回「直接收掉了，应该不需要这个，加了之后就太繁琐了」）。
  ① **板图进表格**：`ResultBlock` 结果表加一列 `TLC`（`<col class="r-tlc">` 40px / 窄窗口 36px），格子里是 26px 高的板子缩略（`box-shadow: 0 0 0 1px var(--line-2)` 当细边），**点开就是大图**（原来那个 `FilePreview`），多张板时格子右下角**悬停**出「换」（`.tlc-mini-swap`，`opacity 0 → 1`，`noprint`），开原来的 `.tlc-pick` 弹窗挑。**没引用过 `tlc_shot_id` 就默认最新一张**（`id` 最大）——空着一格等用户先点「选」太啰嗦。**这条记录一张板都没有时整列不出现**（`v-if="tlc.length"` 同时挂 `<col>` / `<th>` / `<td>`，否则所有人白搭 40px 宽）。多步记录只在最后一行挂缩略（板是整条记录的，不是某一步的）。
  ② **两行撤掉**：结果表下面那行「TLC 判断」五档胶囊（上一轮刚加的）、以及「选择性测定」那行（ee / 方式 / 手性柱 / tR，原来由设置页 06 的 `sel` 开关管，顺手把 `SHEET_FX` 里那条也删了，免得留一个点了没反应的开关）。**数据列一个没删**：`tlc_verdict` / `ee_pct` / `sel_method` / `sel_condition` / `sel_rt` 还在库里、`EXP_COLUMNS` 里、导出里，排版板的「TLC 判断」块和对比表那一列照旧读它（现在没人往里写，所以板上是空/`—`）。产率格的「待测」占位跟着撤了（它靠 `tlc_verdict` 触发）。
  ③ **踩的坑（花了不少时间）**：`refShot` 里写 `props.tlc.reduce((a, b) => Number(b.id) > Number(a.id) ? b : a, null)` —— 种子是 `null`，**第一次回调就读 `a.id`** → `TypeError: null is not an object`，而这个错是在 computed 里、渲染时抛的，**生产构建下整块 `.res-table` 静默消失**（没有红字、没有 toast，页面其余部分照常），一开始误判成「块开关被关了」。正确写法 `(!a || Number(b.id) > Number(a.id) ? b : a)`，种子也能用 `tlc[0]`。定位办法：临时加一个 `try/catch` 的 computed 把 `e.message` 写进 `window.__dbg`，再用 `.cache/evaljs` 读；`console.error` / `app.config.errorHandler` 都抓不到它。A/B 靠 `git stash` + 只改一个文件 + `npm run build` 二分（`document.querySelectorAll('.res-table').length` 一句就够）。
  验证（只读看用户记录，测试用的附件行和文件都已删干净）：SJ-2-6（1 张板）→ 结果表 8 格、最右一格是 `1000051760.jpg` 的缩略；SJ-2-7（1 张）同上；SJ-2-2（2 张）→ 缩略是最新那张、悬停出「换」、弹窗 2 个选项、点缩略 `.fp-img` 的 `src` 就是 `/api/files/98` 那张；SJ-2-12（无板）→ 表头回到 7 列、没有空列；1280 宽下表格 `scrollWidth - clientWidth = -1`（不外溢）；结果块高度 81px → 83px（第 1 页余量没变）。

- **「单击还是进光标」的根治：让输入框平时点不到**（用户又截了一张：单击后那一格真的拿了焦点、带上了聚焦边框）：`mousedown` 里 `preventDefault()` 在 Safari 上**拦不干净**（光标照样进去），所以换结构：CSS 给值输入框 `pointer-events: none` —— **鼠标根本命中不到它**（`elementFromPoint` 落在 `SPAN.cond-f-val` 上），自然拿不到焦点、也没有 I 形光标；`mousedown` 改挂在外层 `.cond-f-val` 上：单击 → 开选择，双击 → 程序化 `focus()`（不受 `pointer-events` 影响）。进编辑态用**一个 class**（`editing` ref，双击时设、`@blur` 清）把 `pointer-events` 放开，编辑时才给 `cursor: text`。**别用 `:focus` 干这件事**：WebKit 里 `input:focus` 的 `pointer-events` / `cursor` 算出来还是旧值（实测），`matches(':focus')` 对得上但计算样式不跟。
- **整页禁选字（连 teleport 到 body 的弹窗一起管住）**：「一些不必要选中文字的也禁用好了，但是别影响点击」。原来那条规则写在 `.app` / `.app *` 上，而 Element Plus 的弹窗、胶囊菜单、toast 都是 teleport 到 `body` 的 —— 点开一个菜单在上面拖两下，那一片字照样被选中。改成 **`body { user-select: none }` 一条统管全站**，再把「真该能选」的单独放开：`input / textarea / select / [contenteditable]（含子节点）/ .selectable`（含子节点），以及 **纸面本身 `.sheet` / `.sheet *`**（纸上的编号、分子式、合计、换算算式、备注要能复制走；以前 `.sheet-runner` 这种单类选择器还打不过 `.app *` 的两段优先级，顺手修了）。`user-select` 只管拖选文字、不拦 `mousedown`/`click`，所以按钮、胶囊、卡片、表头照常点。验证（WKWebView 实测计算样式，注意这个 WebKit 里 `.userSelect` 是 `undefined`，要读 `webkitUserSelect`）：`body`/`.app`/`.el-popper`（挂到 body 上的）都是 `none`，`.sheet`/`.sheet table td`/`.sheet input`/弹窗里的 `input` 都是 `text`。
- **条件行的单击落点从「值那一行」放大到「整格」**：用户截了一张「温度那格点开下拉」的图，说「单击非展开箭头区域可能有点不太灵敏，触发区域是不是要大一点」。原来 `mousedown` 挂在 `.cond-f-val` 上，那一行只有 25px 高、右边还占着小箭头，点在**标签**上或字上面一点就整个没反应。现在挂在 `.cond-f`（标签 + 值 + 中间空隙）上，整格四周无死区；菜单/刻度条/小箭头/「变量」小开关各自 `bail`（`.cond-caret, .cond-var-tog, .cond-menu, .ruler-pop`），否则菜单里的 mousedown 会冒上来把菜单在 mouseup 之前关掉、那一下选不中；整格 `cursor: pointer`（值那一行是 `pointer-events:none`，光标由外层给，编辑态仍是 `is-editing` 的 I 形光标）。开菜单的延时 180ms → **130ms**（那 180ms 也是「点了没反应」的一部分），再点同一格 = 收起（以前只会重复设成同一个值）。验证（WKWebView 真实命中测试，`elementFromPoint` + 派发 mousedown）：值上方 1px / 标签行 / 值文字 / 小箭头左边 30px / 格子顶边都是 `open=true`，小箭头是 `open=false`（它靠自己那下 click）、「变量」开关 `open=false`、双击仍是进编辑且不会把菜单又开出来、胶囊菜单里 mousedown 不误关且点一下值到手、刻度条里 mousedown 也照旧不关。
- **刻度弹窗里的「＋ 自定义」挪到右下角、改成虚线小胶囊**：用户截了温度刻度弹窗（红框圈着底部那条 `＋ 自定义`）问「这个位置要不要改一下」。原来它独占弹窗底部一整行、上面还压一道虚线，看着像弹窗里多出来的一块空白；现在跟胶囊菜单**同一套语言**（`1px dashed var(--line-2)` + 圆角 5px + `ink-3`，hover 转强调色），右对齐贴在右下角，分隔线去掉 —— 弹窗也短了约 8px，少压投料表几行。改的是 `.ruler-foot` / `.ruler-add` 那几条（在 `.ruler-*` 那一段里就地改，别再加重复规则），点击行为没动（还是 `emit('add')` → 弹 prompt → `PUT /api/quick`）。
- **「＋ 自定义」两处都能管 + 页面设置改成「浏览器缓存 / 数据库长期存储」**：用户先问「这个自定义什么的，位置要不要改一下」，又说「这些页面什么的按钮，是不是都存到数据库了，就是页面设置」，最后选了「两处都有」+ 自己提的方案「数据库当长期存储、浏览器短期缓存，日常读浏览器，服务器启动/关闭时上传」。
  ① **设置页多了 06 记录页显示 / 07 常用选项**（06 原来就有，只是编号提到明面上）：07 一行一个字段（反应温度 / 时间节点 / 气氛 / 装置 / 光照），内置的只显示、自己加的 hover 出 `‹ › ×`（`‹ ›` 在自己加的那几条里挪位置，顺序就是刻度条 / 胶囊里的顺序），数据还是 `settings` 表的 `quick:<字段>`，跟条件行那个「＋ 自定义」同一份。
  ② **`src/lib/uiprefs.js`（新）**：本地一份 `eln:ui` = `{key:{v,t}}`（头一次跑把老的 `eln:sheet` / `eln:view` / `eln:group` / `eln:peek` / `eln:docw` / `eln:colw:*` 单键搬进来，搬完删掉）。**浏览器是日常读写的那一层（同步、零延迟）**；开本子时 `uiMerge(boot.uiPrefs)` 跟服务器那份**按 key 比时间戳、谁新用谁的**（服务器新的会回灌进 reactive 的 `sheetPrefs` / `peekPrefs` / `store.views` / `store.groups` / `--docw`）；改完防抖 1.2s 推 `PUT /api/uiprefs`，`pagehide` / 切后台再补推一次（`keepalive`）。**「服务器启动/关闭时上传」浏览器是不知道的**，所以换成上面两个等价时机。写一律走 `uiSetIfChanged`——值没变别刷新时间戳（记录页每次打开都会按 `KIND_BLOCKS` 重设「显示哪几块」，不判等就会每开一条记录推一次、还盖掉别的设备更新的那份）。
  ③ **服务端**：`settings` 表一个 `ui_prefs`（同一份 JSON），`PUT /api/uiprefs` 按 key 合并（白名单 `view|group|sheet|peek|docw|colw:<表名>`，单值 ≤20 KB、最多 40 个 key），bootstrap 多返回一个 `uiPrefs`。
  **当前课题 `eln:project` 故意不同步**：那是「这台机器上我正想看哪个课题」，被别的设备改掉很怪。
  验证（WKWebView + 临时记录 + 直接查库）：`PUT /api/uiprefs` 白名单外的键不认、`t` 小的不覆盖大的、`t` 大的覆盖——都对；页面上点「表格视图」→ 本地 `eln:ui` 立刻有 `view`、`pagehide` 时发出的正是 `PUT /api/uiprefs`（`keepalive:true`）、库里落盘；换一个全新 profile 打开 `#/list` → 直接是表格视图（说明合并下行也通）；设置页 07 卡点 `‹` 顺序真改了（库里 `["60 ℃","45 ℃"]`）、点 `×` 真删、点 `＋ 添加` 弹出的标题是「加一条「反应温度」常用选项」；记录页打开不再往库里写（值没变就不推）。测试用的 `ui_prefs` / `quick:*` 行都清掉了，`exp: 7 / trash: 70`。
- **「原料」类记录补上反应式块**：用户截了 SJ-2-1（`kind=原料`）问「这个没有化学式吗」——那条明明存过反应式（附件 48 `反应式.svg`）却不显示。原因：`lib/kind.js` 的 `KIND_BLOCKS['原料']` 里**没有 `scheme`**（当初按「原料是单个化合物、不是反应」想的），于是纸面从抬头表格直接跳到投料表。现在加回去：`原料: ['env','literature','scheme','reagents',…]`。记录页的 `applyKindBlocks` 每次打开记录都会按类型重设一遍，所以老记录打开就跟上，不用手动勾。验证：**拦掉所有非 GET 请求**再用 WKWebView 打开 121（只读，不改用户数据）→ `.scheme-block` 出现，里面是「按投料表实时画的那张」（592×223 的 SVG：A + LDA/BnBr，THF −78 ℃ 8 h，→ B-Cr），不是退回的附件图；第 1 页仍是 抬头 + 反应式 + 投料表(含条件行) + 结果 + TLC，没挤爆。
- **「原料」类记录默认不计产率**：用户截着中间体的结果块问「就这种中间体产物的话是不是就不用加产率了」。原来只有结果块表头那颗 `∅`（存 `no_yield`）能手动切，默认还是一条「产率 / % 自动」。现在 `ResultBlock` 多收一个 `kind`：**`kind === '原料'` 且产率还空着 → 按不计处理**（产率格 `—` 且禁用、表头给一颗**不可点**的「不计」小字提示「要产率就换记录类型」、下面那行写「理论产量 … · 不计产率」）；`syncYield()` 本来就在 `noYield` 时早退，所以填了质量也不会把产率算回来。**已经手填过产率的老记录照旧显示**（`num(yield_pct) !== null` 就不套用这条默认），不把已有数据藏起来；别的类型（试反应 / 条件筛选 / 底物扩展 / 通用）一点没动，`∅` 开关还在。验证（只读打开）：SJ-2-1（原料）→ 表头 `产率 / % 不计`、产率格 `—` 禁用、脚注带「不计产率」；SJ-2-7（试反应）与 SJ-2-8（条件筛选）→ 仍是 `∅` 可点、产率格 `自动` 可填。
- **「记录页显示」改成按记录类型各记一套**（用户选了「按记录类型各记一套」）：以前 `sheet` 只存一套，而 `EditorView.fill()` 每次打开记录都按 `KIND_BLOCKS` 整套重写 —— 于是设置页 06 里手勾的会被盖掉（实测：关掉 TLC → 打开一条「试反应」记录 → `sheet.tlc` 又变 true）。现在存成 `{'<类型>': {块: bool}}`（`''` = 通用），`lib/sheetprefs.js` 加了 `useSheetBlocks(kind)`（**只「选」不「写」**，打开记录/切类型时调）、`SHEET_KINDS`、`defaultBlocksFor(kind)`（没改过的类用 `KIND_BLOCKS` 默认）；设置页 06 卡多一排「改哪一类」胶囊（通用 / 原料 / 试反应 / 条件筛选 / 底物扩展），改的是当前那一套、「全部显示」也只作用于当前那套。老数据兼容：`sheet` 里如果放的是平的一套（有 `env`/`tlc` 这种键）就当「通用」那一套读进来。验证（只读、拦掉写请求）：设置里选「试反应」→ 取关 TLC → 存下来的是 `试反应.tlc=false`，别的类不受影响；再打开 SJ-2-7（试反应）→ 页面上真的没有 TLC 了（`tlcOnPage=false`）；SJ-2-1（原料）那一套仍是有反应式、有无 TLC。
- **「产物存库」改成「绑定产物」**（用户：「这个产物进库改成绑定吧，就是画好产物然后绑定实验这样吗，还是可以从反应式中直接读取，但这样会很麻烦吗」）。回答是**从反应式里读不麻烦**：`scheme_smiles` 里本来就是 `反应物>>产物`（「按投料表生成」和画板画的反应式都写这个格式），把 `>>` 后面那段交给 openchemlib 就能算出分子式 / MW / 结构图。
  `⋯` 菜单那条现在是「绑定产物…」，开 `ProductBind.vue`（`src/components/ProductBind.vue`），三条路：
  ① **反应式里的产物**：解析出 SMILES → 算结构 + 分子式 + MW（列 `C15H20O4 · 264.32`）；**库里已经有同样结构就直接「绑定 B-Cr」**（纯 SMILES 字符串比对），没有就「新建化合物并绑定」——建 compound（kind=产物、smiles/formula/mw、`standard_exp_id` 指向这条记录）+ 把算出来的 SVG 上传成它的 `structure` 文件，再写回 `product_compound_id`。
  ② **从库里挑**：带结构缩略图的可搜索列表（复用 `.recipe-*` 样式），点一下即绑，名称 / MW 跟着库走。
  ③ **画一个**：开单结构模式的画板，`pick` 回来同样走「新建 + 绑定」。
  底部一条小字留着老的整档搬运（连表征 / TLC / 操作一起建档案）。顺手修了个真错：`compoundFromExperiment` 以前把**整张反应式图**当产物的结构图搬进化合物档案（`category: 'scheme' → 'structure'`），现在不搬了，改成建完之后由前端从产物 SMILES 补一张真结构图。
  验证（临时记录 282 + 只读实测）：建 `CCO>>CCC(=O)OC` 那条 → 点「新建化合物并绑定」→ 库里多出 `C4H8O2 / 88.11 / CCC(=O)OC`、结构文件 2110 B、记录 `product_compound_id` 写上了；在真记录 121 上（拦掉写请求）走「从库里挑」→ 结果块立刻变成 `A 甲氧基环丁烷`、弹窗关掉。测试记录 / 化合物都用「彻底删除」清掉（`exp 9 / cmp 10 / trash 70`）。
- **「产物存库」变成幂等（再点不会多建一份）+ 绑定产物里说清「已经绑好了」**：用户问「那如果已经有了呢，再点这个存化合物会怎么样」。**以前会多建一份**：`compoundFromExperiment` 无条件 `INSERT`（编号走 `uniqueCompoundCode` → `SJ-2-1-2`），还把记录偷偷改绑到新的那份上，老档案留在库里 → 点两次两个档案。
  现在：①**服务端 `compoundFromExperiment` 改成「建 / 补」二合一**——记录里已经有 `product_compound_id` 就**只补空着的格子**（名称 / MW / 性状 / NMR 三栏 / TLC / 操作），已经有内容的一律不动（跟「手填过就不动」一个规矩），谱图也只在缺那一类时补（新抽了个 `copyExpFilesToCompound(..., {skipExisting})`），补了哪些字段进 `events`（kind=`sync`）；返回 `{compound, created}`，路由和 `api.js` 一起改成这个形状。②`EditorView.saveToCompound()` 按 `created` 换标题和提示：「补一下空着的格子？」/「早就在库里了：只把空着的格子补上，没另建一份」，并且只有新建时才补结构图。③`ProductBind` ①区：**已经绑的就是反应式里这个结构** → 显示对勾「已经绑好了」+ 一句解释，不再给「新建」按钮；绑的是别的结构时，按钮旁会写「会另建一份，现在绑的 X 留在库里不动」。
  验证：临时记录 `EXP-22` 连点两次存库 → 第一次 `created:true` 建了 86，第二次 `created:false` 还是 86（库里没多）；把化合物 86 的「性状」清空、记录改成「淡黄色固体」再点 → 化合物性状补上了，`name` / `mw` 没被覆盖（还是「幂等测试产物」/123.45）；真记录 SJ-2-1 打开绑定弹窗 → 显示「已经绑好了 / 反应式里的产物就是「B-Cr」，不用再建」。临时数据已删净，**踩到一个坑**：删 `trash` 行只按 `entity_id` 筛，把一条 2026-11-06 的旧回收站条目（`EXP-0081`，实验 id 恰好也是 86）一起删了——从 `.backups/2026-11-12/` 里捞回来重新插回去（`trash` 又回到 70 条），规矩记进 AGENTS §7。
- **存库/补档案：附件直接复制、解绑不删、冲突先对比再问**（用户问「如果有档案附件是不是直接复制进化合物那边，然后解绑定也不删除这样，然后如果已有的话需要对比吗，就是如果有冲突的话提示一下」）。
  ① **附件**：仍然是**复制**（`h1` / `c13` / `nmr_other` / `nmr_raw` / `nmr_pdf` / `tlc` 这六类），原文件留在实验那边；化合物那边**已经有同类的不重复搬、也不覆盖**（那是他自己传的原件），只在缺的时候补。
  ② **解绑不删**：`ResultBlock.unlink()` 只清 `product_compound_id`，档案和搬过去的谱图一个都不动。**顺手补了个坑**：解绑后再点存库，以前会再建一份；现在 `compoundOfExperiment(exp)` 先看绑着的，再看有没有哪份档案的 `standard_exp_id` 指着这条记录 —— 找到就直接**接回去**（`created:false`）。
  ③ **冲突提示**：`POST /api/compounds/from-experiment` 支持 `dry: true`（只算不改，返回 `fills` / `conflicts` / `files_copy` / `files_skip`）和 `overwrite: true`。前端 `saveToCompound()` 先 dry 一次，有冲突就弹 `confirmLines`（`feedback.js` 新加的多行确认框，内容转义过）逐条列「分子量：档案「200.5」／记录「210.9」」，两个按钮 **用记录里的覆盖** / **不要覆盖**；不覆盖就只补空着的，要是连空着的都没有就提示「那就保持档案里的值，什么都没改」。谱图跳过的那几类也在提示里写清楚（「这边已有的 h1 不重复搬、也不覆盖」）。
  验证（临时记录，全程只碰临时数据）：dry 报 `fills`（名称/分子量/性状/¹H/¹³C/TLC）；建完改记录里两格再 dry → `conflicts` 两条且 `created:false`、同一个 id；不覆盖执行 → 档案还是原值；`overwrite:true` → 按记录覆盖；上传一份 `h1` 后 dry → `filesCopy:['h1']`，执行后再 dry → `filesCopy:[] / filesSkip:['h1']`（没重复搬）；解绑（`product_compound_id:null`）再存 → `created:false` 仍是同一个 id。清理时 `trash` 按 **entity + entity_id** 两条一起筛（上次的教训），`EXP-0081` 那条还在。
- **冲突做成「代码合并那样」的列表**（用户：「就是做一个类似代码的冲突列表那种」）：不再用一坨文字问「要不要覆盖」，而是新组件 `src/components/SyncConflicts.vue` —— 一行一格，左边「档案里的」、右边「记录里的」，**点哪边就取哪边**（默认全取档案里的，最安全）；选中的那边描边 + 淡底，另一边淡下去；顶上两个一键「全用记录里的 / 全用档案里的」，底下实时写「用记录里的覆盖 N 格」，按钮跟着变（一格没选时是「只补空着的」）。空着会被填的那几格、谱图会搬 / 会跳过的几类都在下面按小胶囊列出来。服务端 `/api/compounds/from-experiment` 多收一个 `overwrite_fields`（逐字段覆盖，白名单校验），`overwrite:true`（整片覆盖）保留。要一格一格选就不能再是「全盖或全不盖」，所以 `applyArchive(overwrite, fields)` 两个参数都在传。
  验证：临时记录造 3 处冲突（分子量 200.5/210.9、性状 白色/淡黄色、TLC PE:EA/DCM:MeOH）→ 打开列表只点「性状」右边再应用 → 库里 `appearance` 变「淡黄色固体」，`mw` 还是 200.5、`tlc_solvent` 还是 `PE:EA = 5:1`（**只有选中的那格被覆盖**），提示「「EXP-22」按记录覆盖了 1 格」。测试数据按 `entity + entity_id` 清干净（`exp 9 / cmp 10 / trash 70`，`EXP-0081` 也在）。
- **「固体」标记 + 投料表「说明」格的「核对」**（用户：「查询的试剂能在说明那边添加一个跳转核对一下吗，TsCl 应该是固体」）。根因：PubChem 的「Density」对固体是**结晶密度**（TsCl 1.3325），而 `密度只对 溶剂/添加剂/试剂 有意义` 这条规则把它当液体算，于是 4.29 g 被折成「3.22 mL」。
  ① **`reagent_lib.solid`**（`ensureColumn`）：`densityUsable()` 对固体返回 null → 不折体积、用量按 g；标记进 `reagentDict`，`/api/reagents` 也带（`per_mmol_ul` 对固体为 null）；`fixReagentRows()` 打开记录时按词库补到行上（老记录不用手改）；`verifyReagent` 按**熔点**判固体（≥25 ℃）就不写密度，`PATCH /api/reagents/:key {solid}` 手动改；试剂库每行多了颗「固 / 液」小签，`/reagents?q=名字` 支持从投料表跳过来（自动筛到那一个）。
  ② **说明格的「核对」**：hover 才浮出的小字，点开是个小浮层 —— 名称 / MW / 密度 /「按固体记（不折体积）」、`固体`|`液体` 一键切（写回试剂库并重算这一行）、「按 PubChem 重查」（`recheck()` 现在也会看熔点，固体不取密度）、「去试剂库」（新标签页打开 `/#/reagents?q=名字`，不顶掉当前记录）。浮层下面放不下就翻到上面（`is-up`）——**踩过一个坑**：`$event.currentTarget` 在事件派发结束后就是 null，量位置必须当场算，不能等 `nextTick`。
  验证：TsCl 在试剂库里 `solid:1`、`per_mmol_ul` 变 null，SJ-2-10 那一行用量从 `3.22 mL` 变成 **3.43 g**（按 18 mmol）；试剂库 `?q=TsCl` 只筛出它、状态签显示「固」；浮层实测翻到上方、不越出窗口。数据没动（`exp 9 / cmp 10 / trash 70`）。
- **投料表「用量」的小数位可调（自适应 / 2 / 3 / 4 位）**（用户：「这边需要小数点后四位，或者可以弄一个每个模块单独的内部设置」）。`lib/reagent.js` 加了 `amountDecimals()` / `setAmountDecimals(0|2|3|4)`（0 = 老行为：按量级 2/3/4 位），所有 `round(...)` 出数的地方统一走 `dec()`（`toFixed` 后去掉多余的 0，12.3400 → 12.34、4.9625 保持）；`amountText` / `volText` 都吃这个设置，所以 ml / µL / g / mg、试剂库小签、汇报卡也跟着一致。投料表工具行多一颗 `# 4 位小数` 的小按钮，点一下循环切（自适应 → 2 → 3 → 4）；存 `uiprefs` 的 `reagentPrec`（服务端白名单补了这个 key，跟着数据库走），`store.js` 开机就套上、合并后重套。
  **两个坑**：①精度是模块级状态，用普通变量的话按钮标签不跟着变 → 改成 `ref`；②改完精度要**逐行 `syncAmount()`**，直接用 `recomputeAll()` 会跳过第一行（第一行的量不跟着变，看着像没生效）。
  验证：SJ-2-10 切到 4 位后 `苄基环丁烷醇 3.6628 g / TsCl 3.5461 g / DMAP 0.9468 g / Et3N 4.3119 mL / DCM 25 mL`；`amountText` 单测：4 位 → `4.9625 g`，自适应 → `4.96 g`。
- **设置页三层：记录类型 → 模块 → 模块里的功能**（用户：「就是可以针对页面的模块单独设置吗，第一层就是反应类型分类，然后就内部模块分类，然后模块内部功能可以添加或者不添加…然后就是这边设置是产物，但还是没计入产率」）。原来「原料 → 不计产率」是**写死在 ResultBlock 里**的（`kind === '原料'`），用户在设置里打开结果块也一样不记产率。
  现在 06 卡是三段：**改哪一类**（通用 / 原料 / 试反应 / 条件筛选 / 底物扩展）→ **A4 上哪几块** → **块里的功能**（新 `sheetFx`，也是按类型各记一套）：
  · 计产率（取消 = 只记质量和选择性；「原料」默认取消，其它类型默认勾上 —— 也就是把写死的那条规则搬成了默认值）
  · 选择性测定那行（ee / 方法 / 柱子 / tR）
  · 说明格的「核对」（查 MW / 密度 / 固体）
  · 「用量」小数位（自适应 / 2 / 3 / 4，跟投料表工具行那颗按钮同一个设置）
  `ResultBlock` 不再看 `kind` 字符串，改收 `yieldDefault` / `showSel` 两个 prop；`ReagentTable` 收 `showCheck`；`useSheetBlocks(kind)` 一次把块和功能两套都灌进去。
  **踩了个 TDZ 坑**：`sheetFx = reactive({...fxDefaultsFor('')})` 在模块初始化时就跑，而 `fxDefaultsFor` 里要读 `SHEET_KINDS`——那段被放在 `SHEET_KINDS` 之前，于是整站白屏（`Cannot access uninitialized variable`，用 `_probe-err.html` 抓到的）。顺序改成 `SHEET_KINDS` → `normKind` → `SHEET_FX/fxDefaultsFor/sheetFx`。
  验证：设置里选「原料」勾上「计产率」→ 打开 SJ-2-10，产率格变成可填的「自动」；再取消「计产率」「选择性测定」→ 表头回到「不计」、产率格禁用、`.res-sel` 那行消失，`sheetFx` 存成 `{"原料":{"yield":false,"sel":false,"check":true}}`。`ui_prefs` 白名单补了 `sheetFx` / `reagentPrec`。
- **条件行去掉「长得像真值」的占位文字**：用户圈着投料表上面那条条件行说「不要这些灰色占位字符，有误导」——那几格原本有 `placeholder`：`−78 ℃` / `8:45 → 15:11` / `N₂，封管` / `封管 / Schlenk / 微波` / `365 nm / 蓝光 LED`，灰字放在那儿看着像已经填过。现在五格 `ph` 全清空（`CondRow` 的 `fields`），只剩上方的小标签 + 右边那个出候选的小箭头；空着就空着，点一下照样能选。验证：SJ-2-10 的条件行 `placeholder` 全是 `''`、页面上没有灰字。
- **化合物不再「按类型分类」，改成按来源标「原料产物 / 小反应产物」**（用户截着那个类型菜单说「这边感觉没什么必要按类型分类，先移除吧，然后就是小反应产物和原料产物怎么区别」）。
  撤掉的：①化合物页的「类型」下拉（`KindPick.vue` 已删，`COMPOUND_KINDS` 也删了）；②化合物卡片墙的「按类型分组」（`groupOf()` 恒为 `'cat'`，`CmpGrid` 里那段按 `kind` 分桶的死代码一并删）；③中栏化合物筛选下拉里的「类型」那一节；④化合物表格视图的「类型」列。`compounds.kind` 这一列**没删**，只是界面不编辑、不分组了。
  换上的 `compoundSourceLabel(c)`（`lib/ui.js`）：看化合物**从哪条记录来的**——`standard_exp_id` 那条记录的 `kind`（原料 → 原料产物、试反应 → 小反应产物、条件筛选 → 筛选产物、底物扩展 → 扩展产物）；`standard_exp_id` 空的话反查 `experiments.product_compound_id`（老数据只有记录那一侧指着化合物）；老类型是「试剂」的显示「试剂」。列表 SQL 多返回 `source_kind`，`getCompound` 的 `standardExp` 也用同一个「正手 / 反查」拿。
  **坑**：`compounds.standard_exp_id` 是 TEXT 列、空值是 `''` 而不是 NULL，`COALESCE(c.standard_exp_id, …)` 会取到 `''` → 反查永远不生效（`NULLIF(c.standard_exp_id, '')` 才对）。
  验证：`/api/compounds` 里 B-Cr→原料、1→试反应、C/D→原料；卡片上显示「试剂」/「原料产物」，化合物页那格显示「来源=原料产物」；卡片墙工具行只剩 表格视图 / 批量标签 / 新建分类 / 新建化合物。
- **反应式「莫名其妙变了」：产物结构被画成展开式**（用户圈着 SJ-2-9 的产物问「这边为什么莫名其妙变了」——反应物是缩写标签 `OMe`/`Bn`/`CO2Me`，产物却是把苯环、`O–CH3` 全摊开的放大图，还把箭头挤歪）。
  诊断过程：①`/api/compounds/72/abbrev-mol` 返回 2255 字符的 S-group molfile（`M  STY` / `SAL Bn` / `SMT OMe`），Indigo 直接渲是**对的缩写式**；②用真数据重算（`schemeParts` + `composeSchemeSvg`，productId=72）也是**对的缩写式** —— 说明画法没问题；③但 `scheme_cache` 里那条（14:41 写的）**就是展开式**，而页面比 `sig` 相等就直接贴缓存、不再重画。根因：`sig` 只由投料表字段拼出来，用户在画板里给产物画上缩写标签 / 改坐标以后 `sig` 不变，**旧图就永远贴在那**；另外前端 `abbrevMolCache` 按 `compound_id` 缓存、连空串都缓存，同一页面里改过结构也不会重拉。
  改法：
  ① **服务端**：`scheme_cache` 加一列 `fp`（`ensureColumn`），值是「这条图用到的化合物 `id:updated_at`」按 id 排序拼起来（`schemeFp(expId)`：投料表里所有 `reagents.compound_id` + `product_compound_id`）。写缓存时存、读缓存时（`getExperiment` 的 `scheme_cache` 和 `GET /api/experiments/:id/scheme.svg` 两处）比一下，对不上就当没有 → 前端重画。
  ② **前端**：`scheme.js` 的 `abbrevMol(id, ver)` 缓存键改成 `id|ver`、**空结果不缓存**；`composeSchemeSvg` 收 `reactantVers` / `productVer`（`expScheme.schemeParts` 一起返回），`EditorView` 两处调用都传。
  ③ **`liveFp`**（编辑器内）：同样的指纹，`watch` 到变化就重画；`scheduleLive` 改成**单飞**（`liveBusy`/`livePending`）—— 以前 sig / 指纹 / 化合物库三个 watcher 同一 tick 里能连画两张，白画还闪。`abbrevMol` 的 ver 也从这里来，所以「回画板改了结构再回记录页」会在 200ms 内重画。
  **坑**：`fp` 千万别塞进 `liveSig`。`liveSig` 是缓存的 key，而化合物库是**页面打开之后**才读完的 —— 带进去首帧永远对不上缓存，每次打开都要重画（就是以前那种「闪一下」）。所以单独一个 `liveFp`：指纹**还不知道（返回 null）时不比**，画完再把「画这张时用的 fp」记下来（`fpUsed`，在 `await loadCompounds()` 之后取，不能在函数入口取）。
  **顺带**：卡片墙缩略图 `img` 加了 `@error` → 缓存被作废（404）时退回反应式附件 / 结构图，不再显示一个裂图标。
  验证：真记录 SJ-2-9（280）—— 修之前产物是展开式，修之后产物跟反应物一样是缩写式（`OMe`/`Bn`/`OH`）；连开 4 次，`scheme_cache.at` 不再变（缓存命中、不再重画），产物依旧正确；临时记录 + 临时化合物实测「改一下结构 → 缓存读出来是 null（作废）→ 重开记录重画一次 → 再开又是 0 次重画」；`npm run build` 后 4780 上同样是缩写式。测试数据全清（`exp 11 / cmp 10 / trash 0`，`fp` 列已迁移）。
- **两步反应：两条记录串成链，反应式可以连着画**（用户：「两个实验能绑在一起作为两步反应吗，但是不要之前那种投料表里面挤两个，感觉不是很好，或者用堆叠卡片吗」）。
  选的是「串成链 + 反应式能连起来画」（另外两个选项是「只串链」「只在列表里竖着叠」，用户选了最全的那个）。
  **数据**：`experiments.prev_exp_id`（指向上一步那条记录）+ `chain_draw`（0/1，反应式要不要连上一步一起画）。不往投料表里塞第二个 step——两步本来就是两次投料、两次后处理。
  **服务端**：`normalizeExperiment` 收这两个字段（`chain_draw` 归一成 0/1，它是 NOT NULL 列）；`PUT` 时校验「不能接自己」「不能成环」（顺着 `prev_exp_id` 往上走，走到自己就 400）；`getExperiment` 多返回 `prev`（id/code/title/kind/product_name）、`next[]`、`chain_step`（顺手把指向已删记录的 `prev_exp_id` 抹成 null）；`listExperiments` 每条多给 `prev_exp_id` / `chain_step` / `chain_len`（`chain_len > 1` 才在列表上标步子），另外把 `product_compound_id` 也加进列表 SELECT（挑「上一步」时要用）；`trashExperiment` 删记录时把别人指着它的 `prev_exp_id` 清掉；缓存指纹 `schemeFp` 拆成 `compoundFp` + 上一步的 `schemeTextSig`（溶剂/温度/时间/产物名 + 投料行），这样**改了第一步的条件，第二步那张连画的图会失效**。
  **画图**：`lib/scheme.js` 把原来「一根箭头」的 `composeSchemeSvg` 重构成 `composeChainSvg({stages})`——每段自己有反应物 / 产物 / 箭头上下的字，排成一串节点（结构 / 加号 / 箭头 / 产物名）再统一算宽高，所有结构共一条中轴，每根箭头的条件按各自行数往上下长；**上一段的产物就是下一段的底物（同一个化合物）时只画一次**，中间那道桥不会重复。`composeSchemeSvg(opts)` 保留成「一段」的薄壳，筛选表那两处照旧用它。
  **前端**：`EditorView` 的 `fields` 加 `prev_exp_id` / `chain_draw`，`liveSig` 加 `pv`/`cd`（切开关 / 换上一步都要重画）；`drawLive()` 在 `chain_draw` 开着且有上一步时，先 `api.experiment(prevId)` 取上一步、`schemeParts()` 拆成 stage 1，自己的当 stage 2，一次 `composeChainSvg` 画完（画附件那张「按投料表生成」也吃同一套）。`⋯` 菜单加「接上一步…」（开 `ExpPick`，`preferIds` = 产物正好是本条底物的记录，排最前并挂「产物是这条的底物」小标）、「断开上一步（编号）」、「反应式连上一步一起画 / 只画这一段」。`SchemeBlock` 标题行多一条小字条：`第 2 步 · 上一步 SJ-2-9 ←`（点了跳过去）/ `第 1 步 · 下一步 SJ-2-10 →`，旁边一颗 `连上一步画` 胶囊（选中是暖色）。中栏列表卡片和卡片墙标「第 N 步」（中性细胶囊 `.tag.is-step`）。
  **顺手补的**：`ExpPick` 以前没有任何样式（纯原生按钮列表）——补了 `.xpick-*`（照 `.recipe-opt`：整行可点、悬停淡底、选中一圈极淡描边），确认按钮文案改成可传（接上一步时是「接上」）。
  **坑**：①`chain_draw` 是 NOT NULL 列，三条 INSERT 路径（新建 / 复制 / 从回收站恢复）里显式写 `null` 会报 `NOT NULL constraint failed`，都要给 0；②指纹 / sig 里不带「上一步」的话，改第一步的条件第二步那张图不会重画；③`ExpPick` 的 `.click()` 用普通 `MouseEvent` 就行（`el-dialog` 点遮罩才关，这里不涉及）。
  **验证**（临时记录 290/291 + 只读看图）：`PUT prev_exp_id` 接上 → `prev` / `next` / `chain_step=2` 都对；接自己 400「不能把记录接成自己的上一步」、A→B→A 400「这样会绕回来」；断开后 `chain_step` 回到 1。SJ 那套结构造了一条 `51→72→73` 的两步链：开「连上一步画」→ 一张图里 `A →(LAH 1.5 eq, THF rt)→ B →(TsCl 1.2 eq, DCM 0 °C)→ C`，中间体只画一次；点胶囊关掉 → 图宽从 497 变回单段、`chain_draw` 存成 0。挑上一步的弹窗里 EXP-22 和 SJ-2-9 都排在前面（产物 = 本条底物）。列表卡片上「第 1 步 / 第 2 步」都在。临时记录已删净（`exp 11 / cmp 10 / trash 0`），`prev_exp_id` 悬空 0 条。
- **反应式文字里的上下标（规则）**：`splitScript()` + `tspan` 的 `dy`。字母或右括号后面的数字当下标（`Pd(PPh3)4` → `Pd(PPh₃)₄`、`H2O` → `H₂O`、`CuSO4·5H2O` 也认 `·`）；**空格开头的数字不动**（`0.05 eq` / `12 h` / `-78 °C` / `4:1` 都不是计量数）；字母后紧跟空白或结尾的 `+/-` 当上标（`Na+`）；想强制就手写 `_{3}` / `^{2}`。**`dy` 按「目标偏移 − 当前偏移」算**（下标 +3、上标 −4），以前写成「先记 pending 再还回去」，下标没往下挪、后面的字反而被抬起，整行看着上下飘（用户截过图）。
- **固定小数位时质量的尾零不丢了**（用户圈着 TsNH2 那格 `2.671 g` 说「0 不要忽略，四位显示的话」）：`amountText()` 里固定位数那条分支原来 `trimZeros(g.toFixed(n))`，2.671 → `2.671`；现在直接 `toFixed(n)`，**设了四位就是四位**（`2.6710 g`、`5.0765 g`、`6.7771 g`），只有小到 0 才退回 mg。**体积不跟着补零**（DMF 还是 `30 mL`，不是 `30.0000 mL`）——溶剂按量级写才像实验记录。自适应（小数位 = 0）的行为没变（`5.08 g`）。验证：`amountText` 单测 SJ-2-11 那张表三行质量 `5.0765 / 2.9032 / 7.3661 g`、溶剂 `30 mL`；打开 SJ-2-11 页面对得上（顺手确认那页数据没被我改动：events 里最后一条编辑是之前的，base_mmol 14.13 是用户自己改的）。
- **反应式图缩小一点 + 纸放得下就不许滚**（用户看图说「图片可能需要缩小一点，然后页面没有超出画面的话，就默认不能滚动，现在会上下动」）。
  ① **反应式**：`.scheme-live svg` 的上限从 240px 收到 **190px**（SJ-2-1 那张从 568×223 变成 484×190，格子 225 → 192 高，第 1 页整张纸矮了 33px）。宽度还是按容器比例缩，结构不会被拉扁；打印那份上限一起改成 190。
  ② **滚不滚**：`.editor` 底部有 120px 呼吸位（长内容时不贴边），纸本身放得下的时候它白出一段可滚空间，所以页面会「上下动」。现在 `EditorView` 量 `scrollHeight − paddingBottom ≤ clientHeight + 1`，够就挂 `is-fit`（`overflow-y: hidden`），不够就正常滚；用 `ResizeObserver`（观察 `.editor-inner`）跟着内容变，另外 `window.resize` / 翻页 / `liveScheme` 变化时重量一次。
  验证：1280×820 窗口下 SJ-2-1 纸高 942 > 820 → `class="editor"`（照常滚）；把纸里的块临时藏掉（模拟矮内容）→ `class="editor is-fit"`、`scrollHeight == clientHeight`；1280×1150 的窗口截图上整张纸都在画面里、底下没有白滚段。
- **第二个底物不再写在箭头上，改成「sub1 + sub2」放箭头下面**（用户圈着 SJ-2-12 的箭头说「如果是另一个 sub 的话，就不要放在反应式上，就放在下面，然后用 sub1+sub2 的形式」）。
  以前 `schemeParts` 只要底物行挂不上结构（没 compound / 没 smiles）就 `loose` → 塞进 `others` → 以「苄基溴丙炔 (1.0 eq)」的形式跑到**箭头上方**，跟试剂混在一起，看着像试剂。
  现在：底物行单独收集名字（`subNames`）；有画不出结构的底物时，**箭头下面**（条件行上面）单起一行 `底物1 + 底物2`（按投料表顺序用 ` + ` 连），箭头上只剩试剂 / 碱这些；两个底物都有结构时照旧画「结构1 + 结构2」，不再重复写名字。`loose` 仍然计数，记录页那条「还没挂化合物库」的提示照旧。
  验证（只读探针，不碰记录）：SJ-2-12 现在两个底物都有 smiles → 画成 `结构1 + 结构2 →`，上面只有 `Cs2CO3 (1.6 eq)`、下面是 `DMF, 40 °C`；把 compound 90 的 smiles 临时抹掉模拟原图那种情况 → 箭头上面只有碱，下面一行 `NHTs环丁烷 + 苯基溴丙炔` 再接条件行。
- **箭头上只排一行**（用户：「然后反应式箭头上最好不要两行」）。以前两处会摞两行：①`expScheme` 的 `MAX_ABOVE_LINES = 2`（第一行装不下就把剩下的排第二行）②`scheme.js` 的 `wrapPhrases(..., maxLines=2)`（一行字超过 250px 就折成两行）。现在：**箭头上只排一行**——`MAX_ABOVE_LINES = 1`（装不下的试剂直接挪到箭头下方，跟「放不下的那几行」原来那条路一起）、`caps(list, 1)`（不折行），`MAX_ARROW` 320 → 360 让一行字放得下（再长也是截在 360，字稍微出箭头两头一点点，比摞两行好看）。箭头**下面**还是最多两行（溶剂 / 温度 + 放不下的试剂）。
  `SCHEME_SIG_VERSION` v11 → **v12**：出图规则改了，旧缓存必须失效，否则还是贴两行那版。
  验证（只读探针）：SJ-2-1（LDA + BnBr）单行 `LDA (1.2 eq), BnBr (1.2 eq)`；SJ-2-11（TsNH2 + Cs2CO3）单行；合成的「四个带当量试剂」那种 → 一行排开、箭头跟着变长（约 300px），下面仍是 `THF, -78 °C, 12 h`。
- **切换记录时反应式会闪一下**（用户：「每次切换实验，反应式都会闪烁」）。用 60ms 轮询记 `.scheme-live` 的 innerHTML 长度，实测出两种情况：
  ①**缓存能对上**（同一套出图规则、结构没改）→ 切过去是 0ms 直接换图，**本来就不闪**（`len 30590 → 20848`，中间没有 0）；
  ②**缓存对不上**（结构改过 / 出图规则改过，例如我刚把 sig 升到 v12）→ `fill()` 走 else 分支把 `liveScheme` 清空，格子里先冒出「点击上传反应式」那行灰字，过 240–800ms 才画出新图 —— **这才是用户看到的闪**。
  改法：**旧的也先贴**（stale-while-revalidate）。服务端 `readSchemeCache` 指纹对不上时不再返回 null，而是照给 `{sig, svg, fp, stale: true}`；前端 `fill()` 只要有 `cache.svg` 就先贴上去（记下它的 sig / fp），`stale` 或 sig 不同再 `scheduleLive(0)` 在后台重画，画完悄悄换掉；同时给 `SchemeBlock` 一个 `busy` 标记，**正在画的时候格子空着就空着**，别让「点击上传」那行提示闪（`.scheme-slot.is-busy .scheme-empty { visibility: hidden }`）。
  验证：把 `scheme_cache.fp` 全部清空（模拟「全都不新鲜」）再连切 4 条记录，日志里只有 `len X → Y`、**没有一次 `→ 0`**，`empty` 那一项也一直是 `-`（提示行没出现）；单独开一条 stale 记录，6 秒后 `fp` 被重画写回（fplen=55）。踩了一个坑：新加的状态名 `liveBusy` 跟 `renderLive` 的单飞标志重名，Vite 直接报 `Identifier 'liveBusy' has already been declared`（整页红屏），改名 `liveDrawing`。
- **补正：不要「旧图→新图」，切记录就应该是 0ms 直达**（用户：「所以就不能把正常的先存附件里，然后直接取吗，不要其他的旧的占位，不然感觉还是闪烁，就是从旧的闪到新的」）。
  **先说清楚一件事**：画好的那张反应式**本来就存在服务器上**（`scheme_cache` 里就是完整 SVG，跟存附件是一回事），打开记录时随 `/api/experiments/:id` 一起回来，直接贴——不重画、不重新加载图片。上一条加的「先贴旧图、后台重画」（stale-while-revalidate）不干了：用户说得对，从旧图换成新图照样是闪。
  现在的规则：**只认「就是现在这份数据画的」那份缓存**（`stale === false && sig 一致`）→ 直接贴、一次都不重画；过期就清空重画，空的那一小段由 `.is-busy` 把「点击上传」那行提示也藏起来（一片纸白，不闪字）。
  **根因（我自己作的）**：上一条测试时把 `scheme_cache.fp` 全部清空过（`UPDATE scheme_cache SET fp=''`），等于把所有记录都判成「过期」，于是每次切换都走「重画」那条路 —— 用户看到的「从旧闪到新」就是它。现在写了个脚本按服务端的算法（`compoundFp` + `纯文本签名 schemeTextSig` + `prev`）把 9 行缓存指纹全部重算回去。
  验证：连切 281 → 280 → 286 → 121 → 286，日志里每次只有一次 `len X → Y`（都是**正确那张**），既没有 `→ 0`，`scheme_cache.at` 也一直不变（说明根本没重画）。
  **教训**：调试缓存别再直接清库里的指纹（会连累用户的全部记录）；要复现过期，用临时记录。
- **两步反应改成「一条记录里两步」**（用户问「或者还是放一起可能会好一点吗」，最后选了「真的放一条记录里」）。以前只有两条记录 + `prev_exp_id` 串链这条路；现在**同一份记录**就能连着两步：
  **数据**：`steps_json` 里每一步多一个 `product_name`（这一步的产物 / 中间体；`server` 的 `normalizeSteps` 收这个字段，前端 `fill()` 也要带——**以前 fill 的 steps 映射是一串白名单，会把新字段丢掉，然后自动保存把它写空**，踩过）。
  **投料表**：表尾把「＋ 加一步」加回来了（`addStep()`）；一步以上的记录，「第 N 步」那一行右侧多一格「产物」（除了最后一步）——写中间体名字，名字要能在化合物库里找到才画得出结构（按名字查，跟底物那条规则一样）。
  **反应式**：`expScheme.schemeParts` 重构成「按步出 stage」：每步的底物当左边、这一步的试剂当箭头上、这一步的溶剂 + 「条件」格文字当箭头下，第一步的产物是「第 1 步」那行的产物、最后一步是结果块里挂的产物。返回里多一个 `stages`（单步记录就是长度 1，字段摊平后跟以前一模一样，别的调用方不用改）。`EditorView` 画图时 `stages` 有 2 段以上就用 `composeChainSvg` 画多段箭头（中间体只画一次）——于是两步一条记录也能出 `A →(条件1)→ B →(条件2)→ C` 一张图，跟「两条记录连起来画」是同一个渲染器。
  **缓存**：`liveSig` 在多步记录里额外带上「每行的 step」和「每步的条件 / 中间体」，改了第一步的条件那张图会重画；单步记录不加这两个键（sig 不变，缓存照样命中、不闪）。`SCHEME_SIG_VERSION` v12 → **v13**（多步分段是新的出图规则）。
  **验证**（临时记录，51→72→73 那套结构）：一条记录两步——第 1 步底物 51 + LAH、条件 `THF, rt`、产物写「苄基环丁烷醇」；第 2 步底物 72 + TsCl、条件 `DCM, 0 °C`；结果块产物 73。反应式画出两段箭头、中间体只画一次、两段条件各归各的（改第一步条件 → 图跟着变）；单步记录 SJ-2-11 画出来跟以前一样。**坑**：`schemeParts` 的三处调用都要把 `steps` 传进去（以前只传 reagents，条件格和中间体就丢了）；多步记录的「产物」格初版没生效，是 fill 的白名单 + 自动保存把字段洗掉了。临时数据已清（`exp 11 / cmp 10 / trash 0`）。
- **步骤分隔改成「一条虚线」，不要那种整块浅色横条**（用户：「可以不用太复杂，就是分隔一下就行了，类似筛选条件那个横线这样？」）。
  「第 N 步」那行原来是一整块浅色横条（`background:#f8f6f0` + 上下描边），上面塞了 本步内容 / 条件 / 之后 / 加料 / 搅拌 / 起止 一堆格子。现在：**一步一条虚线**（跟「变量」那条 `.vars-rule` 一个样式），左边 `第 N 步`，中间 `本步内容`，虚线后面挂两个真正用得上的格子 `条件` / `产物`（最后一步没有产物格），右端是「＋ 加一行 / ✕ 删这一步」。
  第二行（`之后 / 加料 / 搅拌 / 起止`）**只在老记录里真填过东西时**才出现（`stepHasMore()`），新记录不再摆一堆空格子；单步记录维持原样（没有标题行，除非填过那些字段）。
  验证：临时两步记录（51→72→73）——投料表里 `第 1 步 ┈┈ 条件 THF, rt 产物 苄基环丁烷醇`、`第 2 步 ┈┈ 条件 DCM, 0 °C`，反应式两段箭头照旧；临时数据已清（`exp 11 / cmp 10 / trash 0`）。
- **多步记录：条件改成「每步一条条件行」**（用户先问「反应条件这样放着感觉有点难受」，又补「或者稍微拉高一点呢，两排放反应条件，就是温度反应时间那些，就是针对多步反应的页面设置这样」）。
  **问题**：多步记录所有条件挤在投料表下面**同一条** `CondRow` 里，两步的温度 / 时间只能写成文字塞进「条件」格（`THF, rt` / `DCM, 0 °C`），画反应式时再当字符串挂到箭头上——写得出、但没法按步编辑，也不是真正的温度 / 时间字段。
  **数据**：`steps_json` 每一步多存 `temperature` / `duration` / `atmosphere` / `apparatus` / `light`（`server/index.js` 的 `normalizeSteps` 收这五个；前端 `fill()` 的 steps 映射同步带上，不然白名单又会洗掉）。
  **页面**：投料表下面改成 **一步一条 `CondRow`**（`v-for` over `reagent.steps`，用 `.cond-step` 行 + 左边一颗 `N 步` 小签），**只有第 1 步显示字段标签**（第 2 步起 `CondRow` 收 `hideLabels`、只留格子，靠上面的小签认步）；单步记录还是原来那一条（不显示 `1 步` 小签）。
  **画图**：`expScheme.schemeParts` 每段的条件取**那一步的条件行**（溶剂行 + 那步的 temperature/duration/atmosphere），不再拼 `step.condition` 那段自由文字；于是第 1 步箭头写 `THF, -78 °C, 12 h`、第 2 步箭头写 `DCM, 0 °C, 2 h`。
  **顺手**：`ReagentTable` 步骤分隔那条虚线上去掉了「条件」输入格（条件已经归到下面的条件行），只留 `本步内容` + 虚线 + `产物` + ＋/✕。
  **验证**（临时两步记录 51→72→73）：第 1 步 `-78 °C, 12 h`、第 2 步 `0 °C, 2 h` → 两张箭头各自带上自己那组条件；单步记录 SJ-2-11 的箭头还是 `THF, -78 °C, 12 h` 一条，没变。临时数据已清（`exp 11 / cmp 10 / trash 0`）。
- **把真实的 A→C 落成一条两步记录**（用户：「AtoC那两步你能帮我弄一下吗」→「就做成两步反应」）。
  **做法**：SJ-2-1（121，原来「A to CrB」）就地改成两步记录——标题 `A to C`；第 1 步投料行原样留着（甲氧基环丁烷 / LDA / BnBr / THF，`−78 ℃, 12 h, N₂, 圆底烧瓶`），第 2 步把 SJ-2-9（280）的三行搬进来（底物 苄基甲氧基环丁烷 cmp 51、还原剂 LAH 1.5 eq、溶剂 THF，条件 `rt`）；`steps_json` 两条，第 1 步的 `product_name` 写中间体「苄基甲氧基环丁烷」；结果块换成最终产物苄基环丁烷醇（cmp 72、MW 236.31、4.9476 g、52.3%）。SJ-2-9 那条移进回收站（可恢复），它指着的 `prev_exp_id` 链跟着断掉，于是 SJ-2-1 不再显示「第 1 步 · 下一步」——现在这就是一条独立的两步记录。
  顺带清掉 `scheme_cache` 里 exp 280 的孤儿行（回收站里的记录没有缓存也照样能重画）。
  **验证**：`steps 2 / 投料行 7`；打开 `/#/e/121` 反应式画出两段箭头（`A →(LDA 1.2 eq, BnBr 1.2 eq / THF, −78 ℃, 12 h, N₂)→ CrB →(LAH 1.5 eq / THF, rt)→ C`），投料表分「第 1 步 / 第 2 步」两段、两段条件行各自一条；第 1 页高 1086px < A4 1123px，仍是一页不溢出；列表卡片标题变 `A to C`、旁边没有「第 N 步」了；`回收站 1`（就是 SJ-2-9）。
  **两个样式坑**（多步条件行第一次就是这么挤坏的）：
  ①`.cond-above` 本身是**六列 grid**（单步那行靠它跟投料表对齐），所以一条一条塞 `.cond-step` 会被排进第 2 列、第 2 步跟第 1 步挤在同一排 → 加 `.cond-above .cond-step { grid-column: 1 / -1 }` 让每步占满一整行；
  ②`.cond-f.no-label` 原先是「`visibility:hidden` + `height:0`」，第 2 步的数字会比第 1 步高一截、列对不齐 → 只留 `visibility:hidden`，把标签那行的高度占着，两行的值才落在同一个基线上。
- **多步记录改成「每一步一张投料表」，结果一步一行**（用户：「或者单独一个投料表，然后结果这样，就是条件表和投料表一起，然后两步分别一个这样」→「1，但是结果放一起」）。
  **投料表**：一步以上时不再是一张表里塞两段行，而是**每一步自成一张**：`第 N 步 · 本步内容 ┈ 产物 [中间体]` → 这一步的条件行 → 这一步的列头 → 这一步的投料行。条件行以前在整张表上面（一条对两段），现在跟着各自的表走（「条件表和投料表一起」）。实现上还是**一张 `<table>`**：`<thead>` 只在单步时出现，多步时每个步骤开头插两条 `<tr>`（`step-cond-row` 装条件行、`step-cols` 是这一步的列头），共用一个 `<colgroup>`（两张表的列宽天然对齐）；步骤之间靠「第 N 步」那条虚线 + 上边距分开。单步记录的 DOM 完全没变。
  **结果**：一步一行（`第 N 步 | 产物名称 | 产物 MW | 质量 / g | 产率 / % | ×`），**最后一行直接读写记录本身的结果字段**（列表、筛选表、导出读的都是记录那几格），前面几步写 `steps[i]`；产率照旧按「质量 ÷ (规模 × MW)」自动算，手填过就不再覆盖（这个标志按行记）。「性状 / dr,ee」只有终产物才有意义，纸面又装不下八列，挪到表格下面一行小字（`最终产物 性状 … dr / ee …`），跟「选择性测定」那一行同款。多步时不给产物那种「整条不计产率」的 ∅ 开关——哪步没算就把那格空着；多步的行也不给「像真值」的灰占位（用户讨厌那个）。
  **数据**：`steps_json` 每步多六个字段 `product_compound_id / product_mw / product_mass / yield_pct / appearance / dr_ee`（服务端 `normalizeSteps` 收，`fill()` 的步骤映射同步补——白名单漏一个就会被自动保存洗掉）。`expScheme` 找中间体时**先按这一步挂的化合物 id、再按名字**，挂库了就不怕重名。`compoundFp` 把每步挂的中间体也算进结构指纹，`schemeTextSig` 带上每步的条件 / 产物名 / 行归属 → **所有缓存的 fp 变了**，用脚本按新算法整批重算了一遍（8 行），否则每条记录下次打开都要白重画一次。`stepsText()`（历史里那句）也带上中间体和产率，导出 md 的多步部分补了每步条件（温度/时间/气氛）+「各步结果」。
  **验证**：SJ-2-1（A to C）两步记录：两张表各带条件行和列头，反应式仍是两段箭头；结果两行（第 1 步 中间体 264.32、第 2 步 终产物 236.31 / 4.9476 / 52.3），下面「最终产物 性状 黄色油状液体」。临时记录验事务：改第 1 步质量 5.0 → 该行产率自动 94.6%、记录产率仍 50.8；改第 2 行质量 2.5 → 记录 `product_mass 2.5` / `yield_pct 52.9`；「＋ 加一步」新步骤的六个结果字段都在。单步记录 SJ-2-10 的版式没动（条件行还在表上、结果仍是一行带性状/dr）。第 1 页打印内容底 961px / 限度 1062px，还是一页。临时记录已清（`exp 10 / cmp 10 / trash 1`，回收站里只剩 SJ-2-9）。
  **坑**：①`.rtable` 是 `table-layout: fixed`，但结果那张表原来靠 auto 布局分宽度，多了一列「第 N 步」之后产物名被压到 166px（「苄基甲氧基环丁」被切）→ 多步这张表显式列宽 + `table-layout: fixed`；②`.cond-above` 本身是六列 grid（单步要对齐反应规模那格），塞进 `<td colspan=9>` 后要改成五列才铺满。
- **两步记录的版式收一轮：更少横条、更矮**（用户看完成品说「感觉还行，就是有点丑，然后页面也太高了」）。
  **砍掉的东西**：①**每步那份列头**撤了——两步的列一模一样，每步再抄一遍「组分 / 试剂 / MW / 浓度…」只是把纸分成一条条横带（铺底色那版更像三道横杠），现在整张表一条列头，两步靠「第 N 步」那条虚线和各自的投料行分开；②**步骤头里的「产物」格撤了**——中间体就在下面「结果」表那一步的产物格里填，同一个字段摆两个地方（还只对前几步露）又乱又长；③条件行不再挂「变量」小开关（筛条件的变量是整条记录的事，多步里摆两遍是噪音）；④「说明」列的灰字占位去掉（跟表头重复）；⑤多步的结果块不再重复那行「理论产量 … 实测产率」——每步的质量 / 产率在表里都有，只有「称到的比理论还多」这种异常才报。
  **收紧的尺寸**：条件行的值 12.5 → 11.5px、标签 8px、`padding` 压到 `0 2px 3px`（一行 48 → 35px）；步骤头 `padding-bottom: 0`、行高 15px、两步之间 14 → 9px；多步的结果表改 `table-layout: fixed` 显式列宽（原来 auto 布局把「产物名称」压到 166px，「苄基甲氧基环丁烷」被切）。
  **结果**：这张纸的屏幕高度 1166 → **1084**（投料表 442 → 387，结果 197 → 170），打印那页的内容底 886 / 限度 1062，余量更宽。单步记录（SJ-2-10）除了「说明」列不再有灰字占位，别的地方没动。
- **表头只包「投料行」，两步各带一条**（用户圈着投料表：「就这个表头能不能只包裹投料试剂，不要把条件也包裹进去，然后分步都加一个表头」）。
  原来一步以上时是「一条共用表头顶在最上面 → 第 1 步 → 条件行 → 投料行 → 第 2 步 → 条件行 → 投料行」，那条表头看着把两段条件也一起包进去了。现在：**单步记录还是顶部一条表头**（条件行本来就在表外），**一步以上时顶部那条撤掉**，每一步在自己「第 N 步」和条件行之后各带一条表头（`.step-cols`），只罩住这一步的投料行。表头样式跟顶部那条同一套字和底色（`#f0eee6` + 上下各一条 `#ddd9cf` 细线），只把上下 padding 压到 3px、步骤头 `padding-bottom: 0`，别让两张表各多出一条厚带。
  屏幕高度 1084 → 1105（每条表头 24px，×2），打印那页内容底 911 / 限度 1062 还是一页。单步记录（SJ-2-10）的 DOM 和样子都没变。
- **两步各是一个框，表尾那排操作挪到框外**（用户：「然后两步不要用一个外部框线包在一起，稍微分开一点」）。
  原来两步共用一张 `<table>`（`.sheet .rtable` 那条 1px 外框把两段一起圈住）。现在**一步一张 `<table>`**：`v-for` 提到 table 上，每张自带外框、表头、条件行和这一步的投料行，两张之间留 12px（`.rtable.is-step-table + .rtable.is-step-table`）。表尾那排「添加试剂 / 加溶剂 / 加一步 / 从试剂库选 / 按相态整理 / 套用配方」管的是整条记录，所以**从最后一个框里挪到所有表外面**（`.rtable-tools`，仍带 `noprint`，打印时不出）。
  单步记录受影响很小：还是那一张表，只是表尾那排按钮从框里挪到了框下面。
  **坑**：CSS 里那些 `#rtable` 的规则（打印时把「删行」那一列收成 0 宽）现在只匹配第一张表；第二张靠 `noprint` 把 × 藏掉，宽度留着也看不出来，就没再复制一份规则。另外两张表的列宽对齐靠的是 `table-layout: fixed` + 同一套 `<colgroup>`，别把某列改成 auto。
  屏幕高度 1105 → 1122，打印那页内容底 920 / 限度 1062 还是一页；单步 SJ-2-10 的版式只有表尾按钮位置变了。
- **两步回到一张投料表，条件仍然一步一块**（用户：「或者两步能写在一个投料表里吗」→「改回一张表，然后还是那个虚线，然后就条件表做两个好了，然后投料表内部就是虚线分隔」）。
  版式：投料表**一张**（一条列头、一个外框），上面先是这一步的「条件块」——`第 N 步` + `本步内容` + 那条虚线 + 这一步的五格条件行，一步一块（几个步骤就几块）；表里两步的投料行**只用一条虚线 + 左端一个小「第 N 步」分开**（`.step-divider`，没有重复的步骤头，也没有每步一组表头）。表尾那排操作仍在表外。
  实现：`<table>` 取消 `v-for`（回到一张），`<thead>` 恢复常显；条件块从表里挪到表前的 `.step-cond-block`（自带 `step-caret / 第 N 步 / 本步内容 / 虚线 / ＋ / ✕`，折叠仍然生效）；`tbody` 里 `v-for` 步骤，第一步之后插 `tr.step-divider`。上一轮的 `.step-cols / .step-cond-row / is-step-table` 样式都撤了。
  屏幕高度 1122 → **1083**（省回一条外框 + 一组表头），打印那页内容底 901 / 限度 1062。单步记录（SJ-2-10）完全没变；折叠、组分菜单点过正常。
- **结果表对齐 + 条件表去掉折叠箭头、再压一档**（用户：「结果那边对齐一下，然后条件表那个折叠箭头不需要，然后再压缩一下条件表」）。
  **结果表**：①产物那一列原来是「化合物小签 + 名字」——小签把名字往右顶了 30px，「产物名称」表头却从列首起排，整列看着跟表头错开一截；现在**名字在前、小签挂在右边**（`ResultBlock` 的 `.pick-wrap` 换了顺序），名字跟表头左对齐；②「产物 MW / 质量 / 产率」那三个数字列表头原来比数字往右偏 5px，表头 `padding-right` 跟输入框文字对齐（`9px = 格子 3 + 输入框 6`，选择器要写到 `.sheet .rtable.res-table thead th.n` 才压得过后面的 `padding-right: 4px`）；③单步那条结果的「性状 / 选择性」两列各让出一点，名字列宽 112 → 约 150px（`Ts苄基环丁烷` 以前被切）。
  **条件表**：①折叠箭头撤了（多步记录现在没法手动收那一步，`collapsed` 只剩单步表内那个头用得上）；②压矮：标题那行 15 → 13px、`本步内容` 宽 170 → 150、标签 8 → 7.5px、值 11.5 → 11px、上下 padding 各收 1px；③**第 2 步起不再重复那排小标签**（顺序固定、上面刚写过），少一层灰字、每步再省 11px。
  屏幕高度 1083 → **1054**（投料表 386 → 357），打印那页内容底 871 / 限度 1062，余量更宽。单步记录 SJ-2-10 只有结果表更宽一点。
- **产物小签收回左边（但保持列对齐）**（用户：「不要把产物那个标放到右侧吧，还是放在左侧可能好一点」）。
  上一轮把化合物小签移到名字右边是为了跟「产物名称」表头对齐，但小签在左边的读法更顺。现在两头都要：**小签在左、名字在右，但小签占一个定宽槽**（`.prod-link / .prod-slot`，`--res-tag-w: 46px`），所以不管有没有挂库、号是长是短，名字都从同一个 x 起排；表头 `.r-name` 用同样的偏移左缩进（`calc(--res-tag-w + 12px)`）压在名字上面（实测表头文字 736 == 名字文字 736）。
  解绑那个 × 改成**绝对定位**（`right: -9px`，hover 才显形不占宽度），否则它会把槽里的号挤成「B…」。
- **试剂名那格：双击弹化合物库的坑 + 单元格点击收一收**（用户：「为什么有时候单击也会出现这个弹窗，单元格这边还是再检查一下」）。
  **根因**：「从化合物库选一个」原来只挂在 `@dblclick.prevent` 上（`ReagentTable` 名字输入框）。而名字那一格 `td` 上还挂着 `@click="pinPreview(r)"`——**点一下输入框（想放光标）就会从 td 冒出一张结构卡**，再点一下（想挪光标 / 关那张卡）就落在双击判定窗口里，浏览器合成 `dblclick` → 库弹窗出来了。所以「有时候单击也弹」= 连着点了两下。
  **改法**：①**双击触发删了**，换成名字格右侧一颗小按钮（`molecule` 图标，`opacity .3`、鼠标进这一行才显形，title「从化合物库选一个」；挂了库的行不显示，改库先点结构卡里的「移除」）；②`td` 的点击改成 `onNameCellClick`：**点在 `input / button / .cmp-pop / .cmp-pick` 上不算「我要看结构」**——以前点进名字框也会弹一张卡把下面的行挡住；③PubChem 那颗放大镜让到左边一格（`right: 22px`），给新按钮腾位置。
  **验证**（探针脚本，注意 Vue 是异步渲染，要等一拍再看）：点输入框 + 合成 dblclick → 没有库弹窗、没有结构卡；点单元格空白处（td 自己）→ 结构卡照旧弹出且是 pinned；点新按钮 → 库弹窗正常打开。
- **组分里加一个「酸」**（用户：「试剂类型还要加一个酸」）。`lib/reagent.js` 的 `ROLES` 在「碱」后面插 `酸`，`ROLE_EN` 给缩写 `Acid`，`ROLE_TONE` 给 `acid`；颜色用**青绿 `#1b6e73`**（跟「碱」的蓝 `#1f6c9f`、「配体」的墨绿 `#2f6b4f` 都错得开），三处都补了：投料行的 `--tone`、组分菜单的 `.qchip[data-tone="acid"]`、反应式箭头文字的颜色表（`scheme.js` 的 `TONE_COLOR`）。
  验证：临时记录里 `酸 / TsOH 1.2 eq` 一行在投料表显成青绿 `Acid`，箭头上 `TsOH (1.2 eq)` 也是青绿（旁边 `Et3N` 还是蓝的）；组分菜单第四行现在九颗胶囊（底物/试剂/催化剂 · 配体/碱/酸 · 添加剂/氧化剂/还原剂 · 溶剂/其他/设为变量）。临时记录已删（`exp 10 / cmp 10`，回收站里只剩 SJ-2-9）。
- **组分菜单：别选字、点得准一点**（用户：「弹窗好像太灵敏感觉又不太灵敏，然后不要文字选中」）。截图里能看到按住菜单时把底下的表格一起拖选了一片。
  **根因**：`.role-menu` / `.role-caret` 上都没有 `@mousedown.prevent`（旁边的 `.cmp-pick`、`CondCand` 早就有）——按住胶囊那一下会先开始**拖选文字**，只要鼠标挪一两像素，浏览器就把这次操作当成拖选、`click` 不触发，于是「有时候点不生效」；同时选中的那一片还会把白色字盖掉（截图里选中的「酸」看起来是个空色块）。
  **改法**：①菜单面板和那颗小箭头都加 `@mousedown.prevent`；②`.qmenu` 统一 `user-select: none`（组分 / 条件 / 时间刻度这些面板都吃这条）；③箭头的点击区域从 11px 图标那一点扩到 `padding: 3px 4px`（原来边上 1–2px 就点空了）。点空白关菜单、点胶囊即选即存的老行为都没变。
  验证（临时记录，验完删了）：`mousedown` 的 `defaultPrevented` 箭头是 true、面板是 true；点「酸」那颗胶囊 → 记录里 role 真的存成 `酸`（服务端回读确认），菜单随之关掉；面板打开时截图里没有选中文字的痕迹。数据仍是 `exp 10 / cmp 10 / trash 1`（只剩 SJ-2-9）。
- **试剂名那两格小按钮：留一颗明确的，PubChem 那颗收进 hover**（用户圈着名字右边那两颗小圆点问「查询或者挂库按钮需要明显一点吗」）。
  原来两颗都是 hover 才显形的极淡圆点（`#d2cdc4` / opacity .3 和 0），小到看不出是按钮、也分不清哪颗是哪个。
  现在：①**「从化合物库选一个」那颗常显**（六边形，13px、`#9e978a`、opacity .7，鼠标进这行加深，`title` 写明用途）；②**PubChem 那颗平时收起**（`opacity 0`，鼠标进这一行才露）——MW 本来就是按名字自动查的，手动重查在「说明」格的「核对」浮层里也有，`is-miss` 那个小暖点仍然会在查不到时把按钮露出来。
- **所有弹窗「太灵敏」的根治：刚打开那 320ms 内，外面的点击不算数**（用户自己点出了原因：「一旦鼠标过于灵敏导致触发两次单击，第二次落点不在弹窗打开区域就直接关掉」）。
  新增 `src/lib/popguard.js`：`markPopupOpen()`（弹窗打开时调）+ `ignoreOutsideClick()`（在「点外面关闭」的处理器开头 `if (ignoreOutsideClick()) return;`），窗口 320ms。
  接进去的地方（都是这套「document 上点外面关」）：`ReagentTable`（名称候选 / 结构卡 / 组分菜单 / 核对浮层 / 化合物库弹窗）、`CondRow`（条件格的选择器，130ms 后开，开的时候 mark）、`CondCand`（候选名下拉）、`CatPick` / `ProjPick`（分类、课题下拉）、`AppRail`（课题切换）、`RulerPick`（温度/时间刻度带）、`EditorView`（⋯ 菜单 / 状态 / 反应类型）、`CompoundDetail`（⋯ 菜单）。
  验证（探针脚本）：点开组分菜单后**立刻**在 body 上补一次 click → 菜单还开着（以前这一下就把它关了）；等 500ms 再点外面 → 菜单正常关掉。列表 / 化合物库 / 设置页都过了一遍没红。
- **投料表「用量」小数位：质量（g）和体积（mL / µL）分开设**（用户：「液体和固体的小数点可以单独设置吗」）。
  以前只有一个 `reagentPrec`，管的是**质量**；体积走同一个数（设 4 位时 BnBr 会写成 `5.7089 mL`，其实量体积没那么精）。现在多一个 `reagentPrecVol`（同样 0/2/3/4，0 = 按量级自适应）：
  - `lib/reagent.js`：`volumeDecimals()` / `setVolumeDecimals()`；体积那几处（浓度折算、存了 µL 的行、按密度折出来的体积、`volText`）统一走新的 `vdec()`。**体积固定位数时去掉尾零**（`30 mL` 不会变成 `30.000 mL`），精度只在真有小数时体现（5.7089 → `5.709 mL`）；质量仍然「设了几位就几位」（`6.9680 g`）。
  - 投料表工具行那颗 `# 小数位` 从「点一下循环」改成**点开一个小弹层**：`质量（g）` / `体积（mL / µL）` 各一排胶囊（自适应 · 2 · 3 · 4 位），按钮上显示当前档位 `4·自`；弹层走 `popguard`，点外面关。
  - 设置页 06 里也拆成两行（原来只有一行「用量小数位」），带一句说明各自的效果。
  - 服务端 `UI_PREF_KEY_RE` 白名单加 `reagentPrecVol`；`store.js` 开机和 `onUiMerged` 都灌两个值。
  验证：质量 4 位 + 体积 3 位 → `6.9680 g` / `5.709 mL` / `24 mL` / `30 mL`（体积不再跟着质量走，也不再补尾零）；弹层开关、点外面关都正常；设置页两行都在。
- **在分类里就地新建，别落到「未分类」**（用户圈着中栏的分段：「在对应分类新建的话，不要默认去未分类里，卡片墙也是」）。
  **中栏列表**：分类段头（`.list-cat-head`）右边多一颗小「＋」（`.list-cat-add`，鼠标进这一段才显形），点了就在这个分类里新建并跳进去（`.list-cat-row` 里并排放，`createIn(sec)`）。「未分类」那一段传 `null`，明确落未分类。
  **卡片墙**：`.grid-group-add` 原来只在 **0 条**的分类上出现；现在**每个组头都有**——0 条时写着「新建实验 / 新建化合物」，有内容的平时收成一颗小「＋」（`.is-quiet`，鼠标进这一组才展开）。实验墙和化合物墙都改了。
  **顺手修掉的坑（重要）**：`store.createExperiment/ createCompound` 原来只传 `category_id`，课题还是取侧栏当前的 `store.project`。在「全部课题」下点某个分类的＋新建 → 记录落进**共用课题**，而那个分类属于「氨基环丁酮类」→ 服务端 `liveCategoryId` 判定「分类在别的课题」直接把 `category_id` 清成 null，于是新建的记录又进了未分类（实测 EXP-22 / category_id null 就是这么来的）。现在**指定了分类就让课题跟着分类走**（从 `recordCategories` 里取那个分类的 `project`）。
  验证：点「原料合成」段头的＋ → 新记录 `SJ-2-13, category_id 18, project 氨基环丁酮类`（改之前是 `EXP-22, category_id null, project ''`）；卡片墙两个组头都露出＋，0 条的那组仍写着「新建实验」。测试记录已删（`exp 10 / cmp 10 / trash 1`，只剩回收站里的 SJ-2-9）。
- **分类那一行改成右键菜单，左键不再「点一下就跳」**（用户：「发挥右键菜单的作用……侧边栏点分类，然后直接跳过去了，有点容易误操作」）。
  中栏列表的分类段头（`.list-cat-row`）原来左键点一下就把整个下拉筛到这一类、整列跳过去，太容易误触。现在**左键什么都不做**（`cursor: default`、`user-select: none`），要做的都进右键菜单：`只看「X」/ 在这里新建实验 / ── / 重命名分类 / 删除分类`（未分类那一段只有前两项——固定桶，不能改名删）。分类筛选仍然可以在顶部那个「状态 + 分类」下拉里做。
  卡片墙的组头右键菜单（实验墙 / 化合物墙）也补上了同样的 `只看「X」` 和 `在这里新建实验 / 化合物`，跟中栏一致。卡片本身的右键菜单（平行 / 复制 / 锁 / 删…）本来就有，没动。
  验证：右键「原料合成」→ 弹层四项，`只看` 动作是筛这一分类、`在这里新建` 走上一轮的 `createIn`（课题跟着分类）；`.list-cat-head` 现在是个 span，左键点到不会筛选。
- **右键在「分类区域」里任何地方都能新建到那个分类**（用户接着问：「就是在对应分类区域可以新建到对应分类吗」）。
  ①右键监听从段头那一行挪到整个分类段 `.list-cat` 上——段头、段内的空白处右键都出分类菜单（卡片自己 `stopPropagation`，仍走卡片菜单，不打架）；②**卡片右键菜单里也补了两项**：`在「X」里新建实验` / `只看「X」`（`experimentMenu` 新增 `opts.category`，中栏列表和卡片墙的卡片都传了；化合物墙同理，`compoundMenu` 也支持「在这个分类里新建化合物 / 只看」）。新建都走 `store.createExperiment(catId)`，**课题跟着分类走**。
  验证：右键卡片 SJ-2-10 → 菜单底部多了「在「原料合成」里新建实验 / 只看「原料合成」」；右键分类名（冒泡到段）→ 弹出四项分类菜单。
- **跨分类拖拽的落点位置修好**（用户：「侧边栏这边跨分类拖拽的时候有点奇怪」）。
  原因：`pointdrag.js` 的命中判定里，**落在「组里但没有卡片」的地方**（分类段头、卡片之间的缝、卡片下面那片空白）以前一律 `gapAt = count`，也就是**排到那一组的最后面**。所以明明把卡片拖到「未分类」最上面，松手却跑到那一组的最底下，看着就是「有点不对」。
  现在加了一个 `gapInGroup()`：在组内卡片里找**离指针最近的那张**，再用跟卡片命中同一套「前后判定」算插入位——指在段头上 = 这一组第 0 位，指在最后一张卡下面 = 末尾；`elementFromPoint` 那条老路（没有快照时才走）也一起换掉了。
  验证（临时记录 SJ-2-14，验完已删）：把它从「原料合成」拖到「未分类」第一张卡的上沿 → 落点槽出现在第一位，松手后 `category_id` 变 null、`sort_index 12` **排在 ZZ-TEST（13）前面**，确实插到了最前；改之前同样操作会排到最末。
- **新增「对照」页：两条记录并排看**（用户：「就是两个实验之间可以做对照吗，如果我要对比板怎么办，或者我要把信息陈列在一起然后做一些推理的话」）。
  新页面 `src/views/CompareView.vue` + 路由 `/compare?a=<id>&b=<id>`（只读，不动任何记录）：
  - 上面是**两块并排**：各自的反应式（`schemeParts` + `composeChainSvg / composeSchemeSvg`，不铺白底、最多 180px 高）和 **TLC 图**（附件里 `category === 'tlc'` 的那几张，并排铺开、点一下用 `FilePreview` 放大），TLC 那行记录（`tlc_note`）跟在图下面——**对比板就看这块**。
  - 下面是**逐行对齐的表**：条件（溶剂 / 温度 / 时间 / 气氛 / 装置 / 光照 / 规模）、结果（产物 / MW / 质量 / 产率 / 选择性）、以及**按试剂名并排的投料**（同名同当量才不算差异）；**不一样的行**左边一条强调色竖条、值变成强调色。
  - 顶部一句「不同：温度 · 溶剂 · Cs2CO3 · HFCI …」，一眼知道差在哪；每条记录都能「打开记录」。
  - 两边都能换：`换 A / 换 B` 走 `ExpPick`。
  **入口**：记录页 `⋯` 菜单「与其他记录对照…」（带当前这条）→ 挑另一条；列表卡片右键「与另一条对照…」（`rowmenu.experimentMenu` 新增 `opts.category`/`onCompare`）。
  验证：`/compare?a=286&b=287`（两块箭头、差异标色、投料逐行）、`/compare?a=182&b=183`（两张 TLC 板并排、点开可放大）、空页提示「上面各挑一条记录」；两个入口都点到底、确实跳到 `/compare?a=…&b=…`。
- **「对照」进了左侧导航**（用户：「就是可以单独出来吗，到侧边栏的话」）。
  `AppRail` 在「条件筛选」和「回收站」之间加了**对照**（新图标 `compare`：两块并排的框，`lib/icons.js`），点进去是 `/compare` 的空页（两个「挑 A / 挑 B」）；带参数从记录/卡片进来时这一项也会点亮，`route.name = compare` 天然对上 `active`。
  顺带把顶部那句差异摘要收了口：超过 7 项只列前 7 个 + 「等 N 处」，不然两条很不像的记录会甩一长串。
- **「对照」改成多实验摊开 + 写结论**（用户澄清：「也不算是对照，就是多个实验放在一起然后对比信息，然后得处结论」）。
  `CompareView` 从「固定 A/B 两列」改成 **N 列（≤5）**：URL 用 `?ids=1,2,3`（还认老的 `?a=&b=`），上面一排记录小签（点 × 拿掉）、「＋ 再加一条」走 `ExpPick`（它能多选）。
  - 并排区列数跟着条数走（`--cmp-cols`，最多 4 列，再多横向滚）：每条一格，反应式 + 自己的 TLC 板。
  - 下面一张**动态列表**：条件 / 结果 / **投料按试剂名对齐**，每一行「不全一样」就标强调色（两条时就是「不同」）。
  - 底部**「结论 / 推理」**输入框（草稿存 `localStorage`，key 按参与记录的 id 排序）+ **「存成筛选表」**：`POST /api/screenings`，`vars` 用 `DEFAULT_FIELDS`（相对标准条件 / 产率 / 选择性），结论进表注，存完直接跳 `/s/:id`——于是「多条实验 + 结论」进了记录本（条件筛选 → 我的筛选表）。
  **顺手修的**：筛选表「相对标准条件」列里规模差原来直接甩浮点数（`0.19996770994303112 mmol`），现在按 3 位收（`0.2 mmol`）。
  验证：`/compare?ids=182,183,206` 三列并排（两张 TLC + 一格没图）、投料行对齐且 CsOPiv 那行标了差异；存表接口用 3 条 + 结论建了一张表（列齐全、渲染成三线表）后删掉；测试用的筛选表已清（库里只剩原来那张 22）。
- **对照页改成「干净陈列」（用户：要「类似信息陈列对比」，从信息里取推理信息，不相干信息处理一下）**：用户先选了「只要干净陈列 + 保住现有骨架」，所以没做任何自动生成文字（**别再往里加自动结论 / 素材句**，用户明确不要）。
  ① **表格只列不一样的行**：`rowOf()` 把每个字段按 `empty` / `same` / `diff` 分档——`empty`（一条都没填）**直接不渲染**（以前满屏「—」），`same` 收成一行「相同：溶剂 dioxane · 温度 110 ℃ … N 项」，点一下才把这几十行摊平（`.cmp-same-row` / `.is-same` 淡色），`diff` 才是表格主体。
  ② **「相同」的判定必须是「每条都有值且全一样」**：一开始按「去重后只剩一个值」判，于是 `RuPhos — — 20 mol%`（只有一条有这个试剂）被错判成相同、藏进「相同」里——那恰恰是「加/去试剂」的**差异**。改成 `filled === vals.length && new Set(vals).size === 1`。
  ③ **派生量降级**：`产物 MW` / `质量` 标 `minor`，平时不出现，只有右上「全部字段」开关打开才露（那条开关同时把空行以「—」摊出来）。只挑一条记录时 `allRows` 恒真（没啥可折叠），但派生量与空行仍按上面的规则收着。
  ④ **结果放大**：每条一列在反应式和 TLC 之间多一条结果条——产率 17px mono 大字，后面跟**相对第一列的差量**（`+11.2` / `−11`，第一列挂「基准」小签），右边吊选择性；产率和选择性都空时整条不渲染（不然只剩一个孤零零的「—」）。
  ⑤ **分段改成因果序**：条件 → 投料（当量）→ 结果（结果压最下面，跟筛选表一个读法；原来是 条件/结果/投料）。
  ⑥ **TLC 压到 190px**（只在对照页 `.cmp-col .cmp-tlc img`）：三张板图会把变量表顶出第一屏。**图本身不裁**（height auto + contain），符合「TLC 图不许裁」那条。
  验证（WKWebView 实测 DOM，5173 + 4780 都看过）：三条条件筛选记录 → 只有「气氛」和 `P(Cy)3 / CsOPiv / RuPhos` 三行摊在表里，「相同」两条分别 6 项 / 4 项、点开摊平、再点「收起」回来；「全部字段」开关把空行和 MW/质量放出来；四条带产率的记录 → `52.3% / 63.5% +11.2 / 96.3% +44 / 41.3% −11`；单条记录（`ids=281`）不再有灰掉的 is-same 行、也不再出现空行。只碰了 `CompareView.vue` + `eln.css`，没动数据。

## 细节存档：卡片墙 / 中栏列表（原 AGENTS §4 那两条，2026-11-13 搬下来腾注入预算）

- `src/components/ExpListPane.vue` / `CmpListPane.vue` — 中栏列表。两边都是「**搜索框 + 一个筛选下拉**」并排一行（`.searchrow`，触发器宽度跟名字走、高度和输入框对齐 31px、菜单右对齐弹出）：实验那边下拉里是「状态 + 分类」，化合物那边只有「分类」，**都没有单独的 chips 行和 ＋新建分类按钮**。选中值形如 `status:进行中` / 分类 id，状态与分类**互斥**（选一个清另一个）。**卡片本身也是「亚克力」**：不描边，纸白 + 柔和投影浮在 `--bone` 列表底上，卡片之间留 **12px** 缝。卡片上那颗小标签是 `compoundSourceLabel(c)`（来源，不再是手选的类型）。**正在看的那条：不要红框、不要描边、也不要左边一条竖条**，**卡片底是一点点极淡的强调色调 `#fcf7f4`**（走强调色同族的极淡粉棕，别用暖黄），**用户点名要「一圈虚线」**：卡片内套一圈 1px 强调色虚线（`::after` + `inset:0`，不吃布局、跟着圆角走）+ 编号变强调色 + 投影深一点；**只要进到一条属于平行组的记录就自动展开那一组**（`EditorView` 的 `load()` 里：`if (e.group_id) store.openStacks[e.group_id] = true`——点卡片堆、点书签、直接开链接、首屏打开都算；用户在页面上手动「收起」仍然生效，直到下一次切记录），**一摞展开着的时候，虚线挪到具体那条组员行上**（面子卡的 `aria-current` 在展开时置 false；不然从书签切过来，选中框落在「这一摞」上、看不出是哪条子实验——用户报过）；组员行的虚线细一点（`rgba(168,71,31,.45)`、`border-radius: inherit`）。收起时虚线回到面子卡。**列表里同一个平行组**（同 `group_id`，`group_size > 1`）**收成一张「卡片堆」**：面子是最早那条（正在看的成员会翻到前面）、角上一个「平行 ×N」、下面一排组员小签（状态点 + 编号 + **状态简称** + 产率；点一下直接跳那条）、卡片头右上角「展开 ▾ / 收起 ▴」在下面列出组员行（**组员行只有文字、不加框线**，行间 2px + 行内 6px 内边距；**两张垫纸挂在 `.stack-top` 上、不能挂 `.exp-stack`**——展开后排纸会露白底在组员行下）；组员少于 2 条（比如搜索只命中一条）就当普通卡片。**组员行「改了什么」不折叠**：一条一项、各自一颗小标签（`.member-diff-item`），别合成「投料（加 X，去 Y 等）」也别让标签被挤竖排（顶栏子元素 `flex: 0 0 auto`）；**只认真改动**：基准那条投料表没填全时别把整张表标成「加」，有投料行就不再另给一颗「溶剂」，只差规模记「改：规模」+ 一句用量；`rxn_type` 只当标签（`.tag.is-rxn`），不算变量。**展开着哪些组、列表滚到哪儿存在 `store.openStacks` / `store.listScroll`**，不要放回组件内的 ref（换页面会重建）。「全部分类」时列表**按分类分段**（`.list-cat`：名字 + 条数，点一下 = 只看这一类），每段就是一个拖放落区——**拖到别段里就是换分类**（`.list-cat-blank` 只在拖的时候冒出来）。**一摞对外的下间距统一由 `.exp-stack` 给 12px**（面子卡片 `.exp-card.is-stack` 的 `margin-bottom` 归零、组员段 `.stack-members` 上距 8px 比 12px 紧一点读作「在这一摞里面」）。

- `src/components/ExpGrid.vue` / `CmpGrid.vue` — 卡片墙（分类分组、缩略图、拖拽换分类、拖到具体位置、落位虚线格；实验卡片上带「平行 ×N」小徽标，点进去左栏那个组就是卡片堆）。**「平行 ×N」钉在缩略图右上角**（`.stack-badge.is-corner`）（别放 `.top` 那行）。**缩略图定高 130px**（`.grid-thumb`，化合物的结构缩略图 `.is-structure` 仍是 148），所以实验卡片 ≈201 高、化合物卡片 ≈221 高，两面墙卡片大小基本一致；反应式是宽图，在 130 的框里居中，上下留白是正常代价。**卡片走「亚克力」那一路**：`.grid-card` **不描边**，靠三层 `box-shadow`（淡投影 + 大范围柔影 + 顶部 1px 内高光）跟画布分开，hover 只加深投影不描边；`.grid-thumb` 不用 `border-bottom` 分界，改用 `#fbfaf7` 的底色差。**同一个 `group_id` 的实验在墙上也收成一摞**（`.grid-stack`：`::before/::after` 是两张纸色纸片（`#faf8f1` / `#fdfcf7`），**和卡片一样大小**，`inset: 0` + `translate(13px,-13px)` / `(6.5px,-6.5px)`（往右上方斜着错开）；错开量别超过 16px（列距 20px 装得下），再大就成一摞砖，各带淡投影；垫纸必须用白色（`#fff` / `#fffefb`），画布是 `#f5f4f1`，纸色差一小就只剩一道灰影，看不出叠；卡片 `z-index:1` 盖住它们，并额外加一道向上的影子压在下层纸上；`stackOf()` 把每个分类里的记录折成 `cards`，面子 = 最早那条，`members` 保留全部；**模板里循环的是 `g.cards` 不是 `g.items`**，落点索引 `gapAt` 也跟着卡片算，别混回记录数）。**一摞的位置按「基准那条」（`anchor` = 最早成员）在列表里的下标算**（`rows` / `stackOf` 末尾按 `slot` 排序）：新建一条平行实验时会排到列表最前面，如果不按 anchor 排，整摞会突然跳到列表最上面（踩过）。一摞点开是面子那条，其余成员在左栏卡片堆和纸外书签里切；**拖一摞要整组一起挪**（`dropCard` 里取 `card.members` 全部 id，逐条 `moveExperiment`），只挪面子会把同一个平行组拆到两个分类里。筛出来只剩一条成员时（`card.members.length === 1`）当普通卡片画，徽标仍按 `group_size` 显示「平行 ×N」。**0 条的分类只占组头那一行**（右边一个小「＋」就地往这个分类里新建，`.grid-group-add`；**拖着卡片时那一行长成 46px 的落点框 `.grid-drop-line.is-armed`**（写着「拖到这里放进「X」」）），不再撑一整格虚线「新建」；只有一组的场景（刚建库 / 正按分类筛）才用大块 `.grid-new`——**现在是「淡色空位」不是虚线框**：半透明白底 + 淡灰「＋ 新建实验」，悬停才浮成一张带投影的白卡（用户明确不要虚线/红框那种）**「全部课题」下每个分组标题后面标出这个分类所属的课题**（`.grid-group-proj`：暖色**胶囊**小标签，`border-radius: 999px` + `#f7f0ea` 底 + `--accent-ink` 字，别做回方块；不然两个同名「321」分不清）。卡片墙的行列距是 **`gap: 26px 20px`**（`.card-grid`）。三层纸要用**色阶**分开（`#faf8f1` → `#fdfcf7` → 卡片纯白）+ 各自一道投影，否则全是白的数不清几层；**垫纸是整张卡片大小、往右上方错开**。两个墙组件都**只有 `.grid-page` 这一层**，外面的滚动容器 `.editor` 和右上角 `.grid-tools` 那一行按钮已经提到容器页（`EmptyEditor` / `CompoundsView`），因为切到表格视图时墙会卸载，工具栏得留在上面。
- **对照页第二版：改成「汇报展示」（用户：「就是类似回报展示，现在太复杂了」「主要就是 tlc 之类的吧，之前好像有个回报相关的」）**：上一版把字段表整理干净了，但一屏里还是「4 列 × 大 TLC + 几十行逐项对齐」，读起来仍是台账。这一版照 `lib/reportcard.js`（`⋯` 菜单里那张「一页汇报卡」）的版式重排：
  ① **一条一列一张小卡**：编号（第一列「基准」小签）/ 日期 → 反应式 → **条件一行**（`condLine()`：溶剂（取投料表 role=溶剂 那行，老记录回落到 `solvent` 字段）· 温度 · 时间 · 气氛 · 装置 · 光照 · 规模，空的略过）→ **相对基准改了什么**（直接调 `sctfields.variations()`，跟筛选表同一套口径；超过 4 项截成「… 等 N 项」，不然拿两条不相干的反应对照时能列出十几项）→ 产率大字 + **相对第一列差量** + 选择性 → 产物 → **TLC 78px 小图**（一排、不裁、图下不写字，点开走 `FilePreview`）。产率和选择性都空时整条结果行不渲染（不然只剩一个孤零零的「—」）。
  ② **整张字段表默认不出现**：原来那套「只列差异 + 相同折一行 + 全部字段」的逻辑保留，但改由右上角「明细 · N 处不同」开关控制（`v-if="showAll"`）。明细里空行不再摆出来，`is-diff` / `is-same` 仍标着——需要逐项对齐、比当量的时候才进。
  ③ 删掉了顶部那句「不同：…」（每张卡自己写着改了什么）；页头描述压成一句。
  验证（WKWebView，5173 + 4780）：三条同组记录 → 一张屏装下三张卡 + 结论框，「明细 · 4 处不同」点开才是整张表（`气氛` / `P(Cy)3` / `CsOPiv` / `RuPhos` 四处 `is-diff`），再点「收起明细」回去；四条带产率的记录 → `52.3% ｜ 63.5% +11.2 ｜ 96.3% +44 ｜ 41.3% −11`，改了什么那行按 4 项截断（`rt · 无时间 · 无气氛 · 20 mmol 等 11 项`）。
- **对照页第三版：突出变量（用户：「就主要是tlc什么的」→ 追问后：「突出变量，然后展示tlc之类的区别」）**：第二版把 TLC 缩到 78px、条件压成一行，但每张卡还是原样重复同一串条件，观众得自己找哪一格变了。这一版把「变量」提到视觉第一层：
  ① **几条都一样的条件只写一次**：`commonConds`（按 `COND_FIELDS` 的七格逐项比，全部有值且全等才入选）在卡片上方写成一行「相同：dioxane · 110 ℃ · 12 h · 封管 · 太阳光 · 0.2 mmol」——没被抽走的格子才是变量。
  ② **卡片上那一行换成变量行**：`varLine()`（`sctfields.variations()`）从 11.5px 淡色提到 **13px 强调色**、放在反应式下面最显眼的位置；基准那条写「基准」（淡一点）。**只挑一条记录时**没有「相对谁」可比，退回显示完整条件一行。
  ③ **TLC 从 78px 放大到 150px**（`flex-wrap: wrap` 不再截断，多出来的板子换行）——用户要的是「看 TLC 之类的区别」，缩到 78 就只剩色块了。仍然不裁图、点开看大图、图下不写字。
  验证（5173）：三条同组记录 → 上方「相同」一行 + 三张卡分别是 `基准` / `CsOPiv 1.0 eq` / `N₂，封管 · RuPhos`，TLC 三张并排 150px 可比；四条不相干反应（无共同条件）→ 「相同」那行自动不出现、变量行列到 11 项被截断；单条记录 → 回到「DCM · rt · 15.5 mmol」整行条件。
- **对照页第四版：TLC 自由对比（用户：「就是假设我需要自由对比呢」→ 追问 →「自由对比tlc」）**：前面几版一直把 TLC 当卡片里的附属图，尺寸怎么调都不对（跟着列宽挤、三条一列只能塞下一张）。这次干脆**把 TLC 从卡片里拿出来**：
  ① 新一节「TLC 对比」（`.cmp-tlc-box`）：`tlcList` 把挑进来的**所有**记录的所有 `category='tlc'` 附件摊成一排——240px 高、按原图比例、`flex-wrap` 换行，每张下面标「编号 + 展开剂/Rf」（`at.note`，没写就看记录的 `tlc_note`），点开走 `FilePreview` 看大图。
  ② 卡片里不再有 TLC（`is-thumb` 那套样式一并删掉，别留死规则）；卡上的信息就剩 编号 / 反应式 / 变量行 / 结果 / 产物。
  ③ 这一区**不跟基准、变量、列宽绑**：谁跟谁比由用户自己看——他这次要的就是这个自由（不是我前面猜的「基准可换 / 字段可勾」）。
  验证（5173）：三条同组记录 → 4 张板子并排（SJ-2-2 三张 + SJ-2-6 一张），不裁图、超出换行；点开大图正常；没 TLC 的记录这一区直接不出现。
- **TLC 图注要留着（用户：「图注需要保留吧」）**：拆成自由对比区时只写了「编号 + 展开剂」，把**文件名**那一截丢了（老版是 `at.note || at.original_name`）。图注现在三截：**编号**（强调色）+ 展开剂/Rf（附件 `note`，没写回落到记录的 `tlc_note`）+ **原文件名**（`ink-4`、10px、过长 ellipsis，`title` 里给全名）。实测这批数据附件 note 和记录的 `tlc_note` 都是空的，只有 `original_name`（`粘贴-1794365984090-1.png` / `1000051761.jpg`），所以之前等于只剩编号。
- **新增「排版板」＝自由画布（用户拿自己 ChemDraw 里拼的汇报页问「可以类似这样自由吗」，选了「先看方案再动手」→ 看完方案说「试试」）**：设计稿在 `BOARD-DESIGN.md`，第一版落地如下。
  ① **数据**：`boards` 表（`title / project / page / items_json / created_at / updated_at`），`items` 每项 `{id,type:'tlc'|'scheme'|'text',ref,code,x,y,w,caption,z}`。**坐标 0.1mm 整数**（A4 = 2100×2970）：屏幕按百分比摆，导 PDF 时 ÷10 得 mm；**图片只存宽**，高按原图比例。
  ② **接口**：`GET/POST /api/boards`、`GET/PUT/DELETE /api/boards/:id` + `GET /api/tlc?project=`（素材抽屉要的 TLC 清单，join experiments 拿编号）。**`PUT` 只认 title/project/page/items 四个字段**，items 上限 400。
  ③ **画布**（`BoardView.vue`）：白纸按「可视高度」等比缩放（`min(100%, clamp(360px, calc((100vh-210px)*比例), 780px))`），素材 `left/top/width` 全部用百分比 + `--bscale` 换算字号（图注 / 文字块跟着纸缩放）。拖动、右下角缩放都是 mouse 事件；方向键 1mm、Shift 10mm；双击改图注（`feedback.prompt`）；工具条 置顶/置底/水平居中/删除。
  ④ **导 PDF**：`boardHtml()` 把 items 拼成一张 210×297mm 的绝对定位 HTML，走现成的 `/api/print/pdf`（`server/print.swift`），不新写导出器。
  验证（WKWebView + 真接口）：建板 → 点素材加进画布（两张 TLC + 一张反应式）；拖动后 `left 5.71%→19.62%`、`top 13.47%→20.03%`；拖右下角 `w 29.52%→42.29%`；加一段文字 → 变成 4 块、Delete 又回到 3 块；防抖自动存（`GET /api/boards/1` 里 items 与屏幕一致）；**导出 PDF 实测**（用真 `lib/board.js` 拼页面 POST `/api/print/pdf`，`sips` 转图看过：两张板子 62mm 并排 + 各自图注 + 下方反应式 + 图注，都在 A4 内）。测试板已删（`boards` 回到 0 行），没碰任何记录。
  **注意**：服务端加了新表/新路由，**必须重启 4780**（`npm run serve`）才生效；我重启过一次。
- **排版板补成「记录里的信息都能摆上去」，同时把「对照」页撤掉（用户：「就是实验内部的信息都可以展示上去，然后对照感觉就不用了，只要排板板就行了，但是可以弄得完善一点」）**
  ① **块**：`lib/board.js` 里 `BLOCKS` = 编号 / 反应式 / 条件 / 投料表 / 结果 / 结论，`blockHtml(kind, exp)` 一个函数出 HTML；配上原有的 **TLC 图** 和 **一段文字**，一条记录能摆的东西就全了。**素材抽屉改成按记录分组**：一条记录一行「编号 + 六个胶囊 + 它自己的 TLC 小图」，点胶囊就落一块。
  ② **两条铁律立起来**：坐标还是 0.1mm 整数，但**屏幕上不再用百分比**——给纸张加 CSS `zoom`（`fit()` 算「适应窗口」，另有「100%」档可滚），纸里字号间距全按 **mm / pt** 写；块的 HTML **只有 `itemHtml()` 一份**，屏幕 `v-html`、PDF 拼进 `boardHtml()`。这样**屏幕和 PDF 长得一样**，以后再改块样式不用改两处。
  ③ **撤掉对照**：删 `src/views/CompareView.vue`、路由改 `/compare` → `/boards` 重定向、侧栏去掉「对照」、列表右键与记录页 `⋯` 里的「与另一条对照…」一并删除（`rowmenu.js` / `ExpListPane.vue` / `EditorView.vue`）。`ExpPick.vue` 保留（筛选表、接上一步还在用）。
  ④ **完善**：靠边 / 水平居中 4.5mm 吸附、⌘D 复制、A4 竖横一键切、100% / 适应窗口两档缩放、新块按「已排到哪儿」的实测底边往下排（`cursorY` + `syncCursor()`，连点时先按 62mm 估一格）。
  **踩到的坑**：导出 PDF 里投料表「用量」整列被裁掉 —— `server/print.swift` 给的页面视口是 **595.28×841.89 CSS px**（不是 pt），A4 = 210mm = 794px，所以 `PRINT_CSS` 必须 `body { zoom: 0.7498 }`（跟 `lib/print.js` 的 `A4_CSS` 同一个道理）。
  验证（WKWebView + 真接口 + sips 看 PDF）：抽屉 9 条记录各带胶囊；依次加 编号/反应式/条件/投料/结果/结论 六块 → 内容正确（`SJ-2-1 · A to C`、`条件 THF · −78 ℃ · 12 h · N₂ · 圆底烧瓶 · 40 mmol`、投料表 6 行、`产物 苄基环丁烷醇 · 产率 52.3% · 质量 4.9476 g`、结论占位）；新块落点 y=152.1mm 接在已有内容下方不叠；导 PDF 一页 A4，表格四列完整、图注居中、反应式与 TLC 都在；测试板都删了（用户自己建的那张 `排版板` id=2 **没动**）。
- **拖一下就「飞走」（用户报的）**：排版板第二版把坐标换成 mm 之后，`unitsPerPx()` 写成了 `1 / (MM_PER_PX * 0.1 * zoom)` = 37.8/zoom，而真值是 `MM_PER_PX / 0.1 / zoom` = 2.646/zoom —— **大了 14.3 倍**，鼠标动 1px 块就窜出 14px 的位移，看起来就是「一拖就滑走」。改成后者，并顺手加 3px 死区（不足 3px 不算拖，只是点一下别把块挪歪）。
  验证（WKWebView 派发真实 mouse 序列，board 2）：+60px / +30px 拖拽 → 块从 `8mm,7.4mm` 到 `40.2mm,23.5mm`，即 +32.2mm / +16.1mm，正好等于 `60 × 2.646 / zoom(0.4935)`。**注意**：那次验证拖的是用户自己那张板（id 2）的第一块，跑完已经按原坐标 `x=80,y=74` 写回去了。
- **拖动改顺滑（用户：「拖拽还能顺滑一点吗」）**：以前每个 `mousemove` 都改响应式坐标 → Vue 每帧重渲染 + 写 `left/top`（触发重排），加上 Safari 的 mousemove 又密，拖起来发涩。现在：
  ① **rAF 合帧**：mousemove 只记最新坐标（`pend`），一个 `requestAnimationFrame` 里最多写一次 DOM；
  ② **拖的时候不改坐标**：只写 `el.style.transform = translate(...mm)`（合成层，不触发重排），**松手才把最终 x/y 回写进响应式数据并赋值 `left/top`**（顺序是先写 left/top 再清 transform，否则会闪回原位一帧）；
  ③ 拖起来给 `will-change: transform`，`body` 挂 `is-board-dragging`（grabbing 光标）；
  ④ **吸附有参考线了**：4.5mm 内吸到左/中/右时，页面里画一根 0.28mm 的强调色竖线（`guideAt`），不再是「莫名其妙跳一下」；缩放（拖右下角）同样走 rAF + 直接写 `style.width`。
  验证（临时板 + 真实鼠标序列）：拖动中 `left` 保持 30mm 不动、`transform(64.3mm, 32.2mm)` 跟手、`will-change=transform`、`body.is-board-dragging`；吸到中线时 transform 46.1mm、参考线在 105mm；松手后 `left=74mm`（正好中线）、transform 与 willChange 清空、`items.x=740` 落库；负方向拖 -170px → -91.1mm，数值都对得上 `px × 2.646 / zoom`。
- **纸张会上下滑动（用户：「你把页面滑动的问题彻底解决一下，就是纸张会上下滑动」）**：根因有两层。
  ① **整页本来就能滚**：`.single` 是滚动容器（`overflow-y:auto` + 底部 100px 呼吸位），而画布高度是**硬算的** `calc(100vh - 250px)` —— 两者对不上，纸张连带整页上下滚。现在排版板单独一套锁死的布局：`.board-single { overflow: hidden; padding-bottom: 16px }`，`.inner` 变成 `flex column` + `height:100%`，`.board-wrap` / `.board-stage` 用 `flex:1 1 auto; min-height:0` **吃掉剩余高度**，`fit()` 按 stage 的**真实高度**算 zoom → 纸永远刚好装下、外层一点都滚不了。
  ② **工具条一出现纸会缩一下**：选中块时底部 `.board-tools` 才渲染，stage 高度变了 → `fit()` 重算 zoom → 纸张「跳」一档。现在外面包一层 `.board-tools-bar { min-height: 30px }` 常驻占位，工具条在不在高度都一样。
  `.board-stage` 默认 `overflow: hidden; align-items: center`；**只有钉住「100%」时** `is-pinned` 才 `overflow:auto; align-items:flex-start`，让纸自己在 stage 里滚，窗口照旧不动。
  验证（WKWebView，1280×820 与 1400×900 两种窗口）：`document.scrollHeight == clientHeight`、`.single` 也不可滚、stage 无内滚；纸张可视尺寸正好等于 stage 减 16px 留白；点「100%」→ document 仍不可滚、stage `1123/621` 内部可滚、zoom=1；点回「适应窗口」再拖 +60/+30px → `30mm,30mm → 59mm,44.5mm` 且落库 `x=590 y=445`；选中块前后 `zoom=0.521149` 一分不差（纸不跳）。
- **记录页「没超出页面但还是会滚动」（用户截图 /e/121）**：`is-fit` 的判断一直没生效。根因两条：
  ① 判据错：原来量 `scrollHeight − paddingBottom`，而 `.editor` 底部有 **120px** 呼吸位，`scrollHeight` 是含这段 padding 的 —— 只要内容底 + 120 超过了可视高度，`scrollHeight − 120` 就把空白当内容算，判成「放不下」；于是**内容明明装得下，还能往下滚进那 120px 空白**。
  ② 量的时机错：只在挂载 + 窗口 resize + `[exp, page, liveScheme]` 变化时量，谱图 / 反应式图 / 字体异步到位后就不再重量（实测 1435 高的窗口里内容底 1286，`is-fit` 却是 false）。
  改法：`updateEditorFit()` 改成量 **`.editor-inner` 的真实底边 + 24px** 与 `clientHeight` 比；`scheduleFit()` 立即量 + 下一帧 + 250ms + 900ms 各补一拍；`ResizeObserver` 同时盯 `.editor-inner` 和 `.sheet`；监听容器的 `load`（捕获，图片）和 `document.fonts.ready`；`.editor` 加 `overscroll-behavior: contain`；`is-fit` 时顺便把 120px 呼吸位收成 24px。
  验证（WKWebView 三档窗口，把量测值直接画在页面上截图）：**1600×1300** → `class="editor is-fit"`、内容底 1219 + 24 ≤ 1300、`scrollTop=400` 设不动（**滚不动 ✓**）；**2196×1435** → `is-fit=true`、内容底 1286、可滚=false；**1280×820** → 内容底 1202 > 820，`class="editor"`（无 is-fit）、`scrollTop=400` 生效 —— 该滚的时候照旧滚，没滚坏。
- **结果块加一层「TLC 判断」+ 修「反应式上的条件超出了」（用户：「如果变量实验但结果只有 TLC 呢，大部分小反应的变量实验都是看 TLC，然后再去详细产率」→ 选了「结果块自带 TLC」+ 五档）**
  ① **字段**：`experiments.tlc_verdict`（`ensureColumn`，老记录空串不受影响）；`EXP_COLUMNS` 白名单 + `FIELD_LABELS`（中文「TLC 判断」）一起补，**别忘了 `EditorView` 的 `fields` 也要加这个键**——`FIELD_KEYS = Object.keys(fields)` 同时管「读进页面」和「保存 payload」，漏了就点了不落库（第一版就是这样：界面上选中了、库里还是空串）。
  ② **界面**：结果块表格下面多一行「TLC 判断」——五档胶囊（`lib/ui.js` 的 `TLC_VERDICTS`：原料消失 / 部分转化 / 有新点 / 明显副点 / 没反应，再点一次取消），右边并排**最多 3 张 22mm 板图**（多出来显示 `+N`，点开 `FilePreview`）。产率那格在「选了判断但还没称」时占位写**「待测」**。
  ③ **排版板**：`BLOCKS` 多一个「TLC 判断」块（`blockHtml` 的 `verdict`：判断 + 展开剂/Rf 两行），几条记录摞起来就是一张筛选总结页；抽屉胶囊也补上。
  ④ **顺手修的**：`composeChainSvg` 的箭头上方条件**以前硬排一行 + 箭头封顶 360**，长条件会直接画出箭头区域、压到结构上甚至被裁掉（用户截图「反应式上的条件超出了」）。现在「先排一行，塞不下折两行」，箭头节点宽度取 `max(arrowLen, capW) + 26`，字永远在框里。**改完发现老图还是旧的**——`scheme_cache` 只按投料表 `sig` + 结构指纹判新旧，排版改动不算，所以加了 `server/db.js` 的 `SCHEME_LAYOUT_VER`（启动时按它一次性清空缓存），以后改反应式排版记得 +1。
  验证（WKWebView + 真接口）：点「部分转化」→ 库里 `tlc_verdict="部分转化"`、产率占位变「待测」；再点同一颗 → 回到 `""`（测试后已还原，没留在用户记录里）。排版板上两块 verdict：`TLC 判断 部分转化` / `（还没填 TLC 判断）`。给 8 个试剂的条件排在箭头上方时：改前 svg 942×270、那行字 478px 且贴着结构；改后 286×290、折成两行（290..430 / 195..525），探针确认没有字出画布或压结构。第 1 页 sheet 高度 1065 → 1035（预算 1106），**仍是一页的量**（TLC 小图压到 22mm、最多 3 张就是为了这个）。
- **分工定调：记录只做「收集」，板做「对比 + 结论」（用户提的），并按这个方向补了板的能力**：记录页这边把 TLC 收得更轻 —— 结果区不再铺一排骨图，改成 **`tlc_shot_id` 一个引用**（小缩略 + 文件名，点开大图；只有一张 TLC 时自动用它，多张点「换」挑），TLC 判断那五档保留。
  板上补三样：**对比表块**（`block:'compare'` + `refs[]`，抽屉「对比表…」挑 2–8 条 → 一张 `编号 / 改了什么 / TLC 判断 / 产率` 的小表；「改了什么」复用 `sctfields.variations()`，>3 项截断）、**结论块**（`block:'concl'`，带「结论」小标题的文字块，双击改字）、**成组摆放**（抽屉按钮 → 挑几条 → 每条自动生成 `条件` + `TLC 判断` 两块并竖排）。`itemHtml(it, exp, ctx)` 多一个 `ctx={get(id)}`，屏幕和导出都得传（模板里漏过一次，表里只剩「至少两条记录」）。
  **踩到的坑**：① `EditorView.fields` 是显式 reactive 对象、`FIELD_KEYS = Object.keys(fields)` 同时管读和存，**新字段忘了加进 `fields` 就不会落库**（第一版点完 TLC 判断，库里还是空串）；② 板子防抖 700ms，**关标签页那一下会丢**（`onBeforeUnmount` 只在路由切换时跑）→ `pagehide`/`beforeunload` 补一次 `saveNow(true)`（`api.saveBoard(..., {keepalive:true})`）。
  验证（WKWebView + 真接口）：点「部分转化」→ 库里 `tlc_verdict` 落盘、产率占位「待测」；「换」能选另一张板并写 `tlc_shot_id`；抽屉「对比表…」勾 SJ-2-1 / SJ-2-11 → 表头 `编号 | 改了什么 | TLC 判断 | 产率`、首行「基准」；「成组摆放…」勾两条 → DOM 5 块、库里 `items=5`（`concl@180 conds@880 verdict@970 conds@1130 verdict@1220`，真接口读回核对）。测试板全删了，用户自己那两张（id 2 / 7）没动。
- **设置页：功能搜索 + 子功能快速选择（用户：「设置这边开始有点复杂了」「怎么快速切」「还有就是子功能快速选择」）**。设置页换成了真·二级侧边栏（`.panes` + `.listpane`，208px，跟实验记录 / 化合物库那根中栏同一套：bone 底、分隔线、自己滚），右边 `.editor > .editor-inner.set-inner`（max 860px）。侧栏条目 13px、当前项 `#eae7e1` 实底 + 500 字重（第一版是纸白卡 + 投影，看着像浮在内容里的卡片，用户说「干脆直接做成二级侧边栏」，就改成实底了）。
  ① **功能搜索**（`SET_SEARCH`）：标题框下面一个搜索框，输入就换成命中列表（每条两行：设置项 + 它属于哪个模块），点一条 = 切模块 + `scrollIntoView({block:'center'})` + `is-flash` 闪 1.4s。索引里 `label` 是给人看的标题，`kw` 塞别名（TLC / 产率 / 备份 / 编号 / 局域网 / 二维码…），`anchor` 指到卡里那一节。
  ② **子功能快速选择**（用户最新提的）：`SET_SUBS` 给出每个模块的子项，**只在当前模块底下就地展开**（缩进 26px、11.5px、`--ink-3`），点一下走同一个 `jumpTo(anchor)` 滚过去闪一下——省掉「先切模块、再往下翻」。搜索框有字时自动收起，免得和命中列表打架（两条路都通到同一批锚点，但一个是「我知道叫什么、跨模块找」，一个是「我在这一块里、找下一节」，不重复）。窄屏（≤900px）侧栏本来就是横向胶囊，排不下就不显示子项。
  为此给各卡补了锚点：`set-book-basic` / `set-lan` / `set-qr` / `set-datadir` / `set-backup` / `set-keys` / `set-peek`，加上原有的 `set-blocks` / `set-fx` / `set-scheme` / `set-tlc-n` / `set-decimals` / `set-quick`。**踩过的坑**：`jumpTo` 抢在 `v-if` 换模块的 DOM 之前跑就找不到元素（`goHit` 里必须 `await nextTick()`）；`--ink-4`（#b4b2aa）当可点条目的字色对比度太低，换成 `--ink-3`（#8d8b84），hover 才到 `--ink`。
  ③ **持久化**：当前模块存 `uiprefs` 的 `setMod`（服务端白名单已加）。`mod = ref(uiGet('setMod','book'))` 写在 `uiMerge(boot.uiPrefs)` 之前会先拿到默认值，所以要 `onUiMerged` 重读一次，否则刷新后跳回「记录本」（踩过）。
  验证（WKWebView + 真接口）：搜「备份」→ 命中「备份 / 还原」+ 副标「数据与备份」，点进去落在 `set-backup` 那一行并闪一下；`记录页` 模块下点「挂几张板」→ 滚到 `set-tlc-n`；`界面` 模块下两条子项（快捷键 / 书签悬停预览）都在；窄屏 900px 下子项隐藏、模块变胶囊。测试完把用户原来的 `setMod` 写回去了（别留我的点击痕迹）。
- **「各条件结果」收成一张小表（用户圈图问「所以这个要怎么办」→「变成一个小表吧」）**。原来的排法是每行一组 flex 标签：`1  [L] RuPhos   产率 [__] %  选择性 [94:6 / 99% ee]  备注 [（选填）]`——**标签每行重复一遍**，两个候选都空着时满屏一样的占位字，看着像把同一份数据复制了两行。现在换成 `.rtable` 小表（跟上面结果表同一套字与线）：表头只写一次 `条件 | 产率 / % | 选择性 | 备注`，一行一个候选，占位符统一成「—」（备注留「选填」），数字格照旧 `input.n`（mono、右对齐）；`%` 挪进表头，不再每格跟着一个孤零零的 `%`。`condWhat()` 顺手补上当量（`[L] RuPhos · 20%`）——原来只写名字，两个候选都 20% 的时候看不出差别；条件那格 `max-width:0` + ellipsis，长了悬停看全。列宽 18 / 54 / 108 / 126，纸面内宽 595 下条件那格还有 ~283px。行高比原来矮一点，第 1 页 1078（预算 1106），**打印仍是一页的量**。
  死代码一并清掉：`.condres-row` / `.condres-f` / `.condres-in` / `.condres-num` / `.condres-u` / `.condres-lbl`（`grep` 确认模板里没有残留）。验证（WKWebView + 真接口）：SJ-2-8（206）两行显示 `[L] RuPhos · 20%` / `[L] Dcpf · 20%`，三个格子都是「—」，填了值的那行是 mono 右对齐、`>20:1 / 99% ee` 只在 108px 里截断不失真；测 `yield_pct` 输入只改自己那一行（不串行），且**测试值没有落库**（`conds_json` 核对过还是 null）。
- **设置页侧边栏：加宽 + 手风琴展开（用户：「稍微加长一点，类似化合物和实验那边，然后展开和收缩动画，状态保存」）**。宽度 208 → **288px**（实验记录 / 化合物库那根中栏是 336，设置页条目短，288 刚好是「同一个样子但不浪费」），窄屏（≤900px）仍是横向胶囊、没有箭头也没有子项。
  模块行右边一颗 `chevron` 小箭头（11px，朝右 = 收着，`rotate(90deg)` = 展开），只有 `SET_SUBS` 里真有子项的那几块才有箭头；`课题与分类` 没子项，就只剩「点 = 切过去」。
  展开 / 收起：`openMods`（数组）+ `setOpen(key,on)`，**点模块 = 切到它 + 展开它；点已经选中的那块 = 收起 / 再点展开**；搜索命中切模块时也顺手展开。动画走 `max-height`——`subsMax(key)` 按条数算 `n*27px`（子项定高 27px，跟 `SUB_ROW_H` 对上），不猜大值，所以高度是「刚好」的，不会有 220ms 的视觉延迟或突跳；另有 `opacity` 160ms。收起时 `pointer-events:none` + `tabindex=-1` + `aria-hidden`，不会接走点击和 Tab。
  **状态存 `uiprefs` 的 `setOpen`**（`string[]`，跟 `setMod` 一样换浏览器 / 重开还在）：服务端白名单 `UI_PREF_KEY_RE` 加了 `setOpen`（**改这个必须重启服务**，不然推上去会被丢掉），`onUiMerged` 里跟 `setMod` 一起重读。没存过 = 只展开当前那块（`readOpen()` 用 `setMod` 当默认），所以新浏览器看到的还是「当前模块展开」。
  **踩到的坑**：① 子项原来是直接挂在 `listpane-body` 这个 flex 列里，加了动画容器后必须包一层 `.set-group`，否则 `max-height` 包不住模块行；窄屏 `flex-direction: row` 时 `.set-group` 也要改成 row、并清掉组间 `margin-top`，不然胶囊会竖着叠。② 子项改成 `display:flex; height:27px` 才能让 `n*27` 真的是高度（原来 `padding:5px` + 行高算出来 26.7px，累积几行就会底部被裁一条）。
  验证（WKWebView + 真接口）：新浏览器打开 → 当前模块（界面）展开、其余收着；连点「记录页」「数据与备份」→ 三个都开着、`ui_prefs.setOpen` 跟着变；刷新后仍然三个开着；再点一次当前模块 → 收起、`setOpen` 里那条没掉其他条。测试完把 `setMod` / `setOpen` 写回用户原来的「界面 / 只开界面」。
- **结果区合并：一张表，一行一个候选（用户：「意思就是直接合并这两个，或者有其他更好的方案吗」→ 选「一张表 + 填质量自动算产率」，记录级产率「取最高」）**。
  上一版把「各条件结果」收成了第二张小表，用户圈图说还是想要**一张**。判断：真正重复的不是布局而是**两套产率**（结果表一个是整条记录的、条件表一个是每个候选的），所以按「候选成为结果表的行」来合并，而不是把两张表贴在一起。
  现在的样子（候选 ≥2 才接管，`multi` 多步优先，没候选 / 只有一个候选还是老样子）：
  ```
  结果  一行一个候选
  [1] 丙炔基氨基环丁酮   性状 [白色固体]   MW [431.6]
  理论产量 0.0863 g（0.2 mmol） · 最高 70.9%（2 个候选）
       条件                  质量 / g   产率 / %   dr / ee   备注   TLC
  1    [L] RuPhos · 20%      0.0612     70.9       > 20:1     —     图
  2    [L] Dcpf · 20%        0.0488     56.5       > 20:1     —
  ```
  ① **产物是共同的** → 名称 / 性状 / MW 提到表格上面一行（`.res-shared`，`.pick-wrap` 那套挂库小签和 `molecule` 挑库按钮照旧），`理论产量` 和「最高 X%（N 个候选）」也写在这一行；原来表下面那行 `res-note` 在候选模式下不重复。
  ② 表里每行：序号 + 条件（`condWhat()`，带当量）/ 质量 / 产率 / dr·ee / 备注 / TLC（板图 `rowspan` 挂在第一行）。**质量填了就按 `base_mmol × 产物 MW` 自动算产率**（跟投料表同一个式子，`yieldInfo()`），手填过产率就不再自动覆盖（`candTyped`，跟单行那套「手填过就不动」一致）。
  ③ **记录级 `yield_pct` = 候选里最高的**（`rollup()`）：筛选表 / 卡片墙 / 导出只认这一个数，而筛选表本来就会按 `cond` 展开、优先读 `conds[i].yield_pct`（`sctfields.autoValue`），所以两边都对得上。
  ④ 数据：`conds` 多了 `mass`（质量 / g），`EditorView` 的 load / save 映射和 `server/index.js` 的 `normalizeConds` 都加了这个字段（`filter` 里也算一条，不然只填质量的候选会被当成空行丢掉）。**改 server 要重启**。
  ⑤ 旧的两张表痕迹全删：`#conds` 插槽、`.condres*` 一整段 CSS、以及 EditorView 里那段模板。**注意**：`2026-11` 时库里带 `conds` 的记录**只有 SJ-2-8（206，空的筛选）**，它是空的所以不需要迁移；以后再改这块要记得先 `select` 一遍带候选的老记录。
  验证（WKWebView + 真接口）：206 上敲 `0.0612` / `0.0488` → 两行分别算出 `70.9` / `56.5`，库里 `conds_json` 落了 `mass`，记录级 `yield_pct=70.9`（= 最高）；多步记录 SJ-2-12（287）/ SJ-2-1（121）仍是「一步一行」，没被候选模式抢走；第 1 页高度 1078 → **1005**（预算 1106），打印仍是 2 页。测试值已还原（`conds_json` / `yield_pct` 写回空的）。
  **补：CSS 返工（用户看了一眼：「可以这样，但是 css 有点没弄好」）**。三处都是「这一行不在 `.rtable` 里」造成的：
  ① 表上面那行共同信息（产物 / 性状 / MW）的 `<input>` **没有任何样式接管**，用的是浏览器默认的 2px 灰框 + 白底，跟表里那种「没有框、悬停才出底色」的输入完全两个语言；`性状` 和 `MW` 还被挤成 84 / 56px，字被截断。现在 `.res-shared input` 自己按掉边框（transparent → hover `#f8f7f2` → focus 才出 `--line-2`），字号 / mono / 右对齐跟 `.rtable input` 对齐，宽度 88 / 60px。
  ② **「理论产量」和「最高 X%（N 个候选）」原来塞在同一行**，纸面内宽只有 ~540 时必折成两行，把「结果」这块撑到 42px 高。改成：上面一行只留 产物 / 性状 / MW（`产物` 给 `flex: 0 1 210px`，性状和 MW 紧跟，别被推到最右边留一大片空白），`理论产量 …` 回到底下那行 `.res-note`（跟单条记录一个位置），`最高 X%` 直接去掉 —— 表里每行都写着，摘要再说一遍纯占宽。
  ③ 候选表本身：`条件` 那列让出宽度，`质量 64 / 产率 64 / dr·ee 78 / 备注 96`，`.res-cand-cell` 用 flex + ellipsis（条件名长了不会把行撑开）。
  量过：第 1 页 1010（预算 1106），打印还是 2 页；填 `0.0612 / 0.0488` → `70.9 / 56.5`，库里的 `yield_pct` 仍是最高那个 70.9。测试值又还原了一次。
  **补 2：候选行改成 `Entry 1/2`（用户：「这边稍微优化一点，就还是 entry，然后不要太挤」）**。第一格原来是一个 9.5px 的裸数字 + 条件挤在一格里（`1 [L] RuPhos · 20%`），现在拆成两格：左边 `Entry 1`（跟投料表变量行同一个写法：mono 9.5px、`--ink-4`、`nowrap`，56px 宽），右边才是条件（12px、`--ink`、超长省略 + `title`）。
  同时把行松开：`.res-table.is-cand tbody td` 上下 padding 3 → 5px，行高 27 → 36px；列宽 56 / auto / 62 / 62 / 78 / 92。
  **坑**：列宽写 CSS 改不动 —— `.sheet .res-table:not(.is-multi) .r-mass`（4 个类）优先级压过 `.res-table.is-cand .r-mass`（3 个类），所以候选模式的宽度现在**直接内联写在 `<colgroup>` 的 `<col style>` 上**（以后动这几列去改模板，别去 CSS 里找）。
  量过：第 1 页 1030（预算 1106），打印仍 2 页。
- **切记录时停在同一页（用户：「假设你在第二页，切换实验的话就也到对应的第二页，如果没有第 X 页的话就默认第一页，然后这个设计也放在模块那边可以更改」）**。
  以前 `route.params.id` 的 watcher 里是 `page.value = query.p === '2' ? 2 : 1`，所以从第 2 页点另一条实验就被弹回主记录页（第 1 页）。（还有一行 `page === 3 && sheetPrefs.attachments` 的老特例，是「附件」还排在第 3 页那个年代的残留，现在附件已经是第 4 页，那行等于死了。）
  现在：`keepPage`（`uiprefs` 的 `pageKeep`，默认 **开**）→ 切记录时 `pageExists(当前页)` 就留着，否则按 URL / 回第 1 页。`pageExists()` 读 `pageTabs`：**1 / 2 永远有**，3（文献）要 `sheetPrefs.lit`、4（附件）要 `sheetPrefs.attachments` —— 也就是说「第 X 页不存在」在现在的版式里只有一种情况：那一页在设置里关掉了。
  设置入口：**设置页 04 界面 → 新增一张「切换记录」卡**（`id="set-pagekeep"`，一个勾「切记录时停在同一页」+ 一句说明），同时进了 `SET_SUBS.ui`（侧栏子项）和 `SET_SEARCH`（搜「翻页 / 第2页 / 续页 / 切记录」都能命中）。服务端白名单 `UI_PREF_KEY_RE` 加了 `pageKeep`（**改完重启服务**）。
  验证（WKWebView + 真接口）：`/e/206` 点「第 2 页」→ 切到 SJ-2-11 → 仍停在「第 2 页 · 续页」（截图里 `aria-selected` 在第 2 页那颗上），同时弹「已切换到 SJ-2-11」；把 `pageKeep` 写成 `false` 再走一遍 → 回到「第 1 页 · 主记录」。测完写回 `true`。
- **滚轮切记录 + 顶上两颗翻页箭头（用户：「滚动可以切换实验吗，然后切换页的话怎么办」→「滚动切换记录，页面上再加一个切换页面的按钮箭头，鼠标加键盘有点麻烦，但键盘快捷还是保留」）**。
  ① **滚到头再滚 = 切上/下一条记录**（`scrollSwitch`，设置页 04 的勾，默认开）。判定在 `editorEl` 的 `wheel` 上（`passive`，只读 `scrollTop` 不改布局）：先看这一下是不是**已经顶到底了**（`scrollTop + clientHeight >= scrollHeight - 2`，向上则 `scrollTop <= 1`）——纸面本来就放得下、不需要滚的时候这两个条件同时成立，竖向滚轮直接算切换；放不下就得先自己滚到底，再**累计 140px** 才切，`380ms` 手停就重新累计、切完 `700ms` 冷却，所以看着看着不会突然被弹走。`neighborExp()` 的顺序按**左栏列表**（`store.items`，当前这条被筛掉不在列表里才退回平行组），到头就停、不绕回。
  ② **顶上 `‹` `›` 两颗翻页箭头**（`.pg-arrow`，贴在页签两边；`prevPageNum` / `nextPageNum` 读 `pageTabs`，到头的方向 `disabled` 置灰）。跟 ←/→ 同一个口径、同一套「到头就停」，翻完滚回顶部。
  ③ **键盘 ←→ 翻页 / ↑↓ 切平行实验照旧保留**（用户明确说「键盘快捷还是留着」）。滚轮切换走 `router.push`，所以 `pageKeep` 照样生效（第 2 页滚走还停在第 2 页）。
  验证（WKWebView + 真接口）：`/e/206` 点 `›` → 到「第 2 页 · 续页」、`‹` 变可用；`.editor` 滚到底再发 3 个 `wheel`（80/90/100）→ 切到 SJ-2-7 并弹「已切换到 SJ-2-7」；把 `scrollSwitch` 写成 `false` 再滚 → 不动（只到底部滚动）。测完写回 `true`。服务端白名单加了 `scrollSwitch`（**改完重启服务**）。
- **换记录的平缓动画（用户：「鼠标滚动切换的话，需要有个平缓动画，在侧边栏和纸页面」）**。两处一起动：
  ① **纸面**：`animatePaper(dir)` 给 `.editor-inner` 挂 300ms 的 keyframes —— `.paper-in-down`（往下滚 / 往下切）从 `translateY(14px)` + `opacity 0` 浮上来，`.paper-in-up` 反过来。用 `classList.remove` → `void offsetWidth`（强制重排）→ `add` 才重放得出来（光靠 Vue 切 class 会被批处理掉）；300ms 后摘掉并 `updateRail()` 重新量平行书签（书签是 Teleport 到 body、按纸面位置钉的，动画期间会偏 14px）。方向由 `navDir` 记：滚轮（`down ? 1 : -1`）和 ↑↓ 都会写它，点左栏卡片就沿用上一次的方向。`prefers-reduced-motion: reduce` 时整个不做（CSS 里也补了 `@media` 兜一层），打印介质里 `animation: none`。
  ② **侧边栏**：`ExpListPane` 里 watch `route.params.id`，`nextTick` 后延迟 60ms 找 `.exp-card[aria-current="true"]`（平行组用 `.exp-stack.is-active`）`scrollIntoView({block:'nearest', behavior:'smooth'})` —— `nearest` 的意思是已经在视野里就不动，只把跑到外面的那条拉回来，不会每次都弹一下。
  验证（WKWebView）：从 `/e/206` 滚到底再发 wheel → 切到 SJ-2-7，探针在切换后 1.6s 内反复读到 `editor-inner paper-in-down`（说明动画真的挂上了），1.4s 后读回来只剩 `editor-inner`（class 有摘掉）；同一次切换左栏也跟着滚到了 `SJ-2-7` 那张卡片。
- **上下切换改走「左栏显示顺序」（用户：「就是类似原本的键盘切换吧，那个动画什么的，侧边栏那边也是，然后可以切换到非平行实验」）**。原来 `↑/↓` 只在 `siblings`（平行组）里打转，组尾就走不动了；滚轮那条用的是 `store.items`（接口顺序，跟屏幕上的分组/卡片堆顺序不是一回事）。
  现在两处统一走 `neighborExp(step)`，池子按 `store.listOrder` → `store.items` → `siblings` 依次退。`store.listOrder` 是新加的（`ExpListPane` 里 `visualOrder` = 分类分组 → 行 → 卡片堆成员 id 平铺，`watch(..., {immediate:true})` 写进 store），所以顺序**就是眼睛看到的那个顺序**：平行实验之间照旧一条一条走，走到组尾自然进下一条普通记录，往上同理。
  `↑/↓` 的说明也从「平行实验上下切换」改成「上 / 下一条记录（含平行实验）」（设置页 04 快捷键那一片）。动画和侧栏滚动不用另做——都在 `route.params.id` 的 watcher 里，任何方式切记录都会播。
  验证（WKWebView + 真接口，直接看 `location.hash`）：`/e/206`（SJ-2-8，平行组最后一个成员）按 ↓ → `183`（SJ-2-7，**组外**的普通记录）✓ 这正是用户要的；从 `/e/183` 连按 ↑ → `206` → `182`（SJ-2-6）→ `129`（SJ-2-2），组内外一路往回走 ✓；到列表尽头再按就停住（不绕回）。
- **「推」的动画 + 滚轮门槛调小（用户：「就是那种推的感觉，鼠标滚轮要滚的太多了」）**。
  ① 动画从「新页淡入」改成两段接起来的「推」：切记录一开始先 `paperOut(dir)` —— 旧纸顺着方向滑走（`paper-out-down/up`，130ms，`translateY(∓26px)` + 淡到 0.12，`forwards` 停在推走的位置），数据到齐后 `paperIn(dir)` 从反方向接手推进来（`paper-in-down/up`，260ms，`translateY(±26px)` + 0.12 → 1）。因为 out 是在 `flush()` + `load()` **之前**就开始的，等待时间正好被这段推走盖住；万一网络慢，加了个 420ms 的兜底把旧纸放回来（不然纸一直半透明）。往下滚 = 内容往上被推走、新页从下面上来。`prefers-reduced-motion` / 打印时都不播。
  ② 滚轮门槛 140px → **44px**（`WHEEL_TRIGGER`），冷却 700ms → **460ms**（`WHEEL_IDLE` 380 → 320）：一次鼠标滚轮一格就够触发，不用一直滚到底再攒一大截。
  验证（WKWebView）：两个 `deltaY: 30` 的 wheel（共 60px）就切到了下一条，探针读到 class 序列 `paper-out-down → paper-in-down` ✓；连发 8 个 `deltaY: 60`（共 480px）也只切了一次（冷却挡住了后面的）✓。
- **这些手感也放进设置页（用户：「然后刚刚这些也可以加进模块那边」）**。04 界面那张「切换记录」卡现在是完整的：
  `☑ 切记录时停在同一页`（`pageKeep`）/ `☑ 滚到头再滚就切上 / 下一条`（`scrollSwitch`）/ `☑ 换记录时播「推」的动画`（`pageAnim`）/ **滚轮切一条要滚多少**：轻一点 44px · 正好 90px · 要滚多一点 160px（`scrollWheel`，默认「轻一点」）。底下那句说明也一并改了（原来写死「700ms 内只切一次」）。
  `scrollWheel` 在 `EditorView` 里就是 `WHEEL_PX = {light:44, normal:90, heavy:160}`，门槛每次现读；`pageAnim` 直接进 `paperRoot()`（关掉就不挂 keyframes，跟 `prefers-reduced-motion` 一个效果）。两个 key 都进了服务端白名单（**改完重启服务**）和设置搜索（搜「滚轮 / 动画 / 推 / 力度」都能命中）。
  顺手补了个 `.set-row` 的小样式（左边一句说明 + 右边几颗 `qchip`），跟「记录页」那块的分段选项同一套观感。
  验证（WKWebView + 真接口）：把 `scrollWheel` 设 `heavy`、`pageAnim` 设 false → 两个 `deltaY:30`（60px）**不切**且抓不到动画 class；改成 3×60（180px）→ 切到 SJ-2-7 且仍无动画；写回 `light` + 动画开 → 60px 就切、class 序列 `paper-out-down → paper-in-down`。测完四个 key 都还原成默认（true / true / true / light）。
- **纸左右两条空白 = 翻页热区（用户：「这边可以加一些热点区域，点击可以切换页面，只用鼠标就能操作，然后也可以取消，进到模块那边」）**。
  纸上两侧那两条 canvas 色的空地现在各是一条透明热区（`.edge-flip.is-l / .is-r`），点一下就上一页 / 下一页，跟 ←/→、页签旁的 `‹ ›` 同一个 `flipPage()`（到头置灰、不绕回）。
  做法：**不做 DOM 盒子去盖纸**，而是 `updateEdgeBox()` 量 `.editor` 和当前可见 `.sheet` 的 rect，算出左右缝隙宽度直接写成 `position: fixed` 的 `left/top/height/width`（写进 `edgeBox`）。缝隙 < 16px 就不放热区（窗口窄时纸几乎贴边，点了容易点歪）。位置在 `updateRail()`（滚动 / 缩放）、`scheduleFit()`（图片和字体加载完后那几拍）、换页和 `onUiMerged` 之后都会重算 —— **第一版只在挂载时算一次，量到的是纸还没长开的尺寸，右边热区只有 34px、左边干脆没出来**，加进 `scheduleFit()` 才稳。
  视觉：平时完全透明，悬停才浮出一颗很淡的 `‹`/`›`（`--ink-4`）+ 2% 底色；到头那一侧 `is-off` 连悬停反馈都没有。`z-index: 3` 放在平行书签（45）**下面**，所以纸左边那条缝里点书签还是点书签。打印时 `display:none`。
  开关：设置页 04 那张卡加了「☑ 点纸左右两侧的空白翻页」（`edgeFlip`，默认开），服务端白名单加了它（**改完重启**）。
  验证（WKWebView + 真接口，1440 宽）：热区实测左 `w=24 x=548..572`、右 `w=34 x=1406..1440`（纸 578..1400、编辑区 548..1440）；点右边热区 → 跳到「第 2 页 · 续页」；把 `edgeFlip` 写 false → 两个热区都消失（`none`）。测完写回 true。
  **补：热区再柔和一点 + 长相可调（用户：「这个热点区域还能柔和一点吗，然后热点区域的调整可以写入设置吗」）**。原来悬停是整条缝盖一层 2% 底色 + 一颗大字号的 `‹`，视觉上像糊了一块。现在箭头收成一颗 **30px 的圆按钮**（纸白底 + 1px 阴影、`--ink-3`、15px 字），平时 `opacity: 0` + `scale(.92)`，悬停才 240ms 淡入；整条缝不再有底色。
  出场方式放进设置页 04（`edgeFlipLook`）：**悬停才浮出来**（默认）/ **什么都不画**（纯热点，`look-quiet`）/ **一直淡显**（55% 不透明，`look-always`）。这一行缩进挂在「点纸左右两侧的空白翻页」那个勾下面（`.set-row-indent`），勾掉就不显示。服务端白名单加了 `edgeFlipLook`（**改完重启**）。
  验证（WKWebView + 真接口）：1440 宽下 class 是 `edge-flip is-r noprint look-soft`，强制点亮后箭头的确是一颗居中的小圆按钮（截图）；写 `always` 后不悬停也能看到淡淡的箭头；写回 `soft`。
  **补 2：热区的光标（用户：「切换页的话，光标可以变成箭头什么的吗」）**。原来两条缝都是手型（`cursor: pointer`），现在改成系统那两种**单向箭头**：纸左边 `w-resize`（←）、右边 `e-resize`（→），一眼看出往哪边翻；那一侧没有下一页 / 上一页（`is-off`）时回落到默认箭头，不给错误暗示。没用自造的 SVG cursor —— WKWebView 里能不能渲染出来没法用截图验证（截图抓不到光标），系统箭头是稳的。
  页签（`.ptab`）和顶上两颗 `‹ ›`（`.pg-arrow`）本来就是 `cursor: pointer`，没动。
  验证（WKWebView，读 `getComputedStyle`）：第 1 页 → 左 `default`（没有上一页）、右 `e-resize`；第 2 页 → 左 `w-resize`、右 `default`（这条记录只有两页，没有下一页，判断是对的）。
## 2026-11-14 工程化三件：测试 / 服务端分层 / 样式分片（用户看了完成度评估后说「1 先做，3、4 也可以」）

- **① 纯逻辑测试（`npm run check`，零依赖）**。之前整个项目**一条自动化检查都没有**：`package.json` 里只有 vite 的 dev/build，裁判全靠人眼截图。这次不引入 vitest（要装包、要网络），直接用 Node 自带的 `node --test` + `node:assert`——项目本来就 `"type": "module"`，`src/lib/*` 大多不碰 DOM，能直接 import。新增 `test/`：
  `reagent.test.js`（`num/eqNum/eqLabel/round/saneDensity/densityUsable/amountText/volText/yieldInfo`——质量→产率这条链是记录、导出、打印共用的真理）、`sctfields.test.js`（`variations()` 的「只写变成什么」/一进一出/只改当量/基准没填/规模浮点收敛；`autoValue()` 里**条件组优先于整条记录**这条最近才加的规矩）、`export.test.js`（Markdown 抬头与三块、条件行不重复溶剂；CSV 的 BOM/CRLF/单位在表头）、`normalize.test.js`（写库前的清洗闸）。**37 条全绿**。
  写的时候就被打脸四次（都是我的预期错、代码对）：`volText`/`amountText` 的体积是**去尾零**的（`2 mL` 不是 `2.00 mL`）；`reagentText` 用 ` · ` 连不是 ` + `；`safeName` 先 `basename` 再替换（`a/b\c:d.png` → `b_c_d_.png`）；`normalizeCondVars` **不 trim**（全空白的值会留下）——这四条现在都写进测试注释里当行为说明。
  `npm run check` = `node --test test/*.test.js`（**注意不能写 `node --test test/`**：Node 24 会把目录当模块入口，报 `Cannot find module .../test`）。

- **③ 服务端先分出「纯清洗层」**：`server/lib/normalize.js`（`str` / `numOrNull` / `safeName` / `normalizeCondVars` / `parseConds` / `normalizeConds` / `normalizeFieldVars` / `parseFieldVars`）。这些东西原来散在 5000 多行的 `index.js` 里，**不碰 db、不碰 req/res**，所以能搬能测。`index.js` 改成一行 `require('./lib/normalize')` 解构（5653 → 5586 行）。
  **为什么没把 83 条路由全拆开**：handlers 都是闭包，引用着 `index.js` 里几十个模块级 helper 和可变状态（缓存、定时器、`PORT` 之类），拆成 `routes/*.js` 要先把这些显式传进去，**改错一处就是整个服务起不来**——而这是用户每天要用的东西。所以这轮只做「机械、可验证」的那部分，路由拆分留到以后按组慢慢搬（`server/lib/*` 这套模式照抄就行）。
  验证方式：`ELN_DATA_DIR=/tmp/eln-smoke PORT=4799` 起一份**数据副本**（`VACUUM INTO` 出来的自包含单文件 + `attachments/`），把 28 个 GET 端点全打一遍（全 200，`/api/compound-files/:id` 404 是那条化合物本来没有文件），再走一遍**写**路径（`PUT /api/experiments/206` 带 `conds`：`71.54 → 71.5`、`mass` 落库、空候选被滤掉，符合预期）。确认没问题才重启 4780。

- **④ `eln.css` 拆成 10 个分片**：`src/styles/eln/<分片>.css`（01-base / 02-sheet / 03-sheet-2p / 04-print / 05-compounds / 06-v2 / 07-mobile / 08-parallel / 09-screening / 10-tail），`eln.css` 只剩 `@import` 清单。**先切、后验**：切的时候按**连续行号**切，然后把分片 `cat` 起来跟原文逐字节比对（`roundtrip: True`，278→326 KB 那份），因为 `@import` 是按清单顺序内联的，顺序即层叠顺序。
  **第一次切错了**：切点落在区块横幅那一行上，把 `/* ===…` 的注释劈成两半 → `postcss-import: Unclosed comment` 直接构建失败。改成「切在横幅行之前」才对（`grep -n "^/\* =\{20,\}"` 的行号要 **−1**）。
  验证：`npm run build` 出来的 `public/assets/index-C9wXD2bS.css` **跟改之前同名同大小（559,413 B）**——Vite 的内容哈希没变，等于证明这条重构是字节级 no-op；`git diff --stat -- public/` 空。再取一份页面计算样式指纹（body / .sheet / .ptab / .exp-card / .rail / .hint / .btn 的 font/color/border/box-shadow 等 16 项）前后 `diff` → 完全一致。
  顺带发现的（不是这次引入的）：构建出来的 CSS 559 KB 里**有一半是 Element Plus 的整套主题**（`el-theme.css` + EP 样式），这是打包体积的大头，要瘦身得从「按需引入 EP 组件样式」入手。
## 2026-11-14 瘦身（A → E 的 E）：Element Plus 按需 + 路由懒加载

- **① Element Plus 只引用到的样式**。整个项目其实只用 `ElDialog`（`AppModal.vue`）、`ElMessageBox` / `ElNotification`（`lib/feedback.js`）三个组件，但 `main.js` 一直引 `element-plus/dist/index.css`——那是**整套主题**（表格 / 日期选择器 / 级联 / 走马灯…），构建产物里的 CSS 有一半是它。现在换成四个 `element-plus/es/components/<组件>/style/css`（base + dialog + message-box + notification，每个会自己带上 overlay / button / input 这些子依赖）。
  同时**去掉 `app.use(ElementPlus)`**：三个组件都是在用到处 `import` 的（`<script setup>` 里 import 过就能在模板里写 `<el-dialog>`），全局注册只是把整个组件库拖进 JS 产物。zh-cn locale 也不用装——按钮文案一直是显式传的（`feedback.js` 里每个 confirmText / cancelText）。
- **② 路由全部懒加载**（`router.js` 里 `() => import('./views/X.vue')`）：以前首屏要把编辑器 / 画板 / 筛选表 / 设置页全下完。
- **效果**：入口 CSS 559.41 KB（gzip 83.19）→ **251.14 KB（gzip 43.07）**；入口 JS 1,550.51 KB（gzip 515.32）→ **261.23 KB（gzip 96.00）**，`openchemlib`（1.1 MB）自己一个 chunk、真用到化学计算时才拉。
- **验证**（这是关键）：EP 换掉之后最怕悄悄少了什么样式。做法是拿改之前的构建产物截图、改之后同样尺寸再截，**比 sha256**：`/reagents`、`/e/206`、`/list` 三页**像素完全一致**（时间戳都碰巧一样，说明差一点就能看出来）。另外把两个 CSS 的选择器集合做差集，确认「老有新没有」的全是 EP 内部的东西（carousel / time-select / col / skeleton 的 keyframes），我们自己的规则一条没丢；`box-sizing` 的出现次数从 132 掉到 18，但那 132 条全是 EP 的，我们自己的 `* { box-sizing: border-box }` 在 `01-base.css` 里。
  交互面也逐个试了：`el-dialog`（二维码弹窗，遮罩 + 按钮都对）、`ElMessageBox.prompt`（新建分类，输入框和「取消 / 建」都在）、`ElNotification`（切记录那句 toast，`.eln-toast` 自定义类照旧生效）。路由逐条过了一遍：`/` `/list` `/compounds` `/c/80` `/screenings` `/s/22` `/boards` `/b/2` `/trash` `/reagents` `/settings` `/e/206` 全部正常挂载。
## 2026-11-14 B：把「坐标」「箭头排版」「打印恒 2 页」这三条真理补上测试

- **① 排版板的坐标换算 / 吸附（`src/lib/board.js`）**。`unitsPerPx`（1px = 多少画布单位）和 `snapX`（贴左 / 水平居中 / 贴右，4.5mm）原来是 `BoardView.vue` 里的闭包，测不到；现在抽成纯函数（`unitsPerPx(zoom)` / `pxPerUnit(zoom)` / `SNAP` / `snapX(x, w, pageW)`），BoardView 只把 `zoom` 接进去。「别写成 `1/(MM_PER_PX*0.1*zoom)`」这条注释里的警告，现在有测试钉着：那条错式子是 **14.28 倍**（`test/board.test.js` 直接断言这个数）。另外 `fit()` 里算纸张 px 的那两行改用 `pxPerUnit(1)`，少一处手写换算。
  **验证**：抽完 `npm run build`，`/b/2` 截图跟抽之前 **sha256 完全相同**（像素级 no-op）。
- **② 反应式箭头那行字的排版预算（`src/lib/scheme.js`）**。`CAP_SIZE` / `ARROW_MIN` / `AUTO_SINGLE_MAX` / `ARROW_PAD` 提成导出常量，`capTextWidth()`（西文 0.47×字号、中文全角 1.0×）/ `arrowLenFor()` / `shouldWrapCaps()` 成为可测的纯函数，`composeChainSvg` 内部改成调它们（数值一字不改）。
  测试钉的是不变量：**字永远落在箭头里面**（`arrowLen - 字宽 >= 50`，即两头各 25px）、`auto` 超过 430px 才折两行、`splitScript()` 的上下标规则（`Pd(PPh3)4` 的 3/4 是下标，`0.05 eq` / `12 h` / `-78 °C` / `4:1` / `CuSO4·5H2O` 里的 5 都不是，`Na+` 的上标，`_{3}`/`^{2}` 强制）——这条判错了箭头上的条件会变成一堆假化学式，而且不报错。
- **③ 「打印恒 2 页」（`npm run check:pages`）**。这件事只能在真浏览器里量（`.pdf-page` 是 `overflow:hidden`，超了不报错、直接裁掉）。做法：
  - 新增 `server/jsrun.swift`——和 `print.swift` / `shot.swift` / `ocr.swift` 并列的本机小工具：「用 WKWebView 打开一个 URL、跑一段 JS、把返回值打到 stdout」，首次用到才编到 `.cache/jsrun`（**不进 git**）。**踩了个坑**：`js` / `url` 必须是**文件作用域的 `let`**；用 `guard let js = …` 会编译报 `class declaration cannot close over value`，退而用全局 `var` 能编过但 `evaluateJavaScript` 一直返回 `nil`（排查了半天）——注释里写清楚了。
  - `scripts/check-pages.mjs`：挑一条记录（默认库里最新，或 `--id 206`），用 `#/e/<id>` 和 `#/e/<id>?p=2` 各量一次**当前那张纸的实际高度**，外加页签数 / 结果表数 / 投料表行数；跟 `test/print-baseline.json` 比：纸页长高超过 8px、或结果表 / 页签变少就 **exit 1**。顺带把「computed 抛错 → 整块静默消失」也纳入（`.res-table` 少一张就报）。
  - 第一次基线：`node scripts/check-pages.mjs --id 206 --update` → 第 1 页 1078px、第 2 页 327px。
  - **验证**：把基线改成假的（第 1 页 900px、结果表 2 张）再跑，能正确报两条并 exit 1，然后还原。
## 2026-11-14 排版板：内容宽度可拖 + 画布上能画箭头 / 方框（带颜色）

- **① 内容区宽度拖拽条**：`BoardView` 里加了 `<DocGrip />`（跟工作台 / 筛选表 / 回收站同一个组件、同一份 `uiprefs.docw`）。板子这边尤其需要——它左边有个素材抽屉，内容宽度定得太窄抽屉就挤。
  验证：把 `docw` 设成 1400 打开，版面跟着变宽、纸张靠 `fit()` 重新算 zoom 仍然一屏装得下。
- **② 画布上能画形状**：素材抽屉底部多了「＋ 箭头」「＋ 方框」。数据上是新的 `type: 'shape'`（`{shape, x, y, w, h, color, thick, dir}`），走的还是那套 0.1mm 坐标 + `itemHtml()` 渲染（**屏幕和 PDF 共用一份**，`boardHtml` 里给形状补上了 `height`）。
  - 颜色六档（墨 / 强调 / 灰 / 绿 / 蓝 / 红，`SHAPE_COLORS`），选中时工具条上是一排色块（`.board-swatch`），当前那档套一圈强调色环；
  - 粗细两档（`thick`）：「粗一点」→ 线条 0.55mm → 1.1mm；
  - 箭头有方向（`dir: left/right`，工具条上「← 向左 / → 向右」一键换），箭头头部用 CSS 三角，**线宽用 mm**，所以屏幕缩小看跟导出 PDF 一样粗细；
  - 方框圆角 1.4mm、只描边不填色（打印出来不会糊成一块）；
  - 右下角那个抓手对形状是「宽 + 高」一起改（`drag.oh/nh`），拖拽其余逻辑（吸附 / 参考线 / 防抖 700ms 自动存）没动。
- **踩了两个坑**：
  1. 形状一开始渲染成 3px 高的细条：`itemHtml` 外面还套着一层 `.bd-body`，`height:100%` 的百分比落到 auto 上就没高度了 → 给 `.bd-body` 加 `height:100%`（其余块高度本来就是 auto，不受影响）。
  2. `BOARD_CSS` 整个是 **JS 模板字符串**，我在注释里写了反引号把字符串截断了 → 构建报 rollup 解析错误。**这段 CSS 里不能出现反引号**（注释也不行），已经写进注释里提醒。
- 验证：临时板（新建 → 加一根箭头 → 加一个方框 → 再加一根箭头，切成蓝色 / 加粗 / 反向）截图确认三种形态都对，`items_json` 里也落了 `color/thick/dir`；测完把临时板删掉（库里只剩用户自己那块 #16），`docw` 也写回原来的 1240。
## 2026-11-14 C：JSDoc + `tsc --checkJs`（只当检查器，不写 TypeScript）

- **装什么**：`typescript@5.9.3`（devDependency）。**别用 latest（7.x，Go 版 tsgo）**：同一个 `tsconfig` 在 7.0.2 上报的错误和 5.9 不一致，先用稳定版。
- **配置**：`tsconfig.json` → `allowJs + checkJs + noEmit`，`include: ["src/lib/**/*.js", "src/shims-vue.d.ts"]`，`strict: false`、`noImplicitAny: false`（目标是先抓 `null.x` / 传错参数，不是逼人写类型）。
  `src/shims-vue.d.ts` 只是给 `.vue` 模块一个 `DefineComponent` 的声明，否则 `router.js` 里那 13 个 `import X from './views/X.vue'` 全是「找不到模块」。
- **一开始 126 条错，最后 0 条**。绝大多数是同一个病根：**「解构默认值的参数」被推成窄类型**——
  `function f({ a = 1, b } = {})` 里 tsc 会把参数推成 `{a?: number}`（丢掉没默认值的 `b`），于是每处传 `{b}` 都报「不允许的属性」。
  项目里 `request` / `confirm` / `prompt` / `confirmLines` / `createPointerSort` / `pubchemUrl` / `nistUrl` / `casCommonUrl` / `tciUrl` / `useAutosave` / `composeChainSvg` 全是这个写法，加起来 100+ 条。
  改法统一成「参数收 `opts`，再在函数体里解构」，并补 `@param {…}`（这样调用处也能得到提示）——**运行行为一字不变**。
- 剩下几十条是零碎的真问题/类型收窄：`CSSRule` 上读 `media`（收窄成 `CSSMediaRule`）、`cloneNode` 返回 `Node`、`Element.dataset`（收窄成 `HTMLElement`）、`segBoxDist` 的元组参数、`boardHtml` 的 `expOf` 被推成零参函数、`scheme.js` 里 JSDoc 写成 `@param {object[]} o.stages`（必须先声明 `o`）、`chemdraw.js` 里「先建数组后补属性」（`groups[].box/paths`）。
- **接进 CI**：`.github/workflows/check.yml` 里 `npm ci → npm run check → npm run check:types`。
- 验证：`npm run check:types` **0 error**；`npm run check` 58 条仍全绿；`npm run build` 通过；`/list` 上点「新建分类」→ ElMessageBox.prompt 正常弹出（`feedback.js` 三个函数都改了签名，这是最容易写坏的地方）。

## 2026-11-15 排版板：☰ 开出来的原生面板别压工具条

- 现象：宽窗口下点 ☰ 打开「样式面板」后，面板和工具条糊在同一块（用户：「还是有和工具栏重合」）。之前试过两版都不对：把 `.FixedSideContainer_side_top` 整块 `display:none`（**搜索框和面板都在这块里，一起没了**），或者 `left:340px` 把工具条推开（**面板跟着容器一起右移，还是叠在一起**）。
- 真正的原因：Excalidraw 把 `.App-menu__left` 挂在工具条容器里，`top` 从容器顶部（=8px）算，所以面板顶边和工具条在同一条线上。
- 解法：只钉面板，不动工具条 ——
  `.bv2-canvas :deep(.App-menu__left){position:absolute;left:8px;right:auto;top:54px;z-index:20;max-height:calc(100% - 62px);overflow-y:auto}`。
  `top:54px` 是因为面板开着时它上面还有一行原生搜索框（`Find on canvas`，也在同一容器里），让过去才不叠。
- 另外两件事：① 只有**选中元素**时 ☰ 开的才是样式面板（`.App-menu__left`）；没选中时开的是主菜单（帮助/重置画布/Excalidraw links/画布背景，另一套 class），它本来就在 ☰ 下面，不会压工具条，于是 ☰ 的开合状态检测要放宽成 `.App-menu__left, .dropdown-menu, .Island.sidebar` 三种都算；② `.is-panel` 那套「面板开时收工具条」的逻辑和 CSS 全删了（面板挪开位置后不需要让）。
- 验证：5173 + 1500×900 → 面板在卡片左上（卡片内 left 8 / top 54，宽 ~200），工具条整排在原位；1160 宽（手机版 UI）点 ☰ 开的是原生小菜单、样式仍走底部那条；`npm run build` 通过，4780 同步。

## 2026-11-15 排版板：样式面板改钉在卡片左下角

- 用户：「不能放在下面吗」（截图里面板压在 TLC 图和反应式的左上角）。
- 先把上次的判断纠正过来：**桌面版 UI 里样式面板不需要点 ☰ 才会出现** —— 选中图形后 `.App-menu__left`（class 里还带 `Island`）自己就冒出来；☰ 开的是主菜单（帮助/重置画布/Excalidraw links/画布背景）。上次误把「选中之后冒出来的面板」当成了 ☰ 的产物。
- 关键是它的定位链：`.Island.App-menu__left` 的 offset parent 是工具条那一层（`.FixedSideContainer_side_top`），所以 `top`/`bottom` 都是相对那一小条算的 —— 纯 CSS 写 `bottom:8px` 会把它顶到工具条右边一个 0 宽的盒子里，屏幕上直接消失（踩过一次：面板不见了、工具条末尾多出一个空盒子）。
- 解法：`dockPanel()` 用 `position: fixed`，按 `.bv2-canvas` 的 `getBoundingClientRect()` 算 `left = r.left + 8`、`bottom = innerHeight - r.bottom + 8`、`maxHeight = r.height - 16`，钉到卡片左下角。什么时候算：`MutationObserver` 盯 `.bv2-canvas` 子树（面板被 React 挂上来就贴一次）、`sizeWatch` 里卡片尺寸变化时（收起素材栏 / 专注 / 改窗口）、`togglePanel()` 之后。CSS 里留一条 `position:absolute; left:8px; top:54px` 的兜底（万一 observer 没挂上）。
- 量到的结果（1500×900，卡片 1012×874）：面板卡片内 `[8,160,200,698]`，底边距 16，工具条整排在上面不受影响；1160 宽（手机版 UI）没有这个面板，样式仍在底部 `.App-bottom-bar`。
- 顺带：`☰` 的开合状态检测放宽成 `.dropdown-menu` / `.App-menu__left` / `.Island.sidebar` 三种都算「开着」。

## 2026-11-15 排版板：删掉 ⤢ 专注 和 手绘开关，修「选中时 ☰ 和工具条裂开」

- 用户要的：① 左下角那颗 `⤢`（扩大/专注）不要了；② 选中元素时 ☰ 和工具条之间会裂开一道 24px 的缝；③「就手绘那个没必要了」。
- ①③ 直接删：`focus` ref + `toggleFocus()` + `is-board-focus` 的 body class 与 `10-tail.css` 里那两条 `--rail:0 / .rail visibility:hidden`，以及 `sketch` ref + `applySketch()` + `toggleSketch()` + 那颗按钮。右上角现在只剩「标题 / 已保存 / 存图 / 导出 PDF」。`flattenRoughness()`（载入时把老元素的 roughness 压成 0）跟手绘开关无关，保留。
- ② 的原因：选中元素时 Excalidraw 往工具条左边塞一个 24px 的 `.App-menu_top__left`（里面只有一个我们早就 `display:none` 掉的汉堡按钮），`.shapes-section` 被顶到 left 70，于是跟 left 8 的 ☰ 之间空出一段。量出来的数：无选中 `.App-toolbar [46,8,602,48]`，有选中 `[70,8,602,48]`。
- 修法：`.App-menu_top__left { width:0; min-width:0; flex:0 0 0 }`。**注意不能 `display:none`** —— 样式面板 `.App-menu__left` 是挂在这个节点里面的，父节点一藏，面板就变成 0×0 再也出不来（这个坑我踩了一次：面板 `[−474,−12,0,0]`、children=1）。
- 验证：1500×900 选中/不选中 `.shapes-section` 都在 left 46；面板仍钉在卡片内 `[8,168,200,698]`；1160 宽（手机版 UI）工具条贴着 ☰ 跑、样式在底部那条；`check:types` 0 错 / `check` 58 绿 / `build` 通过。

## 2026-11-15 排版板：☰ 挪到右上角，主菜单钉在它下面

- 用户：「这个菜单按钮可以放在右边吗」。☰ 从卡片左上（独占 38px、把工具条顶到 left 46）挪进右上那组，做成「存图 / 导出 PDF / ☰」里最后一个小方块；工具条回到 `left:8px`，卡片左边彻底空出来。
- 主菜单是 `.dropdown-menu`（**不是样式面板那个 `.Island.App-menu__left`**），Excalidraw 把它挂在左上那格里往下掉，所以点右上角的 ☰ 会在左边弹出。加了 `dockMenu()`：`position:fixed`，`left = card.right − 8 − 菜单宽`、`top = card.top + 46`、右边缘对齐 ☰。
- 坑：窄窗口（卡片 <730px → 手机版 UI）那个 `.dropdown-menu` 是**整宽下拉**（量到 `offsetWidth = 1160`），按同样公式会被算到 `left:-460`、铺满整个画布。加了一条 `if (w > 320) return;` —— 窄窗口保持原生。
- `dockAll()`（面板 + 菜单）在 `MutationObserver`、`togglePanel` 之后、`sizeWatch` 卡片尺寸变化时统一调用。
- 验证：1500 宽菜单 `[804,54,200,340]`（右边缘 1004 ≈ 卡片 1012 − 8），☰ 方块 `[970,8,32,32]`，工具条 `[8,8,602,48]`；1160 宽菜单回到原生 `absolute [8,48,339,217]`；`check:types` 0 错 / `check` 58 绿 / `build` 通过。

## 2026-11-15 教程：每页一套漫游式引导（`?` + 首访自动播 + 设置可重置）

- 用户：「能创建一个教程吗，element 那边好像有一个」，选了「整个应用每页一套」，触发方式要「1 和 3」（首访自动播一次 + 每页角落留个 `?`）。
- **没用 Element Plus 的 `el-tour`**：装的是 2.14.7，确实有 `tour` / `tour-step`（`target` 吃选择器、内置 @floating-ui 定位、遮罩、上一步/下一步），但默认是 Element 蓝 + 白底大圆角，跟这里的纸白 / 1px 线 / 衬线标题要覆盖一堆内部类，而且按钮文案走 locale（项目一直显式传中文）。自己写 `TourLayer.vue`（约 90 行）反而更短、更贴现有质感。
- 结构：`src/lib/tours.js` 存文案（`TOURS` 按路由 name 一页一套：home / list / editor / compounds / reagents / screenings / boards / board / trash / settings，`compound`·`screening` 复用父级那套），`liveSteps()` 在打开那一刻过滤掉 target 已经不在页面上的步骤；`src/components/TourLayer.vue` 只负责画（高亮框 + 暗底 + 卡片 + 上一步/下一步/跳过 + ←/→/Esc）；`App.vue` 管时机（首访 0.9s / 画布 1.6s 自动放，右下角 `?` 手动放）。
- **暗底别用 `box-shadow: 0 0 0 100vmax`**：这招在浏览器里很常见，但 WKWebView 里 3000px 的展开阴影会被裁掉，屏幕上一点暗色都没有（第一版就是这样，量像素才发现：白底 255 变成 219 是后面改成四块 `div` 才对的）。现在是目标框的上/下/左/右各一块 `.tour-dim`，`rgba(28,27,25,.2)`。
- 看过之后写 uiprefs 的 `tour` 一个键（`{home:1, board:1}`），服务端 `UI_PREF_KEY_RE` 里加了 `tour`；设置 › 界面加「教程」块，一颗「重新看一遍全部教程」= `resetTours()` 清标记，下次进每页又会自动放。右下角那颗 `?` 只在「这一页有教程」时出现，`.noprint`。
- 验证：`/reagents` 首访自动出「1 / 5 左侧导航」，点下一步 → 2/5 高亮 `.rl-head`、3/5 高亮 `.rl-tools`（ring 尺寸跟着变）；关掉后 `?` 出现；画布页 1.6s 出「1 / 4 素材栏」，高亮素材栏、卡片在右边；1160 宽（手机版）工具条/底部调色板不受影响。`check:types` 0 错 / `check` 58 绿 / `build` 通过。

## 2026-11-15 版本 1.1

- 用户：「先这样吧，作为 1.1 好了」。`package.json` 1.0.0 → **1.1.0**，设置页最底下那行 → `ELN 1.1.0`，README 顶部与 `AGENTS.md` 的「当前版本」跟着改，打 tag `v1.1.0`。
- 1.1 相对 1.0 的主要内容都在这几轮：排版板换成 Excalidraw 画布之后的收尾（画布卡片化、素材栏缩略图与插入提速、图注跟图绑组、原生样式面板钉左下、☰ 挪到右上）、试剂库/回收站/排版板列表的卡片化与表头拖宽、设置里的卡片质感与外部库链接开关、**每页一套教程**（`?` + 首访自动播）。

## 2026-11-15 tailnet 监听没起来（别的设备连不上）

- 用户：「为什么我其他 tailscale 连接设备没办法登录」。本子**没有登录/账号**这回事，等于「打不开页面」。
- 证据链：`lsof -nP -iTCP:4780 -sTCP:LISTEN` 只有 `127.0.0.1:4780` 一行；服务启动日志里有 `no current Tailscale IPs; state: Stopped`。说明**服务启动那一刻 Tailscale 是停的**，`tailscale ip -4` 拿不到 100.x 地址 → 那个「只绑 tailnet 地址」的监听根本没建。
- 原来的写法是在 `listen()` 里试一次 `execFileSync('tailscale', …)`，失败就算了 —— 于是本机一直好好的、别的设备永远连不上，还看不出哪里错。
- 改法（`server/index.js`）：抽出 `tailnetIp()`（依次试 `tailscale` / `/Applications/Tailscale.app/Contents/MacOS/Tailscale` / homebrew 三个路径），`bindTailnet(port)` 在拿不到地址时**每 20 秒重试**、`extra.on('error')` 兜住（别让未捕获的 error 把服务带走），`watchTailnet()` 每分钟比一次 IP、变了就换绑（Tailscale 重连/换网）。都在主 `server.listen` 回调里启动，定时器 `unref()`。
- 验证：重启后 `lsof` 有两行（`127.0.0.1:4780` + `100.94.34.39:4780`），日志里出现 `手机（tailnet） → http://100.94.34.39:4780/`，`curl http://100.94.34.39:4780/` 与 `/api/experiments` 都 200；`tailscale status` 里 windows 笔记本是 `active; direct`；macOS 防火墙本来就是关的。
- 另外提醒过用户：**用 100.x 的 IP，别用 `*.ts.net` 域名**（手机浏览器的安全 DNS 会绕过 MagicDNS）；如果连的是**手机**，≤820px 的宽度只会渲染「扫码看档案」那一页，桌面版记录页本来就不给手机。

## 2026-11-16 谱图库（侧栏新开一页：原始数据 + MestReNova 处理后的）

- 用户：「或者可以专门在侧边栏做一个原始数据库吗，然后可以包含原始数据和 mestrenova 处理之后的」。确认了两个口径：**新开一页「谱图库」**（不是只做原始数据一类）、**这一页还要能往里放**（不只是浏览）。
- 不加表：`attachments` 里本来就有 `nmr_raw`（「原始数据 · FID / mnova」，支持整目录导入）和 `nmr_pdf` / `h1` / `c13` / `nmr_other` / `hrms` / `ir`，`compound_files` 也一样。新接口 `GET /api/spectra?kind=all|raw|proc&q=&project=` 是把这两张表里这些分类的行 `UNION ALL` 出来的（`src` 区分 exp / cmp，附一个 `url` 让前端知道走 `/api/files/:id` 还是 `/api/compound-files/:id`）。
- 页面 `src/views/SpectraView.vue`（侧栏「谱图库」，位置在化合物库和试剂库之间，图标 `wave`）：筛选胶囊（全部 / 原始数据 / 处理后的，带计数）+ 搜索（文件名 / 编号 / 名称）+ 表格（类型 / 文件 / 归属 / 大小 / 上传时间，表头可拖宽，走 `lib/colresize.js`）。行点开：图片 / PDF / 文本走 `FilePreview` 就地看，`is_dir` 的（FID / mnova 文件夹）弹一个文件清单；右键 = 打开 / 下载 / 去那条记录（或化合物页）/ 彻底删除；空白处右键接管成页面菜单（刷新 / 导入）。
- 「导入谱图」弹窗：放到「实验记录 / 化合物」→ 选一条（搜索 + 单选列表）→ 选分类（原始数据 / 谱图 PDF / ¹H / ¹³C / 其它核磁 / HRMS / IR）→ 选文件（multipart）或**填本机路径**（目录也行，走原有的 `uploadPath` / `uploadCompoundPath`）。原始数据基本只能用路径导入：浏览器选文件夹会拆成一堆独立文件。
- 两个坑：① `UNION ALL` 后面按列名 `ORDER BY created_at` 会报 `1st ORDER BY term does not match any column in the result set`，改成按序号 `ORDER BY 8 DESC`；② 表格里 `td` 写成 `display:flex` 就不再是 table-cell，整行内容会错位（名字、归属全掉到下一行）——要 flex 就在 td 里套一层 div。
- 也加了这套的教程步骤（`TOURS.spectra`，两步）。验证：造了临时实验 / 化合物各挂一个 FID 文件夹 + 一个 PDF，`/api/spectra` 返回 3 行（raw 1 / proc 2）、页面列表正常、导入弹窗正常；验完把临时记录和化合物彻底删掉（回收站也清了），`/api/spectra` 回到 0 行。`check` 58 绿 / `check:types` 0 错 / `build` 通过。

## 细节存档：排版板卡片里的浮层定位（2026-11-20 从 AGENTS.md 下移）

**☰ 在卡片**右上角**（那组「存图 / 导出 PDF」的最后一个方块）＝主菜单（帮助 / 重置画布 / Excalidraw links / 画布背景），`dockMenu()` 用同样办法把它钉到卡片右上、落在 ☰ 下面（宽 >320 的是窄窗口那种整宽下拉，别动）；**样式面板不用点它**：选中图形后 `.App-menu__left`（描边 / 背景 / 线宽 / 线型 / 透明度 / 图层 / 操作）自己冒出来，`dockPanel()` 用 `position:fixed` 按卡片矩形把它钉到**左下角**（offset parent 是工具条那层，`top`/`bottom` 都算不准），`MutationObserver` 盯它出现、`sizeWatch` 里卡片尺寸变了再贴一次；素材库 / 提示 CSS 藏掉，**底部那条（`.App-bottom-bar`）也要留着**——Excalidraw 在窄容器会用「手机版」UI，选中图形后的**调色板 / 线宽 / 线条风格 / 透明度 / 图层**全在那条的 🎨 里（藏了就没有改颜色的入口）。**卡片窄于 ~730px 时 Excalidraw 自动切成「手机版」UI**，会多出右上一排「素材库/锁/手」和底部汉堡条 —— 要额外藏 `.mobile-misc-tools-container` / `.main-menu-trigger`（**但 `.App-bottom-bar` 千万别藏**——窄窗口的样式入口；`.App-menu_top__left` 也**别 `display:none`**（面板挂在里面，藏了面板再也出不来），只能压成 `width:0` —— 选中元素时它多出 24px 会把工具条顶右、跟 ☰ 裂开），并把 `.App-top-bar` 改成 `justify-content:flex-start`。
- **按结构找（试剂库工具栏）**（用户：「试剂库有些试剂可能叫不出来，但是知道结构式」）。
  新组件 `src/components/StructFind.vue`，挂在试剂库工具栏「按结构」：粘 SMILES 或点「画结构」（复用 `SketcherModal`）→ 三条结果：
  ① **名字**：`structureInfo(smiles)` 走 PubChem / OPSIN，给名称 + 分子式 / MW / CAS，可复制、可「用它搜试剂库」把名字填进搜索框；
  ② **化合物库命中**：用 openchemlib 比 **ID code**（完全一致）＋ **SSSearcher**（把要找的结构当片段，列「含这个片段」的化合物），点一条直接跳 `/c/:id`；
  ③ **试剂库**：`reagent_lib` 只存名字 / MW / 密度，**没有结构**，所以只能拿查回来的 MW 按 ±0.6 缩范围，点一条把那个试剂名填进搜索框。
  验证：`C1C(OC)(OC)CC1C(=O)OC` → methyl 3,3-dimethoxycyclobutane-1-carboxylate（C8H14O4 · 174.19 · CAS 98231-07-3），完全一致命中 A、片段命中 B-Cr；`C1COCCO1` → 1,4-dioxane，试剂库命中 dioxane（88.11）。
  坑：openchemlib 的 `setFragment(true)` 一定要加，不然子结构匹配不上；查询用 `/api/compounds`、`/api/reagents` 而不是 `store.compounds`（后者可能被当前筛选/课题收窄）。
- **结构式里「HO / NH2」贴着键头（羟基看着挤）**（用户：卡片上「这个羟基有点挤压」）。
  真因：这类结构是从**画板（Ketcher）**存的图，Ketcher 用 Indigo 渲染，Indigo 会给字母标签让位、**把挨着标签那根键截掉约 0.26 根键长**（实测 C–O 画出来只有 0.74），卡片上一缩就显得挤。
  **第一版走错了一次**：那时让「没有缩写的结构」改用 openchemlib 重排那张，结果用户发现**自己画的结构被重新摆了**（方向都变了）——用户说「为什么会重置我的结构」。**画板里画成什么样就得存什么样**，这条不能破。
  最终改法：新增 `src/lib/labelbond.js` 的 `spreadLabelBonds(svg)`，**只动 SVG、不动布局**——把明显偏短的键（< 中位键长 0.8，实测那根 C–O 只有 0.74）朝标签那头补到 0.9，同一原子的几个字母**一起往外挪**同样的距离（缝不变），再按挪出去的量把 `viewBox` / `width` / `height` 撑开，标签才不会被裁。`CompoundDetail.applySketched()` 存图前过一遍这个函数，其余照旧（照样存画板那张）。
  坑：阈值别用 0.85——芳香环里那条**内线本来就只有 0.84 根键长**，会把它也当成截过的键、把环补歪。
  第二版还是被用户打回（「为什么现在还是挤压」）：那版把键**补到了标签中心**，等于把线画进字里；而且只补长度不拉大缝，148px 的格子里 2px 的缝直接糊没了。现在三条一起做——① 键停在**字形外框**外面（射线-矩形求交，留 0.12 根键长的缝，不在中心）；② 同一标签的两个字母按左右**各推开 0.09 根键长**（Indigo 的字距太紧，缩下去 H 和 O 粘一起）；③ 画布四边再留 3% 白。
  第三版的三个坑（改这个函数之前先看）：**(a)** 「往外退」的方向用 `- shift*ux` 写反了，算出来是「往里挪」，`tEnter` 太小 → `add < 1` → 键干脆没补（标签动了、键没动，用户自然说「没变化」）；**(b)** 字距和「往外退」各 push 了一条 edit，都拿**原始** `use` 文本去改 → 后一条把前一条覆盖掉，只剩字距生效；改成先都累加到 `label.dx/dy`，最后统一写一条；**(c)** 退多少不能只退「缝」——键会被缝吃掉，要退 `FILL*med - L + gapPx/2`，退太多标签又跟键脱开。
