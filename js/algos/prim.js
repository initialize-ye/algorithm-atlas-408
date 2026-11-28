import { Timeline } from "../lib/timeline.js";
import { graphs, graphIndex } from "../lib/graph.js";
import { GraphView } from "../lib/graphView.js";
import { createExampleControls, parseGraphSpec } from "../lib/exampleInput.js";

const DEFAULT_GRAPH = "A,B,C,D,E,F,G|A-B:4,A-E:2,B-C:5,B-E:3,B-F:6,C-D:3,C-F:4,D-G:2,E-F:1,F-G:7";

export default function createPrim(ctx) {
  ctx.stage.innerHTML = `
    <div class="graph-stage">
      <div id="prim-host"></div>
      <div class="graph-aux" id="prim-aux"></div>
    </div>
  `;
  const host = ctx.stage.querySelector("#prim-host");
  const aux = ctx.stage.querySelector("#prim-aux");
  let g = graphs.weighted;
  let edges = graphIndex(g).edges;
  let graphView = new GraphView(host, g);
  let start = g.nodes[0].id;

  function generate() {
    const frames = [];
    const inTree = new Set([start]);
    const treeEdges = [];
    let total = 0;
    const push = (candidates, status, code, activeEdge = null, activeNode = null) => {
      frames.push({
        inTree: [...inTree],
        treeEdges: [...treeEdges],
        candidates: candidates.map((e) => e.id),
        activeEdge,
        activeNode,
        total,
        status,
        code,
        metrics: [
          { label: "WEIGHT", value: total },
          { label: "VERTICES", value: `${inTree.size}/${g.nodes.length}` },
        ],
      });
    };
    push([], `从顶点 ${start} 开始，最小生成树初始只包含这个顶点。`, 0);
    while (inTree.size < g.nodes.length) {
      const candidates = edges.filter((e) => (inTree.has(e.u) && !inTree.has(e.v)) || (inTree.has(e.v) && !inTree.has(e.u)));
      if (!candidates.length) break;
      push(candidates, `扫描所有从树内连到树外的横切边，权值最小的是 ${Math.min(...candidates.map((e) => e.w))}。`, 5);
      candidates.sort((a, b) => a.w - b.w);
      const chosen = candidates[0];
      const outside = inTree.has(chosen.u) ? chosen.v : chosen.u;
      push(candidates, `选择权值最小的横切边 ${chosen.u}–${chosen.v}（w = ${chosen.w}），把 ${outside} 加入树。`, 5, chosen.id, outside);
      inTree.add(outside);
      treeEdges.push(chosen.id);
      total += chosen.w;
      push([], `顶点 ${outside} 已加入 MST，继续寻找下一条最小横切边。`, 6, chosen.id, outside);
    }
    push([], `最小生成树构造完成，总权值 = ${total}。`, null);
    return frames;
  }

  let frames = generate();

  const render = (frame) => {
    const inTree = new Set(frame.inTree);
    const candidates = new Set(frame.candidates);
    graphView.update({
      nodeClass: (n) => {
        if (n.id === frame.activeNode) return "active";
        if (inTree.has(n.id)) return "in-tree";
        return "";
      },
      edgeClass: (ed) => {
        if (ed.id === frame.activeEdge) return "active";
        if (frame.treeEdges.includes(ed.id)) return "tree";
        if (candidates.has(ed.id)) return "candidate";
        return "";
      },
      radius: 21,
    });
    const candidateText = frame.candidates.length
      ? edges
          .filter((e) => frame.candidates.includes(e.id))
          .sort((a, b) => a.w - b.w)
          .map((e) => `<span class="aux-chip${e.id === frame.activeEdge ? " hot" : ""}">${e.u}–${e.v} · ${e.w}</span>`)
          .join("")
      : `<span class="aux-empty">—</span>`;
    aux.innerHTML = `
      <div class="aux-block"><span>候选横切边</span><div class="aux-chips">${candidateText}</div></div>
      <div class="aux-block"><span>TREE WEIGHT</span><span class="aux-chip cool">${frame.total}</span></div>
      <div class="aux-block"><span>提示</span><span style="font-size:9px;color:var(--ink-faint)">点击顶点可换起点</span></div>
    `;
    graphView.onNodeClick = (id) => {
      start = id;
      frames = generate();
      timeline.setFrames(frames);
      ctx.toast(`Prim 起点已切换为 ${id}`);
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
    format: "顶点列表|连通无向边列表；边格式 A-B:4，权必须为正整数",
    parse: (raw) => parseGraphSpec(raw, { weighted: true, connected: true }),
    apply: (graph) => {
      g = graph;
      edges = graphIndex(g).edges;
      start = g.nodes[0].id;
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
