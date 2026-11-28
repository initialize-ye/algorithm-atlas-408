import { Timeline, button, completedOps } from "../lib/timeline.js";
import { BoxTreeView } from "../lib/boxTreeView.js";
import { layoutBTree } from "../lib/btreeLayout.js";
import { parseIntegerTokens } from "../lib/integerInput.js";
import { createExampleControls, parseIntegerSequence } from "../lib/exampleInput.js";

const DEFAULT_EXAMPLE = "10,20,30,40,50,25,35,5";

let idc = 0;
const btNode = (keys = [], children = []) => ({ id: `b${++idc}`, keys: [...keys], children: [...children] });

function clone(n) {
  if (!n) return null;
  return { id: n.id, keys: [...n.keys], children: n.children.map(clone) };
}
const isLeaf = (n) => n.children.length === 0;

export default function createBTree(ctx) {
  ctx.stage.innerHTML = `
    <div class="btree-stage">
      <div class="tree-stage" id="btree-tree"></div>
      <div class="bt-caption" id="btree-caption">m = 3 阶 B 树：每个结点最多 3 棵子树、2 个关键字；结点溢出时中间关键字上移。</div>
    </div>
  `;
  const treeHost = ctx.stage.querySelector("#btree-tree");
  const caption = ctx.stage.querySelector("#btree-caption");
  const treeView = new BoxTreeView(treeHost);

  function renderNode(n) {
    const x = -n._w / 2;
    const y = -n._h / 2;
    const keys = n.keys
      .map(
        (k, i) =>
          `<text x="${x + 16 + i * 34 + 17}" y="0" style="dominant-baseline:central">${k}</text>${
            i > 0 ? `<line class="sep" x1="${x + 16 + i * 34}" y1="${y + 4}" x2="${x + 16 + i * 34}" y2="${y + 26}" />` : ""
          }`
      )
      .join("");
    return `<rect x="${x}" y="${y}" width="${n._w}" height="${n._h}" rx="2"></rect>${keys}`;
  }

  const demoOps = [10, 20, 30, 40, 50, 25, 35, 5];
  let order = 3;
  let maxKeys = order - 1;
  let root = null;
  let ops = [...demoOps];
  let frames = [];
  let opStarts = [];
  let opEnds = [];
  let comparisons = 0;
  let splits = 0;

  function snap(status, { activeId = null, splitId = null, pathIds = [], code = 0 } = {}) {
    frames.push({
      tree: clone(root),
      activeId,
      splitId,
      pathIds,
      status,
      code,
      metrics: [
        { label: "COMPARE", value: comparisons },
        { label: "SPLIT", value: splits },
      ],
    });
  }

  function insert(key) {
    if (!root) {
      root = btNode([key]);
      snap(`空树中插入 ${key}，它成为根结点。`, { activeId: root.id, code: 0 });
      return;
    }
    let cur = root;
    const path = [];
    const indices = [];
    while (true) {
      path.push(cur.id);
      comparisons++;
      if (cur.keys.includes(key)) {
        snap(`关键字 ${key} 已存在，B 树不插入重复值。`, { activeId: cur.id, pathIds: path, code: 1 });
        return;
      }
      snap(`查找 ${key} 的插入位置：当前结点 [${cur.keys.join(", ")}]。`, { activeId: cur.id, pathIds: [...path], code: 1 });
      if (isLeaf(cur)) break;
      let idx = 0;
      while (idx < cur.keys.length && key > cur.keys[idx]) idx++;
      indices.push(idx);
      cur = cur.children[idx];
    }
    cur.keys.push(key);
    cur.keys.sort((a, b) => a - b);
    snap(`在叶结点插入 ${key}，当前关键字 [${cur.keys.join(", ")}]。`, { activeId: cur.id, pathIds: path, code: 2 });
    // split upward
    let node = cur;
    while (node.keys.length > maxKeys) {
      snap(`结点 [${node.keys.join(", ")}] 关键字数超过 m - 1，取中位数准备分裂。`, { activeId: node.id, code: 3 });
      // 王道：分裂时上移第 ⌈m/2⌉ 个关键字（下中位数）。0-based 下标 = ⌈m/2⌉ - 1。
      const mid = Math.ceil(node.keys.length / 2) - 1;
      const promote = node.keys[mid];
      const right = btNode(node.keys.slice(mid + 1), isLeaf(node) ? [] : node.children.slice(mid + 1));
      right.children.forEach((c) => (c.parent = right));
      node.keys = node.keys.slice(0, mid);
      if (!isLeaf(node)) node.children = node.children.slice(0, mid + 1);
      splits++;
      if (!node.parent) {
        root = btNode([promote], [node, right]);
        right.parent = root;
        node.parent = root;
        snap(`根结点溢出：中间关键字 ${promote} 上升，创建新的根，树高 + 1。`, { activeId: root.id, splitId: right.id, code: 6 });
        break;
      }
      const parent = node.parent;
      const idx = parent.children.indexOf(node);
      parent.keys.splice(idx, 0, promote);
      parent.children.splice(idx + 1, 0, right);
      right.parent = parent;
      snap(`结点溢出：中间关键字 ${promote} 上移到父结点，左右分裂成两个结点。`, { activeId: parent.id, splitId: right.id, code: 5 });
      node = parent;
    }
  }

  function buildFrom(list, withCompletion = true) {
    root = null;
    comparisons = 0;
    splits = 0;
    frames = [];
    opStarts = [];
    opEnds = [];
    snap("空 B 树。从空结点开始，依次插入关键字，观察溢出与分裂。", { code: 0 });
    list.forEach((k) => {
      opStarts.push(frames.length);
      insert(k);
      opEnds.push(frames.length - 1);
    });
    if (withCompletion) {
      snap("当前关键字全部插入完成。B 树保持有序，且所有叶结点都在同一层。", { code: null });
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
      const pathIds = new Set(frame.pathIds || []);
      treeView.update(layoutBTree(frame.tree), {
        renderNode,
        classOf: (n) => {
          if (n.id === frame.activeId) return "active";
          if (n.id === frame.splitId) return "split";
          if (pathIds.has(n.id)) return "path";
          return "";
        },
      });
      // 字幕统一由 captionText() 与 applyOrder() 维护；此处不要写死阶数，否则 seek 会覆盖切换后的字幕。
    },
    onStatus: (s) => ctx.status(s),
    onMetrics: (m) => ctx.metrics(m),
    onCode: (c) => ctx.code(c),
  });

  const captionText = () => `m = ${order} 阶 B 树：每个结点最多 ${order} 棵子树、${maxKeys} 个关键字；结点溢出时中间关键字上移。`;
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
  orderInput.title = "手动输入 B 树阶数（3–12）";
  orderInput.setAttribute("aria-label", "B 树阶数");

  const applyOrder = () => {
    const next = Number(orderInput.value);
    if (!Number.isInteger(next) || next < 3 || next > 12) {
      ctx.toast("阶数必须是 3–12 之间的整数");
      orderInput.value = String(order);
      return;
    }
    if (next === order) return;
    order = next;
    maxKeys = order - 1;
    frames = buildFrom(ops, true);
    timeline.setFrames(frames);
    timeline.seek(frames.length - 1);
    caption.textContent = captionText();
    ctx.toast(`已切换为 ${order} 阶 B 树`);
  };
  orderInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); applyOrder(); }
  });
  orderInput.addEventListener("change", applyOrder);
  const orderApplyBtn = button("应用阶数", { onClick: applyOrder });

  const input = document.createElement("input");
  input.className = "text-input key-input";
  input.type = "text";
  input.value = "45";
  input.placeholder = "45 或 45,60,70";
  input.title = "可输入一个或多个关键字，用逗号分隔";
  input.setAttribute("aria-label", "插入关键字");

  const insertBtn = button("插入", { iconName: "plus", onClick: () => {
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
  }});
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
