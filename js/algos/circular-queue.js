import { Timeline, button, completedOps } from "../lib/timeline.js";
import { createExampleControls, createInputError, parseOperationSequence } from "../lib/exampleInput.js";

const CAP = 8;
const DEFAULT_EXAMPLE = "enqueue:15,enqueue:26,enqueue:37,enqueue:48,enqueue:59,enqueue:71,enqueue:82,enqueue:93,dequeue,enqueue:93,enqueue:105";

export default function createQueue(ctx) {
  ctx.stage.innerHTML = `
    <div class="linear-stage">
      <div class="queue-rig">
        <div class="queue-ring-wrap"><svg class="queue-ring" id="queue-ring" viewBox="0 0 340 340" role="img" aria-label="循环队列环形结构"></svg></div>
        <div class="queue-legend"><span><i class="head-dot"></i>队头 front</span><span><i class="tail-dot"></i>队尾 rear − 1</span><span>空格表示空槽</span></div>
      </div>
      <div class="stack-side">
        <div class="big-counter"><span id="queue-count">0</span><small>COUNT / 当前元素</small></div>
        <div class="pointer-note">FRONT <b id="queue-front">0</b></div>
        <div class="pointer-note" style="margin-top:8px">REAR <b id="queue-rear">0</b></div>
        <div class="aux-bar" style="margin-top:24px;display:block">
          <div class="aux-label" style="margin-bottom:7px">最近操作</div>
          <div id="queue-last" style="font-family:var(--font-mono);font-size:10px;color:var(--ink-soft);min-height:20px">—</div>
        </div>
      </div>
    </div>
  `;
  const ring = ctx.stage.querySelector("#queue-ring");
  const countEl = ctx.stage.querySelector("#queue-count");
  const frontEl = ctx.stage.querySelector("#queue-front");
  const rearEl = ctx.stage.querySelector("#queue-rear");
  const lastEl = ctx.stage.querySelector("#queue-last");

  const demoOps = [
    { type: "enqueue", value: 15 },
    { type: "enqueue", value: 26 },
    { type: "enqueue", value: 37 },
    { type: "enqueue", value: 48 },
    { type: "enqueue", value: 59 },
    { type: "enqueue", value: 71 },
    { type: "enqueue", value: 82 },
    { type: "enqueue", value: 93 },
    { type: "dequeue" },
    { type: "enqueue", value: 93 },
    { type: "enqueue", value: 105 },
  ];
  let ops = demoOps.map((op) => ({ ...op }));
  let opStarts = [];

  const generate = () => {
    const frames = [];
    opStarts = [];
    const data = Array(CAP).fill(null);
    let front = 0;
    let rear = 0;
    let count = 0;
    const pushFrame = (last, status, code, extra = {}) => {
      frames.push({
        data: [...data],
        front,
        rear,
        count,
        last,
        status,
        code,
        metrics: [
          { label: "FRONT", value: front },
          { label: "REAR", value: rear },
          { label: "COUNT", value: count },
        ],
        ...extra,
      });
    };
    pushFrame("空队列。front = rear = 0。", "初始化：front = rear = 0，队列为空。", 0);
    ops.forEach((op) => {
      opStarts.push(frames.length);
      if (op.type === "enqueue") {
        if ((rear + 1) % CAP === front) {
          pushFrame("队列已满，入队失败。", `(rear + 1) % ${CAP} == front，队满，EnQueue(${op.value}) 失败。`, 6);
          return;
        }
        data[rear] = op.value;
        const oldRear = rear;
        rear = (rear + 1) % CAP;
        count++;
        pushFrame(`ENQUEUE ${op.value} @ [${oldRear}]`, `入队 ${op.value}：写入 data[${oldRear}]，rear = (${oldRear} + 1) % ${CAP} = ${rear}。`, 8, { active: oldRear });
      } else {
        if (front === rear) {
          pushFrame("队列为空，出队失败。", "front == rear，队空，DeQueue 失败。", 14);
          return;
        }
        const value = data[front];
        data[front] = null;
        const oldFront = front;
        front = (front + 1) % CAP;
        count--;
        pushFrame(`DEQUEUE ${value} ← [${oldFront}]`, `出队：取出 data[${oldFront}] = ${value}，front = (${oldFront} + 1) % ${CAP} = ${front}。`, 15, { active: oldFront });
      }
    });
    return frames;
  };

  let frames = generate();

  const render = (frame) => {
    const cx = 170;
    const cy = 170;
    const r = 112;
    let svg = `
      <circle cx="${cx}" cy="${cy}" r="82" fill="none" stroke="var(--line)" stroke-dasharray="3 5"></circle>
      <text x="${cx}" y="${cy - 13}" class="queue-center">${frame.count === 0 ? "EMPTY" : "COUNT"}</text>
      <text x="${cx}" y="${cy + 20}" class="queue-center big">${frame.count}</text>
      <text x="${cx}" y="${cy + 43}" class="queue-center">front ${frame.front} · rear ${frame.rear}</text>
    `;
    for (let i = 0; i < CAP; i++) {
      const angle = (-90 + i * (360 / CAP)) * (Math.PI / 180);
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      const filled = frame.data[i] !== null;
      const head = frame.count > 0 && i === frame.front;
      const tail = frame.count > 0 && i === ((frame.rear - 1 + CAP) % CAP);
      const cls = ["slot", filled ? "filled" : "", head ? "head" : "", tail ? "tail" : "", frame.active === i ? "just" : ""].filter(Boolean).join(" ");
      svg += `<g class="${cls}">
        <circle cx="${x}" cy="${y}" r="28"></circle>
        <text x="${x}" y="${y - 2}" style="font-size:${filled ? 11 : 14}px">${filled ? frame.data[i] : "·"}</text>
        <text x="${x}" y="${y + 13}" class="idx">[${i}]</text>
      </g>`;
      if (head) {
        svg += `<text x="${x + 34}" y="${y - 25}" style="font-family:var(--font-mono);font-size:8px;fill:var(--red)">front</text>`;
      }
      if (tail) {
        svg += `<text x="${x - 26}" y="${y - 29}" style="font-family:var(--font-mono);font-size:8px;fill:var(--teal)">rear−1</text>`;
      }
    }
    // center arrows toward head and tail
    const headAngle = (-90 + frame.front * (360 / CAP)) * (Math.PI / 180);
    const tailIndex = (frame.rear - 1 + CAP) % CAP;
    const tailAngle = (-90 + tailIndex * (360 / CAP)) * (Math.PI / 180);
    if (frame.count > 0) {
      svg += `<path d="M ${cx + Math.cos(headAngle) * 72} ${cy + Math.sin(headAngle) * 72} L ${cx + Math.cos(headAngle) * 82} ${cy + Math.sin(headAngle) * 82}" stroke="var(--red)" stroke-width="1.5" marker-end="url(#arrHead)"/>`;
      svg += `<path d="M ${cx + Math.cos(tailAngle) * 72} ${cy + Math.sin(tailAngle) * 72} L ${cx + Math.cos(tailAngle) * 82} ${cy + Math.sin(tailAngle) * 82}" stroke="var(--teal)" stroke-width="1.5"/>`;
    }
    svg += `<defs><marker id="arrHead" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="var(--red)"/></marker></defs>`;
    ring.innerHTML = svg;
    countEl.textContent = frame.count;
    frontEl.textContent = frame.front;
    rearEl.textContent = frame.rear;
    lastEl.textContent = frame.last;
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
  input.value = "33";
  input.setAttribute("aria-label", "入队数值");
  const inputError = createInputError(input, ctx.toast);

  function performOp(op) {
    const prefix = ops.slice(0, completedOps(opStarts, timeline.index));
    if (prefix.length >= 30) { ctx.toast("最多保留 30 步操作，请先恢复示例"); return; }
    ops = [...prefix, op];
    frames = generate();
    const start = opStarts[prefix.length] ?? frames.length - 1;
    timeline.setFrames(frames);
    timeline.seek(start);
    timeline.play(false);
  }

  const enqueueBtn = button("入队", {
    iconName: "plus",
    onClick: () => {
      if (input.value.trim() === "") { inputError.fail("请输入一个数字"); return; }
      const v = Number(input.value);
      if (!Number.isSafeInteger(v)) { inputError.fail("入队数值必须是有限整数"); return; }
      inputError.clear();
      performOp({ type: "enqueue", value: v });
    },
  });

  const dequeueBtn = button("出队", {
    iconName: "minus",
    onClick: () => performOp({ type: "dequeue" }),
  });

  const clearBtn = button("清空", {
    iconName: "trash",
    onClick: () => {
      ops = [];
      frames = generate();
      timeline.setFrames(frames);
      timeline.seek(frames.length - 1);
      ctx.toast("已清空队列与操作历史");
    },
  });

  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_EXAMPLE,
    format: "操作序列，例如 enqueue:12,dequeue,enqueue:26；最多 30 步",
    parse: (raw) => parseOperationSequence(raw, { enqueue: true, dequeue: false }),
    apply: (nextOps) => {
      ops = nextOps;
      return generate();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, [input, inputError.errorEl, enqueueBtn, dequeueBtn, clearBtn, ...exampleControls]);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => timeline.destroy() };
}
