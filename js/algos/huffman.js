import { Timeline } from "../lib/timeline.js";
import { createExampleControls, parseWeightedSymbols } from "../lib/exampleInput.js";
import { treeSVG } from "../lib/tree.js";
import { animateBoxes } from "../lib/motion.js";

let seq = 0;
function hnode(weight, char = null, left = null, right = null) {
  return { id: `h${++seq}`, key: BigInt(weight), char, left, right };
}
function clone(n) {
  if (!n) return null;
  return { ...n, left: clone(n.left), right: clone(n.right) };
}
function countLeaves(n) {
  if (!n) return 0;
  if (!n.left && !n.right) return 1;
  return countLeaves(n.left) + countLeaves(n.right);
}
function collectCodes(n, prefix = "", map = {}) {
  if (!n) return map;
  if (n.char) map[n.char] = prefix;
  collectCodes(n.left, prefix + "0", map);
  collectCodes(n.right, prefix + "1", map);
  return map;
}
function wpl(n, depth = 0) {
  if (!n) return 0n;
  if (n.char) return n.key * BigInt(depth);
  return wpl(n.left, depth + 1) + wpl(n.right, depth + 1);
}

export default function createHuffman(ctx) {
  ctx.stage.innerHTML = `
    <div class="huffman-stage">
      <div class="huffman-forest" id="huffman-forest"></div>
      <div class="huffman-codes" id="huffman-codes"></div>
    </div>
  `;
  const forestHost = ctx.stage.querySelector("#huffman-forest");
  const codesHost = ctx.stage.querySelector("#huffman-codes");

  let base = [
    ["A", 5], ["B", 7], ["C", 8], ["D", 15], ["E", 25], ["F", 30],
  ].map(([char, w]) => hnode(w, char));

  let frames = [];
  let merges = 0;

  function build() {
    frames = [];
    merges = 0;
    let forest = base.map(clone).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const snap = (status, extra = {}) => {
      frames.push({
        forest: forest.map(clone),
        status,
        code: 3,
        metrics: [
          { label: "TREES", value: forest.length },
          { label: "MERGES", value: merges },
          { label: "WPL", value: forest.length === 1 ? wpl(forest[0]) : "—" },
        ],
        ...extra,
      });
    };
    snap(`初始森林：${base.length} 个叶子结点，按权值从小到大排列。`, { stage: "初始", code: 0 });
    while (forest.length > 1) {
      const a = forest[0];
      const b = forest[1];
      snap(`选出权值最小的两棵树：${a.key} 与 ${b.key}，准备合并。`, {
        selected: [a.id, b.id],
        stage: "选择",
        code: 2,
      });
      const parent = hnode(a.key + b.key, null, a, b);
      forest = forest.slice(2);
      forest.push(parent);
      forest.sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
      merges++;
      snap(`合并成新结点 ${parent.key} = ${a.key} + ${b.key}，并放回森林重新排序。`, {
        selected: [parent.id],
        stage: "合并",
        code: 4,
      });
    }
    const codes = collectCodes(forest[0]);
    snap(`构造完成。WPL = ${wpl(forest[0])}，每个字符的哈夫曼编码如右下方所示。`, {
      stage: "完成",
      codes,
      code: 8,
    });
  }
  build();

  let lastItemPositions = new Map();
  const treeItems = new Map();
  let codesSignature = "";
  let forestSignature = "";

  function orderedNodes(root) {
    const nodes = [];
    const visit = (n) => {
      if (!n) return;
      visit(n.left);
      nodes.push(n);
      visit(n.right);
    };
    visit(root);
    return nodes;
  }

  function createTreeItem(root, width) {
    const el = document.createElement("div");
    el.className = "huffman-tree-item";
    el.dataset.key = root.id;
    el.style.width = `${width}px`;
    el.innerHTML = treeSVG(root, {
      labelOf: (n) => (n.char ? n.char : ""),
      edgeLabelOf: (from, to, dir) => (dir === "L" ? "0" : "1"),
      radius: 16,
    });
    const nodes = orderedNodes(root);
    const nodeEls = [...el.querySelectorAll(".tree-node")];
    return { el, nodes: nodes.map((n, i) => ({ id: n.id, el: nodeEls[i] })) };
  }

  function render(frame) {
    const roots = new Set(frame.forest.map((root) => root.id));
    treeItems.forEach((item, id) => {
      if (roots.has(id)) return;
      item.el.remove();
      treeItems.delete(id);
    });
    const selected = new Set(frame.selected || []);
    const nextSignature = frame.forest.map((root) => root.id).join(",");
    const orderChanged = nextSignature !== forestSignature;
    frame.forest.forEach((root) => {
      const leaves = countLeaves(root);
      const width = Math.max(112, leaves * 56 + 20);
      let item = treeItems.get(root.id);
      if (!item) {
        item = createTreeItem(root, width);
        treeItems.set(root.id, item);
      }
      item.el.classList.toggle("selected", selected.has(root.id));
      item.el.classList.toggle("show-codes", frame.stage === "完成");
      item.nodes.forEach(({ id, el }) => el.classList.toggle("candidate", selected.has(id)));
      if (orderChanged) forestHost.appendChild(item.el);
    });
    if (orderChanged) {
      forestSignature = nextSignature;
      lastItemPositions = animateBoxes(forestHost, ".huffman-tree-item", lastItemPositions);
    }
    if (frame.codes) {
      const order = base.map((n) => n.char);
      const signature = `${order.join("")}:${order.map((c) => frame.codes[c]).join("")}`;
      if (signature !== codesSignature) {
        codesSignature = signature;
        codesHost.innerHTML = `<div class="huffman-codes-title">HUFFMAN CODE · 前缀编码</div><div class="huffman-code-list">${order
          .map((c) => `<span class="hcode"><b>${c}</b><em>${frame.codes[c]}</em></span>`)
          .join("")}</div>`;
      }
    } else if (codesSignature) {
      codesSignature = "";
      codesHost.innerHTML = "";
    }
  }

  const timeline = new Timeline({
    frames,
    onFrame: render,
    onStatus: (s) => ctx.status(s),
    onMetrics: (m) => ctx.metrics(m),
    onCode: (c) => ctx.code(c),
  });

  const exampleControls = createExampleControls({
    timeline,
    initial: "A:5,B:7,C:8,D:15,E:25,F:30",
    format: "字符:正整数，使用英文逗号分隔",
    placeholder: "A:5,B:7,C:8,D:15,E:25,F:30",
    parse: parseWeightedSymbols,
    apply: (symbols) => {
      base = symbols.map(([char, weight]) => hnode(weight, char));
      build();
      return frames;
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, exampleControls);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => timeline.destroy() };
}
