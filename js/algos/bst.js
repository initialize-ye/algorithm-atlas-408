import { Timeline, button, completedOps } from "../lib/timeline.js";
import { node, cloneTree } from "../lib/tree.js";
import { TreeView } from "../lib/treeView.js";
import { createExampleControls, createInputError, parseOperationSequence } from "../lib/exampleInput.js";

const DEFAULT_EXAMPLE = "insert:50,insert:30,insert:70,insert:20,insert:40,insert:60,insert:80,insert:35,search:40,insert:65,delete:20,delete:60,delete:30";

function insertNode(root, key) {
  if (!root) return node(key);
  if (key < root.key) root.left = insertNode(root.left, key);
  else if (key > root.key) root.right = insertNode(root.right, key);
  return root;
}

function searchNode(root, key) {
  const path = [];
  let cur = root;
  while (cur) {
    path.push(cur.key);
    if (cur.key === key) return { found: true, path, node: cur };
    cur = key < cur.key ? cur.left : cur.right;
  }
  return { found: false, path, node: null };
}

function deleteNode(root, key) {
  if (!root) return root;
  if (key < root.key) root.left = deleteNode(root.left, key);
  else if (key > root.key) root.right = deleteNode(root.right, key);
  else {
    if (!root.left) return root.right;
    if (!root.right) return root.left;
    let successor = root.right;
    while (successor.left) successor = successor.left;
    root.key = successor.key;
    root.right = deleteNode(root.right, successor.key);
  }
  return root;
}

export default function createBST(ctx) {
  ctx.stage.innerHTML = `<div class="tree-stage" id="bst-tree"></div>`;
  const treeHost = ctx.stage.querySelector("#bst-tree");
  const treeView = new TreeView(treeHost);

  const demoOps = [
    { type: "insert", value: 50 },
    { type: "insert", value: 30 },
    { type: "insert", value: 70 },
    { type: "insert", value: 20 },
    { type: "insert", value: 40 },
    { type: "insert", value: 60 },
    { type: "insert", value: 80 },
    { type: "insert", value: 35 },
    { type: "search", value: 40 },
    { type: "insert", value: 65 },
    { type: "delete", value: 20 }, // 叶子结点
    { type: "delete", value: 60 }, // 单孩子结点（只有右孩子 65）
    { type: "delete", value: 30 }, // 双孩子结点
  ];
  let ops = demoOps.map((op) => ({ ...op }));
  let opStarts = [];

  function generate() {
    const frames = [];
    opStarts = [];
    let root = null;
    let comparisons = 0;
    let count = 0;
    const push = (status, code, { active = null, visited = [], inserted = null, success = null } = {}) => {
      frames.push({
        tree: cloneTree(root),
        active,
        visited: [...visited],
        inserted,
        success,
        status,
        code,
        metrics: [
          { label: "COMPARE", value: comparisons },
          { label: "NODES", value: count },
        ],
      });
    };

    push("空树：根指针 T = NULL。接下来从空结点开始，依次插入关键字。", 0);

    ops.forEach((op) => {
      opStarts.push(frames.length);
      if (op.type === "insert") {
        const { found, path } = searchNode(root, op.value);
        for (let i = 0; i < path.length; i++) {
          comparisons++;
          push(
            `插入 ${op.value}：比较当前结点 ${path[i]}，${op.value < path[i] ? "向左" : op.value > path[i] ? "向右" : "相等"}。`,
            op.value < path[i] ? 10 : 12,
            { active: path[i], visited: path.slice(0, i) }
          );
        }
        if (found) {
          push(`关键字 ${op.value} 已存在，二叉排序树不插入重复关键字。`, 1, { active: path[path.length - 1], visited: path });
          return;
        }
        root = insertNode(root, op.value);
        count++;
        push(`查找失败的位置就是插入位置：新建结点 ${op.value}。`, 9, { inserted: op.value, visited: path });
      } else if (op.type === "search") {
        const { found, path } = searchNode(root, op.value);
        for (let i = 0; i < path.length; i++) {
          comparisons++;
          push(
            `查找 ${op.value}：访问 ${path[i]}，${op.value === path[i] ? "命中。" : op.value < path[i] ? "向左子树。" : "向右子树。"}。`,
            op.value === path[i] ? 1 : op.value < path[i] ? 2 : 3,
            { active: path[i], visited: path.slice(0, i) }
          );
        }
        if (!found) push(`查找 ${op.value} 失败：走到空指针，说明树中不存在该关键字。`, 5, { visited: path });
        else push(`查找 ${op.value} 成功。`, 5, { active: op.value, success: op.value, visited: path });
      } else if (op.type === "delete") {
        const { found, path } = searchNode(root, op.value);
        for (let i = 0; i < path.length; i++) {
          comparisons++;
          push(
            `删除 ${op.value}：沿查找路径访问 ${path[i]}。`,
            op.value < path[i] ? 2 : 3,
            { active: path[i], visited: path.slice(0, i) }
          );
        }
        if (!found) {
          push(`删除失败：树中不存在 ${op.value}。`, 5, { visited: path });
          return;
        }
        const nodeToDelete = searchNode(root, op.value).node;
        if (nodeToDelete.left && nodeToDelete.right) {
          let successor = nodeToDelete.right;
          while (successor.left) successor = successor.left;
          push(`结点 ${op.value} 有两个孩子，用中序后继 ${successor.key} 替代它。`, 17, { active: op.value, visited: path });
          root = deleteNode(root, op.value);
          count--;
          push(`已删除 ${op.value}，中序后继 ${successor.key} 填补到原位置。`, 19, { inserted: successor.key, visited: [] });
        } else {
          const isLeaf = !nodeToDelete.left && !nodeToDelete.right;
          root = deleteNode(root, op.value);
          count--;
          push(
            isLeaf
              ? `结点 ${op.value} 是叶子（无孩子），直接删除。`
              : `结点 ${op.value} 只有一个孩子，直接让该子树接替它，删除完成。`,
            23,
            { visited: [] }
          );
        }
      }
    });
    return frames;
  }

  let frames = generate();

  const render = (frame) => {
    const visited = new Set(frame.visited || []);
    treeView.update(frame.tree, {
      classOf: (n) => {
        if (n.key === frame.active) return "active";
        if (n.key === frame.inserted) return "candidate";
        if (n.key === frame.success) return "active";
        if (visited.has(n.key)) return "visited";
        return "";
      },
      edgeClassOf: (from, to) => (visited.has(from.key) && visited.has(to.key)) || from.key === frame.active || to.key === frame.active ? "hot" : "",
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
  input.value = "45";
  input.setAttribute("aria-label", "关键字");
  const inputError = createInputError(input, ctx.toast);

  function addOp(op) {
    const prefix = ops.slice(0, completedOps(opStarts, timeline.index));
    if (prefix.length >= 30) { ctx.toast("最多保留 30 步操作，请先恢复示例"); return; }
    ops = [...prefix, op];
    frames = generate();
    const start = opStarts[prefix.length] ?? frames.length - 1;
    timeline.setFrames(frames);
    timeline.seek(start);
    timeline.play(false);
  }

  const insertBtn = button("插入", {
    iconName: "plus",
    onClick: () => {
      if (input.value.trim() === "") { inputError.fail("请输入一个数字"); return; }
      const v = Number(input.value);
      if (!Number.isSafeInteger(v)) { inputError.fail("关键字必须是有限整数"); return; }
      inputError.clear();
      addOp({ type: "insert", value: v });
    },
  });
  const searchBtn = button("查找", {
    iconName: "search",
    onClick: () => {
      if (input.value.trim() === "") { inputError.fail("请输入一个数字"); return; }
      const v = Number(input.value);
      if (!Number.isSafeInteger(v)) { inputError.fail("关键字必须是有限整数"); return; }
      inputError.clear();
      addOp({ type: "search", value: v });
    },
  });
  const deleteBtn = button("删除", {
    iconName: "trash",
    onClick: () => {
      if (input.value.trim() === "") { inputError.fail("请输入一个数字"); return; }
      const v = Number(input.value);
      if (!Number.isSafeInteger(v)) { inputError.fail("关键字必须是有限整数"); return; }
      inputError.clear();
      addOp({ type: "delete", value: v });
    },
  });
  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_EXAMPLE,
    format: "操作序列，例如 insert:50,insert:30,search:30,delete:50；最多 30 步",
    parse: (raw) => parseOperationSequence(raw, { insert: true, search: true, delete: true }),
    apply: (nextOps) => {
      ops = nextOps;
      return generate();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, [input, inputError.errorEl, insertBtn, searchBtn, deleteBtn, ...exampleControls]);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => { treeView.destroy(); timeline.destroy(); } };
}
