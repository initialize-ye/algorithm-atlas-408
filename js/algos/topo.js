import { Timeline } from "../lib/timeline.js";
import { graphs, graphIndex } from "../lib/graph.js";
import { GraphView } from "../lib/graphView.js";
import { createExampleControls, parseGraphSpec } from "../lib/exampleInput.js";

const DEFAULT_GRAPH = "v1,v2,v3,v4,v5,v6|v1>v2,v1>v3,v2>v4,v3>v4,v4>v5,v4>v6,v5>v6";

export default function createTopo(ctx) {
  ctx.stage.innerHTML = `
    <div class="graph-stage">
      <div id="topo-host"></div>
      <div class="graph-aux" id="topo-aux"></div>
    </div>
  `;
  const host = ctx.stage.querySelector("#topo-host");
  const aux = ctx.stage.querySelector("#topo-aux");
  let g = graphs.topo;
  let edges = graphIndex(g).edges;
  let graphView = new GraphView(host, g);

  function generate() {
    const frames = [];
    const indegree = new Map(g.nodes.map((n) => [n.id, 0]));
    edges.forEach((e) => indegree.set(e.v, indegree.get(e.v) + 1));
    const queue = g.nodes.filter((n) => indegree.get(n.id) === 0).map((n) => n.id);
    const output = [];
    const removedEdges = [];
    const push = (active, activeEdge, status, code) => {
      frames.push({
        indegree: Object.fromEntries(indegree),
        queue: [...queue],
        output: [...output],
        active,
        activeEdge,
        removedEdges: [...removedEdges],
        status,
        code,
        metrics: [
          { label: "OUTPUT", value: `${output.length}/${g.nodes.length}` },
          { label: "QUEUE", value: queue.length },
        ],
      });
    };
    push(null, null, `统计入度：${g.nodes.map((n) => `${n.id}=${indegree.get(n.id)}`).join("，")}。入度为 0 的 ${queue.join("、")} 入队。`, 1);
    while (queue.length) {
      const v = queue.shift();
      output.push(v);
      push(v, null, `取出 ${v} 加入拓扑序列。接下来删除它的所有出边，并减少邻接点入度。`, 3);
      for (const ed of edges.filter((e) => e.u === v)) {
        indegree.set(ed.v, indegree.get(ed.v) - 1);
        removedEdges.push(ed.id);
        if (indegree.get(ed.v) === 0) {
          queue.push(ed.v);
          push(v, ed.id, `删除边 ${v}→${ed.v}，${ed.v} 的入度变为 0，入队等待输出。`, 6);
        } else {
          push(v, ed.id, `删除边 ${v}→${ed.v}，${ed.v} 的入度减为 ${indegree.get(ed.v)}，还不能输出。`, 5);
        }
      }
    }
    push(null, null, queue.length === 0 && output.length === g.nodes.length
      ? `拓扑排序完成：${output.join(" → ")}。`
      : "队列为空但仍有顶点未输出，图中存在环。", null);
    return frames;
  }

  let frames = generate();

  const render = (frame) => {
    const outputSet = new Set(frame.output);
    const queueSet = new Set(frame.queue);
    graphView.update({
      nodeClass: (n) => {
        if (n.id === frame.active) return "active";
        if (queueSet.has(n.id)) return "frontier";
        if (outputSet.has(n.id)) return "in-tree";
        return "";
      },
      edgeClass: (ed) => {
        if (ed.id === frame.activeEdge) return "active";
        if (frame.removedEdges.includes(ed.id)) return "rejected";
        return "";
      },
      radius: 21,
    });
    const table = g.nodes
      .map((n) => `<tr><th>${n.id}</th><td class="${outputSet.has(n.id) ? "done" : indegreeClass(frame.indegree[n.id])}">${frame.indegree[n.id]}</td></tr>`)
      .join("");
    aux.innerHTML = `
      <div class="aux-block"><span>QUEUE</span><div class="aux-chips">${frame.queue.length ? frame.queue.map((x) => `<span class="aux-chip cool">${x}</span>`).join("") : `<span class="aux-empty">空</span>`}</div></div>
      <div class="aux-block"><span>输出序列</span><div class="aux-chips">${frame.output.length ? frame.output.map((x) => `<span class="aux-chip">${x}</span>`).join("") : `<span class="aux-empty">—</span>`}</div></div>
      <div class="aux-block"><span>INDEGREE</span><table class="graph-table"><tr>${g.nodes.map((n) => `<th>${n.id}</th>`).join("")}</tr><tr>${g.nodes
        .map((n) => `<td class="${outputSet.has(n.id) ? "done" : frame.indegree[n.id] === 0 ? "hot" : ""}">${frame.indegree[n.id]}</td>`)
        .join("")}</tr></table></div>
    `;
  };
  const indegreeClass = (v) => (v === 0 ? "hot" : "");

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
    format: "顶点列表|有向边列表，例如 A,B,C|A>B,B>C；可输入环观察失败",
    parse: (raw) => parseGraphSpec(raw, { directed: true }),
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
