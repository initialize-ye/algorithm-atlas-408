import { Timeline } from "../lib/timeline.js";
import { graphs, graphIndex, edgeKey } from "../lib/graph.js";
import { GraphView } from "../lib/graphView.js";
import { createExampleControls, parseGraphSpec } from "../lib/exampleInput.js";

const DEFAULT_GRAPH = "A,B,C,D,E,F,G,H|A-B,A-E,B-C,B-F,C-D,C-F,D-G,D-H,E-F,F-G,G-H";

export default function createGraphSearch(ctx, mode = "bfs") {
  ctx.stage.innerHTML = `
    <div class="graph-stage">
      <div id="graph-search-host"></div>
      <div class="graph-aux" id="graph-search-aux"></div>
    </div>
  `;
  const host = ctx.stage.querySelector("#graph-search-host");
  const aux = ctx.stage.querySelector("#graph-search-aux");
  let g = graphs.unweighted;
  let edges = graphIndex(g).edges;
  let graphView = new GraphView(host, g);
  let start = g.nodes[0].id;
  let currentMode = mode;

  const neighbors = (id) => edges.filter((e) => e.u === id || e.v === id).map((e) => (e.u === id ? e.v : e.u));

  function generateBFS() {
    const frames = [];
    const visited = new Set();
    const queue = [];
    const order = [];
    const treeEdges = [];
    let componentCount = 0;
    const push = (active, extra = {}) => {
      frames.push({
        visited: [...visited],
        active,
        frontier: [...queue],
        queue: [...queue],
        order: [...order],
        treeEdges: [...treeEdges],
        status: extra.status,
        code: extra.code ?? 3,
        activeEdge: extra.activeEdge ?? null,
        metrics: [
          { label: "VISITED", value: visited.size },
          { label: "QUEUE", value: queue.length },
        ],
      });
    };
    const bfsComponent = (root) => {
      componentCount++;
      visited.add(root);
      queue.push(root);
      order.push(root);
      push(null, { status: `起点 ${root} 入队并标记已访问。BFS 依赖队列逐层扩展。`, code: 3 });
      while (queue.length) {
        const u = queue.shift();
        push(u, { status: `出队 ${u}，接下来扫描它的所有邻接点。`, code: 5 });
        for (const v of neighbors(u).sort()) {
          if (visited.has(v)) continue;
          visited.add(v);
          queue.push(v);
          treeEdges.push(edgeKey(u, v));
          order.push(v);
          push(u, {
            status: `发现未访问邻接点 ${v}：标记 visited，并入队。此时队列为 [${queue.join(", ")}]。`,
            code: 9,
            activeEdge: edgeKey(u, v),
          });
        }
      }
    };
    bfsComponent(start);
    for (const node of g.nodes) {
      if (visited.has(node.id)) continue;
      push(null, { status: `当前连通分量遍历完成，从 ${node.id} 开始下一个连通分量。`, code: 3 });
      bfsComponent(node.id);
    }
    frames.push({
      visited: [...visited],
      active: null,
      frontier: [],
      queue: [],
      order: [...order],
      treeEdges: [...treeEdges],
      activeEdge: null,
      status: componentCount > 1
        ? `BFS 森林完成，共遍历 ${componentCount} 个连通分量；访问序列：${order.join(" → ")}。`
        : `BFS 完成，访问序列：${order.join(" → ")}。`,
      code: null,
      metrics: [
        { label: "VISITED", value: visited.size },
        { label: "QUEUE", value: 0 },
      ],
    });
    return frames;
  }

  function generateDFS() {
    const frames = [];
    const visited = new Set();
    const treeEdges = [];
    const order = [];
    const stack = [];
    let componentCount = 0;
    const push = (active, status, code, activeEdge = null) => {
      frames.push({
        visited: [...visited],
        active,
        frontier: [...stack],
        stack: [...stack],
        order: [...order],
        treeEdges: [...treeEdges],
        activeEdge,
        status,
        code,
        metrics: [
          { label: "VISITED", value: visited.size },
          { label: "DEPTH", value: stack.length },
        ],
      });
    };
    const dfs = (u, from = null) => {
      visited.add(u);
      order.push(u);
      stack.push(u);
      if (from) treeEdges.push(edgeKey(u, from));
      push(u, `访问 ${u}，递归栈深度 ${stack.length}。继续尝试它的第一个未访问邻接点。`, 1, from ? edgeKey(u, from) : null);
      for (const v of neighbors(u).sort()) {
        if (visited.has(v)) continue;
        push(u, `${u} 的邻接点 ${v} 未访问，沿这条边深入。`, 6, edgeKey(u, v));
        dfs(v, u);
      }
      stack.pop();
      push(u, `${u} 的所有邻接点都已处理，回溯到上一层。`, 7);
    };
    const dfsComponent = (root) => {
      componentCount++;
      dfs(root);
    };
    dfsComponent(start);
    for (const node of g.nodes) {
      if (visited.has(node.id)) continue;
      push(null, `当前连通分量遍历完成，从 ${node.id} 开始下一个连通分量。`, 7);
      dfsComponent(node.id);
    }
    frames.push({
      visited: [...visited],
      active: null,
      frontier: [],
      stack: [],
      order: [...order],
      treeEdges: [...treeEdges],
      activeEdge: null,
      status: componentCount > 1
        ? `DFS 森林完成，共遍历 ${componentCount} 个连通分量；访问序列：${order.join(" → ")}。`
        : `DFS 完成，访问序列：${order.join(" → ")}。`,
      code: null,
      metrics: [
        { label: "VISITED", value: visited.size },
        { label: "DEPTH", value: 0 },
      ],
    });
    return frames;
  }

  let frames = currentMode === "bfs" ? generateBFS() : generateDFS();

  const render = (frame) => {
    const visited = new Set(frame.visited);
    const frontier = new Set(frame.frontier);
    graphView.update({
      nodeClass: (n) => {
        if (n.id === frame.active) return "active";
        if (frontier.has(n.id)) return "frontier";
        if (visited.has(n.id)) return "visited";
        return "";
      },
      edgeClass: (ed) => {
        if (edgeKey(ed.u, ed.v) === frame.activeEdge) return "active";
        if (frame.treeEdges.includes(edgeKey(ed.u, ed.v))) return "tree";
        return "";
      },
      radius: 21,
    });
    aux.innerHTML = `
      <div class="aux-block"><span>${currentMode === "bfs" ? "QUEUE" : "递归栈"}</span><div class="aux-chips">${
        frame.frontier.length ? frame.frontier.map((id) => `<span class="aux-chip cool">${id}</span>`).join("") : `<span class="aux-empty">空</span>`
      }</div></div>
      <div class="aux-block"><span>访问序列</span><div class="aux-chips">${
        frame.order.length ? frame.order.map((id) => `<span class="aux-chip">${id}</span>`).join("") : `<span class="aux-empty">—</span>`
      }</div></div>
      <div class="aux-block"><span>提示</span><span style="font-size:9px;color:var(--ink-faint)">点击任意顶点可更换起点</span></div>
    `;
    graphView.onNodeClick = (id) => {
      start = id;
      frames = currentMode === "bfs" ? generateBFS() : generateDFS();
      timeline.setFrames(frames);
      ctx.toast(`起点已切换为 ${id}`);
    };
  };

  const timeline = new Timeline({
    frames,
    onFrame: render,
    onStatus: (s) => ctx.status(s),
    onMetrics: (m) => ctx.metrics(m),
    onCode: (c) => ctx.code(c),
  });

  const seg = document.createElement("div");
  seg.className = "seg";
  [["bfs", "BFS"], ["dfs", "DFS"]].forEach(([key, label]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.className = key === currentMode ? "active" : "";
    b.setAttribute("aria-pressed", key === currentMode ? "true" : "false");
    b.addEventListener("click", () => {
      currentMode = key;
      ctx.setCodeLines(ctx.algo.codeVariants[key]);
      seg.querySelectorAll("button").forEach((x) => {
        x.classList.toggle("active", x === b);
        x.setAttribute("aria-pressed", x === b ? "true" : "false");
      });
      frames = key === "bfs" ? generateBFS() : generateDFS();
      timeline.setFrames(frames);
    });
    seg.appendChild(b);
  });

  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_GRAPH,
    format: "顶点列表|无向边列表，例如 A,B,C|A-B,B-C；允许不连通图",
    parse: (raw) => parseGraphSpec(raw),
    apply: (graph) => {
      g = graph;
      edges = graphIndex(g).edges;
      start = g.nodes[0].id;
      graphView = new GraphView(host, g);
      return currentMode === "bfs" ? generateBFS() : generateDFS();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, [seg, ...exampleControls]);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => timeline.destroy() };
}
