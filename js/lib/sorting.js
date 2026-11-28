import { Timeline, button } from "./timeline.js";
import { sharedValues, setSharedValues, newSharedValues } from "./sortDataset.js";
import { parseIntegerTokens } from "./integerInput.js";

const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const DEFAULT_EXAMPLE = "42,17,8,31,5,23,61,12,39";

const STATE_PRIORITY = {
  sorted: 5,
  pivot: 4,
  compare: 3,
  active: 2,
  dim: 1,
  "": 0,
};

export class SortingLab {
  constructor(ctx, kind) {
    this.ctx = ctx;
    this.kind = kind;
    this.n = 12;
    this.values = this.makeValues();
    this.comparisons = 0;
    this.moves = 0;
    this.renderShell();
    this.frames = this.generate();
    this.timeline = new Timeline({
      frames: this.frames,
      onFrame: (frame) => this.render(frame),
      onStatus: (text) => ctx.status(text),
      onMetrics: (items) => ctx.metrics(items),
      onCode: (line) => ctx.code(line),
    });

    const shuffleBtn = button("随机数据", {
      iconName: "shuffle",
      onClick: () => this.resetData(),
      title: "生成一组新的随机数据",
    });

    const sizeSeg = document.createElement("div");
    sizeSeg.className = "seg";
    this.sizeSeg = sizeSeg;
    [8, 12, 16].forEach((size) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = String(size);
      b.className = size === this.n ? "active" : "";
      b.setAttribute("aria-pressed", size === this.n ? "true" : "false");
      b.title = `${size} 个元素`;
      b.addEventListener("click", () => {
        if (this.n === size) return;
        sizeSeg.querySelectorAll("button").forEach((x) => {
          x.classList.toggle("active", x === b);
          x.setAttribute("aria-pressed", x === b ? "true" : "false");
        });
        this.resizeTo(size);
      });
      sizeSeg.appendChild(b);
    });

    const customInput = document.createElement("input");
    customInput.className = "text-input custom-data";
    this.customInput = customInput;
    customInput.type = "text";
    customInput.value = this.values.join(",");
    customInput.placeholder = "自定义：42,17,8";
    customInput.title = "用逗号分隔多个不同的数字，4–20 个";
    customInput.setAttribute("aria-label", "自定义排序数据");
    const errorId = `sort-error-${kind}`;
    customInput.setAttribute("aria-describedby", errorId);
    customInput.dataset.exampleInput = "";
    const errorEl = document.createElement("span");
    errorEl.className = "example-error";
    errorEl.id = errorId;
    errorEl.role = "alert";
    errorEl.hidden = true;
    const markInvalid = (bad, message = "") => {
      customInput.classList.toggle("is-invalid", bad);
      customInput.setAttribute("aria-invalid", bad ? "true" : "false");
      errorEl.textContent = bad ? message : "";
      errorEl.hidden = !bad;
    };
    customInput.addEventListener("input", () => markInvalid(false));
    const applyCustom = () => {
      const allowNegative = this.kind !== "radix";
      const { values: vals, error } = parseIntegerTokens(customInput.value, { nonNegative: !allowNegative });
      if (error) {
        markInvalid(true, error);
        ctx.toast(error);
        customInput.focus({ preventScroll: true });
        return;
      }
      const unique = [...new Set(vals)];
      if (unique.length < 4 || unique.length > 20 || unique.length !== vals.length) {
        const message = allowNegative
          ? "请输入 4–20 个不重复的有限整数，用逗号分隔"
          : "基数排序需要非负整数（不支持小数），请输入 4–20 个不重复的非负整数";
        markInvalid(true, message);
        ctx.toast(message);
        customInput.focus({ preventScroll: true });
        return;
      }
      markInvalid(false);
      this.n = unique.length;
      this.values = unique;
      this.customInput.value = unique.join(",");
      // 能共享（非负整数）就发布给其它排序算法，无法共享时明确告知原因。
      const shared = setSharedValues(unique);
      this.setSizeSelection();
      this.buildBars();
      this.frames = this.generate();
      this.timeline.setFrames(this.frames);
      ctx.toast(
        shared
          ? `已应用 ${unique.length} 个自定义数据，其他排序算法已同步为同一组数`
          : `已应用 ${unique.length} 个自定义数据（含负数，仅本算法生效；基数排序需非负整数）`
      );
    };
    const customBtn = button("应用", { onClick: applyCustom });
    customInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      applyCustom();
    });

    const resetBtn = button("恢复示例", {
      iconName: "reset",
      onClick: () => {
        const values = DEFAULT_EXAMPLE.split(",").map(Number);
        customInput.value = DEFAULT_EXAMPLE;
        markInvalid(false);
        this.n = values.length;
        this.values = values;
        setSharedValues(values);
        this.setSizeSelection();
        this.buildBars();
        this.frames = this.generate();
        this.timeline.setFrames(this.frames);
        ctx.toast("已恢复默认排序示例");
      },
    });

    this.onResize = () => this.layoutBars();
    window.addEventListener("resize", this.onResize);

    this.timeline.mount(this.ctx.controls, [shuffleBtn, sizeSeg, customInput, customBtn, resetBtn, errorEl]);
    this.ctx.setTimeline(this.timeline);
    this.timeline._render();
    this.destroy = () => {
      window.removeEventListener("resize", this.onResize);
      this.timeline.destroy();
    };
  }

  makeValues() {
    // 8 种排序算法共用同一组数：切换到另一种排序即可直接对照同一批数据。
    this.values = sharedValues(this.n);
    this.n = this.values.length;
    return this.values;
  }

  setSizeSelection() {
    if (!this.sizeSeg) return;
    [...this.sizeSeg.querySelectorAll("button")].forEach((b) => {
      const on = Number(b.textContent) === this.n;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  syncCustomInput() {
    if (this.customInput) this.customInput.value = this.values.join(",");
  }

  renderShell() {
    this.ctx.stage.innerHTML = `
      <div class="bar-chart" id="bar-chart"></div>
      <div class="pointer-row" id="pointer-row"></div>
      <div class="sort-aux" id="sort-aux"></div>
    `;
    this.chart = this.ctx.stage.querySelector("#bar-chart");
    this.pointerRow = this.ctx.stage.querySelector("#pointer-row");
    this.aux = this.ctx.stage.querySelector("#sort-aux");
    this.buildBars();
  }

  buildBars() {
    this.chart.innerHTML = "";
    this.pointerRow.innerHTML = "";
    this.chart.style.setProperty("--n", this.values.length);
    // 正数场景仍等价于 v/(max*1.08)，同时把负数/零/极大值归一化到合法百分比。
    const absMax = Math.max(0, ...this.values.map(Math.abs));
    const base = absMax || 1; // 全 0 时给一个非零基准
    const padded = base * 1.08;
    this.scale = Number.isFinite(padded) ? padded : base; // 避免 1.7e308 * 1.08 溢出成 Infinity
    this.baseline = Math.min(...this.values, 0) / this.scale; // 归一化后 ∈ [-1, 0]，避免大数相减溢出
    // One stable DOM element per POSITION (index), not per value.
    // 按「位置」建固定列：挖坑类算法（插入/Shell/堆/快排）的中间态会产生重复值
    // 和暂时被缓存覆盖的值，按值映射会导致列重叠 / 空缺 / 残影，与真实数组快照不一致。
    this.barCols = [];
    this.lastValue = new Map();
    this.values.forEach((v, i) => {
      const col = document.createElement("div");
      col.className = "bar-col";
      col.dataset.index = String(i);
      col.innerHTML = `<span class="bar-value">${v}</span><div class="bar" style="height:${this._barHeight(v)}%"></div><span class="bar-index">${i}</span>`;
      this.chart.appendChild(col);
      this.barCols.push(col);
    });
    this.values.forEach(() => {
      const slot = document.createElement("div");
      slot.className = "pointer-slot";
      this.pointerRow.appendChild(slot);
    });
    this.layoutBars();
  }

  _barHeight(v) {
    // 先按 scale 归一化再相减：分母 1 - baseline ∈ [1, 2]，结果恒在 [0, 100]。
    return ((v / this.scale - this.baseline) / (1 - this.baseline)) * 100;
  }

  layoutBars() {
    if (!this.chart || !this.barCols) return;
    const n = this.values.length;
    const gap = 7;
    const width = this.chart.clientWidth || 600;
    this.barGap = gap;
    this.barSlot = Math.max(8, (width - 8 - (n - 1) * gap) / n);
    this.chart.classList.toggle("compact-values", this.barSlot < 72 && this.values.some((v) => String(v).length > 6));
    this.barCols.forEach((col) => {
      col.style.width = `${this.barSlot}px`;
    });
    if (this.timeline?.frame) this.render(this.timeline.frame);
  }

  resetData() {
    this.timeline.pause();
    // 生成并发布新数据：其它排序算法会立即跟随同一组数，方便横向对照。
    this.values = newSharedValues(this.n);
    this.n = this.values.length;
    this.syncCustomInput();
    this.buildBars();
    this.frames = this.generate();
    this.timeline.setFrames(this.frames);
    this.ctx.toast(`已生成新数据：${this.values.join(", ")}`);
  }

  /** 调整元素个数：保留原有数据（不够则补齐、超出则截断），避免换个数就把对照组丢了。 */
  resizeTo(size) {
    this.timeline.pause();
    const prev = this.values;
    if (prev.length === size) {
      this.setSizeSelection();
      this.syncCustomInput();
      return;
    }
    let next = prev.slice(0, size);
    if (next.length < size) {
      const set = new Set(next);
      while (next.length < size) {
        const v = 8 + Math.floor(Math.random() * 92);
        if (!set.has(v)) { set.add(v); next.push(v); }
      }
    }
    this.n = size;
    this.values = next;
    setSharedValues(next);
    this.syncCustomInput();
    this.setSizeSelection();
    this.buildBars();
    this.frames = this.generate();
    this.timeline.setFrames(this.frames);
    this.ctx.toast(`已调整为 ${size} 个元素：${next.join(", ")}`);
  }

  resetCounters() {
    this.comparisons = 0;
    this.moves = 0;
    this.frames = [];
  }

  metric(label) {
    return [
      { label: "COMPARE", value: this.comparisons },
      { label: label || "MOVES", value: this.moves },
    ];
  }

  snap({ arr, states, pointers = {}, status, code, swapLabel = "SWAP", aux = null }) {
    this.frames.push({
      arr: [...arr],
      states: states ? [...states] : Array(arr.length).fill(""),
      pointers,
      status,
      code,
      metrics: this.metric(swapLabel),
      aux,
    });
  }

  tempAux(value) {
    const items = Array.isArray(value) ? value : [value];
    return `<div class="aux-block"><span>TEMP</span><div class="aux-chips">${
      items.length
        ? items.map((v) => `<span class="aux-chip">${v}</span>`).join("")
        : `<span class="aux-empty">—</span>`
    }</div></div>`;
  }

  render(frame) {
    // 按位置渲染：每一列对应固定的数组下标 i，展示 frame.arr[i] 的值。
    // 挖坑类算法中间态会令某位置的值被覆盖（temp 缓存）或与邻位相等（a[j+1]=a[j]），
    // 按位置映射能忠实呈现真实数组快照，避免按值映射造成的重叠 / 空缺 / 残影。
    this.barCols.forEach((col, i) => {
      const v = frame.arr[i];
      if (v === undefined) { col.style.opacity = "0"; return; }
      col.style.opacity = "1";
      const bar = col.querySelector(".bar");
      const label = col.querySelector(".bar-value");
      const indexLabel = col.querySelector(".bar-index");
      bar.style.height = `${this._barHeight(v)}%`;
      label.textContent = v;
      label.title = String(v);
      label.setAttribute("aria-label", String(v));
      indexLabel.textContent = i;
      col.style.transform = `translateX(${i * (this.barSlot + this.barGap)}px)`;
      // 当某位置的值发生变化（被覆盖/后移/回填）时，做一个轻微的上抬动画提示该格被写入。
      const prevValue = this.lastValue.get(i);
      if (!motionQuery.matches && prevValue !== undefined && prevValue !== v) {
        bar.animate(
          [
            { transform: "translateY(0)" },
            { transform: "translateY(-18px)", offset: 0.42 },
            { transform: "translateY(0)" },
          ],
          { duration: 560, easing: "cubic-bezier(.22, 1, .36, 1)" }
        );
      }
      this.lastValue.set(i, v);
      const state = frame.states[i] || "";
      col.className = `bar-col${state ? ` is-${state}` : ""}`;
    });
    // pointer labels
    const byIndex = {};
    Object.entries(frame.pointers || {}).forEach(([name, idx]) => {
      if (idx === null || idx === undefined || idx < 0) return;
      (byIndex[idx] ||= []).push(name);
    });
    [...this.pointerRow.children].forEach((slot, i) => {
      slot.textContent = byIndex[i] ? byIndex[i].join(" ") : "";
    });
    // aux (radix buckets / heap)
    if (frame.aux) {
      this.aux.innerHTML = frame.aux;
    } else {
      this.aux.innerHTML = "";
    }
  }

  generate() {
    switch (this.kind) {
      case "insertion": return this.genInsertion();
      case "shell": return this.genShell();
      case "bubble": return this.genBubble();
      case "quick": return this.genQuick();
      case "selection": return this.genSelection();
      case "heap": return this.genHeap();
      case "merge": return this.genMerge();
      case "radix": return this.genRadix();
      default: return this.genBubble();
    }
  }

  initFrame(text) {
    // 首帧报出实际数据：数据一变，学生立刻知道「我现在看的是哪一组数」，
    // 否则换数据后认知锚点就断了（且无法与其它排序算法对照同一组数）。
    const shown = this.values.join(", ");
    return this.frames.push({
      arr: [...this.values],
      states: Array(this.values.length).fill(""),
      pointers: {},
      status: `${text} 当前数据：${shown}`,
      code: 0,
      metrics: this.metric("MOVES"),
      aux: null,
    });
  }

  doneFrame(arr) {
    this.frames.push({
      arr: [...arr],
      states: arr.map(() => "sorted"),
      pointers: {},
      status: `排序完成。共比较 ${this.comparisons} 次，移动/交换 ${this.moves} 次。`,
      code: null,
      metrics: this.metric("MOVES"),
      aux: null,
    });
  }

  /* ---- insertion ---- */
  genInsertion() {
    this.resetCounters();
    const a = [...this.values];
    const n = a.length;
    this.initFrame("初始序列。把第 1 个元素视为已排序，从第 2 个元素开始逐个插入。");
    this.frames[0].states = a.map((_, i) => (i === 0 ? "sorted" : "dim"));
    this.frames[0].pointers = { 0: 0 };
    for (let i = 1; i < n; i++) {
      const temp = a[i];
      const states = Array(n).fill("");
      for (let k = 0; k < i; k++) states[k] = "sorted";
      states[i] = "compare";
      this.snap({
        arr: a,
        states,
        pointers: { i },
        status: `取出 A[${i}] = ${temp}，在左侧有序区中向前寻找插入位置。`,
        code: 3,
        swapLabel: "MOVES",
        aux: this.tempAux(temp),
      });
      let j = i - 1;
      while (j >= 0) {
        this.comparisons++;
        if (a[j] <= temp) {
          this.snap({
            arr: a,
            states: states.map((s, k) => (k === j + 1 ? "compare" : k <= i ? "sorted" : "")),
            pointers: { j, temp: i },
            status: `A[${j}] = ${a[j]} ≤ ${temp}，停止移动，准备插入。`,
            code: 4,
            swapLabel: "MOVES",
            aux: this.tempAux(temp),
          });
          break;
        }
        a[j + 1] = a[j];
        this.moves++;
        this.snap({
          arr: a,
          states: states.map((s, k) => (k === j + 1 ? "active" : k <= i ? "sorted" : "")),
          pointers: { j, i },
          status: `A[${j}] = ${a[j]} > ${temp}，后移一位，腾出插入位置。`,
          code: 5,
          swapLabel: "MOVES",
          aux: this.tempAux(temp),
        });
        j--;
      }
      a[j + 1] = temp;
      if (j + 1 !== i) this.moves++;
      const doneStates = Array(n).fill("");
      for (let k = 0; k <= i; k++) doneStates[k] = "sorted";
      this.snap({
        arr: a,
        states: doneStates,
        pointers: { i: j + 1 },
        status: `将 ${temp} 插入到下标 ${j + 1}，前 ${i + 1} 个元素已经有序。`,
        code: 6,
        swapLabel: "MOVES",
        aux: this.tempAux(temp),
      });
    }
    this.doneFrame(a);
    return this.frames;
  }

  /* ---- shell ---- */
  genShell() {
    this.resetCounters();
    const a = [...this.values];
    const n = a.length;
    this.initFrame("初始序列。按增量 d 分组，对每组分别做直接插入排序。");
    for (let d = Math.floor(n / 2); d >= 1; d = Math.floor(d / 2)) {
      for (let i = d; i < n; i++) {
        const temp = a[i];
        const states = Array(n).fill("dim");
        for (let k = 0; k < n; k++) if (k % d === i % d) states[k] = "compare";
        states[i] = "active";
        this.snap({
          arr: a,
          states,
          pointers: { i, d: null },
          status: `增量 d = ${d}，处理下标 ${i}（值 ${temp}）所在的子序列。`,
          code: 3,
          swapLabel: "MOVES",
        });
        let j = i - d;
        while (j >= 0) {
          this.comparisons++;
          if (a[j] <= temp) break;
          a[j + d] = a[j];
          this.moves++;
          this.snap({
            arr: a,
            states: states.map((s, k) => (k === j + d ? "active" : s)),
            pointers: { j, i },
            status: `同组元素 A[${j}] = ${a[j]} > ${temp}，向后移动 d = ${d} 位。`,
            code: 6,
            swapLabel: "MOVES",
          });
          j -= d;
        }
        if (j + d !== i) {
          a[j + d] = temp;
          this.moves++;
        }
        this.snap({
          arr: a,
          states: states.map((s, k) => (k === j + d ? "compare" : s)),
          pointers: { i: j + d },
          status: j + d === i
            ? `下标 ${i} 在本组已有序，无需移动。`
            : `将 ${temp} 放回下标 ${j + d}，本组局部有序。`,
          code: j + d === i ? 3 : 7,
          swapLabel: "MOVES",
        });
      }
    }
    this.doneFrame(a);
    return this.frames;
  }

  /* ---- bubble ---- */
  genBubble() {
    this.resetCounters();
    const a = [...this.values];
    const n = a.length;
    this.initFrame("初始序列。每趟从左到右比较相邻元素，把较大的元素交换到右侧。");
    const sorted = new Set();
    for (let i = 0; i < n - 1; i++) {
      let flag = false;
      for (let j = 0; j < n - 1 - i; j++) {
        this.comparisons++;
        const states = Array(n).fill("");
        sorted.forEach((k) => (states[k] = "sorted"));
        states[j] = "compare";
        states[j + 1] = "compare";
        this.snap({
          arr: a,
          states,
          pointers: { j, "j+1": j + 1 },
          status: `比较 A[${j}] = ${a[j]} 与 A[${j + 1}] = ${a[j + 1]}。`,
          code: 4,
        });
        if (a[j] > a[j + 1]) {
          [a[j], a[j + 1]] = [a[j + 1], a[j]];
          this.moves++;
          const states2 = Array(n).fill("");
          sorted.forEach((k) => (states2[k] = "sorted"));
          states2[j] = "active";
          states2[j + 1] = "active";
          this.snap({
            arr: a,
            states: states2,
            pointers: { j, "j+1": j + 1 },
            status: `逆序，交换 ${a[j + 1]} 与 ${a[j]}。`,
            code: 5,
          });
          flag = true;
        }
      }
      sorted.add(n - 1 - i);
      const states = Array(n).fill("");
      sorted.forEach((k) => (states[k] = "sorted"));
      this.snap({
        arr: a,
        states,
        pointers: {},
        status: `第 ${i + 1} 趟结束，${a[n - 1 - i]} 已经归位。`,
        code: 3,
      });
      if (!flag) {
        this.snap({
          arr: a,
          states: Array(n).fill("sorted"),
          pointers: {},
          status: "本趟没有发生交换，序列已经有序，提前结束。",
          code: 8,
        });
        break;
      }
    }
    this.doneFrame(a);
    return this.frames;
  }

  /* ---- quick ---- */
  genQuick() {
    this.resetCounters();
    const a = [...this.values];
    const n = a.length;
    const fixed = new Set();
    this.initFrame("初始序列。选择区间第一个元素为基准，把区间划分为左右两部分。");
    const rec = (low, high) => {
      if (low > high) return;
      if (low === high) {
        fixed.add(low);
        return;
      }
      const pivot = a[low];
      const baseStates = Array(n).fill("dim");
      for (let k = low; k <= high; k++) baseStates[k] = "";
      baseStates[low] = "pivot";
      fixed.forEach((k) => (baseStates[k] = "sorted"));
      this.snap({
        arr: a,
        states: baseStates,
        pointers: { low, high },
        status: `处理区间 [${low}, ${high}]，选择基准 pivot = ${pivot}。`,
        code: 1,
      });
      let i = low;
      let j = high;
      while (i < j) {
        while (i < j) {
          this.comparisons++;
          if (a[j] < pivot) break;
          const st = baseStates.slice();
          st[j] = "compare";
          this.snap({
            arr: a,
            states: st,
            pointers: { i, j, pivot: low },
            status: `从右向左：A[${j}] = ${a[j]} ≥ ${pivot}，继续左移。`,
            code: 3,
          });
          j--;
        }
        if (i < j) {
          a[i] = a[j];
          this.moves++;
          const st = baseStates.slice();
          st[i] = "active";
          this.snap({
            arr: a,
            states: st,
            pointers: { i, j, pivot: low },
            status: `A[${j}] = ${a[j]} < ${pivot}，把它移到左端空位 i = ${i}。`,
            code: 4,
          });
        }
        while (i < j) {
          this.comparisons++;
          if (a[i] > pivot) break;
          const st = baseStates.slice();
          st[i] = "compare";
          this.snap({
            arr: a,
            states: st,
            pointers: { i, j, pivot: low },
            status: `从左向右：A[${i}] = ${a[i]} ≤ ${pivot}，继续右移。`,
            code: 5,
          });
          i++;
        }
        if (i < j) {
          a[j] = a[i];
          this.moves++;
          const st = baseStates.slice();
          st[j] = "active";
          this.snap({
            arr: a,
            states: st,
            pointers: { i, j, pivot: low },
            status: `A[${i}] = ${a[i]} > ${pivot}，把它移到右端空位 j = ${j}。`,
            code: 6,
          });
        }
      }
      a[i] = pivot;
      this.moves++;
      fixed.add(i);
      const st = Array(n).fill("dim");
      for (let k = low; k <= high; k++) st[k] = "";
      fixed.forEach((k) => (st[k] = "sorted"));
      st[i] = "pivot";
      this.snap({
        arr: a,
        states: st,
        pointers: { i },
        status: `基准 ${pivot} 归位到下标 ${i}。左侧都不大于它，右侧都不小于它。`,
        code: 8,
      });
      rec(low, i - 1);
      rec(i + 1, high);
    };
    rec(0, n - 1);
    this.doneFrame(a);
    return this.frames;
  }

  /* ---- selection ---- */
  genSelection() {
    this.resetCounters();
    const a = [...this.values];
    const n = a.length;
    this.initFrame("初始序列。每趟从未排序区选择最小元素，与未排序区首位交换。");
    for (let i = 0; i < n - 1; i++) {
      let min = i;
      for (let j = i + 1; j < n; j++) {
        this.comparisons++;
        const states = Array(n).fill("dim");
        for (let k = 0; k < i; k++) states[k] = "sorted";
        for (let k = i; k < n; k++) states[k] = "";
        states[min] = "pivot";
        states[j] = "compare";
        this.snap({
          arr: a,
          states,
          pointers: { min, j },
          status: `比较 A[${j}] = ${a[j]} 与当前最小值 A[${min}] = ${a[min]}。`,
          code: 4,
        });
        if (a[j] < a[min]) min = j;
      }
      if (min !== i) {
        [a[i], a[min]] = [a[min], a[i]];
        this.moves++;
        const states = Array(n).fill("dim");
        for (let k = 0; k <= i; k++) states[k] = "sorted";
        states[i] = "active";
        states[min] = "active";
        this.snap({
          arr: a,
          states,
          pointers: { i, min },
          status: `交换 A[${i}] 与 A[${min}]，${a[i]} 就位。`,
          code: 5,
        });
      } else {
        const states = Array(n).fill("dim");
        for (let k = 0; k <= i; k++) states[k] = "sorted";
        this.snap({
          arr: a,
          states,
          pointers: { i },
          status: `A[${i}] 已经是最小值，无需交换。`,
          code: 5,
        });
      }
    }
    this.doneFrame(a);
    return this.frames;
  }

  /* ---- heap ---- */
  heapAdjust(a, k, len, statesBase, phase) {
    const temp = a[k];
    const startK = k;
    const st0 = statesBase.slice();
    st0[k] = "active";
    this.snap({
      arr: a,
      states: st0,
      pointers: { k },
      status: `${phase}：调整以 A[${k}] = ${temp} 为根的子树。`,
      code: 1,
    });
    // i 必须随 k 一起更新：若孩子 i+1 上移，k 变为 i+1，下一层左孩子应为 2*k+1。
    // 若仍用旧 i 计算，会跳过一层，导致大根堆重建不完整、最终序列非升序。
    for (let i = 2 * k + 1; i < len; ) {
      // 一次下沉通常比较两个孩子，再与 temp 比较；这里按实际比较次数累计。
      this.comparisons += i + 1 < len ? 2 : 1;
      let larger = i;
      if (i + 1 < len && a[i + 1] > a[i]) larger = i + 1;
      const st = statesBase.slice();
      st[k] = "compare";
      st[i] = "compare";
      if (larger !== i) st[larger] = "pivot";
      this.snap({
        arr: a,
        states: st,
        pointers: { k, child: larger },
        status: `比较孩子 A[${i}] = ${a[i]}${i + 1 < len ? ` 与 A[${i + 1}] = ${a[i + 1]}` : ""}，较大者是 ${a[larger]}。`,
        code: 3,
      });
      if (temp >= a[larger]) break;
      // parent 是上移前的位置：这一帧展示“孩子移到父结点”，指针应落在该帧发生时的位置。
      const parent = k;
      a[parent] = a[larger];
      this.moves++;
      const st2 = statesBase.slice();
      st2[parent] = "active";
      st2[larger] = "active";
      this.snap({
        arr: a,
        states: st2,
        pointers: { k: parent, child: larger },
        status: `孩子 ${a[larger]} 更大，从位置 ${larger} 上移到父结点位置 ${parent}。`,
        code: 5,
      });
      k = larger;
      i = 2 * k + 1;
    }
    a[k] = temp;
    if (k !== startK) this.moves++;
    const st3 = statesBase.slice();
    st3[k] = "compare";
    this.snap({
      arr: a,
      states: st3,
      pointers: { k },
      status: `将 ${temp} 放到最终位置 ${k}，子树调整完成。`,
      code: 7,
    });
  }

  genHeap() {
    this.resetCounters();
    const a = [...this.values];
    const n = a.length;
    this.initFrame("初始序列。先自底向上建立大根堆，再反复取出堆顶。");
    const fixed = new Set();
    const base = () => {
      const s = Array(n).fill("");
      fixed.forEach((k) => (s[k] = "sorted"));
      return s;
    };
    for (let k = Math.floor(n / 2) - 1; k >= 0; k--) {
      this.heapAdjust(a, k, n, base(), `建堆`);
    }
    this.snap({
      arr: a,
      states: Array(n).fill(""),
      pointers: {},
      status: `大根堆建立完成，堆顶 A[0] = ${a[0]} 是当前最大值。`,
      code: 12,
    });
    for (let end = n - 1; end > 0; end--) {
      [a[0], a[end]] = [a[end], a[0]];
      this.moves++;
      fixed.add(end);
      this.snap({
        arr: a,
        states: base(),
        pointers: { "0": 0, end },
        status: `堆顶 ${a[end]} 与末尾 A[${end}] 交换，最大值归位。`,
        code: 14,
      });
      this.heapAdjust(a, 0, end, base(), `重建堆`);
    }
    this.doneFrame(a);
    return this.frames;
  }

  /* ---- merge ---- */
  genMerge() {
    this.resetCounters();
    const a = [...this.values];
    const n = a.length;
    this.initFrame("初始序列。按宽度 1、2、4 … 两两归并相邻的有序段。");
    for (let width = 1; width < n; width *= 2) {
      for (let left = 0; left < n; left += 2 * width) {
        const mid = Math.min(left + width, n);
        const right = Math.min(left + 2 * width, n);
        if (mid >= right) continue;
        const temp = [];
        this.snap({
          arr: a,
          states: this.mergeStates(n, left, mid, right),
          pointers: { left, mid, right: right - 1 },
          status: `归并 [${left}, ${mid - 1}] 与 [${mid}, ${right - 1}] 两段有序序列，用辅助数组 temp 暂存。`,
          code: 1,
          aux: this.tempAux(temp),
        });
        let i = left;
        let j = mid;
        // 逐步比较归并：把「两段如何合并」的每一次比较都可视化出来。
        while (i < mid && j < right) {
          this.comparisons++;
          const takeLeft = a[i] <= a[j];
          const picked = takeLeft ? a[i] : a[j];
          const from = takeLeft ? i : j;
          temp.push(picked);
          const tempStates = Array(n).fill("dim");
          for (let k = left; k < mid; k++) tempStates[k] = k === from ? "active" : "compare";
          for (let k = mid; k < right; k++) tempStates[k] = k === from ? "active" : "compare";
          this.snap({
            arr: a,
            states: tempStates,
            pointers: { i, j },
            status: `比较 A[${i}]=${a[i]} 与 A[${j}]=${a[j]}${takeLeft ? "，取左边（相等取左，保持稳定）" : "，取右边"} ${picked} 放入 temp。`,
            code: 3,
            aux: this.tempAux(temp),
          });
          if (takeLeft) i++;
          else j++;
          this.moves++;
        }
        while (i < mid) {
          const states = Array(n).fill("dim");
          for (let k = left; k < mid; k++) states[k] = k === i ? "active" : "compare";
          temp.push(a[i]);
          this.snap({
            arr: a,
            states,
            pointers: { i, j: null },
            status: `左段剩余 A[${i}]=${a[i]} 直接进入 temp。`,
            code: 4,
            aux: this.tempAux(temp),
          });
          i++;
          this.moves++;
        }
        while (j < right) {
          const states = Array(n).fill("dim");
          for (let k = mid; k < right; k++) states[k] = k === j ? "active" : "compare";
          temp.push(a[j]);
          this.snap({
            arr: a,
            states,
            pointers: { i: null, j },
            status: `右段剩余 A[${j}]=${a[j]} 直接进入 temp。`,
            code: 5,
            aux: this.tempAux(temp),
          });
          j++;
          this.moves++;
        }
        for (let k = 0; k < temp.length; k++) {
          a[left + k] = temp[k];
        }
        this.moves += temp.length;
        this.snap({
          arr: a,
          states: this.mergeStates(n, left, mid, right).map((s) => (s ? "sorted" : s)),
          pointers: { left, right: right - 1 },
          status: `将 temp 写回 A[${left}…${right - 1}]，合并完成，该区间已有序。`,
          code: 6,
          aux: this.tempAux(temp),
        });
      }
    }
    this.doneFrame(a);
    return this.frames;
  }

  mergeStates(n, left, mid, right) {
    const states = Array(n).fill("dim");
    for (let k = left; k < mid; k++) states[k] = "active";
    for (let k = mid; k < right; k++) states[k] = "compare";
    return states;
  }

  /* ---- radix ---- */
  genRadix() {
    this.resetCounters();
    const a = [...this.values];
    const n = a.length;
    // String(1e21) 是 "1e+21"（5 字符），不能用字符串长度当数位。
    let digits = 1;
    let maxVal = Math.max(...a);
    while (maxVal >= 10) {
      maxVal = Math.floor(maxVal / 10);
      digits++;
    }
    this.initFrame(`初始序列。共 ${digits} 位，从最低位开始进行分配与收集。`);
    for (let d = 0; d < digits; d++) {
      const place = 10 ** d;
      const buckets = Array.from({ length: 10 }, () => []);
      for (let i = 0; i < n; i++) {
        const digit = Math.floor(a[i] / place) % 10;
        buckets[digit].push(a[i]);
        const states = Array(n).fill("dim");
        states[i] = "compare";
        this.snap({
          arr: a,
          states,
          pointers: { i },
          status: `分配：A[${i}] = ${a[i]} 的第 ${d + 1} 位是 ${digit}，放入桶 ${digit}。`,
          code: 2,
          aux: this.radixAux(buckets, d, "分配"),
        });
      }
      let k = 0;
      for (let b = 0; b < 10; b++) {
        for (const v of buckets[b]) {
          a[k++] = v;
          this.moves++;
        }
      }
      const states = Array(n).fill("");
      this.snap({
        arr: a,
        states,
        pointers: {},
        status: `收集：按桶 0→9 的顺序写回数组，第 ${d + 1} 轮结束。`,
        code: 6,
        aux: this.radixAux(buckets, d, "收集完成"),
      });
    }
    this.doneFrame(a);
    return this.frames;
  }

  radixAux(buckets, d, phase) {
    return `<div class="radix-aux">
      <div class="radix-head"><span>第 ${d + 1} 位 · ${phase}</span><span>${["个位", "十位", "百位", "千位"][d] || `10^${d}`}</span></div>
      <div class="radix-buckets">
        ${buckets
          .map(
            (b, i) =>
              `<div class="radix-bucket"><span class="bucket-no">${i}</span><div class="bucket-vals">${
                b.length ? b.map((v) => `<span>${v}</span>`).join("") : '<i>·</i>'
              }</div></div>`
          )
          .join("")}
      </div>
    </div>`;
  }
}

export function createSorting(kind) {
  return (ctx) => new SortingLab(ctx, kind);
}
