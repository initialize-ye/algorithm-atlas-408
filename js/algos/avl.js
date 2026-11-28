import { Timeline, button, completedOps } from "../lib/timeline.js";
import { TreeView } from "../lib/treeView.js";
import { createExampleControls, createInputError, parseIntegerSequence } from "../lib/exampleInput.js";

const DEFAULT_EXAMPLE = "30,20,10,25,40,50,5,45";

function avlNode(key) {
  return { key, left: null, right: null, parent: null, height: 1 };
}
const h = (n) => (n ? n.height : 0);
const bf = (n) => (n ? h(n.left) - h(n.right) : 0);
function upd(n) { n.height = 1 + Math.max(h(n.left), h(n.right)); }
function clone(n) {
  if (!n) return null;
  return { key: n.key, height: n.height, left: clone(n.left), right: clone(n.right) };
}

export default function createAVL(ctx) {
  ctx.stage.innerHTML = `<div class="tree-stage" id="avl-tree"></div>`;
  const treeHost = ctx.stage.querySelector("#avl-tree");
  const treeView = new TreeView(treeHost);

  let root = null;
  let comparisons = 0;
  let rotations = 0;
  let frames = [];
  const initial = [30, 20, 10, 25, 40, 50, 5, 45];
  const demoOps = [...initial];
  let ops = [...demoOps];
  let opStarts = [];

  function snap(status, { active = null, visited = [], inserted = null, rotation = null, code = 0 } = {}) {
    frames.push({
      tree: clone(root),
      active,
      visited: [...visited],
      inserted,
      rotation,
      status,
      code,
      metrics: [
        { label: "COMPARE", value: comparisons },
        { label: "ROTATE", value: rotations },
      ],
    });
  }

  function rotateRight(y) {
    const x = y.left;
    y.left = x.right;
    if (x.right) x.right.parent = y;
    x.right = y;
    y.parent = x;
    x.parent = null;
    upd(y);
    upd(x);
    return x;
  }
  function rotateLeft(x) {
    const y = x.right;
    x.right = y.left;
    if (y.left) y.left.parent = x;
    y.left = x;
    x.parent = y;
    y.parent = null;
    upd(x);
    upd(y);
    return y;
  }

  function insert(key) {
    if (!root) {
      root = avlNode(key);
      snap(`空树中插入 ${key}，它成为根结点。`, { inserted: key, code: 2 });
      return;
    }
    let cur = root;
    const path = [];
    while (cur) {
      path.push(cur);
      comparisons++;
      snap(`插入 ${key}：比较当前结点 ${cur.key}，${key < cur.key ? "进入左子树" : key > cur.key ? "进入右子树" : "关键字重复"}。`, {
        active: cur.key,
        visited: path.slice(0, -1).map((n) => n.key),
        code: 3,
      });
      if (key === cur.key) {
        snap(`关键字 ${key} 已存在，AVL 树不插入重复值。`, { active: cur.key, code: 3 });
        return;
      }
      if (key < cur.key) {
        if (!cur.left) {
          cur.left = avlNode(key);
          cur.left.parent = cur;
          path.push(cur.left);
          break;
        }
        cur = cur.left;
      } else {
        if (!cur.right) {
          cur.right = avlNode(key);
          cur.right.parent = cur;
          path.push(cur.right);
          break;
        }
        cur = cur.right;
      }
    }
    snap(`在叶子位置新建结点 ${key}，现在沿路径向上回溯并检查平衡因子。`, { inserted: key, active: key, code: 2 });

    for (let i = path.length - 1; i >= 0; i--) {
      let n = path[i];
      if (!n || !n.parent && n !== root) continue;
      upd(n);
      const balance = bf(n);
      if (balance > 1) {
        if (bf(n.left) < 0) {
          snap(`结点 ${n.key} 左子树偏高，且左孩子右重：LR 型，先对左孩子左旋。`, { active: n.key, rotation: "LR", code: 25 });
          const newLeft = rotateLeft(n.left);
          newLeft.parent = n;
          n.left = newLeft;
          upd(n);
          rotations++;
        }
        snap(`结点 ${n.key} 失衡（BF = ${balance}），执行右旋，让左孩子上升为子树根。`, { active: n.key, rotation: "LL", code: 12 });
        const parent = n.parent;
        const newRoot = rotateRight(n);
        newRoot.parent = parent;
        if (!parent) root = newRoot;
        else if (parent.left === n) parent.left = newRoot;
        else parent.right = newRoot;
        rotations++;
        snap(`右旋完成，${newRoot.key} 成为该子树的新根，树重新平衡。`, { active: newRoot.key, rotation: "LL", code: 13 });
      } else if (balance < -1) {
        if (bf(n.right) > 0) {
          snap(`结点 ${n.key} 右子树偏高，且右孩子左重：RL 型，先对右孩子右旋。`, { active: n.key, rotation: "RL", code: 29 });
          const newRight = rotateRight(n.right);
          newRight.parent = n;
          n.right = newRight;
          upd(n);
          rotations++;
        }
        snap(`结点 ${n.key} 失衡（BF = ${balance}），执行左旋，让右孩子上升为子树根。`, { active: n.key, rotation: "RR", code: 20 });
        const parent = n.parent;
        const newRoot = rotateLeft(n);
        newRoot.parent = parent;
        if (!parent) root = newRoot;
        else if (parent.left === n) parent.left = newRoot;
        else parent.right = newRoot;
        rotations++;
        snap(`左旋完成，${newRoot.key} 成为该子树的新根，树重新平衡。`, { active: newRoot.key, rotation: "RR", code: 21 });
      }
    }
    snap(`插入 ${key} 完成。所有结点的平衡因子都落在 −1、0、1 内。`, { active: key, code: 5 });
  }

  // Build initial animation from fresh tree
  function buildFrom(list) {
    root = null;
    comparisons = 0;
    rotations = 0;
    frames = [];
    opStarts = [];
    snap("空 AVL 树。从空结点开始，依次插入关键字。", { code: 0 });
    list.forEach((k) => {
      opStarts.push(frames.length);
      insert(k);
    });
  }
  function buildInitial() {
    buildFrom(ops);
  }
  buildInitial();

  const render = (frame) => {
    const visited = new Set(frame.visited || []);
    treeView.update(frame.tree, {
      classOf: (n) => {
        if (n.key === frame.active) return "active";
        if (n.key === frame.inserted) return "candidate";
        if (visited.has(n.key)) return "visited";
        return "";
      },
      edgeClassOf: (from, to) => (from.key === frame.active || to.key === frame.active ? "hot" : ""),
      badgeOf: (n) => `BF ${bf(n) > 0 ? "+" : ""}${bf(n)}`,
      radius: 21,
    });
  };

  const timeline = new Timeline({
    frames,
    onFrame: render,
    onStatus: (s) => ctx.status(s),
    onMetrics: (m) => ctx.metrics(m),
    onCode: (c) => ctx.code(c),
  });

  const input = document.createElement("input");
  input.className = "text-input";
  input.type = "number";
  input.value = "35";
  input.setAttribute("aria-label", "插入关键字");
  const inputError = createInputError(input, ctx.toast);

  const insertBtn = button("插入", {
    iconName: "plus",
    onClick: () => {
      if (input.value.trim() === "") { inputError.fail("请输入一个数字"); return; }
      const v = Number(input.value);
      if (!Number.isSafeInteger(v)) { inputError.fail("关键字必须是有限整数"); return; }
      inputError.clear();
      const key = v;
      const prefix = ops.slice(0, completedOps(opStarts, timeline.index));
      if (prefix.length >= 20) { ctx.toast("最多保留 20 步插入操作，请先恢复示例"); return; }
      ops = [...prefix, key];
      buildFrom(ops);
      const start = opStarts[prefix.length] ?? frames.length - 1;
      timeline.setFrames(frames);
      timeline.seek(start);
      timeline.play(false);
    },
  });
  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_EXAMPLE,
    format: "插入顺序列表，例如 30,20,10,40,50；1–20 个整数",
    parse: (raw) => parseIntegerSequence(raw, { min: 1, max: 20, unique: false }),
    apply: (keys) => {
      ops = keys;
      buildFrom(ops);
      return frames;
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, [input, inputError.errorEl, insertBtn, ...exampleControls]);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => { treeView.destroy(); timeline.destroy(); } };
}
