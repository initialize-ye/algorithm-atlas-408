# 408 算法图谱 · Algorithm Atlas

面向计算机考研 408 的数据结构与算法交互可视化站点。只保留考纲相关算法，用可暂停、单步、回放的视觉轨迹代替静态动画。

## 覆盖内容

- **线性结构**：顺序栈、循环队列、单链表
- **树与二叉树**：二叉树遍历、二叉排序树、AVL 树、哈夫曼树
- **图**：BFS、DFS、Prim、Kruskal、Dijkstra、Floyd、拓扑排序、关键路径
- **查找**：顺序查找、折半查找、散列表、B 树、B+ 树、分块查找
- **排序**：直接插入、希尔、冒泡、快速、简单选择、堆、归并、基数
- **字符串**：KMP

共 30 个交互实验，每个实验包含：

- 可播放 / 暂停 / 单步 / 重置的时间线，默认 0.75×，可调 0.25×–3×
- 树结构从空结点开始逐个插入，步骤之间保留完整过渡
- 排序柱体按值滑动交换，树结点旋转 / 插入带位移动画，图搜索边与当前结点带呼吸高亮
- 30 个实验均可替换完整示例数据或操作序列，按算法语义校验非法输入，并可一键恢复默认示例
- 自定义示例支持 Enter 应用；非法输入显示关联到输入框的持久错误，并保留当前可视化
- 排序页跨算法共享同一组完整数据；图、矩阵、树、查找与字符串等页面按各自格式输入自定义数据
- 播放帧复用代码行、指标、图节点与表格节点；页面进入后台自动暂停，减少动态效果偏好可实时生效
- 移动端将数据与自定义选项折叠收纳，扩大目录、搜索、滑杆和播放控件的触控区域
- 移动目录打开时限制键盘焦点并隔离主内容；模块加载显示过程态，失败时提供重试入口
- 与当前步骤同步高亮的 C 语言代码骨架
- 实时比较 / 交换 / 探测等状态指标
- 算法速写、考点拆解、复杂度与稳定性说明
- 章节目录搜索、深链接、键盘快捷键、可收起侧边栏与移动端适配

## 运行

这是无构建依赖的静态站点，但使用 ES Modules，需要通过 HTTP 打开（不能直接双击 `index.html`）。

```powershell
# 在项目目录下
python -m http.server 4180
```

然后打开 <http://127.0.0.1:4180>。若已安装 Node.js，也可用 `npm run serve` 启动，`npm run verify` 运行零依赖一致性校验。

## 快捷键

- `Space` 播放 / 暂停
- `←` / `→` 上一步 / 下一步
- `R` 重置
- `/` 聚焦目录搜索

## 目录结构

```
index.html
css/main.css         单一视觉主题与响应式布局
js/app.js            路由、目录、页面外壳、键盘与搜索
js/registry.js       408 算法目录与考点元数据
js/version.js        版本号单一来源
js/lib/timeline.js   通用时间线 / 控制栏
js/lib/sorting.js    8 种排序的步骤生成与柱状可视化
js/lib/sortDataset.js 排序共享数据集
js/lib/tree.js       SVG 二叉树布局
js/lib/treeView.js   持久化二叉树视图
js/lib/graph.js      SVG 图布局与多组图数据
js/lib/graphView.js  持久化图视图
js/lib/boxTreeView.js / btreeLayout.js  B/B+ 树布局与视图
js/lib/exampleInput.js / integerInput.js 示例与整数输入解析
js/lib/motion.js     柱形/盒子的位移动画
js/algos/*.js        每个算法的独立可视化模块
tools/verify.mjs     元数据与纯函数一致性校验
tools/browser-check.mjs 真实 Chromium 页面回归
CHANGELOG.md         更新日志
assets/              站点图标
```

## 本地校验

```bash
node tools/verify.mjs        # 元数据、纯函数与静态教学断言，无第三方依赖
node tools/browser-check.mjs # 真实 Chromium 布局、交互与运行时回归
```

`browser-check.mjs` 需要本机安装 Chrome，并准备 `puppeteer-core`。脚本会按 `CHROME_PATH`、项目 `node_modules`、`E2E_TOOLS` 指定的目录、`os.tmpdir()/e2e-tools` 的顺序自动查找 Chrome 与 puppeteer-core；站点本身运行时仍是零依赖。

## 视觉约定

蓝色（主色）表示当前操作 / 比较位置；绿色表示已确定或已加入结果；金色表示候选 / 基准；青色表示栈、队列、已访问集合等辅助结构。
