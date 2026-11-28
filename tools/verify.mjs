// 零依赖校验脚本：node tools/verify.mjs
// 覆盖元数据一致性、纯函数单测、真实生成帧不变量，以及历轮修复的关键防线。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chapters, algorithms, algorithmMap, ALIASES } from "../js/registry.js";
import { Timeline, completedOps } from "../js/lib/timeline.js";
import { VERSION } from "../js/version.js";
import { graphs } from "../js/lib/graph.js";
import { DEFAULT_MATRIX } from "../js/algos/floyd.js";
// V1：直接测生产实现，不再在脚本里重写参考副本。
import { buildNext, buildKMPFrames } from "../js/algos/kmp.js";
import { buildDijkstraFrames } from "../js/algos/dijkstra.js";
import { parseIntegerTokens } from "../js/lib/integerInput.js";
import { canInsertHashKey, parseHashKey } from "../js/algos/hash-table.js";
import { fillUniqueValues, isValidSharedValues, setSharedValues, sharedValues } from "../js/lib/sortDataset.js";
import {
  parseBlockInput,
  parseGraphSpec,
  parseIntegerSequence,
  parseKMPInput,
  parseLevelTree,
  parseMatrixSpec,
  parseOperationSequence,
  parseSearchInput,
  parseWeightedSymbols,
} from "../js/lib/exampleInput.js";
import { prepareCriticalGraph } from "../js/algos/critical-path.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => fs.readFileSync(path.join(root, ...p), "utf8");
let passed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ok  ${name}`); }
  catch (e) { console.error(`FAIL  ${name}\n      ${e.message}`); process.exitCode = 1; }
};

// sorting.js 顶层读取 window.matchMedia；stub 后可动态 import 真实模块。
globalThis.window = { matchMedia: () => ({ matches: false }) };
const { SortingLab } = await import("../js/lib/sorting.js");
// 只借原型跑纯生成逻辑，不构造 DOM：generate() 不依赖任何界面元素。
const framesOf = (kind, values) => {
  const lab = Object.create(SortingLab.prototype);
  lab.kind = kind;
  lab.values = [...values];
  return lab.generate();
};

console.log("— registry 元数据 —");
check("章节 id 唯一", () => {
  const ids = chapters.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
});
check("算法 id 唯一", () => {
  const ids = algorithms.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
});
check("每个算法的 chapter 都有效", () => {
  const chapterIds = new Set(chapters.map((c) => c.id));
  for (const a of algorithms) assert.ok(chapterIds.has(a.chapter), `${a.id} -> ${a.chapter}`);
});
check("每个算法都有必填字段与 code 骨架", () => {
  for (const a of algorithms) {
    for (const k of ["title", "summary", "complexity", "space", "exam"]) {
      assert.ok(a[k], `${a.id} 缺少 ${k}`);
    }
    assert.ok(Array.isArray(a.code) && a.code.length > 0, `${a.id} 缺少 code`);
  }
});
check("每个算法都有对应的可视化文件", () => {
  for (const a of algorithms) {
    const f = path.join(root, "js", "algos", `${a.id}.js`);
    assert.ok(fs.existsSync(f), `缺少 ${f}`);
  }
});
check("每个可视化模块都注册了时间线", () => {
  for (const a of algorithms) {
    const f = path.join(root, "js", "algos", `${a.id}.js`);
    const src = fs.readFileSync(f, "utf8");
    const direct = /setTimeline\s*\(/.test(src);
    const forwarded = /\/(sorting|graph-search)\.js/.test(src);
    assert.ok(direct || forwarded, `${a.id} 未调用 setTimeline`);
  }
});
check("algorithmMap 覆盖全部算法", () => {
  assert.equal(algorithmMap.size, algorithms.length);
});

console.log("— 页面与版本 —");
check("页面无写死算法数量与版本号", () => {
  const html = read("index.html");
  assert.ok(html.includes('id="index-count">--'), "index-count 应由脚本填充");
  assert.ok(html.includes('id="rail-version">version'), "版本号应由脚本填充");
  // 不再写死 26：算法数量是元数据，页面只保留占位符由脚本填充。
});
check("只引入单一样式表", () => {
  const links = read("index.html").match(/rel="stylesheet"/g) || [];
  assert.equal(links.length, 1, `发现 ${links.length} 个样式表引用`);
});
check("版本号格式合法", () => {
  assert.match(VERSION, /^\d+\.\d+\.\d+$/);
});

console.log("— 纯函数 —");
check("completedOps 正确统计已完成操作", () => {
  assert.equal(completedOps([], 0), 0);
  assert.equal(completedOps([0, 10, 20], 0), 1);
  assert.equal(completedOps([0, 10, 20], 9), 1);
  assert.equal(completedOps([0, 10, 20], 10), 2);
  assert.equal(completedOps([0, 10, 20], 19), 2);
  assert.equal(completedOps([0, 10, 20], 99), 3);
});

console.log("— KMP next（生产实现） —");
check("buildNext 逻辑与教材一致", () => {
  // 王道定义：next[1]=0，next[j]=前 j-1 个字符的最长相等前后缀长度+1
  assert.deepEqual(buildNext("ABABC").slice(1), [0, 1, 1, 2, 3]);
  assert.deepEqual(buildNext("AAAAA").slice(1), [0, 1, 2, 3, 4]);
  assert.deepEqual(buildNext("ABABAC").slice(1), [0, 1, 1, 2, 3, 4]);
  assert.deepEqual(buildNext("A").slice(1), [0]);
});
check("KMP 匹配帧逐一映射到初始化/比较/移动/滑移/成功骨架", () => {
  const code = algorithmMap.get("kmp").code;
  const frames = buildKMPFrames();
  const line = (frame) => code[frame.code];
  assert.match(line(frames[0]), /int i = 1, j = 1;/);
  assert.equal(frames[0].i, 1);
  assert.equal(frames[0].j, 1);
  for (const frame of frames.filter((f) => f.match || f.mismatch)) {
    assert.match(line(frame), /if \(S\[i\] == T\[j\]\).*\+\+i; \+\+j;/);
    assert.equal(frame.code, 13);
  }
  const slide = frames.find((f) => /模式串右滑/.test(f.status));
  assert.ok(slide, "默认例题应产生 next 滑移帧");
  assert.match(line(slide), /else j = next\[j\];/);
  assert.equal(slide.i, frames[frames.indexOf(slide) - 1].i, "滑移时主串指针不能移动");
  assert.equal(slide.j, 3);
  const success = frames.find((f) => f.found);
  assert.match(line(success), /if \(j > T\[0\]\) return i - T\[0\];/);
  assert.equal(success.i - "ABABC".length, 3);
});
check("KMP 首字符失配移动主串、失败返回与 i 不回退", () => {
  const code = algorithmMap.get("kmp").code;
  const frames = buildKMPFrames("BA", "AB");
  const advance = frames.find((f) => /主串指针 i 右移/.test(f.status));
  assert.ok(advance, "应产生 j=1 时主串右移帧");
  assert.match(code[advance.code], /else if \(j == 1\) \+\+i;/);
  assert.equal(advance.i, 2);
  assert.match(code[frames.at(-1).code], /return -1;/);
  for (let i = 1; i < frames.length; i++) {
    assert.ok(frames[i].i >= frames[i - 1].i, `第 ${i} 帧主串指针回退`);
  }
  for (const frame of frames) assert.ok(frame.code >= 0 && frame.code < code.length);
});

console.log("— Dijkstra 完成状态 —");
check("Dijkstra 可达顶点保持原完成文案与最短距离", () => {
  const last = buildDijkstraFrames("A").at(-1);
  assert.equal(last.status, "Dijkstra 完成。源点 A 到各顶点的最短距离已全部确定。");
  assert.deepEqual(last.dist, { A: 0, B: 4, C: 2, D: 6, E: 5, F: 7 });
  assert.equal(last.used.length, 6);
  assert.equal(last.metrics[0].value, "6/6");
});
check("Dijkstra 不可达顶点明确区分已确定与 ∞", () => {
  const last = buildDijkstraFrames("F").at(-1);
  assert.match(last.status, /可达的 1 个顶点最短距离已确定/);
  assert.match(last.status, /5 个不可达顶点距离保持为 ∞/);
  assert.doesNotMatch(last.status, /各顶点的最短距离已全部确定/);
  assert.deepEqual(last.used, ["F"]);
  assert.deepEqual(last.dist, { A: Infinity, B: Infinity, C: Infinity, D: Infinity, E: Infinity, F: 0 });
  assert.equal(last.metrics[0].value, "1/6");
});

console.log("— B 树分裂规则 —");
check("偶数阶溢出骨架与动画均使用下中位数，分割边界为 mid + 1", () => {
  const skeleton = algorithmMap.get("b-tree").code.join("\n");
  const source = read("js", "algos", "b-tree.js");
  // 4 个关键字时应取 0-based 下标 1（关键字 20），不能使用 floor(4 / 2) 的下标 2（关键字 30）。
  assert.match(skeleton, /mid\s*=\s*ceil\(关键字数\s*\/\s*2\)\s*-\s*1/);
  assert.match(source, /const mid\s*=\s*Math\.ceil\(node\.keys\.length\s*\/\s*2\)\s*-\s*1/);
  assert.match(source, /node\.keys\.slice\(mid\s*\+\s*1\)/);
  assert.match(source, /node\.keys\.slice\(0,\s*mid\)/);
});

console.log("— 共享排序数据 —");
check("共享数据循环补足指定长度且始终不重复", () => {
  for (const size of [8, 12, 16, 20]) {
    for (let seed = 1; seed <= 40; seed++) {
      const random = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
      const values = fillUniqueValues([8, 9, 10, 11], size, random);
      assert.equal(values.length, size, `目标 ${size} 项时只补到 ${values.length} 项`);
      assert.equal(new Set(values).size, size);
      assert.deepEqual(values.slice(0, 4), [8, 9, 10, 11], "补足不能改变已有前缀");
      assert.ok(values.every((v) => Number.isInteger(v) && v >= 8 && v <= 99));
    }
  }
});
check("sessionStorage 恢复拒绝错误长度、重复与非法数值", () => {
  assert.equal(isValidSharedValues(Array.from({ length: 12 }, (_, i) => i + 8)), true);
  for (const values of [
    [8, 9, 10],
    Array.from({ length: 21 }, (_, i) => i + 8),
    [8, 9, 10, 8],
    [8, 9, 10, 11.5],
    [8, 9, 10, -1],
    [8, 9, 10, Infinity],
    "8,9,10,11",
  ]) assert.equal(isValidSharedValues(values), false, `非法数据被接受：${values}`);
  const src = read("js", "lib", "sortDataset.js");
  assert.match(src, /!isValidSharedValues\(parsed\.values\)/, "恢复前未校验完整数据集");
  assert.doesNotMatch(src, /parsed\.values\.filter/, "损坏的恢复数据仍被静默过滤");
});

console.log("— 严格批量整数输入 —");
check("排序/树输入拒绝任意非法 token，不再静默过滤", () => {
  for (const raw of ["5,abc,2,9,1,7", "1,2,3,x,4", "1,2,NaN,4", "1,2,Infinity,4", "1,2,1.5,4", ", ，"]) {
    const result = parseIntegerTokens(raw);
    assert.deepEqual(result.values, [], `${raw} 不应产生部分数据`);
    assert.ok(result.error, `${raw} 应给出明确错误`);
  }
  assert.deepEqual(parseIntegerTokens("5, 2,9,1,7,"), { values: [5, 2, 9, 1, 7], error: null });
  assert.deepEqual(parseIntegerTokens("-5,-2,0,7"), { values: [-5, -2, 0, 7], error: null });
});
check("radix 非负整数限制与树负数支持", () => {
  for (const raw of ["1,2,-3,4", "1,2,3.5,4", "1,2,1e309,4"]) {
    const result = parseIntegerTokens(raw, { nonNegative: true });
    assert.deepEqual(result.values, []);
    assert.ok(result.error);
  }
  assert.deepEqual(parseIntegerTokens("0,2,3,4,", { nonNegative: true }), { values: [0, 2, 3, 4], error: null });
  assert.deepEqual(parseIntegerTokens("-5,abc,7,9").values, [], "树输入遇到非法项必须整批拒绝");
});
check("散表单值插入/查找统一拒绝小数、非有限数与负数", () => {
  for (const raw of ["1.5", "-1", "Infinity", "-Infinity", "NaN", "1e309"]) {
    const parsed = parseHashKey(raw);
    assert.equal(parsed.key, null, `${raw} 不应生成关键字`);
    assert.ok(parsed.error, `${raw} 应给出错误提示`);
  }
  assert.deepEqual(parseHashKey(""), { key: null, error: "请输入一个数字" });
  assert.deepEqual(parseHashKey("   "), { key: null, error: "请输入一个数字" });
  assert.deepEqual(parseHashKey("0"), { key: 0, error: null });
  assert.deepEqual(parseHashKey("35"), { key: 35, error: null });
  assert.deepEqual(parseHashKey("1e2"), { key: 100, error: null });
  const src = read("js", "algos", "hash-table.js");
  assert.doesNotMatch(src, /Math\.trunc/, "散表输入不能再静默截断");
  assert.equal((src.match(/parseHashKey\(input\.value\)/g) || []).length, 2, "插入与查找必须共用单值校验");
});
check("B/B+ 树共用解析器，先校验再截取 20 个且不改树", () => {
  for (const file of ["b-tree.js", "b-plus-tree.js"]) {
    const src = read("js", "algos", file);
    assert.match(src, /parseIntegerTokens\(input\.value\)/, `${file} 未使用严格解析器`);
    assert.match(src, /const keys = parsed\.slice\(0, 20\)/, `${file} 未截取前 20 个`);
    const parseAt = src.indexOf("parseIntegerTokens(input.value)");
    const mutateAt = src.indexOf("ops = [...prefix, ...accepted]");
    assert.ok(parseAt >= 0 && parseAt < mutateAt, `${file} 校验必须发生在任何重建之前`);
    assert.doesNotMatch(src, /buildFrom\(prefix,\s*false\)/, `${file} 不应再为定位帧重复生成前缀`);
    assert.match(src, /opStarts\[prefix\.length\]/, `${file} 应直接使用新操作的首帧下标`);
    assert.doesNotMatch(src, /\.filter\(\(x\) => Number\.isFinite\(x\)\)/, `${file} 仍在过滤非法项`);
  }
});

console.log("— 全算法自定义示例 —");
check("30 个算法均提供示例替换与默认恢复入口", () => {
  for (const algo of algorithms) {
    const file = algo.id.endsWith("-sort")
      ? "lib/sorting.js"
      : ["graph-bfs", "graph-dfs"].includes(algo.id)
        ? "algos/graph-search.js"
        : `algos/${algo.id}.js`;
    const src = read("js", ...file.split("/"));
    assert.match(src, /createExampleControls\s*\(|customInput\.dataset\.exampleInput/, `${algo.id} 缺少自定义入口`);
    const helper = read("js", "lib", "exampleInput.js");
    assert.match(src + helper, /恢复示例/, `${algo.id} 缺少默认恢复入口`);
  }
  const app = read("js", "app.js");
  const registry = read("js", "registry.js");
  assert.doesNotMatch(app + registry, /FIXED_INPUT_NOTES|stage-fixed-note/, "仍保留固定示例提示");
});
check("共享排序数据跨页保持完整数组与精确长度", () => {
  const values = [42, 17, 8, 31, 5];
  assert.equal(setSharedValues(values), true);
  assert.deepEqual(sharedValues(12), values);
  assert.deepEqual(sharedValues(20), values);
  assert.deepEqual(sharedValues(8), values);
});
check("批量整数与插入序列拒绝不安全整数", () => {
  for (const raw of ["9007199254740992", "1,9007199254740993,2"]) {
    assert.ok(parseIntegerTokens(raw).error, `${raw} 不应通过`);
    assert.ok(parseIntegerSequence(raw, { unique: false }).error, `${raw} 不应通过`);
  }
  assert.deepEqual(parseIntegerSequence("-5,0,7", { unique: false }).value, [-5, 0, 7]);
});
check("批量整数输入在拆分前限制长度与 token 容量", () => {
  assert.ok(parseIntegerTokens("1 ".repeat(100000)).error);
  assert.ok(parseIntegerTokens("1,2,3", { maxTokens: 2 }).error);
  assert.deepEqual(parseIntegerTokens("1,2", { maxTokens: 2 }).values, [1, 2]);
});
check("操作序列支持无值操作并拒绝未知操作与多余冒号", () => {
  const allowed = { push: true, pop: false };
  assert.deepEqual(parseOperationSequence("push:12,pop,push:-3", allowed).value,
    [{ type: "push", value: 12 }, { type: "pop" }, { type: "push", value: -3 }]);
  for (const raw of ["pop:1", "push", "push:1.5", "clear", "push:1:2"]) {
    assert.ok(parseOperationSequence(raw, allowed).error, `${raw} 不应通过`);
  }
});
check("图输入校验方向、权值、重复边与连通性", () => {
  const directed = parseGraphSpec("A,B,C|A>B:4,B>C:2", { directed: true, weighted: true });
  assert.equal(directed.error, null);
  assert.deepEqual(directed.value.edges.map((e) => e.w), [4, 2]);
  for (const [raw, options] of [
    ["A,B|A>B", { directed: true, weighted: true }],
    ["A,B|A-B:0", { weighted: true }],
    ["A,B|A-B,B-A", {}],
    ["A,B,C|A-B", { connected: true }],
    ["S,A,B,T|S>A:2,S>B:3,A>T:9007199254740991,B>T:9007199254740989", { directed: true, weighted: true }],
  ]) assert.ok(parseGraphSpec(raw, options).error, `${raw} 不应通过`);
});
check("Floyd 矩阵解析接受 ∞ 并拒绝非方阵、负值与错误对角线", () => {
  const valid = parseMatrixSpec("0,3,∞;2,0,4;∞,5,0");
  assert.equal(valid.error, null);
  assert.equal(valid.value.matrix[0][2], Infinity);
  assert.equal(valid.value.graph.edges.length, 4);
  for (const raw of ["0,1;2,0,3", "0,-1;2,0", "1,0;2,0", "0,x;2,0", "0,9007199254740991;1,0"]) {
    assert.ok(parseMatrixSpec(raw).error, `${raw} 不应通过`);
  }
});
check("Floyd 默认矩阵与默认图方向、权值一致", () => {
  const parsed = parseMatrixSpec(DEFAULT_MATRIX);
  assert.equal(parsed.error, null);
  assert.equal(parsed.value.matrix[0][2], 8, "默认矩阵应为 A→C=8");
  assert.equal(parsed.value.matrix[2][0], Infinity, "默认矩阵不应包含 C→A 边");
  const edge = graphs.floyd.edges.find((e) => e.u === "A" && e.v === "C");
  assert.ok(edge, "默认图缺少 A→C 边");
  assert.equal(edge.w, 8);
  assert.ok(!graphs.floyd.edges.some((e) => e.u === "C" && e.v === "A"));
});
check("层序树、查找、分块与 KMP 输入按算法语义校验", () => {
  assert.equal(parseLevelTree("1,2,3,#,4").error, null);
  assert.ok(parseLevelTree("1,#,#,2").error);
  assert.ok(parseLevelTree("1,1").error);
  assert.equal(parseSearchInput("3,1,3|3").error, null);
  assert.ok(parseSearchInput("3,1,3|3", { ordered: true }).error);
  assert.ok(parseSearchInput("3,1,2|2", { ordered: true }).error);
  assert.equal(parseBlockInput("9,1;20,12|12").error, null);
  assert.ok(parseBlockInput("1,9;8,20|12").error);
  assert.ok(parseBlockInput("1,2;2,3|2").error);
  assert.equal(parseKMPInput("ABAB|AB").error, null);
  assert.ok(parseKMPInput("ABAB|A_B").error);
  assert.ok(parseKMPInput("ABAB|ABC").error === null);
  assert.ok(parseKMPInput("ABAB|ABCDEFGHI").error);
  assert.ok(parseGraphSpec(`A,B|${"A-B,".repeat(250000)}`).error);
  assert.ok(parseLevelTree(`${"1,".repeat(3000)}`).error);
});
check("哈夫曼符号唯一且权值为正整数", () => {
  assert.deepEqual(parseWeightedSymbols("A:5,b:7").value, [["A", 5], ["b", 7]]);
  for (const raw of ["A:5,A:7", "A:0", "A:-1", "AB:5", "A:1.5"]) {
    assert.ok(parseWeightedSymbols(raw).error, `${raw} 不应通过`);
  }
});
check("关键路径输入拒绝环、多源多汇与不可达顶点", () => {
  const prepare = (spec) => prepareCriticalGraph(parseGraphSpec(spec, { directed: true, weighted: true }).value);
  assert.equal(prepare("A,B,C|A>B:2,B>C:3").error, null);
  assert.ok(prepare("A,B,C|A>B:2,B>A:3,C>B:1").error);
  assert.ok(prepare("A,B,C,D|A>B:2,C>D:3").error);
  assert.ok(prepare("A,B,C|A>B:2,A>C:3").error);
  assert.ok(prepare("A,B,C|A>B:2").error);
});
check("KMP 自定义主串与模式串可命中也可失败", () => {
  assert.ok(buildKMPFrames("XYZABC", "ABC").at(-1).found);
  assert.equal(buildKMPFrames("AAAA", "AB").at(-1).found, false);
});
check("教学结果、链表骨架与 B+ 树阶数语义一致", () => {
  const kmp = read("js", "algos", "kmp.js");
  assert.match(kmp, /\b(?:frame\.)?i - pattern\.length\}（从 1 开始计数）/);
  const linkedCode = algorithmMap.get("linked-list").code.join("\n");
  assert.match(linkedCode, /删首元时 p = L/);
  assert.match(linkedCode, /p->next = q->next/);
  assert.match(linkedCode, /while \(p && p->data != key\)/);
  const linked = read("js", "algos", "linked-list.js");
  assert.match(linked, /头指针 L 指向头结点/);
  assert.match(linked, /L → \[头结点\] → NULL/);
  assert.match(linked, /ll-node ll-head-node/);
  assert.match(linked, /删除首元 \$\{op\.value\}：让头结点 L 的 next 越过它/);
  assert.doesNotMatch(algorithmMap.get("b-plus-tree").code.join("\n"), /<= 3/);
  assert.match(algorithmMap.get("b-plus-tree").code.join("\n"), /叶子关键字数 > m/);
  assert.doesNotMatch(algorithmMap.get("b-plus-tree").code.join("\n"), /> m - 1/);
  const bplus = read("js", "algos", "b-plus-tree.js");
  assert.match(bplus, /let maxKeys = order;/);
  assert.doesNotMatch(bplus, /maxKeys = order - 1/);
  assert.match(bplus, /const leftCount = Math\.ceil\(total \/ 2\)/);
  assert.match(bplus, /parent\.keys\[idx\] = leftMax/);
});
check("本轮教学边界、模式骨架与别名语义一致", () => {
  assert.match(algorithmMap.get("shell-sort").complexity, /折半增量最坏 O\(n²\)/);
  assert.match(algorithmMap.get("tree-traversal").space, /DFS O\(h\).*层序 O\(w\)/);
  assert.match(algorithmMap.get("floyd").summary, /非负权边/);
  assert.doesNotMatch(algorithmMap.get("floyd").summary, /可以处理负权边/);
  assert.match(algorithmMap.get("block-search").code[3], /i == blockCount/);
  const hash = algorithmMap.get("hash-table");
  assert.match(hash.code[6], /H\.count == M/);
  assert.match(hash.code[8], /probes < M/);
  assert.match(hash.code[9], /H\.table\[p\] == key/);
  assert.match(hash.code[13], /H\.table\[p\] = key/);
  assert.match(hash.code[21], /H\.table\[p\] == key/);
  assert.match(hash.code[24], /return -1/);
  assert.match(hash.codeVariants.chain[7], /Find\(/);
  assert.match(hash.codeVariants.chain[8], /PushBack\(/);
  assert.match(hash.codeVariants.chain[20], /return NULL/);
  const graph = algorithmMap.get("graph-bfs");
  assert.equal(graph.codeVariants.bfs, graph.code);
  assert.match(graph.codeVariants.dfs.join("\n"), /void DFS\(/);
  assert.match(read("js", "algos", "graph-search.js"), /ctx\.setCodeLines\(ctx\.algo\.codeVariants\[key\]\)/);
  assert.match(read("js", "algos", "hash-table.js"), /ctx\.setCodeLines\(ctx\.algo\.codeVariants\[key\]\)/);
  assert.match(read("js", "algos", "hash-table.js"), /链表末尾。`, 8, idx\)/);
  const traversal = read("js", "algos", "tree-traversal.js");
  assert.match(traversal, /active && mode !== "level" \? pathTo\(active\) : \[\]/);
  assert.match(traversal, /active && mode !== "level"[^\n]*pathTo\(active\)/);
  const queue = read("js", "algos", "circular-queue.js");
  assert.match(queue, /enqueue:15,enqueue:26,enqueue:37,enqueue:48,enqueue:59,enqueue:71,enqueue:82,enqueue:93,dequeue,enqueue:93,enqueue:105/);
  assert.ok(!ALIASES["insertion-sort"].includes("折半插入排序"));
  assert.ok(!ALIASES["selection-sort"].includes("堆式选择"));
  assert.ok(!ALIASES.kmp.includes("朴素匹配"));
});

check("关键教学帧的行号、哨兵与状态同步", () => {
  assert.match(read("js", "algos", "array-stack.js"), /栈空（top = -1）[\s\S]*?code: 12/);
  assert.match(read("js", "algos", "array-stack.js"), /出栈：先取出栈顶[\s\S]*?code: 13/);
  assert.match(read("js", "algos", "circular-queue.js"), /DeQueue 失败。", 14\)/);
  assert.match(read("js", "algos", "circular-queue.js"), /\$\{front\}。`, 15, \{ active: oldFront \}\)/);
  const seq = read("js", "algos", "sequential-search.js");
  assert.match(seq, /比较 0 号哨兵 A\[0\]/);
  assert.match(seq, /返回位置 \$\{pos\}。`, 5/);
  assert.match(seq, /comparisons\+\+;\n\s*push\(\n\s*null, false,/);
  const traversal = read("js", "algos", "tree-traversal.js");
  assert.match(traversal, /code: 26/);
  assert.match(traversal, /code: 28/);
  assert.match(traversal, /code: 29/);
  assert.match(traversal, /code: 30/);
  assert.match(read("js", "algos", "kmp.js"), /if \(timeline\.frame\) render\(timeline\.frame\)/);
  assert.doesNotMatch(read("js", "algos", "kmp.js"), /frames\[timeline\.index\]/);
  assert.match(read("js", "lib", "sorting.js"), /setSizeSelection\(\)/);
  assert.match(read("js", "lib", "sorting.js"), /syncCustomInput\(\)/);
});

console.log("— 排序生成帧不变量 —");
const sortKindToId = {
  insertion: "insertion-sort", shell: "shell-sort", bubble: "bubble-sort", quick: "quick-sort",
  selection: "selection-sort", heap: "heap-sort", merge: "merge-sort", radix: "radix-sort",
};
check("8 种排序帧的高亮行号落在 C 骨架内", () => {
  for (const [kind, id] of Object.entries(sortKindToId)) {
    const meta = algorithmMap.get(id);
    assert.ok(meta, `缺少 ${id}`);
    const frames = framesOf(kind, [42, 17, 8, 31, 5, 23, 61, 12, 39]);
    assert.ok(frames.length > 0, `${kind} 未生成任何帧`);
    for (const f of frames) {
      if (typeof f.code !== "number") continue;
      assert.ok(f.code >= 0 && f.code < meta.code.length,
        `${kind} 的 code=${f.code} 超出骨架 ${meta.code.length} 行`);
    }
  }
});
check("堆排序生成帧最终序列升序（含随机用例）", () => {
  const cases = [[1, 2, 3, 4, 5, 6, 7], [9, 3, 7, 1, 5], [5, -3, 8, -10, 0, 2, 7], [7, 6, 5, 4, 3, 2, 1]];
  let seed = 20261126;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
  for (let t = 0; t < 200; t++) {
    const n = 1 + Math.floor(rnd() * 30);
    cases.push(Array.from({ length: n }, () => Math.floor(rnd() * 201) - 100));
  }
  for (const input of cases) {
    const out = framesOf("heap", input).at(-1).arr;
    assert.deepEqual(out, [...input].sort((a, b) => a - b), `堆排序未得到升序：${input}`);
  }
});
check("直接插入排序最好情况不产生无效移动计数", () => {
  const ordered = framesOf("insertion", [1, 2, 3, 4]).at(-1);
  const moves = ordered.metrics.find((m) => m.label === "MOVES").value;
  assert.equal(moves, 0);
});
check("希尔排序各组已序时不产生无效移动计数", () => {
  const frames = framesOf("shell", [1, 2, 3, 4, 5, 6, 7, 8]);
  const ordered = frames.at(-1);
  const moves = ordered.metrics.find((m) => m.label === "MOVES").value;
  assert.equal(moves, 0);
  const noMoveFrames = frames.filter((frame) => frame.status.includes("无需移动"));
  assert.ok(noMoveFrames.length > 0);
  assert.ok(noMoveFrames.every((frame) => frame.code === 3), "无需移动时应高亮条件判断，而非未执行的暂存语句");
});
check("各算法模块的高亮行号不越界（code < 骨架行数）", () => {
  // 静态校验：扫每个 algo 文件里的 code: N 字面量，确保 N 落在 registry 的 code 骨架内。
  // 覆盖历轮发现的高亮落空行 / 越界类 bug（tree-traversal 后序层序、critical-path ve/vl、huffman、DFS、hash 查找等）。
  for (const a of algorithms) {
    const f = path.join(root, "js", "algos", `${a.id}.js`);
    if (!fs.existsSync(f)) continue;
    const src = fs.readFileSync(f, "utf8");
    const nums = [...src.matchAll(/\bcode\s*:\s*(\d+)/g)].map((m) => Number(m[1]));
    for (const n of nums) {
      assert.ok(n >= 0 && n < a.code.length, `${a.id} 的 code=${n} 越界（骨架 ${a.code.length} 行）`);
    }
  }
});

console.log("— 关键交互守卫 —");
check("typing 判定不屏蔽按钮/链接，Space 保留原生激活", () => {
  const src = read("js", "app.js");
  const m = src.match(/const typing\s*=\s*!!active\s*&&\s*\(([\s\S]*?)\);/);
  assert.ok(m, "未找到 typing 判定");
  assert.ok(!/BUTTON|\bA\b|closest/.test(m[1]), `typing 判定不应包含按钮/链接：${m[1]}`);
  const lines = src.split("\n");
  const at = lines.findIndex((l) => /e\.key === " " \|\| e\.code === "Space"/.test(l));
  assert.ok(at >= 0, "未找到 Space 全局快捷键分支");
  const branch = lines.slice(at, at + 8).join("\n");
  assert.ok(branch.includes('button, a, summary, [role="button"]'), 'Space 分支应守卫原生按钮、链接、摘要与 ARIA 按钮');
});
check("静态图节点无按钮语义，回调存在时才启用交互", () => {
  const src = read("js", "lib", "graphView.js");
  assert.match(src, /const interactive = typeof this\._onNodeClick === "function"/);
  assert.match(src, /if \(interactive\) \{[\s\S]*?setAttribute\("role", "button"\)/);
  assert.match(src, /else \{[\s\S]*?removeAttribute\("role"\)[\s\S]*?removeAttribute\("tabindex"\)[\s\S]*?removeAttribute\("aria-label"\)/);
  assert.match(src, /typeof this\.onNodeClick !== "function"\) return/, "无回调时键盘监听必须早退");
  assert.match(src, /this\._onNodeClick \? "is-interactive" : ""/, "帧更新不能丢掉交互类");
  const creation = src.slice(src.indexOf("graph.nodes.forEach"), src.indexOf('g.addEventListener("click"'));
  assert.doesNotMatch(creation, /setAttribute\("role", "button"\)/, "不能在节点创建时无条件暴露按钮角色");
});
check("窄屏哈夫曼可左起横滚，长状态完整换行", () => {
  const css = read("css", "main.css");
  const mobile = [...css.matchAll(/@media \(max-width: 620px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
  assert.match(mobile, /\.status-text\s*\{[^}]*white-space:\s*normal[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(mobile, /\.huffman-forest\s*\{[^}]*justify-content:\s*flex-start[^}]*flex-wrap:\s*nowrap[^}]*overflow-x:\s*auto/s);
  assert.match(css, /\.huffman-forest \{[^}]*justify-content:\s*center[^}]*flex-wrap:\s*wrap/s, "桌面居中换行布局应保留");
  assert.match(css, /\.graph-node\.is-interactive[^}]*cursor:\s*pointer/);
  assert.match(css, /\.graph-node:not\(\.is-interactive\)[^}]*cursor:\s*default/);
});
check("hash 线性探测有满表上界 probed < M", () => {
  const src = read("js", "algos", "hash-table.js");
  assert.ok(/while\s*\([^)]*\bprobed\s*<\s*M(?=\s*[)&])/.test(src), "探测循环缺少 probed < M 上界");
  assert.ok(/\bprobed\s*>=\s*M/.test(src), "缺少满表失败分支 probed >= M");
});
check("散表满表判断读取当前帧，而非最终缓存", () => {
  const src = read("js", "algos", "hash-table.js");
  assert.match(src, /canInsertHashKey\(timeline\.frame, key\)/, "插入按钮未传当前帧");
  assert.doesNotMatch(src, /\btableCount\b|\btableKeys\b/, "仍存在完整操作序列的最终状态缓存");
  assert.match(src, /ops\.slice\(0, completedOps\(opStarts, timeline\.index\)\)/, "追加操作应保留截断未来语义");
  const empty = { mode: "linear", count: 0, table: Array(11).fill(null) };
  const full = { mode: "linear", count: 11, table: [99, 100, 1, 2, 3, 4, 5, 6, 7, 8, 9] };
  assert.equal(canInsertHashKey(empty, 101), true, "回退空帧后必须允许插入");
  assert.equal(canInsertHashKey(full, 101), false, "可见满表必须拒绝新关键字");
  assert.equal(canInsertHashKey(full, 99), true, "可见满表仍允许重复关键字提示");
  assert.equal(canInsertHashKey({ ...full, mode: "chain" }, 101), true, "拉链法无槽位容量上限");
});
check("排序自定义输入共用严格解析且拒绝重复/越界", () => {
  const src = read("js", "lib", "sorting.js");
  assert.ok(/allowNegative\s*=\s*this\.kind\s*!==\s*"radix"/.test(src), "未区分 radix 的输入限制");
  assert.match(src, /parseIntegerTokens\(customInput\.value, \{ nonNegative: !allowNegative \}\)/);
  assert.doesNotMatch(src, /\.map\(\(x\) => Number\(x\)\)/, "排序仍可能把非法 token 转成 NaN 后过滤");
  assert.match(src, /unique\.length < 4 \|\| unique\.length > 20 \|\| unique\.length !== vals\.length/);
  assert.deepEqual(parseIntegerTokens("5,abc,2,9,1,7").values, []);
});
check("自定义大矩阵、深树与长查找数组具有动态布局", () => {
  const css = read("css", "main.css");
  assert.match(css, /\.matrix-grid\s*\{[^}]*repeat\(var\(--matrix-size/s);
  assert.match(read("js", "algos", "floyd.js"), /setProperty\("--matrix-size", String\(ids\.length\)\)/);
  assert.match(read("js", "lib", "treeView.js"), /setAttribute\("viewBox", `0 0 \$\{Math\.max\(VIEW_W, contentW\)\}/);
  assert.match(css, /\.search-array\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(css, /\.search-cell-wrap\s*\{[^}]*min-width:\s*34px/s);
  assert.match(css, /\.tree-stage\s*\{[^}]*max-height:\s*470px[^}]*overflow:\s*hidden/s);
  assert.match(css, /\.tree-stage\.tree-scroll\s*\{[^}]*overflow:\s*auto/s);
});
check("完成帧清空代码高亮，折半查找边界先更新后入帧", () => {
  assert.match(read("js", "lib", "timeline.js"), /frame\.code === null \|\| typeof frame\.code === "number"/);
  const binary = read("js", "algos", "binary-search.js");
  assert.ok(binary.indexOf("high = mid - 1;") < binary.indexOf('push(mid, false, `A[${mid}]'));
  assert.ok(binary.indexOf("low = mid + 1;") < binary.lastIndexOf('push(mid, false, `A[${mid}]'));
});
check("CSS 对比度与 color-mix 纯色回退", () => {
  const css = read("css", "main.css");
  assert.ok(/--ink-faint:\s*#5d6b7f\b/.test(css), "--ink-faint 对比度色值被改动");
  const lines = css.split("\n");
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
  const solid = (s) => !s.includes("color-mix(") &&
    /(var\(--[a-z0-9-]+\)|#[0-9a-fA-F]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\))/.test(s);
  let count = 0;
  lines.forEach((l, i) => {
    if (!l.includes("color-mix(")) return;
    count++;
    const head = strip(l.slice(0, l.indexOf("color-mix(")));
    const prev = strip(lines[i - 1] || "");
    assert.ok(solid(head) || solid(prev), `第 ${i + 1} 行 color-mix 前缺少纯色回退`);
  });
  assert.ok(count > 0, "未扫描到 color-mix，断言已失效");
});

console.log("— 本轮性能与交互优化 —");
check("代码高亮与指标节点复用且隐藏代码面板不触发布局", () => {
  const src = read("js", "app.js");
  assert.match(src, /const codeLines = new Map/);
  assert.match(src, /if \(target === activeCodeLine\) return/);
  assert.match(src, /panel\?\.classList\.contains\("active"\)/);
  assert.match(src, /const metricNodes = new Map/);
  assert.doesNotMatch(src, /void els\.(?:status|metrics)\.offsetWidth/);
  assert.match(src, /entry\.value\.animate\(/);
});
check("后台标签页自动暂停且销毁时移除监听", () => {
  const src = read("js", "lib", "timeline.js");
  assert.match(src, /document\.addEventListener\("visibilitychange", this\._onVisibilityChange\)/);
  assert.match(src, /document\.removeEventListener\("visibilitychange", this\._onVisibilityChange\)/);
  assert.match(src, /if \(document\.hidden\) this\.pause\(\)/);
});
check("自定义输入支持 Enter、持久错误与无障碍关联", () => {
  const shared = read("js", "lib", "exampleInput.js");
  assert.match(shared, /aria-describedby/);
  assert.match(shared, /errorEl\.role = "alert"/);
  assert.match(shared, /event\.key !== "Enter"/);
  const sorting = read("js", "lib", "sorting.js");
  assert.match(sorting, /aria-describedby/);
  assert.match(sorting, /event\.key !== "Enter"/);
});
check("移动端解除控件裁剪并满足 44px 触控目标", () => {
  const css = read("css", "main.css");
  assert.match(css, /\.lab-main \.stage-panel \{ overflow: visible; \}/);
  assert.match(css, /\.stage-controls \{ order: -1; position: static;/);
  assert.match(css, /\.btn-ctrl \{ height: 44px; min-width: 44px; \}/);
  assert.match(css, /\.dock-tab, \.seg button \{ min-height: 44px; \}/);
});
check("操作型算法只生成一次全量帧并限制历史长度", () => {
  const files = ["array-stack", "avl", "b-plus-tree", "b-tree", "bst", "circular-queue", "hash-table", "linked-list"];
  files.forEach((id) => {
    const src = read("js", "algos", `${id}.js`);
    assert.match(src, /opStarts\[prefix\.length\]/, `${id} 未复用新操作首帧下标`);
    assert.match(src, /prefix\.length >= (?:20|30)|room <= 0/, `${id} 缺少历史上限`);
    assert.doesNotMatch(src, /const start = frames\.length;/, `${id} 仍在重复生成前缀定位帧`);
  });
});
check("减少动态效果偏好可在页面运行中切换", () => {
  for (const file of ["app.js", "lib/sorting.js", "lib/treeView.js", "lib/boxTreeView.js"]) {
    const src = read("js", ...file.split("/"));
    assert.match(src, /const motionQuery = window\.matchMedia/, `${file} 未使用动态偏好查询`);
    assert.doesNotMatch(src, /const reduceMotion =/, `${file} 仍缓存静态偏好`);
  }
});
check("KMP 与哈夫曼逐帧复用字符单元和树节点", () => {
  const kmp = read("js", "algos", "kmp.js");
  assert.match(kmp, /function rebuildCells\(/);
  assert.match(kmp, /patternCells\.forEach/);
  assert.match(kmp, /window\.removeEventListener\("resize", onResize\)/);
  const renderSource = kmp.slice(kmp.indexOf("const render ="), kmp.indexOf("const timeline ="));
  assert.doesNotMatch(renderSource, /innerHTML/);
  const huffman = read("js", "algos", "huffman.js");
  assert.match(huffman, /const treeItems = new Map/);
  assert.match(huffman, /const orderChanged = nextSignature !== forestSignature/);
  assert.doesNotMatch(huffman, /forestHost\.innerHTML = frame\.forest/);
});
check("移动抽屉约束焦点并同步状态语义", () => {
  const src = read("js", "app.js");
  assert.match(src, /mainCanvas\.inert = mobileOpen/);
  assert.match(src, /menuToggle\.setAttribute\("aria-label", "关闭算法目录"\)/);
  assert.match(src, /e\.key === "Tab"/);
  assert.match(src, /\(e\.shiftKey \? last : first\)\.focus\(\)/);
});
check("算法模块具有加载态与失败重试入口", () => {
  const src = read("js", "app.js");
  assert.match(src, /正在准备可视化/);
  assert.match(src, /可视化模块加载失败/);
  assert.match(src, /重新加载/);
  assert.match(src, /els\.stage\.querySelector\("button"\)\.addEventListener\("click"/);
});
check("查找页指针动画不再强制同步布局", () => {
  for (const id of ["binary-search", "sequential-search"]) {
    const src = read("js", "algos", `${id}.js`);
    assert.match(src, /entry\.animation = tag\.animate\(/);
    assert.doesNotMatch(src, /void tag\.offsetWidth/);
  }
});
check("状态色与小号信息标签满足可读性约束", () => {
  const css = read("css", "main.css");
  assert.match(css, /--green: #047857/);
  assert.match(css, /\.search-cell\.mid \{[^}]*color: var\(--ink\)/);
  assert.match(css, /\.metric \.m-label \{[^}]*font-size: 9px/);
  assert.match(css, /\.speed-control label \{[^}]*font-size: 9px/);
});
check("搜索具有可访问名称、稳定目录顺序和前置空态", () => {
  assert.match(read("index.html"), /id="algo-search"[^>]*aria-label="搜索算法或知识点"/);
  assert.match(read("index.html"), /id="toast-stack"[^>]*role="status"[^>]*aria-live="polite"/);
  const app = read("js", "app.js");
  assert.match(app, /const originalNavOrder = new Map/);
  assert.match(app, /originalNavOrder\.set\(group, \[\.\.\.group\.querySelectorAll\("\.algo-link"\)\]\)/);
  assert.match(app, /empty\.setAttribute\("role", "status"\)/);
  assert.match(app, /indexNav\.prepend\(empty\)/);
  assert.match(app, /group\.style\.display = q && !matched\.length \? "none" : ""/);
});
check("移动端折叠数据选项并扩大目录与滑杆触控区", () => {
  const timeline = read("js", "lib", "timeline.js");
  assert.match(timeline, /dataOptions\.open = !window\.matchMedia\("\(max-width: 620px\)"\)\.matches/);
  assert.match(timeline, /host\.appendChild\(dataOptions\)/);
  const css = read("css", "main.css");
  const mobile = [...css.matchAll(/@media \(max-width: 620px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
  assert.match(css, /\.data-options > summary \{[^}]*min-height: 44px/s);
  assert.match(css, /\.algo-link \{ min-height: 44px; \}/);
  assert.match(css, /\.speed-control input \{ height: 44px; \}/);
  assert.doesNotMatch(mobile, /\.status-text\s*\{[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/s);
  assert.match(css, /\.chapter-algo \{ min-height: 44px; \}/);
  assert.match(css, /\.meta-cell \.label \{ font-size: 10px;/);
});
check("折半查找单值错误持久关联并保留输入焦点", () => {
  const src = read("js", "algos", "binary-search.js");
  assert.match(src, /aria-describedby", "bin-target-error"/);
  assert.match(src, /errorEl\.role = "alert"/);
  assert.match(src, /input\.setAttribute\("aria-invalid", "true"\)/);
  assert.match(src, /input\.focus\(\{ preventScroll: true \}\)/);
  assert.doesNotMatch(src, /ctx\.toast\("请输入一个数字"\)/);
});
check("深度算法修复保持精确权值、地址与命中态", () => {
  const huffman = read("js", "algos", "huffman.js");
  assert.match(huffman, /key: BigInt\(weight\)/);
  assert.match(huffman, /return 0n/);
  assert.match(huffman, /n\.key \* BigInt\(depth\)/);
  assert.doesNotMatch(huffman, /\.sort\(\(a, b\) => a\.key - b\.key\)/);
  assert.match(read("js", "algos", "hash-table.js"), /h = \$\{\(\(v % M\) \+ M\) % M\}/);
  assert.match(read("js", "algos", "binary-search.js"), /frame\.found && i === frame\.mid/);
  assert.ok(parseOperationSequence(",".repeat(100000), { insert: true }).error);
});
check("键盘方向滚动与原生摘要激活优先于时间线", () => {
  const app = read("js", "app.js");
  assert.match(app, /e\.target\.closest\('button, a, summary, \[role="button"\]'\)/);
  assert.match(app, /scroller\.scrollWidth > scroller\.clientWidth/);
  assert.match(app, /scroller\.scrollBy\(\{ left: direction/);
  assert.match(app, /setAttribute\("aria-current", "page"\)/);
  assert.match(app, /setRailCollapsed\(false\);\s*requestAnimationFrame\(\(\) => searchInput\.focus\(\)\)/s);
});
check("长状态、焦点与弱信息满足可读性约束", () => {
  const css = read("css", "main.css");
  assert.match(css, /\.status-text \{[^}]*white-space:\s*normal[^}]*overflow-wrap:\s*anywhere/s);
  assert.doesNotMatch(css, /\.search-box input:focus-visible,\s*\.main-canvas:focus-visible,\s*\.key-input:focus-visible \{ outline: none; \}/s);
  assert.match(css, /\.code-line \.ln \{[^}]*color: rgba\(219,229,241,\.6\)/s);
  assert.match(css, /\.algo-link\.active \.algo-no \{ color: #1d4ed8; \}/);
});

console.log("— Timeline 状态机 —");
check("0 帧时 play 早退，空帧列表清空状态与指标", () => {
  globalThis.window ||= { setTimeout, clearTimeout };
  const statuses = [], metrics = [], rendered = [];
  const t = new Timeline({
    frames: [],
    onFrame: (f) => rendered.push(f),
    onStatus: (s) => statuses.push(s),
    onMetrics: (m) => metrics.push(m),
  });
  assert.equal(t.total, 0);
  t.play();
  assert.equal(t.playing, false, "0 帧时 play 应直接返回，不进入播放态");
  t.setFrames([]);
  assert.equal(statuses.at(-1), "", "空帧应回调 onStatus('')");
  assert.deepEqual(metrics.at(-1), [], "空帧应回调 onMetrics([])");
  assert.equal(rendered.length, 0, "空帧不应触发 onFrame");
});

console.log(`\n通过 ${passed} 项校验${process.exitCode ? "（存在失败）" : ""}`);
