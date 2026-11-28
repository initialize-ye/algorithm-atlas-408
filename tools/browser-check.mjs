/**
 * 浏览器端回归校验：node tools/browser-check.mjs
 *
 * 为什么需要它：tools/verify.mjs 是纯 Node 校验，只看数据不看布局。
 * 第八轮审查发现的「C 语言骨架 30/30 页面挤成一行」就是纯数据校验完全
 * 漏掉的一类缺陷——DOM 里 11 个 .code-line 全都在，索引也合法，
 * 但它们被排成了一行。本脚本用真实 Chrome 断言「看起来对不对」。
 *
 * 依赖 puppeteer-core（临时安装在 /tmp/e2e-tools），Chrome 走本机安装路径。
 * 用法：先起本地服务（npm run serve），再执行 node tools/browser-check.mjs
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = process.env.PORT || 4180;
const BASE = `http://localhost:${PORT}`;
const chromeCandidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);
const CHROME = chromeCandidates.find((p) => fs.existsSync(p));
if (!CHROME) throw new Error("找不到 Chrome，请通过 CHROME_PATH 指定可执行文件");

const toolCandidates = [
  process.env.E2E_TOOLS,
  path.join(root, "node_modules"),
  path.join(os.tmpdir(), "e2e-tools"),
].filter(Boolean);
const TOOLS = toolCandidates.find((p) =>
  fs.existsSync(path.join(p, "node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js"))
);
if (!TOOLS) throw new Error("找不到 puppeteer-core：请设置 E2E_TOOLS 或在项目内 npm install puppeteer-core");

const puppeteer = (await import(
  pathToFileURL(path.join(TOOLS, "node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).href
)).default;

let passed = 0;
const failures = [];
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ok  ${name}`); }
  catch (e) { failures.push(name); console.error(`FAIL  ${name}\n      ${e.message}`); }
};

function startServer() {
  return new Promise((resolve, reject) => {
    const proc = spawn("python", ["-m", "http.server", String(PORT)], { cwd: root, stdio: "ignore" });
    const t = setTimeout(() => resolve(proc), 1200);
    proc.on("error", (e) => { clearTimeout(t); reject(e); });
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// registry 是纯数据模块，直接 import，避免用正则解析清单与实现脱节。
const { algorithms } = await import(pathToFileURL(path.join(root, "js", "registry.js")).href);
const algoIds = algorithms.map((a) => a.id);

console.log("— 浏览器端布局校验 —");
const server = await startServer();
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-gpu", "--window-size=1440,900"],
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  await page.goto(`${BASE}/?ui-live=1`, { waitUntil: "networkidle0" });
  const toastSemantics = await page.$eval("#toast-stack", (node) => ({
    role: node.getAttribute("role"),
    live: node.getAttribute("aria-live"),
  }));
  check("全局提示具备读屏状态语义", () => {
    assert.equal(toastSemantics.role, "status");
    assert.equal(toastSemantics.live, "polite");
  });

  // ---- 1. 代码骨架必须逐行渲染，且不横向溢出 ----
  const codeLayouts = [];
  for (const id of algoIds) {
    await page.goto(`${BASE}/#/algo/${id}`, { waitUntil: "networkidle0" });
    await wait(350);
    await page.evaluate(() => document.querySelector('[data-tab="code"]')?.click());
    await wait(180);
    codeLayouts.push(await page.evaluate(() => {
      const pre = document.querySelector("#code-pre");
      const lines = [...pre.querySelectorAll(".code-line")];
      const tops = [...new Set(lines.map((l) => Math.round(l.getBoundingClientRect().top)))];
      return {
        n: lines.length,
        rows: tops.length,
        overflow: pre.scrollWidth - pre.clientWidth,
      };
    }));
  }
  check("C 语言骨架逐行渲染（视觉行数 = DOM 行数）", () => {
    const bad = codeLayouts.filter((m) => m.n > 0 && m.rows !== m.n);
    assert.equal(bad.length, 0,
      `${bad.length} 个算法代码挤成多行合一：${bad.map((b) => `${b.rows}/${b.n}`).join(", ")}`);
  });
  check("C 语言骨架无横向溢出", () => {
    const bad = codeLayouts.filter((m) => m.overflow > 2);
    assert.equal(bad.length, 0, `${bad.length} 个算法代码面板横向溢出：${bad.map((b) => b.overflow).join(", ")}`);
  });

  // ---- 2. 行高亮必须可定位（滚动到高亮行） ----
  await page.goto(`${BASE}/#/algo/quick-sort`, { waitUntil: "networkidle0" });
  await wait(400);
  await page.evaluate(() => document.querySelector('[data-tab="code"]')?.click());
  await wait(200);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll("#stage-controls button")]
      .find((x) => /单步|下一步/.test(x.textContent || x.title || ""));
    for (let i = 0; i < 8; i++) b?.click();
  });
  await wait(500);
  const hl = await page.evaluate(() => {
    const pre = document.querySelector("#code-pre");
    const act = pre.querySelector(".code-line.active");
    if (!act) return null;
    const a = act.getBoundingClientRect();
    const p = pre.getBoundingClientRect();
    return { inView: a.top >= p.top - 2 && a.bottom <= p.bottom + 2, scrollTop: pre.scrollTop };
  });
  check("代码高亮行可被滚动定位到可视区", () => {
    assert.ok(hl, "未找到高亮行");
    assert.ok(hl.inView, `高亮行不在可视区（scrollTop=${hl.scrollTop}）`);
  });

  // ---- 3. 搜索别名命中率（考研常用叫法） ----
  await page.goto(`${BASE}/`, { waitUntil: "networkidle0" });
  await wait(400);
  const ALIAS_CASES = [
    ["二分查找", "binary-search"], ["快排", "quick-sort"], ["哈希表", "hash-table"],
    ["B树", "b-tree"], ["B+树", "b-plus-tree"], ["AVL树", "avl"], ["平衡树", "avl"],
    ["二叉搜索树", "bst"], ["哈夫曼编码", "huffman"], ["字符串匹配", "kmp"],
    ["next数组", "kmp"], ["宽度优先", "graph-bfs"],
    ["索引顺序查找", "block-search"], ["顺序搜索", "sequential-search"],
    ["最小生成树", "prim"], ["最短路径", "dijkstra"], ["拓扑排序", "topo"],
    ["关键路径", "critical-path"], ["Dijkstra", "dijkstra"], ["Huffman", "huffman"],
  ];
  const aliasHits = await page.evaluate((cases) => {
    const input = document.getElementById("algo-search");
    return cases.map(([q, expect]) => {
      input.value = q;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      const visible = [...document.querySelectorAll(".algo-link")]
        .filter((l) => l.style.display !== "none").map((l) => l.dataset.algo);
      return { q, expect, hit: visible.includes(expect) };
    });
  }, ALIAS_CASES);
  check("考研常用叫法全部可搜到（别名表生效）", () => {
    const miss = aliasHits.filter((h) => !h.hit);
    assert.equal(miss.length, 0, `未命中：${miss.map((m) => m.q).join(", ")}`);
  });
  const misleadingAliases = await page.evaluate(() => {
    const input = document.getElementById("algo-search");
    return ["朴素匹配", "折半插入排序", "堆式选择"].map((query) => {
      input.value = query;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return {
        query,
        targets: [...document.querySelectorAll(".algo-link")]
          .filter((link) => link.style.display !== "none")
          .map((link) => link.dataset.algo),
      };
    });
  });
  check("不同算法不再被错误别名映射到 KMP 或直接/选择排序", () => {
    assert.ok(misleadingAliases.every(({ query, targets }) =>
      !targets.some((id) =>
        (query === "朴素匹配" && id === "kmp") ||
        (query === "折半插入排序" && id === "insertion-sort") ||
        (query === "堆式选择" && id === "selection-sort"))));
  });

  // ---- 4. 移动端与矮视口：播放控件必须在首屏内 ----
  const VIEWPORTS = [
    { w: 1920, h: 1080 }, { w: 1440, h: 900 }, { w: 1366, h: 768 },
    { w: 1280, h: 720 }, { w: 1024, h: 768 }, { w: 375, h: 667 },
  ];
  const vpResults = [];
  for (const vp of VIEWPORTS) {
    await page.setViewport({ width: vp.w, height: vp.h, isMobile: vp.w < 700, hasTouch: vp.w < 700 });
    await page.goto(`${BASE}/#/algo/heap-sort`, { waitUntil: "networkidle0" });
    await wait(420);
    vpResults.push(await page.evaluate(() => {
      const c = document.querySelector("#stage-controls");
      const r = c?.getBoundingClientRect();
      return {
        ctrlVisible: r ? r.top < innerHeight && r.bottom > 0 : false,
        ctrlTop: r ? Math.round(r.top) : null,
        overflowX: document.documentElement.scrollWidth > innerWidth,
        titleW: Math.round(document.querySelector(".algo-title")?.getBoundingClientRect().width || 0),
      };
    }));
  }
  check("各视口播放控件均在首屏内", () => {
    const bad = vpResults.filter((v) => !v.ctrlVisible);
    assert.equal(bad.length, 0, `${bad.length} 个视口播放控件落在首屏外`);
  });
  check("各视口无横向溢出", () => {
    const bad = vpResults.filter((v) => v.overflowX);
    assert.equal(bad.length, 0, `${bad.length} 个视口出现横向溢出`);
  });
  await page.setViewport({ width: 1440, height: 900 });

  // ---- 5. 排序算法共用同一组数据（跨算法对照的前提） ----
  await page.goto(`${BASE}/#/algo/heap-sort`, { waitUntil: "networkidle0" });
  await wait(600);
  const heapData = await page.evaluate(() =>
    [...document.querySelectorAll(".bar-col .bar-value")].map((e) => e.textContent).join(","));
  await page.goto(`${BASE}/#/algo/quick-sort`, { waitUntil: "networkidle0" });
  await wait(600);
  const quickData = await page.evaluate(() =>
    [...document.querySelectorAll(".bar-col .bar-value")].map((e) => e.textContent).join(","));
  check("8 种排序算法共用同一组教学数据", () => {
    assert.equal(heapData, quickData, `堆排序 ${heapData} ≠ 快排 ${quickData}`);
  });

  // ---- 6. 全部算法替换示例、拒绝非法输入并恢复默认 ----
  await page.goto(`${BASE}/#/algo/insertion-sort`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="insertion-sort"] [data-example-input]');
  await page.evaluate(() => {
    const reset = [...document.querySelectorAll("#stage-controls button")]
      .find((b) => b.textContent.includes("恢复示例"));
    reset?.click();
  });
  await wait(100);
  const customCases = {
    "array-stack": ["push:91,push:17,pop,push:63", "push:1.5"],
    "circular-queue": ["enqueue:91,enqueue:17,dequeue,enqueue:63", "dequeue:2"],
    "linked-list": ["tail:91,tail:17,head:55,delete:17,search:55", "tail:1.5"],
    "tree-traversal": ["91,17,63,#,42,#,8", "1,#,#,2"],
    bst: ["insert:91,insert:17,insert:63,search:17,delete:91", "insert:1.5"],
    avl: ["91,17,63,42,8,75", "1,x"],
    huffman: ["X:3,Y:8,Z:2", "X:0,Y:2"],
    "graph-bfs": ["P,Q,R,S|P-Q,Q-R,R-S", "P,Q|P-Q,P-Q"],
    "graph-dfs": ["P,Q,R,S|P-Q,Q-R,R-S", "P,Q|P-Q,P-Q"],
    prim: ["P,Q,R,S|P-Q:4,Q-R:2,R-S:6,P-S:3", "P,Q|P-Q:0"],
    kruskal: ["P,Q,R,S|P-Q:4,Q-R:2,R-S:6,P-S:3", "P,Q|P-Q:0"],
    dijkstra: ["P,Q,R,S|P>Q:4,P>R:2,Q>S:3,R>S:1", "P,Q|P>Q"],
    floyd: ["0,4,∞;2,0,3;∞,5,0", "0,1;2,0,3"],
    topo: ["P,Q,R,S|P>Q,Q>R,R>S,P>R", "P,Q|P>Q,P>Q"],
    "critical-path": ["P,Q,R,S|P>Q:3,P>R:2,Q>S:4,R>S:2", "P,Q|P>Q:2,Q>P:3"],
    "sequential-search": ["91,17,63,42|63", "91,17|x"],
    "binary-search": ["17,42,63,91|63", "91,17,63|63"],
    "hash-table": ["insert:91,insert:17,search:91,insert:63", "insert:-1"],
    "b-tree": ["91,17,63,42,8,75,35", "1,x"],
    "b-plus-tree": ["91,17,63,42,8,75,35,55", "1,x"],
    "block-search": ["17,23;63,68;91,97|23", "1,9;8,20|12"],
    "insertion-sort": ["91,17,63,42,8", "91,17,63,91"],
    "shell-sort": ["91,17,63,42,8", "91,17,63,91"],
    "bubble-sort": ["91,17,63,42,8", "91,17,63,91"],
    "quick-sort": ["91,17,63,42,8", "91,17,63,91"],
    "selection-sort": ["91,17,63,42,8", "91,17,63,91"],
    "heap-sort": ["91,17,63,42,8", "91,17,63,91"],
    "merge-sort": ["91,17,63,42,8", "91,17,63,91"],
    "radix-sort": ["91,17,63,42,8", "91,17,63,91"],
    kmp: ["XYZXYZABC|XYZ", "ABC|A_B"],
  };
  const stageSignature = () => page.evaluate(() =>
    [...(document.querySelector("#stage")?.textContent || "").replace(/\s+/g, " ").trim()].sort().join(""));
  const setExample = async (value, advance = true) => {
    await page.$eval("[data-example-input]", (input, next) => {
      input.value = next;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
    await page.evaluate((advance) => {
      const apply = [...document.querySelectorAll("#stage-controls button")]
        .find((b) => /^应用(示例)?$/.test(b.textContent.trim()));
      if (!apply) throw new Error("未找到应用示例按钮");
      apply.click();
      if (advance) document.querySelector('#stage-controls [data-act="next"]')?.click();
    }, advance);
    if (advance) await wait(80);
  };
  const restoreExample = async () => {
    await page.evaluate(() => {
      const reset = [...document.querySelectorAll("#stage-controls button")]
        .find((b) => b.textContent.includes("恢复示例"));
      if (!reset) throw new Error("未找到恢复示例按钮");
      reset.click();
    });
    await wait(450);
  };
  const customFailures = { apply: [], invalid: [], restore: [] };
  for (const id of algoIds) {
    const [valid, invalid] = customCases[id];
    await page.goto(`${BASE}/#/algo/${id}`, { waitUntil: "networkidle0" });
    await page.waitForSelector(`.algo-view[data-algo="${id}"] [data-example-input]`);
    await wait(200);
    const initialValue = await page.$eval("[data-example-input]", (input) => input.value);
    const initialSignature = await stageSignature();
    try {
      await setExample(valid);
      const changed = await stageSignature();
      const invalidAttr = await page.$eval("[data-example-input]", (input) => input.getAttribute("aria-invalid"));
      if (changed === initialSignature || invalidAttr === "true") customFailures.apply.push(id);
    } catch (e) { customFailures.apply.push(`${id}: ${e.message}`); }
    try {
      const beforeInvalid = await stageSignature();
      await setExample(invalid, false);
      const afterInvalid = await stageSignature();
      const invalidAttr = await page.$eval("[data-example-input]", (input) => input.getAttribute("aria-invalid"));
      if (afterInvalid !== beforeInvalid || invalidAttr !== "true") customFailures.invalid.push(id);
    } catch (e) { customFailures.invalid.push(`${id}: ${e.message}`); }
    try {
      await restoreExample();
      const restoredValue = await page.$eval("[data-example-input]", (input) => input.value);
      const restoredSignature = await stageSignature();
      if (restoredValue !== initialValue || restoredSignature !== initialSignature) customFailures.restore.push(id);
    } catch (e) { customFailures.restore.push(`${id}: ${e.message}`); }
  }
  check("30 个页面均可应用合法的自定义示例并改变可视化", () => {
    assert.equal(customFailures.apply.length, 0, customFailures.apply.join(", "));
  });
  check("30 个页面均拒绝非法示例且不改变当前可视化", () => {
    assert.equal(customFailures.invalid.length, 0, customFailures.invalid.join(", "));
  });
  check("30 个页面均可恢复默认示例", () => {
    assert.equal(customFailures.restore.length, 0, customFailures.restore.join(", "));
  });

  await page.goto(`${BASE}/#/algo/array-stack`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="array-stack"] [data-example-input]');
  await page.focus("[data-example-input]");
  await page.$eval("[data-example-input]", (input) => {
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.keyboard.type("push:91,push:17,pop,push:63");
  await page.keyboard.press("Enter");
  await wait(120);
  const enterApplied = await page.$eval("[data-example-input]", (input) => ({
    invalid: input.getAttribute("aria-invalid"),
    total: document.querySelector(".progress-count").textContent,
  }));
  check("自定义示例输入支持 Enter 应用", () => {
    assert.notEqual(enterApplied.invalid, "true");
    assert.notEqual(enterApplied.total, "00 / 00");
  });
  await page.focus("[data-example-input]");
  await page.$eval("[data-example-input]", (input) => {
    input.value += "x";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.keyboard.press("Enter");
  const persistentError = await page.evaluate(() => {
    const input = document.querySelector("[data-example-input]");
    const error = document.getElementById(input.getAttribute("aria-describedby"));
    return { invalid: input.getAttribute("aria-invalid"), text: error?.textContent, hidden: error?.hidden, focused: document.activeElement === input };
  });
  check("非法示例显示持久错误、关联输入并保留焦点", () => {
    assert.equal(persistentError.invalid, "true");
    assert.equal(persistentError.hidden, false);
    assert.ok(persistentError.text);
    assert.equal(persistentError.focused, true);
  });

  await page.goto(`${BASE}/#/algo/critical-path`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="critical-path"]');
  await page.evaluate(() => { window.__firstActivityRow = document.querySelector(".graph-table tbody tr"); });
  await page.evaluate(() => document.querySelector('#stage-controls [data-act="next"]').click());
  const reusedRow = await page.evaluate(() => window.__firstActivityRow === document.querySelector(".graph-table tbody tr"));
  check("关键路径活动表跨帧复用行节点", () => assert.equal(reusedRow, true));

  await page.goto(`${BASE}/#/algo/kmp`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="kmp"]');
  await page.evaluate(() => { window.__kmpCell = document.querySelector("#kmp-text-row .kmp-cell"); });
  await page.evaluate(() => document.querySelector('#stage-controls [data-act="next"]').click());
  const kmpCellReused = await page.evaluate(() => window.__kmpCell === document.querySelector("#kmp-text-row .kmp-cell"));
  check("KMP 字符单元跨帧复用", () => assert.equal(kmpCellReused, true));

  await page.goto(`${BASE}/#/algo/huffman`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="huffman"]');
  await page.evaluate(() => { window.__huffmanItem = document.querySelector(".huffman-tree-item"); });
  await page.evaluate(() => document.querySelector('#stage-controls [data-act="next"]').click());
  const huffmanItemReused = await page.evaluate(() => window.__huffmanItem === document.querySelector(".huffman-tree-item"));
  check("哈夫曼树节点跨帧复用", () => assert.equal(huffmanItemReused, true));

  await page.goto(`${BASE}/#/algo/heap-sort`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="heap-sort"]');
  await page.evaluate(() => {
    window.__activeTimeline.play();
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const pausedWhenHidden = await page.evaluate(() => !window.__activeTimeline.playing);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  check("页面进入后台时自动暂停播放", () => assert.equal(pausedWhenHidden, true));

  await page.goto(`${BASE}/#/algo/bst`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="bst"]');
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  const motionCalls = await page.evaluate(() => {
    window.__animateCalls = 0;
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args) { window.__animateCalls++; return original.apply(this, args); };
    document.querySelector('#stage-controls [data-act="next"]').click();
    const count = window.__animateCalls;
    Element.prototype.animate = original;
    return count;
  });
  check("运行中切换减少动态效果后不再触发 JS 动画", () => assert.equal(motionCalls, 0));

  await page.setViewport({ width: 375, height: 667, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/#/algo/linked-list`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="linked-list"]');
  const mobileControls = await page.evaluate(() => ({
    overflow: getComputedStyle(document.querySelector(".stage-panel")).overflow,
    position: getComputedStyle(document.querySelector("#stage-controls")).position,
    minButton: Math.min(...[...document.querySelectorAll("#stage-controls button")].map((b) => b.getBoundingClientRect().height)),
  }));
  check("移动端控件不被裁剪并满足 44px 触控高度", () => {
    assert.equal(mobileControls.overflow, "visible");
    assert.equal(mobileControls.position, "static");
    assert.ok(mobileControls.minButton >= 44);
  });

  await page.click("#menu-toggle");
  await wait(380);
  const railState = await page.evaluate(() => {
    const focusable = [...document.querySelectorAll("#index-rail a[href], #index-rail button:not([disabled]), #index-rail input:not([disabled])")]
      .filter((el) => el.getClientRects().length > 0);
    focusable.at(-1).focus();
    return {
      label: document.querySelector("#menu-toggle").getAttribute("aria-label"),
      mainInert: document.querySelector("#main-canvas").inert,
      lastInside: document.querySelector("#index-rail").contains(document.activeElement),
    };
  });
  await page.keyboard.press("Tab");
  const focusStayedInside = await page.evaluate(() => document.querySelector("#index-rail").contains(document.activeElement));
  check("移动抽屉限制焦点并同步开关状态", () => {
    assert.equal(railState.label, "关闭算法目录");
    assert.equal(railState.mainInert, true);
    assert.equal(railState.lastInside, true);
    assert.equal(focusStayedInside, true);
  });
  await page.keyboard.press("Escape");

  await page.goto(`${BASE}/#/algo/insertion-sort`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="insertion-sort"]');
  const shortViewportControls = await page.evaluate(() => {
    const rect = document.querySelector("#stage-controls").getBoundingClientRect();
    return { bottom: rect.bottom, viewport: innerHeight };
  });
  check("375×667 短视口播放控件完整进入首屏", () => {
    assert.ok(shortViewportControls.bottom <= shortViewportControls.viewport + 1,
      `控件底部 ${shortViewportControls.bottom} 超出视口 ${shortViewportControls.viewport}`);
  });
  await page.setViewport({ width: 1440, height: 900 });

  await page.setViewport({ width: 320, height: 800, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/#/algo/critical-path`, { waitUntil: "networkidle0" });
  await setExample(customCases["critical-path"][0]);
  const narrowCustom = await page.evaluate(() => {
    const controls = document.querySelector("#stage-controls").getBoundingClientRect();
    const input = document.querySelector("[data-example-input]").getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      inputInside: input.left >= controls.left && input.right <= controls.right + 1,
      nodes: document.querySelectorAll("#cp-host .graph-node").length,
    };
  });
  check("320px 窄屏自定义图输入无页面横向溢出且顶点重建", () => {
    assert.equal(narrowCustom.overflow, false);
    assert.equal(narrowCustom.inputInside, true);
    assert.equal(narrowCustom.nodes, 4);
  });

  await page.goto(`${BASE}/#/algo/sequential-search`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="sequential-search"] [data-example-input]');
  await setExample("1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24|24");
  const longSearch = await page.evaluate(() => {
    const array = document.querySelector(".search-array");
    return {
      localScroll: array.scrollWidth > array.clientWidth,
      pageOverflow: document.documentElement.scrollWidth > innerWidth,
      cells: array.querySelectorAll(".search-cell-wrap").length,
    };
  });
  check("320px 长查找数组在舞台内横向滚动且不撑破页面", () => {
    assert.equal(longSearch.localScroll, true);
    assert.equal(longSearch.pageOverflow, false);
    assert.equal(longSearch.cells, 25);
  });

  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${BASE}/#/algo/floyd`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="floyd"] [data-example-input]');
  await setExample("0,1,∞,∞,∞,∞;∞,0,1,∞,∞,∞;∞,∞,0,1,∞,∞;∞,∞,∞,0,1,∞;∞,∞,∞,∞,0,1;∞,∞,∞,∞,∞,0");
  const matrixLayout = await page.evaluate(() => {
    const grid = document.querySelector(".matrix-grid");
    return {
      columns: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
      heads: grid.querySelectorAll(".matrix-row-head").length,
      cells: grid.querySelectorAll(".matrix-cell").length,
    };
  });
  check("Floyd 自定义 6 阶矩阵按 7 列布局且单元格数量正确", () => {
    assert.deepEqual(matrixLayout, { columns: 7, heads: 6, cells: 36 });
  });

  await page.goto(`${BASE}/#/algo/tree-traversal`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="tree-traversal"] [data-example-input]');
  await setExample("1,2,#,3,#,4,#,5,#,6,#,7,#,8,#,9,#,10,#,11,#,12,#,13,#,14,#,15");
  await wait(450);
  const deepTree = await page.evaluate(() => {
    const svg = document.querySelector("#traversal-tree .tree-svg");
    const box = svg.viewBox.baseVal;
    const rect = svg.getBoundingClientRect();
    const nodes = [...svg.querySelectorAll(".tree-node")].map((node) => node.getBoundingClientRect());
    return {
      nodes: nodes.length,
      viewHeight: box.height,
      allInside: nodes.every((node) => node.top >= rect.top - 1 && node.bottom <= rect.bottom + 1),
    };
  });
  check("15 层自定义树扩展视窗且所有结点保持在舞台内", () => {
    assert.equal(deepTree.nodes, 15);
    assert.ok(deepTree.viewHeight > 420);
    assert.equal(deepTree.allInside, true);
  });

  await page.goto(`${BASE}/#/algo/bubble-sort`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="bubble-sort"] [data-example-input]');
  await setExample("9,3,7,1");
  await page.evaluate(() => {
    const next = document.querySelector('#stage-controls [data-act="next"]');
    for (let i = 0; i < 200; i++) {
      const [current, total] = document.querySelector(".progress-count").textContent.split("/").map(Number);
      if (current >= total) break;
      next.click();
    }
  });
  const completionHighlight = await page.$$eval("#code-pre .code-line.active", (lines) => lines.length);
  check("完成帧清空上一行 C 骨架高亮", () => assert.equal(completionHighlight, 0));
  await page.setViewport({ width: 1440, height: 900 });

  await page.goto(`${BASE}/#/algo/kmp`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="kmp"] [data-example-input]');
  await setExample("ABABABC|ABABC");
  const kmpResult = await page.evaluate(() => {
    window.__activeTimeline.seek(window.__activeTimeline.frames.length - 1);
    return {
      status: document.querySelector(".status-text").textContent,
      result: document.querySelector("#kmp-result").textContent,
    };
  });
  check("KMP 状态与结果区统一使用 1-based 起始下标", () => {
    assert.match(kmpResult.status, /下标 3（从 1 开始计数）/);
    assert.match(kmpResult.result, /起始下标 3（从 1 开始计数）/);
  });

  await page.goto(`${BASE}/#/algo/linked-list`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="linked-list"] [data-example-input]');
  await setExample("tail:91,tail:17,delete:17,head:55,delete:55,search:91");
  const linkedHighlights = await page.evaluate(() => {
    const timeline = window.__activeTimeline;
    const readAt = (predicate) => {
      const index = timeline.frames.findIndex(predicate);
      timeline.seek(index);
      return {
        code: document.querySelector("#code-pre .code-line.active")?.textContent || "",
        status: document.querySelector(".status-text").textContent,
      };
    };
    return {
      tail: readAt((f) => f.status.startsWith("尾插法")),
      delete: readAt((f) => f.status.startsWith("删除值为")),
      head: readAt((f) => f.status.startsWith("删除首元")),
      search: readAt((f) => f.status.startsWith("比较 data")),
      initialStatus: timeline.frames[0].status,
      nodeValues: [...document.querySelectorAll("#ll-stage .ll-node .val")].map((node) => node.textContent),
      headNodeCount: document.querySelectorAll("#ll-stage .ll-head-node").length,
    };
  });
  check("单链表尾插、删除与查找高亮对应实际代码", () => {
    assert.match(linkedHighlights.tail.code, /r->next = s/);
    assert.match(linkedHighlights.delete.code, /p->next = q->next/);
    assert.match(linkedHighlights.search.code, /while \(p && p->data != key\)/);
  });
  check("单链表删除首元明确从头结点修改 next", () => {
    assert.match(linkedHighlights.head.code, /p->next = q->next/);
    assert.match(linkedHighlights.head.status, /头结点 L 的 next/);
    assert.doesNotMatch(linkedHighlights.head.status, /前驱的 next/);
  });
  check("单链表可视化区分头结点与首元结点", () => {
    assert.match(linkedHighlights.initialStatus, /L 指向头结点/);
    assert.equal(linkedHighlights.headNodeCount, 1);
    assert.equal(linkedHighlights.nodeValues[0], "头");
    assert.equal(linkedHighlights.nodeValues.at(-1), "91");
  });

  await page.goto(`${BASE}/#/algo/b-plus-tree`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="b-plus-tree"] [data-example-input]');
  await page.$eval(".order-input", (input) => {
    input.value = "4";
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await setExample("1,2,3,4", false);
  const bplusFour = await page.evaluate(() => {
    const t = window.__activeTimeline;
    t.seek(t.frames.length - 1);
    const root = t.frame.tree;
    return { leaf: root.leaf, keys: root.keys.length, children: root.children.length };
  });
  check("B+ 树 4 阶结点可容纳 4 个关键字而不提前分裂", () => {
    assert.equal(bplusFour.leaf, true);
    assert.equal(bplusFour.keys, 4);
    assert.equal(bplusFour.children, 0);
  });

  await setExample("1,2,3,4,5", false);
  const bplusFive = await page.evaluate(() => {
    const t = window.__activeTimeline;
    t.seek(t.frames.length - 1);
    const root = t.frame.tree;
    const nodes = [];
    const walk = (n, depth = 0) => {
      const children = n.children || [];
      nodes.push({ depth, leaf: n.leaf, keys: n.keys.length, children: children.length });
      children.forEach((c) => walk(c, depth + 1));
    };
    walk(root);
    return {
      rootLeaf: root.leaf,
      rootKeys: root.keys.length,
      rootChildren: (root.children || []).length,
      nodes,
    };
  });
  check("B+ 树第 5 个关键字才分裂，且子树数等于关键字数", () => {
    assert.equal(bplusFive.rootLeaf, false);
    assert.equal(bplusFive.rootKeys, 2);
    assert.equal(bplusFive.rootChildren, 2);
    for (const n of bplusFive.nodes) {
      assert.ok(n.keys <= 4, `结点关键字数 ${n.keys} 超过 4`);
      if (!n.leaf) assert.equal(n.children, n.keys, "内部结点子树数应等于关键字数");
      if (n.depth > 0) assert.ok(n.keys >= 2, `非根结点关键字数 ${n.keys} 低于 ⌈4/2⌉`);
    }
  });

  await page.$eval(".order-input", (input) => {
    input.value = "6";
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await setExample("1,2,3,4,5,6");
  const bplusCode = await page.$eval("#code-pre", (pre) => pre.textContent);
  check("B+ 树升阶后伪代码使用 m 而非固定 3", () => {
    assert.match(bplusCode, /叶子关键字数 > m/);
    assert.doesNotMatch(bplusCode, /> m - 1/);
    assert.doesNotMatch(bplusCode, /<= 3/);
  });

  await page.goto(`${BASE}/#/algo/graph-dfs`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="graph-dfs"] [data-example-input]');
  await setExample("A,B,C|A-B");
  const disconnectedDfs = await page.evaluate(() => {
    window.__activeTimeline.seek(window.__activeTimeline.frames.length - 1);
    const frame = window.__activeTimeline.frame;
    return { status: document.querySelector(".status-text").textContent, visited: frame.visited };
  });
  check("非连通 DFS 生成森林并访问全部顶点", () => {
    assert.match(disconnectedDfs.status, /DFS 森林完成/);
    assert.deepEqual(disconnectedDfs.visited.sort(), ["A", "B", "C"]);
  });

  await page.goto(`${BASE}/#/algo/avl`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="avl"] [data-example-input]');
  await setExample("30,20,40,35,37");
  const avlRotations = await page.evaluate(() => {
    window.__activeTimeline.seek(window.__activeTimeline.frames.length - 1);
    return document.querySelector('.metric[data-label="ROTATE"] .m-value').textContent;
  });
  check("AVL 双旋累计两次旋转", () => assert.equal(avlRotations, "2"));

  await page.goto(`${BASE}/#/algo/graph-bfs`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="graph-bfs"]');
  await page.evaluate(() => {
    [...document.querySelectorAll(".seg button")].find((button) => button.textContent === "DFS").click();
  });
  const graphModeCode = await page.$eval("#code-pre", (pre) => pre.textContent);
  check("BFS/DFS 切换同步替换 C 骨架", () => {
    assert.match(graphModeCode, /void DFS\(/);
    assert.doesNotMatch(graphModeCode, /void BFS\(/);
  });

  await page.goto(`${BASE}/#/algo/hash-table`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="hash-table"]');
  await page.evaluate(() => {
    [...document.querySelectorAll(".seg button")].find((button) => button.textContent === "拉链法").click();
  });
  const hashModeCode = await page.$eval("#code-pre", (pre) => pre.textContent);
  const hashTailCode = await page.evaluate(() => {
    const timeline = window.__activeTimeline;
    const index = timeline.frames.findIndex((frame) => frame.status.includes("链表末尾"));
    timeline.seek(index);
    return document.querySelector("#code-pre .code-line.active")?.textContent || "";
  });
  check("线性探测/拉链法切换同步替换 C 骨架", () => {
    assert.match(hashModeCode, /拉链法插入/);
    assert.match(hashModeCode, /PushBack\(/);
    assert.match(hashModeCode, /Node \*Search/);
    assert.doesNotMatch(hashModeCode, /H\.table\[p\]/);
  });
  check("拉链尾插帧高亮 PushBack 而非返回语句", () => {
    assert.match(hashTailCode, /PushBack\(/);
    assert.doesNotMatch(hashTailCode, /return H\.head\[idx\]/);
  });

  await page.goto(`${BASE}/#/algo/tree-traversal`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="tree-traversal"] [data-example-input]');
  await page.evaluate(() => {
    [...document.querySelectorAll(".seg button")].find((button) => button.textContent === "层序").click();
  });
  const levelFrame = await page.evaluate(() => {
    const frame = window.__activeTimeline.frames.find((item) => item.active && Array.isArray(item.queue));
    return { path: frame.path, stack: frame.stack, stackHidden: document.querySelector("#traversal-stack").hidden };
  });
  check("层序遍历只显示队列，不虚构 DFS 路径与递归栈", () => {
    assert.deepEqual(levelFrame.path, []);
    assert.equal(levelFrame.stack, null);
    assert.equal(levelFrame.stackHidden, true);
  });

  const traversalChain = Array.from({ length: 14 }, (_, i) => `${i + 1},#`).join(",") + ",15";
  const deepTreeScreens = [];
  for (const viewport of [
    { width: 375, height: 667, isMobile: true, hasTouch: true },
    { width: 1440, height: 900 },
    { width: 1440, height: 1080 },
  ]) {
    await page.setViewport(viewport);
    await setExample(traversalChain);
    deepTreeScreens.push(await page.evaluate(() => {
      const host = document.querySelector("#traversal-tree");
      const text = host.querySelector(".tree-node text");
      return {
        viewport: `${innerWidth}×${innerHeight}`,
        scrollable: host.classList.contains("tree-scroll"),
        clientHeight: host.clientHeight,
        overflowY: host.scrollHeight - host.clientHeight,
        fontSize: parseFloat(getComputedStyle(text).fontSize),
        svgHeight: parseFloat(document.querySelector("#traversal-tree .tree-svg").style.height),
      };
    }));
  }
  check("15 层深树在手机与高桌面保留字号并在容器内滚动", () => {
    for (const screen of deepTreeScreens) {
      assert.equal(screen.scrollable, true, `${screen.viewport} 未进入滚动模式`);
      assert.ok(screen.clientHeight <= 470, `${screen.viewport} 容器高 ${screen.clientHeight}px`);
      assert.ok(screen.overflowY > 0, `${screen.viewport} 缺少纵向滚动内容`);
      assert.ok(screen.fontSize >= 12, `${screen.viewport} 字号 ${screen.fontSize}px`);
      assert.ok(screen.svgHeight > 420, `${screen.viewport} SVG 被压缩`);
    }
  });
  await page.setViewport({ width: 1440, height: 900 });

  await page.goto(`${BASE}/#/algo/circular-queue`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="circular-queue"]');
  const wrappedQueue = await page.evaluate(() => {
    window.__activeTimeline.seek(window.__activeTimeline.frames.length - 1);
    const frame = window.__activeTimeline.frame;
    return { front: frame.front, rear: frame.rear, count: frame.count, last: frame.data[7], wrapStatus: window.__activeTimeline.frames.find((item) => item.status.includes("rear = (7 + 1) % 8 = 0"))?.status, fullStatus: window.__activeTimeline.frames.find((item) => item.status.includes("队满，EnQueue(105) 失败"))?.status };
  });
  check("循环队列默认示例展示下标回绕与牺牲一格的满队判定", () => {
    assert.equal(wrappedQueue.front, 1);
    assert.equal(wrappedQueue.rear, 0);
    assert.equal(wrappedQueue.count, 7);
    assert.equal(wrappedQueue.last, 93);
    assert.match(wrappedQueue.wrapStatus, /rear = \(7 \+ 1\) % 8 = 0/);
    assert.match(wrappedQueue.fullStatus, /\(rear \+ 1\) % 8 == front，队满/);
  });

  await page.goto(`${BASE}/#/algo/insertion-sort`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="insertion-sort"] [data-example-input]');
  await setExample("9007199254740991,9007199254740990,8000000000000001,7000000000000001,6000000000000001,5000000000000001,4000000000000001,3000000000000001,2000000000000001,1000000000000001,900000000000001,800000000000001,700000000000001,600000000000001,500000000000001,400000000000001,300000000000001,200000000000001,100000000000001,42");
  const longLabels = await page.evaluate(() => {
    const labels = [...document.querySelectorAll(".bar-value")];
    const rects = labels.map((label) => label.getBoundingClientRect());
    return {
      compact: document.querySelector("#bar-chart").classList.contains("compact-values"),
      writingMode: getComputedStyle(labels[0]).writingMode,
      overlap: rects.some((rect, i) => i > 0 && rect.left < rects[i - 1].right - 1),
      accessible: labels.every((label) => label.getAttribute("aria-label") === label.textContent),
    };
  });
  check("排序极长关键字标签纵向排列、不重叠且保留无障碍名称", () => {
    assert.equal(longLabels.compact, true);
    assert.equal(longLabels.writingMode, "vertical-rl");
    assert.equal(longLabels.overlap, false);
    assert.equal(longLabels.accessible, true);
  });
  await page.evaluate(() => {
    [...document.querySelectorAll("#stage-controls button")].find((button) => button.textContent.includes("恢复示例")).click();
  });

  await page.goto(`${BASE}/#/algo/huffman`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="huffman"]');
  const huffmanRafCalls = await page.evaluate(() => {
    window.__rafCalls = 0;
    const original = window.requestAnimationFrame;
    window.requestAnimationFrame = (...args) => { window.__rafCalls++; return original(...args); };
    document.querySelector('#stage-controls [data-act="next"]').click();
    const count = window.__rafCalls;
    window.requestAnimationFrame = original;
    return count;
  });
  check("哈夫曼减少动态效果时不启动 JS 动画帧", () => assert.equal(huffmanRafCalls, 0));

  // ---- 7. 搜索语义、目录恢复与空结果状态 ----
  await page.goto(`${BASE}/?ui-search=1`, { waitUntil: "networkidle0" });
  await wait(300);
  const searchLabel = await page.$eval("#algo-search", (input) => input.getAttribute("aria-label"));
  check("搜索框具有明确的可访问名称", () => assert.equal(searchLabel, "搜索算法或知识点"));

  const navOrder = () => page.evaluate(() =>
    [...document.querySelectorAll(".index-group")].map((group) => ({
      chapter: group.dataset.chapter,
      ids: [...group.querySelectorAll(".algo-link")].map((link) => link.dataset.algo),
    })));
  const originalOrder = await navOrder();
  await page.$eval("#algo-search", (input) => {
    input.value = "最短路径";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.$eval("#algo-search", (input) => {
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const restoredOrder = await navOrder();
  check("清空搜索后恢复目录原始顺序", () => assert.deepEqual(restoredOrder, originalOrder));

  await page.$eval("#algo-search", (input) => {
    input.value = "zzzz";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const emptySearch = await page.evaluate(() => ({
    first: document.querySelector("#index-nav").firstElementChild?.classList.contains("empty-search"),
    role: document.querySelector(".empty-search")?.getAttribute("role"),
    groupsHidden: [...document.querySelectorAll(".index-group")].every((group) => getComputedStyle(group).display === "none"),
    repeatedHints: document.querySelectorAll(".group-nohit").length,
  }));
  check("空搜索结果前置、具备 live 语义且不重复显示分组提示", () => {
    assert.equal(emptySearch.first, true);
    assert.equal(emptySearch.role, "status");
    assert.equal(emptySearch.groupsHidden, true);
    assert.equal(emptySearch.repeatedHints, 0);
  });

  // ---- 8. 移动目录与滑杆触控目标 ----
  await page.setViewport({ width: 375, height: 667, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/?ui-touch=1#/algo/binary-search`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="binary-search"]');
  await page.click("#menu-toggle");
  await wait(380);
  const touchTargets = await page.evaluate(() => {
    const height = (selector) => document.querySelector(selector).getBoundingClientRect().height;
    return {
      toggle: height("#rail-toggle"),
      search: height("#algo-search"),
      algo: height(".algo-link"),
      about: height(".rail-about-link"),
      speed: height(".speed-control input"),
    };
  });
  check("移动目录、搜索、算法项与速度滑杆均达到 44px 触控高度", () => {
    for (const [name, value] of Object.entries(touchTargets)) {
      assert.ok(value >= 44, `${name} 高度仅 ${value}px`);
    }
  });
  await page.keyboard.press("Escape");

  // ---- 9. 矮屏同时可见播放键与舞台 ----
  const shortScreens = [];
  for (const viewport of [{ width: 375, height: 667 }, { width: 320, height: 700 }]) {
    await page.setViewport(viewport);
    await page.goto(`${BASE}/?ui-short=${viewport.width}#/algo/bubble-sort`, { waitUntil: "networkidle0" });
    await page.waitForSelector('.algo-view[data-algo="bubble-sort"]');
    shortScreens.push(await page.evaluate(() => {
      const stage = document.querySelector(".stage").getBoundingClientRect();
      const play = document.querySelector('#stage-controls [data-act="play"]').getBoundingClientRect();
      return { stageTop: stage.top, playBottom: play.bottom, viewport: innerHeight, optionsOpen: document.querySelector(".data-options").open };
    }));
  }
  check("375×667 与 320×700 首屏同时可见播放键和舞台", () => {
    for (const screen of shortScreens) {
      assert.equal(screen.optionsOpen, false);
      assert.ok(screen.playBottom <= screen.viewport + 1, `播放键底部 ${screen.playBottom} 超出视口`);
      assert.ok(screen.stageTop < screen.viewport, `舞台顶部 ${screen.stageTop} 落在视口外`);
    }
  });

  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${BASE}/?ui-graph=1#/algo/dijkstra`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="dijkstra"]');
  const graphPlay = await page.evaluate(() => ({
    bottom: document.querySelector('#stage-controls [data-act="play"]').getBoundingClientRect().bottom,
    viewport: innerHeight,
  }));
  check("1440×900 图页播放键完整进入首屏", () => {
    assert.ok(graphPlay.bottom <= graphPlay.viewport + 1, `播放键底部 ${graphPlay.bottom} 超出视口`);
  });

  await page.setViewport({ width: 1280, height: 720 });
  await page.goto(`${BASE}/?ui-short-desktop=1#/algo/dijkstra`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="dijkstra"]');
  const shortDesktop = await page.evaluate(() => {
    const stage = document.querySelector(".stage").getBoundingClientRect();
    const play = document.querySelector('#stage-controls [data-act="play"]').getBoundingClientRect();
    return { stageTop: stage.top, playBottom: play.bottom, viewport: innerHeight };
  });
  check("1280×720 播放键与舞台同时进入首屏", () => {
    assert.ok(shortDesktop.playBottom <= shortDesktop.viewport + 1, `播放键底部 ${shortDesktop.playBottom} 超出视口`);
    assert.ok(shortDesktop.stageTop < shortDesktop.viewport, `舞台顶部 ${shortDesktop.stageTop} 落在视口外`);
  });

  // ---- 10. 单值查找错误反馈 ----
  await page.setViewport({ width: 375, height: 667, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/?ui-form=1#/algo/binary-search`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="binary-search"]');
  await page.click(".data-options > summary");
  await page.$eval('#stage-controls input[type="number"]', (input) => {
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.evaluate(() => {
    const search = [...document.querySelectorAll("#stage-controls button")].find((button) => button.textContent.includes("查找"));
    search.click();
  });
  await wait(100);
  const formError = await page.evaluate(() => {
    const input = document.querySelector('#stage-controls input[type="number"]');
    const error = document.getElementById(input.getAttribute("aria-describedby"));
    return {
      invalid: input.getAttribute("aria-invalid"),
      text: error?.textContent,
      hidden: error?.hidden,
      focused: document.activeElement === input,
    };
  });
  await wait(2100);
  const formErrorPersistent = await page.evaluate(() => {
    const input = document.querySelector('#stage-controls input[type="number"]');
    const error = document.getElementById(input.getAttribute("aria-describedby"));
    return !error.hidden && error.textContent.length > 0 && input.getAttribute("aria-invalid") === "true";
  });
  check("单值查找错误持久显示、关联输入并保留焦点", () => {
    assert.equal(formError.invalid, "true");
    assert.equal(formError.hidden, false);
    assert.ok(formError.text);
    assert.equal(formError.focused, true);
    assert.equal(formErrorPersistent, true);
  });

  // ---- 11. 移动端长状态、首页入口与元信息可读性 ----
  await page.setViewport({ width: 320, height: 700, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/?ui-readable=1#/algo/dijkstra`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="dijkstra"]');
  await page.click(".data-options > summary");
  await page.$eval(".example-input", (input) => {
    input.value = "A,B,C,D|A>B:4,C>D:2";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  await page.evaluate(() => {
    const next = document.querySelector('#stage-controls [data-act="next"]');
    for (let i = 0; i < 100; i++) next.click();
  });
  const mobileReadability = await page.evaluate(() => {
    const status = document.querySelector(".status-text");
    const wrap = document.querySelector(".status-wrap");
    const style = getComputedStyle(status);
    return {
      text: status.textContent,
      whiteSpace: style.whiteSpace,
      overflow: style.overflow,
      wrapWidth: wrap.clientWidth,
      contentWidth: wrap.scrollWidth,
      labelSize: parseFloat(getComputedStyle(document.querySelector(".meta-cell .label")).fontSize),
    };
  });
  check("320px 长状态完整换行且元信息标签达到 10px", () => {
    assert.ok(mobileReadability.text.includes("不可达顶点"));
    assert.equal(mobileReadability.whiteSpace, "normal");
    assert.equal(mobileReadability.overflow, "visible");
    assert.ok(mobileReadability.contentWidth <= mobileReadability.wrapWidth + 1);
    assert.ok(mobileReadability.labelSize >= 10);
  });

  await page.goto(`${BASE}/?ui-home-touch=1`, { waitUntil: "networkidle0" });
  await page.waitForSelector(".landing");
  const homeTouchTargets = await page.evaluate(() => ({
    chapter: Math.min(...[...document.querySelectorAll(".chapter-algo")].map((el) => el.getBoundingClientRect().height)),
    cta: Math.min(...[...document.querySelectorAll(".hero-actions .btn")].map((el) => el.getBoundingClientRect().height)),
  }));
  check("移动端首页章节入口与主要 CTA 均达到 44px 触控高度", () => {
    assert.ok(homeTouchTargets.chapter >= 44, `章节入口高度仅 ${homeTouchTargets.chapter}px`);
    assert.ok(homeTouchTargets.cta >= 44, `CTA 高度仅 ${homeTouchTargets.cta}px`);
  });

  // ---- 12. 深度审查回归：键盘、精确权值与算法状态 ----
  await page.setViewport({ width: 375, height: 667, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/?ui-summary-space=1#/algo/binary-search`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="binary-search"]');
  const progressBeforeSpace = await page.$eval(".progress-count", (node) => node.textContent);
  await page.$eval(".data-options > summary", (node) => node.focus());
  await page.keyboard.press("Space");
  await wait(120);
  const summarySpace = await page.evaluate(() => ({
    open: document.querySelector(".data-options").open,
    progress: document.querySelector(".progress-count").textContent,
  }));
  check("摘要空格原生展开且不误触播放", () => {
    assert.equal(summarySpace.open, true);
    assert.equal(summarySpace.progress, progressBeforeSpace);
  });
  await page.keyboard.press("Escape");

  await page.goto(`${BASE}/?ui-hash-scroll=1#/algo/hash-table`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="hash-table"]');
  const hashScroll = await page.evaluate(() => {
    const host = document.querySelector(".hash-stage");
    host.scrollLeft = 0;
    host.focus();
    return { focused: document.activeElement === host, width: host.clientWidth, scrollWidth: host.scrollWidth };
  });
  await page.keyboard.press("ArrowRight");
  const hashScrollLeft = await page.$eval(".hash-stage", (node) => node.scrollLeft);
  check("横向舞台方向键滚动内容而不推进时间线", () => {
    assert.equal(hashScroll.focused, true);
    assert.ok(hashScroll.scrollWidth > hashScroll.width);
    assert.ok(hashScrollLeft > 0);
  });

  await page.goto(`${BASE}/?ui-binary-found=1#/algo/binary-search`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="binary-search"]');
  await page.click(".data-options > summary");
  await page.$eval(".example-input", (input) => {
    input.value = "2,4,6|4";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  await page.evaluate(() => {
    const next = document.querySelector('#stage-controls [data-act="next"]');
    for (let i = 0; i < 30 && !document.querySelector(".search-cell.found"); i++) next.click();
  });
  const binaryFound = await page.$eval(".search-cell.found", (node) => node.textContent);
  check("折半查找命中元素进入 found 态", () => assert.equal(binaryFound, "4"));

  await page.goto(`${BASE}/?ui-hash-address=1#/algo/hash-table`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="hash-table"]');
  await page.click(".data-options > summary");
  await page.$eval(".example-input", (input) => {
    input.value = "insert:0,insert:11";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  await page.evaluate(() => {
    const next = document.querySelector('#stage-controls [data-act="next"]');
    for (let i = 0; i < 30; i++) {
      const slot = document.querySelectorAll(".hash-slot")[1];
      if (slot?.textContent.includes("11")) break;
      next.click();
    }
  });
  const hashAddress = await page.evaluate(() => {
    const slot = document.querySelectorAll(".hash-slot")[1];
    return { key: slot.querySelector(".hash-key")?.textContent, note: slot.querySelector(".hash-note")?.textContent };
  });
  check("散列冲突后仍显示原始哈希地址", () => {
    assert.equal(hashAddress.key, "11");
    assert.equal(hashAddress.note, "h = 0");
  });

  await page.goto(`${BASE}/?ui-huffman-bigint=1#/algo/huffman`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.algo-view[data-algo="huffman"]');
  await page.click(".data-options > summary");
  await page.$eval(".example-input", (input) => {
    input.value = "A:9007199254740991,B:2";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  await page.evaluate(() => {
    const next = document.querySelector('#stage-controls [data-act="next"]');
    for (let i = 0; i < 30 && !document.querySelector(".status-text").textContent.includes("构造完成"); i++) next.click();
  });
  const huffmanStatus = await page.$eval(".status-text", (node) => node.textContent);
  check("哈夫曼极端权值累加保持精确", () => {
    assert.ok(huffmanStatus.includes("WPL = 9007199254740993"), huffmanStatus);
  });

  // ---- 13. 页面无 JS 运行时错误 ----
  check("全站无 JS 运行时错误", () => {
    assert.equal(pageErrors.length, 0, pageErrors.join(" | "));
  });
} finally {
  await browser.close();
  server.kill();
}

console.log(`\n通过 ${passed} 项浏览器校验${failures.length ? `（${failures.length} 项失败）` : ""}`);
if (failures.length) process.exitCode = 1;
