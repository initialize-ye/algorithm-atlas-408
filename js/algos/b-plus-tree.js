import { Timeline, button, completedOps } from "../lib/timeline.js";
import { BoxTreeView } from "../lib/boxTreeView.js";
import { layoutBPlus } from "../lib/btreeLayout.js";
import { parseIntegerTokens } from "../lib/integerInput.js";
import { createExampleControls, parseIntegerSequence } from "../lib/exampleInput.js";

const DEFAULT_EXAMPLE = "10,20,30,40,50,25,35,5,45";

let bid = 0;
function bp(keys = [], leaf = true, children = []) {
  return { id: `bp${++bid}`, keys: [...keys], leaf, children: [...children], next: null, parent: null };
}
function clone(n) {
  if (!n) return null;
  const c = { id: n.id, keys: [...n.keys], leaf: n.leaf, children: n.children.map(clone), nextId: n.next?.id ?? null, parent: null };
  c.children.forEach((x) => (x.parent = c));
  return c;
}
export default function createBPlus(ctx) {
  ctx.stage.innerHTML = `
    <div class="btree-stage">
      <div class="tree-stage" id="bplus-tree"></div>
      <div class="bt-caption">B+ 树：所有关键字都出现在叶子结点，叶子之间用指针串联；内部结点只作索引，查找最终一定落到叶子。</div>
    </div>
  `;
  const treeHost = ctx.stage.querySelector("#bplus-tree");
  const caption = ctx.stage.querySelector(".bt-caption");
  const treeView = new BoxTreeView(treeHost);

  function renderNode(n) {
    const x = -n._w / 2;
    const y = -n._h / 2;
    const keys = n.keys
      .map(
        (k, i) =>
          `<text x="${x + 8 + i * 32 + 16}" y="0" style="dominant-baseline:central">${k}</text>${
            i > 0 ? `<line class="sep" x1="${x + 8 + i * 32}" y1="${y + 4}" x2="${x + 8 + i * 32}" y2="${y + 28}" />` : ""
          }`
      )
      .join("");
    return `<rect x="${x}" y="${y}" width="${n._w}" height="${n._h}" rx="2"></rect>${keys}`;
  }

  const demoOps = [10, 20, 30, 40, 50, 25, 35, 5, 45];
  let order = 4;
  // 408/王道口径：B+ 树的子树个数与关键字个数相等，m 阶结点最多 m 个关键字。
  let maxKeys = order;
  let root = null;
  let ops = [...demoOps];
  let frames = [];
  let opStarts = [];
  let comparisons = 0;
  let splits = 0;

  function snap(status, { activeId = null, splitId = null, code = 0 } = {}) {
    frames.push({ tree: clone(root), activeId, splitId, status, code, metrics: [{ label: "COMPARE", value: comparisons }, { label: "SPLIT", value: splits }] });
  }

  // 插入新最大值后，父索引保存的是子树最大关键字，需要沿“最后一个孩子”向上刷新。
  function refreshMaxima(node) {
    let cur = node;
    while (cur.parent) {
      const parent = cur.parent;
      const idx = parent.children.indexOf(cur);
      const newMax = cur.keys[cur.keys.length - 1];
      if (parent.keys[idx] === newMax) break;
      parent.keys[idx] = newMax;
      if (idx !== parent.children.length - 1) break;
      cur = parent;
    }
  }

  function splitNode(node) {
    const wasLeaf = node.leaf;
    const total = node.keys.length;
    const leftCount = Math.ceil(total / 2);
    const right = node.leaf
      ? bp(node.keys.slice(leftCount), true)
      : bp(node.keys.slice(leftCount), false, node.children.slice(leftCount));
    if (node.leaf) {
      right.next = node.next;
      node.next = right;
    } else {
      right.children.forEach((c) => (c.parent = right));
    }
    node.keys = node.keys.slice(0, leftCount);
    if (!node.leaf) node.children = node.children.slice(0, leftCount);

    const leftMax = node.keys[node.keys.length - 1];
    const rightMax = right.keys[right.keys.length - 1];
    const parent = node.parent;
    splits++;

    if (!parent) {
      root = bp([leftMax, rightMax], false, [node, right]);
      node.parent = root;
      right.parent = root;
      snap(
        wasLeaf
          ? `根叶子分裂：左叶最大 ${leftMax}、右叶最大 ${rightMax}，建立新根，用两个最大关键字作索引。`
          : `根索引结点分裂：左子树最大 ${leftMax}、右子树最大 ${rightMax}，建立新根。`,
        { activeId: root.id, splitId: right.id, code: wasLeaf ? 5 : 6 }
      );
      return root;
    }

    const idx = parent.children.indexOf(node);
    parent.children.splice(idx + 1, 0, right);
    right.parent = parent;
    parent.keys[idx] = leftMax;
    parent.keys.splice(idx + 1, 0, rightMax);
    refreshMaxima(parent);
    snap(
      wasLeaf
        ? `叶子分裂：左叶最大 ${leftMax} 写入父索引，右叶最大 ${rightMax} 插在其后，左右叶子用 next 指针相连。`
        : `索引结点分裂：左子树最大 ${leftMax} 替换父索引，右子树最大 ${rightMax} 插在其后。`,
      { activeId: parent.id, splitId: right.id, code: wasLeaf ? 5 : 6 }
    );
    return parent;
  }

  function insert(key) {
    if (!root) {
      root = bp([key], true);
      snap(`空树中插入 ${key}，它成为唯一的叶子结点。`, { activeId: root.id, code: 1 });
      return;
    }
    let cur = root;
    while (!cur.leaf) {
      let idx = 0;
      while (idx < cur.keys.length && key > cur.keys[idx]) {
        comparisons++;
        idx++;
      }
      if (idx < cur.keys.length) comparisons++;
      // 新关键字大于所有索引时，应进入最右子树；索引项保存的是子树最大关键字。
      if (idx === cur.keys.length) idx = cur.keys.length - 1;
      snap(`索引结点 [${cur.keys.join(", ")}]：比较 ${key}，进入第 ${idx + 1} 棵子树。`, { activeId: cur.id, code: 1 });
      cur = cur.children[idx];
    }

    comparisons += cur.keys.length;
    if (cur.keys.includes(key)) {
      snap(`叶子中已存在 ${key}，不重复插入。`, { activeId: cur.id, code: 2 });
      return;
    }

    cur.keys.push(key);
    cur.keys.sort((a, b) => a - b);
    if (cur.keys.length <= maxKeys) {
      refreshMaxima(cur);
      snap(`在叶子 [${cur.keys.join(", ")}] 中插入 ${key}，叶子关键字数未超过 m。`, { activeId: cur.id, code: 2 });
      return;
    }

    snap(`叶子 [${cur.keys.join(", ")}] 的关键字数超过 m = ${maxKeys}，需要分裂。`, { activeId: cur.id, code: 3 });
    const leftCount = Math.ceil(cur.keys.length / 2);
    snap(
      `按 ⌈${cur.keys.length}/2⌉ = ${leftCount} 拆分叶子：左叶保留前 ${leftCount} 个关键字，其余移入右叶。`,
      { activeId: cur.id, code: 4 }
    );
    let node = splitNode(cur);
    while (node && node.keys.length > maxKeys) node = splitNode(node);
  }

  function buildFrom(list, withCompletion = true) {
    root = null;
    comparisons = 0;
    splits = 0;
    frames = [];
    opStarts = [];
    snap("空 B+ 树。从空结点开始，依次插入关键字，观察叶子分裂与索引上移。", { code: 0 });
    list.forEach((k) => {
      opStarts.push(frames.length);
      insert(k);
    });
    if (withCompletion) {
      snap("构造完成：叶子按关键字递增排列，并由 next 指针串成链表；内部结点只保存索引。", { code: null });
    }
    return frames;
  }
  function build() {
    frames = buildFrom(ops, true);
  }
  build();

  const timeline = new Timeline({
    frames,
    onFrame: (frame) => {
      treeView.update(layoutBPlus(frame.tree), {
        renderNode,
        classOf: (n) => {
          if (n.id === frame.activeId) return "active";
          if (n.id === frame.splitId) return "split";
          return "";
        },
      });
    },
    onStatus: (s) => ctx.status(s),
    onMetrics: (m) => ctx.metrics(m),
    onCode: (c) => ctx.code(c),
  });

  const captionText = () => `m = ${order} 阶 B+ 树：每个结点最多 ${maxKeys} 个关键字，且子树数与关键字数相等；所有关键字都在叶子，叶子之间用指针串联。`;
  caption.textContent = captionText();

  const orderLabel = document.createElement("span");
  orderLabel.className = "opt-label";
  orderLabel.textContent = "阶数";
  const orderInput = document.createElement("input");
  orderInput.className = "text-input order-input";
  orderInput.type = "number";
  orderInput.min = "3";
  orderInput.max = "12";
  orderInput.step = "1";
  orderInput.value = String(order);
  orderInput.title = "手动输入 B+ 树阶数（3–12）";
  orderInput.setAttribute("aria-label", "B+ 树阶数");

  const applyOrder = () => {
    const next = Number(orderInput.value);
    if (!Number.isInteger(next) || next < 3 || next > 12) {
      ctx.toast("阶数必须是 3–12 之间的整数");
      orderInput.value = String(order);
      return;
    }
    if (next === order) return;
    order = next;
    maxKeys = order;
    frames = buildFrom(ops, true);
    timeline.setFrames(frames);
    timeline.seek(frames.length - 1);
    caption.textContent = captionText();
    ctx.toast(`已切换为 ${order} 阶 B+ 树`);
  };
  orderInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); applyOrder(); }
  });
  orderInput.addEventListener("change", applyOrder);
  const orderApplyBtn = button("应用阶数", { onClick: applyOrder });

  const input = document.createElement("input");
  input.className = "text-input key-input";
  input.type = "text";
  input.value = "55";
  input.placeholder = "55 或 55,60,70";
  input.title = "可输入一个或多个关键字，用逗号分隔";
  input.setAttribute("aria-label", "插入关键字");

  const insertBtn = button("插入", {
    iconName: "plus",
    onClick: () => {
      const { values: parsed, error } = parseIntegerTokens(input.value);
      if (error) { ctx.toast(error); return; }
      const keys = parsed.slice(0, 20);
      if (!keys.length) { ctx.toast("请输入一个或多个有限整数"); return; }
      if (parsed.length > 20) { ctx.toast("一次最多插入 20 个关键字，已截取前 20 个"); }
      const prefix = ops.slice(0, completedOps(opStarts, timeline.index));
      const room = 30 - prefix.length;
      if (room <= 0) { ctx.toast("最多保留 30 步操作，请先恢复示例"); return; }
      const accepted = keys.slice(0, room);
      if (accepted.length < keys.length) ctx.toast(`操作历史最多 30 步，已插入前 ${accepted.length} 个关键字`);
      ops = [...prefix, ...accepted];
      frames = buildFrom(ops, true);
      const start = opStarts[prefix.length] ?? frames.length - 1;
      timeline.setFrames(frames);
      timeline.seek(start);
      timeline.play(false);
    },
  });
  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_EXAMPLE,
    format: "插入顺序列表，例如 10,20,30,40,25；1–30 个整数",
    parse: (raw) => parseIntegerSequence(raw, { min: 1, max: 30, unique: false }),
    apply: (keys) => {
      ops = keys;
      return buildFrom(ops, true);
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, [orderLabel, orderInput, orderApplyBtn, input, insertBtn, ...exampleControls]);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => { treeView.destroy(); timeline.destroy(); } };
}
