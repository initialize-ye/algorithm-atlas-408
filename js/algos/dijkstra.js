import { Timeline } from "../lib/timeline.js";
import { graphs, graphIndex } from "../lib/graph.js";
import { GraphView } from "../lib/graphView.js";
import { createExampleControls, parseGraphSpec } from "../lib/exampleInput.js";

const DEFAULT_GRAPH = "A,B,C,D,E,F|A>B:4,A>C:2,B>C:3,B>D:2,C>D:4,C>E:3,D>E:1,D>F:6,E>F:2";

export function buildDijkstraFrames(source = "A", graph = graphs.dijkstra) {
  const frames = [];
  const { edges } = graphIndex(graph);
  const dist = new Map(graph.nodes.map((n) => [n.id, Infinity]));
  const used = new Set();
  const parent = new Map();
  dist.set(source, 0);
  let relaxations = 0;
  const push = (active = null, activeEdge = null, status, code) => {
    frames.push({
      dist: Object.fromEntries(dist),
      used: [...used],
      active,
      activeEdge,
      parent: Object.fromEntries(parent),
      status,
      code,
      metrics: [
        { label: "SETTLED", value: `${used.size}/${graph.nodes.length}` },
        { label: "RELAX", value: relaxations },
      ],
    });
  };
  push(null, null, `初始化：dist[${source}] = 0，其余顶点距离为 ∞。`, 0);
  while (used.size < graph.nodes.length) {
    let u = null;
    for (const n of graph.nodes) {
      if (used.has(n.id)) continue;
      if (u === null || dist.get(n.id) < dist.get(u)) u = n.id;
    }
    if (u === null || dist.get(u) === Infinity) break;
    used.add(u);
    push(u, null, `从未确定集合中取出 dist 最小的顶点 ${u}（dist = ${dist.get(u)}），它的最短距离已经确定。`, 2);
    for (const ed of edges.filter((e) => e.u === u)) {
      const nd = dist.get(u) + ed.w;
      const old = dist.get(ed.v);
      if (nd < old) {
        dist.set(ed.v, nd);
        parent.set(ed.v, u);
        relaxations++;
        push(u, ed.id, `松弛边 ${u}→${ed.v}：dist[${u}] + ${ed.w} = ${nd} < ${old === Infinity ? "∞" : old}，更新 dist[${ed.v}] = ${nd}。`, 5);
      } else {
        push(u, ed.id, `检查边 ${u}→${ed.v}：${dist.get(u)} + ${ed.w} ≥ 当前 dist[${ed.v}]，无需更新。`, 5);
      }
    }
  }
  const unreachable = graph.nodes.length - used.size;
  const status = unreachable === 0
    ? `Dijkstra 完成。源点 ${source} 到各顶点的最短距离已全部确定。`
    : `Dijkstra 完成。源点 ${source} 可达的 ${used.size} 个顶点最短距离已确定；${unreachable} 个不可达顶点距离保持为 ∞。`;
  push(null, null, status, null);
  return frames;
}

export default function createDijkstra(ctx) {
  ctx.stage.innerHTML = `
    <div class="graph-stage">
      <div id="dijkstra-host"></div>
      <div class="graph-aux" id="dijkstra-aux"></div>
    </div>
  `;
  const host = ctx.stage.querySelector("#dijkstra-host");
  const aux = ctx.stage.querySelector("#dijkstra-aux");
  let g = graphs.dijkstra;
  let graphView = new GraphView(host, g);
  let source = g.nodes[0].id;
  let frames = buildDijkstraFrames(source, g);

  const render = (frame) => {
    const used = new Set(frame.used);
    graphView.update({
      nodeClass: (n) => {
        if (n.id === frame.active) return "active";
        if (used.has(n.id)) return "in-tree";
        return "";
      },
      edgeClass: (ed) => {
        if (ed.id === frame.activeEdge) return "active";
        const p = frame.parent[ed.v];
        if (p === ed.u) return "tree";
        return "";
      },
      nodeBadge: (n) => {
        const d = frame.dist[n.id];
        return d === Infinity ? "∞" : String(d);
      },
      radius: 21,
    });
    const table = g.nodes
      .map(
        (n) => `<tr><th>${n.id}</th><td class="${used.has(n.id) ? "done" : ""}">${frame.dist[n.id] === Infinity ? "∞" : frame.dist[n.id]}</td><td>${frame.parent[n.id] || "—"}</td></tr>`
      )
      .join("");
    aux.innerHTML = `
      <div class="aux-block"><span>DIST / PATH</span>
        <table class="graph-table"><tr><th>v</th><th>dist</th><th>path</th></tr>${table}</table>
      </div>
      <div class="aux-block"><span>提示</span><span style="font-size:9px;color:var(--ink-faint)">点击顶点可更换源点</span></div>
    `;
    graphView.onNodeClick = (id) => {
      source = id;
      frames = buildDijkstraFrames(source, g);
      timeline.setFrames(frames);
      ctx.toast(`Dijkstra 源点已切换为 ${id}`);
    };
  };

  const timeline = new Timeline({
    frames,
    onFrame: render,
    onStatus: (s) => ctx.status(s),
    onMetrics: (m) => ctx.metrics(m),
    onCode: (c) => ctx.code(c),
  });

  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_GRAPH,
    format: "顶点列表|有向边列表；边格式 A>B:4，权必须为正整数",
    parse: (raw) => parseGraphSpec(raw, { directed: true, weighted: true }),
    apply: (graph) => {
      g = graph;
      source = g.nodes[0].id;
      graphView = new GraphView(host, g);
      return buildDijkstraFrames(source, g);
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, exampleControls);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => timeline.destroy() };
}
