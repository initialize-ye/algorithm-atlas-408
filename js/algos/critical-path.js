import { Timeline } from "../lib/timeline.js";
import { graphs, graphIndex } from "../lib/graph.js";
import { GraphView } from "../lib/graphView.js";
import { createExampleControls, parseGraphSpec } from "../lib/exampleInput.js";

const DEFAULT_GRAPH = "v1,v2,v3,v4,v5,v6|v1>v2:3,v1>v3:2,v2>v4:2,v2>v5:3,v3>v4:4,v3>v6:3,v4>v6:2,v5>v6:1";

export function prepareCriticalGraph(graph) {
  const indegree = new Map(graph.nodes.map((n) => [n.id, 0]));
  graph.edges.forEach((e) => indegree.set(e.v, indegree.get(e.v) + 1));
  const queue = graph.nodes.filter((n) => indegree.get(n.id) === 0).map((n) => n.id);
  const topo = [];
  while (queue.length) {
    const v = queue.shift();
    topo.push(v);
    graph.edges.filter((e) => e.u === v).forEach((e) => {
      indegree.set(e.v, indegree.get(e.v) - 1);
      if (indegree.get(e.v) === 0) queue.push(e.v);
    });
  }
  if (topo.length !== graph.nodes.length) return { topo: [], error: "关键路径需要无环有向图" };
  const sources = graph.nodes.filter((n) => !graph.edges.some((e) => e.v === n.id)).map((n) => n.id);
  const sinks = graph.nodes.filter((n) => !graph.edges.some((e) => e.u === n.id)).map((n) => n.id);
  if (sources.length !== 1 || sinks.length !== 1) {
    return { topo: [], error: "AOE 网必须只有一个源点和一个汇点" };
  }
  const reached = new Set([sources[0]]);
  const walk = [sources[0]];
  while (walk.length) {
    const current = walk.pop();
    graph.edges.filter((e) => e.u === current).forEach((e) => {
      if (reached.has(e.v)) return;
      reached.add(e.v);
      walk.push(e.v);
    });
  }
  if (reached.size !== graph.nodes.length) return { topo: [], error: "源点必须可以到达所有事件" };
  return { topo, error: null };
}

export default function createCriticalPath(ctx) {
  ctx.stage.innerHTML = `
    <div class="graph-stage">
      <div id="cp-host"></div>
      <div class="graph-aux" id="cp-aux"></div>
    </div>
  `;
  const host = ctx.stage.querySelector("#cp-host");
  const aux = ctx.stage.querySelector("#cp-aux");
  let g = graphs.aoe;
  let edges = graphIndex(g).edges;
  let graphView = new GraphView(host, g);
  let topo = prepareCriticalGraph(g).topo;

  function generate() {
    const frames = [];
    const ve = Object.fromEntries(g.nodes.map((n) => [n.id, 0]));
    const vl = Object.fromEntries(g.nodes.map((n) => [n.id, Infinity]));
    const push = (active, activeEdge, status, code) => {
      const critical = edges.filter((e) => ve[e.u] === vl[e.v] - e.w && vl[e.v] !== Infinity).map((e) => e.id);
      frames.push({
        ve: { ...ve },
        vl: { ...vl },
        active,
        activeEdge,
        critical,
        status,
        code,
        duration: Math.max(...Object.values(ve)),
        metrics: [
          { label: "CRITICAL", value: critical.length },
          { label: "DURATION", value: Math.max(...Object.values(ve)) },
        ],
      });
    };
    push(null, null, "AOE 网初始化：所有事件的最早发生时间 ve 设为 0，最迟发生时间 vl 暂为 ∞。", 0);
    for (const v of topo) {
      let val = 0;
      for (const e of edges.filter((x) => x.v === v)) val = Math.max(val, ve[e.u] + e.w);
      ve[v] = val;
      push(v, null, `按拓扑序计算 ve(${v}) = max{ ve(前驱) + 活动持续时间 } = ${val}。`, 1);
    }
    push(null, null, `ve 计算完成，工程最早完成时间 = ${Math.max(...Object.values(ve))}。现在按逆拓扑序计算 vl。`, 3);
    for (let idx = topo.length - 1; idx >= 0; idx--) {
      const v = topo[idx];
      const outs = edges.filter((e) => e.u === v);
      let val = outs.length ? Infinity : Math.max(...Object.values(ve));
      for (const e of outs) val = Math.min(val, vl[e.v] - e.w);
      vl[v] = val;
      push(v, null, `逆拓扑计算 vl(${v}) = min{ vl(后继) − 活动时间 } = ${val}。`, 4);
    }
    const critical = edges.filter((e) => ve[e.u] === vl[e.v] - e.w).map((e) => e.id);
    const criticalSet = new Set(critical);
    const source = g.nodes.find((n) => !edges.some((e) => e.v === n.id)).id;
    const path = [source];
    let cursor = source;
    while (true) {
      const next = edges.find((e) => e.u === cursor && criticalSet.has(e.id));
      if (!next) break;
      path.push(next.v);
      cursor = next.v;
    }
    push(null, null, `关键活动满足 e = l（时间余量为 0）。关键路径之一为 ${path.join(" → ")}，长度 ${Math.max(...Object.values(ve))}。`, 6);
    return frames;
  }

  let frames = generate();
  let activityRows = [];
  let eventChips = new Map();

  function rebuildAux() {
    aux.innerHTML = `
      <div class="aux-block" style="max-width:100%"><span>ACTIVITY TABLE</span>
        <table class="graph-table"><thead><tr><th>活动</th><th>边</th><th>e</th><th>l</th><th>l−e</th><th>关键?</th></tr></thead><tbody></tbody></table>
      </div>
      <div class="aux-block"><span>VE / VL</span><div class="aux-chips"></div></div>
    `;
    const body = aux.querySelector("tbody");
    activityRows = edges.map((e) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<th>${e.label}</th><td>${e.u}→${e.v}</td><td></td><td></td><td></td><td></td>`;
      body.appendChild(tr);
      return { edge: e, early: tr.cells[2], late: tr.cells[3], slack: tr.cells[4], state: tr.cells[5] };
    });
    const chipHost = aux.querySelector(".aux-chips");
    eventChips = new Map(g.nodes.map((n) => {
      const chip = document.createElement("span");
      chip.className = "aux-chip";
      chipHost.appendChild(chip);
      return [n.id, chip];
    }));
  }

  const setText = (node, value) => {
    const next = String(value);
    if (node.textContent !== next) node.textContent = next;
  };

  const render = (frame) => {
    const critical = new Set(frame.critical);
    const criticalNodes = new Set();
    edges.filter((e) => critical.has(e.id)).forEach((e) => { criticalNodes.add(e.u); criticalNodes.add(e.v); });
    graphView.update({
      nodeClass: (n) => (n.id === frame.active ? "active" : criticalNodes.has(n.id) ? "in-tree" : ""),
      edgeClass: (ed) => {
        if (ed.id === frame.activeEdge) return "active";
        if (critical.has(ed.id)) return "active";
        return "";
      },
      edgeLabel: (ed) => `${ed.label} / ${ed.w}`,
      nodeBadge: (n) => {
        const v = frame.vl[n.id] === Infinity ? "−" : frame.vl[n.id];
        return `${frame.ve[n.id]}/${v}`;
      },
      radius: 21,
    });
    activityRows.forEach(({ edge, early, late, slack, state }) => {
      const earlyValue = frame.ve[edge.u];
      const lateValue = frame.vl[edge.v] === Infinity ? "−" : frame.vl[edge.v] - edge.w;
      const slackValue = lateValue === "−" ? "−" : lateValue - earlyValue;
      const isCritical = critical.has(edge.id);
      setText(early, earlyValue);
      setText(late, lateValue);
      setText(slack, slackValue);
      setText(state, isCritical ? "关键" : "—");
      state.classList.toggle("done", isCritical);
    });
    eventChips.forEach((chip, id) => {
      const value = `${id}: ${frame.ve[id]}/${frame.vl[id] === Infinity ? "−" : frame.vl[id]}`;
      setText(chip, value);
      chip.classList.toggle("hot", id === frame.active);
      chip.classList.toggle("cool", critical.size > 0);
    });
  };

  rebuildAux();
  const timeline = new Timeline({
    frames,
    onFrame: render,
    onStatus: (s) => ctx.status(s),
    onMetrics: (m) => ctx.metrics(m),
    onCode: (c) => ctx.code(c),
  });

  const parseExample = (raw) => {
    const result = parseGraphSpec(raw, { directed: true, weighted: true });
    if (result.error) return result;
    const prepared = prepareCriticalGraph(result.value);
    if (prepared.error) return { value: null, error: prepared.error };
    return { value: { graph: result.value, topo: prepared.topo }, error: null };
  };
  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_GRAPH,
    format: "顶点列表|AOE 有向边列表；单源单汇无环，边格式 A>B:3",
    parse: parseExample,
    apply: ({ graph, topo: order }) => {
      g = graph;
      g.edges = g.edges.map((e, index) => ({ ...e, label: `a${index + 1}` }));
      edges = graphIndex(g).edges;
      topo = order;
      graphView = new GraphView(host, g);
      rebuildAux();
      return generate();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, exampleControls);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => timeline.destroy() };
}
