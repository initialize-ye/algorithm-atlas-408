import { Timeline } from "../lib/timeline.js";
import { createExampleControls, parseLevelTree } from "../lib/exampleInput.js";
import { node } from "../lib/tree.js";
import { TreeView } from "../lib/treeView.js";

export function makeTreeFromLevelValues(values) {
  const nodes = values.map((value) => (value === null || value === "#" ? null : node(value)));
  if (!nodes.length || !nodes[0]) return null;
  let cursor = 1;
  for (let parent = 0; parent < nodes.length && cursor < nodes.length; parent++) {
    if (!nodes[parent]) continue;
    nodes[parent].left = nodes[cursor++] || null;
    if (cursor < nodes.length) nodes[parent].right = nodes[cursor++] || null;
  }
  return nodes[0];
}

function makeTree() {
  const n50 = node(50);
  const n30 = node(30);
  const n70 = node(70);
  const n20 = node(20);
  const n40 = node(40);
  const n60 = node(60);
  const n80 = node(80);
  const n35 = node(35);
  n50.left = n30; n50.right = n70;
  n30.left = n20; n30.right = n40;
  n70.left = n60; n70.right = n80;
  n40.left = n35;
  return n50;
}

export default function createTraversal(ctx) {
  let root = makeTree();
  ctx.stage.innerHTML = `
    <div class="tree-stage" id="traversal-tree"></div>
    <div class="aux-bar" id="traversal-aux">
      <span class="aux-label">VISITED</span><div class="aux-chips" id="traversal-seq"></div>
      <span class="aux-label" id="traversal-queue-label" style="margin-left:18px" hidden>QUEUE</span>
      <div class="aux-chips" id="traversal-queue" hidden></div>
      <span class="aux-label" id="traversal-stack-label" style="margin-left:18px" hidden>递归路径</span>
      <div class="aux-chips" id="traversal-stack" hidden></div>
    </div>
  `;
  const treeHost = ctx.stage.querySelector("#traversal-tree");
  const treeView = new TreeView(treeHost);
  const seqHost = ctx.stage.querySelector("#traversal-seq");
  const queueHost = ctx.stage.querySelector("#traversal-queue");
  const queueLabel = ctx.stage.querySelector("#traversal-queue-label");
  const stackHost = ctx.stage.querySelector("#traversal-stack");
  const stackLabel = ctx.stage.querySelector("#traversal-stack-label");

  const orders = {
    pre: { name: "先序", en: "PREORDER" },
    in: { name: "中序", en: "INORDER" },
    post: { name: "后序", en: "POSTORDER" },
    level: { name: "层序", en: "LEVEL ORDER" },
  };
  let mode = "pre";
  let frames = [];

  function pathTo(target) {
    const path = [];
    const walk = (n) => {
      if (!n) return false;
      path.push(n);
      if (n === target) return true;
      if (walk(n.left) || walk(n.right)) return true;
      path.pop();
      return false;
    };
    walk(root);
    return path;
  }

  const makeFrame = ({ visited, active, status, code, queue = null, stack = null }) => ({
    visited: [...visited],
    active,
    path: active && mode !== "level" ? pathTo(active) : [],
    status,
    code,
    queue,
    stack: stack === null && active && mode !== "level" ? pathTo(active).map((n) => n.key) : stack,
    metrics: [
      { label: "VISITED", value: visited.length },
      { label: "ORDER", value: orders[mode].en },
    ],
  });

  function generateDFS(kind) {
    const result = [];
    const visited = [];
    const seq = [];
    const rec = (n) => {
      if (!n) return;
      if (kind === "pre") {
        visited.push(n);
        seq.push(n.key);
        result.push(makeFrame({
          visited,
          active: n,
          status: `访问根结点 ${n.key}，随后进入左子树。此时已访问：${seq.join(" → ")}`,
          code: 2,
        }));
      }
      rec(n.left);
      if (kind === "in") {
        visited.push(n);
        seq.push(n.key);
        result.push(makeFrame({
          visited,
          active: n,
          status: `左子树返回，访问 ${n.key}，随后进入右子树。中序序列：${seq.join(" → ")}`,
          code: 11,
        }));
      }
      rec(n.right);
      if (kind === "post") {
        visited.push(n);
        seq.push(n.key);
        result.push(makeFrame({
          visited,
          active: n,
          status: `左右子树都已完成，访问 ${n.key}。后序序列：${seq.join(" → ")}`,
          code: 20,
        }));
      }
    };
    rec(root);
    result.push({
      ...makeFrame({ visited, active: null, status: `${orders[kind].name}遍历完成：${seq.join(" → ")}`, code: null }),
      done: true,
      stack: [],
    });
    return result;
  }

  function generateLevel() {
    const result = [];
    const queue = [];
    const visited = [];
    const seq = [];
    if (root) queue.push(root);
    result.push({
      ...makeFrame({ visited, active: null, status: `初始化：根结点 ${root.key} 入队。`, code: 26, queue: queue.map((n) => n.key) }),
    });
    while (queue.length) {
      const n = queue.shift();
      visited.push(n);
      seq.push(n.key);
      result.push(makeFrame({
        visited,
        active: n,
        status: `出队并访问 ${n.key}。`,
        code: 28,
        queue: queue.map((x) => x.key),
      }));
      if (n.left) {
        queue.push(n.left);
        result.push(makeFrame({
          visited,
          active: n.left,
          status: `左孩子 ${n.left.key} 入队。`,
          code: 29,
          queue: queue.map((x) => x.key),
        }));
      }
      if (n.right) {
        queue.push(n.right);
        result.push(makeFrame({
          visited,
          active: n.right,
          status: `右孩子 ${n.right.key} 入队。`,
          code: 30,
          queue: queue.map((x) => x.key),
        }));
      }
    }
    result.push({
      ...makeFrame({ visited, active: null, status: `层序遍历完成：${seq.join(" → ")}`, code: null }),
      done: true,
      queue: [],
    });
    return result;
  }

  function build() {
    frames = mode === "level" ? generateLevel() : generateDFS(mode);
    return frames;
  }

  const render = (frame) => {
    const visitedSet = new Set(frame.visited);
    const pathSet = new Set(frame.path || []);
    treeView.update(root, {
      classOf: (n) => {
        if (n === frame.active) return "active";
        if (visitedSet.has(n)) return "visited";
        return "";
      },
      edgeClassOf: (from, to) => (pathSet.has(from) && pathSet.has(to) ? "hot" : ""),
      radius: 20,
    });
    // 三个辅助区各自持有独立容器：不再整块重建 aux 容器，
    // 否则捕获的 seqHost 会变成脱离文档的陈旧引用（写入无效）。
    seqHost.innerHTML = frame.visited.length
      ? frame.visited.map((n) => `<span class="aux-chip${n === frame.active ? " hot" : ""}">${n.key}</span>`).join("")
      : `<span class="aux-empty">—</span>`;
    const showQueue = Array.isArray(frame.queue);
    queueHost.hidden = !showQueue;
    queueLabel.hidden = !showQueue;
    if (showQueue) {
      queueHost.innerHTML = frame.queue.length
        ? frame.queue.map((k) => `<span class="aux-chip cool">${k}</span>`).join("")
        : `<span class="aux-empty">空</span>`;
    }
    const showStack = Array.isArray(frame.stack);
    stackHost.hidden = !showStack;
    stackLabel.hidden = !showStack;
    if (showStack) {
      stackHost.innerHTML = frame.stack.length
        ? frame.stack.map((k) => `<span class="aux-chip">${k}</span>`).join("")
        : `<span class="aux-empty">—</span>`;
    }
  };

  frames = build();
  const timeline = new Timeline({
    frames,
    onFrame: render,
    onStatus: (s) => ctx.status(s),
    onMetrics: (m) => ctx.metrics(m),
    onCode: (c) => ctx.code(c),
  });

  const seg = document.createElement("div");
  seg.className = "seg";
  Object.entries(orders).forEach(([key, o]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = o.name;
    b.className = key === mode ? "active" : "";
    b.setAttribute("aria-pressed", key === mode ? "true" : "false");
    b.addEventListener("click", () => {
      mode = key;
      seg.querySelectorAll("button").forEach((x) => {
        x.classList.toggle("active", x === b);
        x.setAttribute("aria-pressed", x === b ? "true" : "false");
      });
      frames = build();
      timeline.setFrames(frames);
    });
    seg.appendChild(b);
  });

  const exampleControls = createExampleControls({
    timeline,
    initial: "50,30,70,20,40,60,80,#,#,35",
    format: "层序结点序列，空孩子用 # 表示",
    placeholder: "50,30,70,20,40,60,80,#,#,35",
    parse: parseLevelTree,
    apply: (values) => {
      root = makeTreeFromLevelValues(values);
      return build();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, [seg, ...exampleControls]);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => { treeView.destroy(); timeline.destroy(); } };
}
