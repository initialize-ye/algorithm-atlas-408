import { Timeline } from "../lib/timeline.js";
import { graphs, graphIndex } from "../lib/graph.js";
import { GraphView } from "../lib/graphView.js";
import { createExampleControls, parseGraphSpec } from "../lib/exampleInput.js";

const DEFAULT_GRAPH = "A,B,C,D,E,F,G|A-B:4,A-E:2,B-C:5,B-E:3,B-F:6,C-D:3,C-F:4,D-G:2,E-F:1,F-G:7";

export default function createKruskal(ctx) {
  ctx.stage.innerHTML = `
    <div class="graph-stage">
      <div id="kruskal-host"></div>
      <div class="graph-aux" id="kruskal-aux"></div>
    </div>
  `;
  const host = ctx.stage.querySelector("#kruskal-host");
  const aux = ctx.stage.querySelector("#kruskal-aux");
  let g = graphs.weighted;
  let edges = graphIndex(g).edges;
  let graphView = new GraphView(host, g);

  function generate() {
    const frames = [];
    const sorted = [...edges].sort((a, b) => a.w - b.w);
    const parent = new Map(g.nodes.map((n) => [n.id, n.id]));
    const find = (x) => {
      while (parent.get(x) !== x) {
        parent.set(x, parent.get(parent.get(x)));
        x = parent.get(x);
      }
      return x;
    };
    const union = (a, b) => parent.set(find(a), find(b));
    const accepted = [];
    const rejected = [];
    let total = 0;
    const push = (status, code, activeEdge = null) => {
      frames.push({
        sorted: sorted.map((e) => e.id),
        accepted: [...accepted],
        rejected: [...rejected],
        activeEdge,
        total,
        status,
        code,
        metrics: [
          { label: "EDGES", value: `${accepted.length}/${g.nodes.length - 1}` },
          { label: "WEIGHT", value: total },
        ],
      });
    };
    push(`把 ${sorted.length} 条边按权值从小到大排序，准备逐条检查。`, 0);
    for (const ed of sorted) {
      push(`取出当前最小边 ${ed.u}–${ed.v}（w = ${ed.w}），检查两端是否已在同一连通分量。`, 2, ed.id);
      if (find(ed.u) !== find(ed.v)) {
        union(ed.u, ed.v);
        accepted.push(ed.id);
        total += ed.w;
        push(`两端不在同一集合，接受这条边并合并集合。当前 MST 权值 = ${total}。`, 5, ed.id);
        if (accepted.length === g.nodes.length - 1) break;
      } else {
        rejected.push(ed.id);
        push(`两端已连通，加入 ${ed.u}–${ed.v} 会成环，因此舍弃。`, 4, ed.id);
      }
    }
    push(`Kruskal 完成，共选 ${accepted.length} 条边，总权值 = ${total}。`, null);
    return frames;
  }

  let frames = generate();

  const render = (frame) => {
    const accepted = new Set(frame.accepted);
    const rejected = new Set(frame.rejected);
    graphView.update({
      nodeClass: () => "",
      edgeClass: (ed) => {
        if (ed.id === frame.activeEdge) return accepted.has(ed.id) ? "tree" : rejected.has(ed.id) ? "rejected" : "candidate";
        if (accepted.has(ed.id)) return "tree";
        if (rejected.has(ed.id)) return "rejected";
        return "";
      },
      radius: 21,
    });
    const sortedEdges = frame.sorted.map((id) => edges.find((e) => e.id === id));
    aux.innerHTML = `
      <div class="aux-block" style="max-width:100%"><span>SORTED EDGES</span><div class="aux-chips">${sortedEdges
        .map((e) => {
          const state = accepted.has(e.id) ? "cool" : rejected.has(e.id) ? "dim" : e.id === frame.activeEdge ? "hot" : "";
          return `<span class="aux-chip ${state}" style="${state === "dim" ? "opacity:.35;text-decoration:line-through" : ""}">${e.u}–${e.v}·${e.w}</span>`;
        })
        .join("")}</div></div>
      <div class="aux-block"><span>TREE WEIGHT</span><span class="aux-chip cool">${frame.total}</span></div>
    `;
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
    format: "顶点列表|连通无向边列表；边格式 A-B:4，权必须为正整数",
    parse: (raw) => parseGraphSpec(raw, { weighted: true, connected: true }),
    apply: (graph) => {
      g = graph;
      edges = graphIndex(g).edges;
      graphView = new GraphView(host, g);
      return generate();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, exampleControls);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => timeline.destroy() };
}
