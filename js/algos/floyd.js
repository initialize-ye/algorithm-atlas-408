import { Timeline } from "../lib/timeline.js";
import { graphs } from "../lib/graph.js";
import { GraphView } from "../lib/graphView.js";
import { createExampleControls, parseMatrixSpec } from "../lib/exampleInput.js";

export const DEFAULT_MATRIX = "0,3,8,∞;∞,0,2,5;∞,∞,0,1;4,∞,∞,0";

export default function createFloyd(ctx) {
  ctx.stage.innerHTML = `
    <div class="floyd-stage">
      <div class="floyd-graph" id="floyd-graph"></div>
      <div class="matrix-wrap">
        <div class="matrix-head"><span>距离矩阵 A</span><span id="floyd-formula">A[i][j] = min(A[i][j], A[i][k] + A[k][j])</span></div>
        <div class="matrix-grid" id="floyd-matrix"></div>
      </div>
    </div>
  `;
  const graphHost = ctx.stage.querySelector("#floyd-graph");
  const matrixHost = ctx.stage.querySelector("#floyd-matrix");
  const formulaEl = ctx.stage.querySelector("#floyd-formula");
  let g = graphs.floyd;
  let graphView = new GraphView(graphHost, g, { radius: 19 });
  let ids = g.nodes.map((n) => n.id);

  function generate() {
    const frames = [];
    const INF = Infinity;
    const A = ids.map((u) => ids.map((v) => (u === v ? 0 : INF)));
    g.edges.forEach((e) => {
      A[ids.indexOf(e.u)][ids.indexOf(e.v)] = e.w;
    });
    let updates = 0;
    const snap = (k = -1, i = -1, j = -1, changed = false, status, code = 0) => {
      frames.push({
        A: A.map((row) => [...row]),
        k, i, j, changed,
        status,
        code,
        metrics: [
          { label: "K", value: k < 0 ? "—" : ids[k] },
          { label: "UPDATE", value: updates },
        ],
      });
    };
    snap(-1, -1, -1, false, "初始距离矩阵：对角线为 0，直接边填权值，其余为 ∞。", 0);
    for (let k = 0; k < ids.length; k++) {
      snap(k, -1, -1, false, `以 ${ids[k]} 作为中转点，检查所有点对 (i, j) 是否能经过它变短。`, 0);
      for (let i = 0; i < ids.length; i++) {
        if (i === k) continue;
        for (let j = 0; j < ids.length; j++) {
          if (j === k || j === i) continue;
          const candidate = A[i][k] + A[k][j];
          const improved = candidate < A[i][j];
          if (improved) {
            A[i][j] = candidate;
            updates++;
          }
          snap(
            k, i, j, improved,
            improved
              ? `A[${ids[i]}][${ids[j]}]：${fmt(A[i][k])} + ${fmt(A[k][j])} = ${candidate}，比原值更小，更新。`
              : `A[${ids[i]}][${ids[j]}]：经过 ${ids[k]} 不会更短，保持原值。`,
            improved ? 4 : 3
          );
        }
      }
    }
    snap(-1, -1, -1, false, `Floyd 完成。所有点对的最短距离已经求出，共更新 ${updates} 次。`, null);
    return frames;
  }
  const fmt = (x) => (x === Infinity ? "∞" : x);

  let frames = generate();

  const render = (frame) => {
    matrixHost.style.setProperty("--matrix-size", String(ids.length));
    graphView.update({
      nodeClass: (n) => (frame.k >= 0 && n.id === ids[frame.k] ? "frontier" : ""),
      edgeClass: (ed) => (ed.u === ids[frame.k] || ed.v === ids[frame.k] ? "candidate" : ""),
      radius: 19,
    });
    let html = `<div class="matrix-corner">i \\ j</div>`;
    ids.forEach((id, j) => {
      html += `<div class="matrix-col-head ${j === frame.k ? "hot" : ""}">${id}</div>`;
    });
    ids.forEach((id, i) => {
      html += `<div class="matrix-row-head ${i === frame.k ? "hot" : ""}">${id}</div>`;
      ids.forEach((_, j) => {
        const v = frame.A[i][j];
        const cls = ["matrix-cell"];
        if (i === frame.k || j === frame.k) cls.push("related");
        if (i === frame.i && j === frame.j) cls.push(frame.changed ? "changed" : "checking");
        html += `<div class="${cls.join(" ")}">${v === Infinity ? "∞" : v}</div>`;
      });
    });
    matrixHost.innerHTML = html;
    formulaEl.textContent = frame.k >= 0
      ? `k = ${ids[frame.k]}  ·  A[${ids[frame.i] ?? "i"}][${ids[frame.j] ?? "j"}]`
      : "A[i][j] = min(A[i][j], A[i][k] + A[k][j])";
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
    initial: DEFAULT_MATRIX,
    format: "2–6 阶有向距离矩阵；分号分隔行，逗号分隔元素，∞ 表示不可达",
    parse: (raw) => parseMatrixSpec(raw, { min: 2, max: 6 }),
    apply: ({ graph }) => {
      g = graph;
      ids = g.nodes.map((n) => n.id);
      graphView = new GraphView(graphHost, g, { radius: 19 });
      return generate();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, exampleControls);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => timeline.destroy() };
}
