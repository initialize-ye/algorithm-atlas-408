const ICONS = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13M16 5.5v13"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="m7 5 8 7-8 7z" fill="currentColor" stroke="none"/><path d="M18 5v14"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="m17 5-8 7 8 7z" fill="currentColor" stroke="none"/><path d="M6 5v14"/></svg>',
  reset: '<svg viewBox="0 0 24 24"><path d="M4 9a8 8 0 1 1 1.4 7.4"/><path d="M4 4v5h5"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24"><path d="M4 7h3c4 0 6 10 10 10h3"/><path d="m17 14 3 3-3 3"/><path d="M4 17h3c1.2 0 2.2-.9 3.1-2.3"/><path d="M14 9.3C14.8 7.9 15.8 7 17 7h3"/><path d="m17 4 3 3-3 3"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>',
  playAll: '<svg viewBox="0 0 24 24"><path d="M6 4l10 8-10 8z" fill="currentColor" stroke="none"/><path d="M19 4v16"/></svg>',
};

export function icon(name) {
  return ICONS[name] ?? "";
}

export class Timeline {
  constructor({ frames, onFrame, onStatus, onMetrics, onCode, onTick, initialIndex = 0 }) {
    this.frames = frames;
    this.onFrame = onFrame;
    this.onStatus = onStatus || (() => {});
    this.onMetrics = onMetrics || (() => {});
    this.onCode = onCode || (() => {});
    this.onTick = onTick || (() => {});
    this.index = initialIndex;
    this.playing = false;
    this.speed = 0.75;
    this.timer = null;
    this.host = null;
    this.destroyed = false;
    this.playBtn = null;
    this.progressFill = null;
    this.progressCount = null;
    this.range = null;
    this._onVisibilityChange = () => {
      if (document.hidden) this.pause();
    };
  }

  get total() { return this.frames.length; }
  get frame() { return this.frames[this.index] || this.frames[0]; }

  mount(host, extras = []) {
    this.host = host;
    document.addEventListener("visibilitychange", this._onVisibilityChange);
    host.innerHTML = "";
    const transport = document.createElement("div");
    transport.className = "transport";
    transport.innerHTML = `
      <button class="btn-ctrl primary" data-act="play" type="button" title="播放 / 暂停 (Space)">
        <span class="ico-play">${icon("play")}</span><span class="lbl">播放</span>
      </button>
      <button class="btn-ctrl" data-act="prev" type="button" title="上一步 (←)" aria-label="上一步">${icon("prev")}<span>上一步</span></button>
      <button class="btn-ctrl" data-act="next" type="button" title="下一步 (→)" aria-label="下一步">${icon("next")}<span>单步</span></button>
      <button class="btn-ctrl" data-act="reset" type="button" title="重置 (R)" aria-label="重置">${icon("reset")}<span>重置</span></button>
      <div class="control-divider"></div>
    `;

    const optionsRow = document.createElement("div");
    optionsRow.className = "options-row";
    extras.forEach((el) => el && optionsRow.appendChild(el));

    const dataOptions = document.createElement("details");
    dataOptions.className = "data-options";
    dataOptions.open = !window.matchMedia("(max-width: 620px)").matches;
    const dataSummary = document.createElement("summary");
    dataSummary.textContent = "数据与选项";
    dataOptions.append(dataSummary, optionsRow);

    const speed = document.createElement("div");
    speed.className = "speed-control";
    const speedId = `speed-${Math.random().toString(36).slice(2, 7)}`;
    speed.innerHTML = `
      <label for="${speedId}">速度</label>
      <input id="${speedId}" type="range" min="0.25" max="3" step="0.25" value="0.75" aria-label="播放速度" />
      <output>0.75×</output>
    `;
    const range = speed.querySelector("input");
    const out = speed.querySelector("output");
    range.addEventListener("input", () => {
      this.speed = Number(range.value);
      out.textContent = `${this.speed}×`;
      if (this.playing) {
        this._stopTimer();
        this._startTimer();
      }
    });
    this.range = range;
    transport.appendChild(speed);

    const progress = document.createElement("div");
    progress.className = "progress-row";
    progress.innerHTML = `
      <div class="progress-track"><div class="progress-fill"></div></div>
      <span class="progress-count">00 / 00</span>
    `;
    this.progressFill = progress.querySelector(".progress-fill");
    this.progressCount = progress.querySelector(".progress-count");
    this.playBtn = transport.querySelector('[data-act="play"]');

    transport.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === "play") this.toggle();
      if (act === "next") { this.pause(); this.step(1); }
      if (act === "prev") { this.pause(); this.step(-1); }
      if (act === "reset") { this.pause(); this.reset(); }
    });
    host.appendChild(transport);
    if (extras.length) host.appendChild(dataOptions);
    host.appendChild(progress);
    this._render();
    return this;
  }

  _startTimer() {
    this._stopTimer();
    const base = 1200;
    const delay = Math.max(70, base / this.speed);
    this.timer = window.setTimeout(() => {
      if (this.destroyed) return;
      if (!this.playing) return;
      if (this.index >= this.total - 1) {
        this.pause();
        return;
      }
      this.index += 1;
      this._render();
      // onFrame/onStatus 回调中可能调用 pause()，此时不再续接 timer。
      if (this.playing) this._startTimer();
    }, delay);
  }

  _stopTimer() {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = null;
  }

  play(restart = true) {
    if (!this.total) return;
    if (this.playing) return;
    if (this.index >= this.total - 1) {
      if (!restart) return;
      this.index = 0;
      this._render();
    }
    this.playing = true;
    this._syncButton();
    this._setRunning(true);
    this._startTimer();
  }

  pause() {
    this.playing = false;
    this._stopTimer();
    this._syncButton();
    this._setRunning(false);
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  step(delta) {
    this.pause();
    const next = Math.max(0, Math.min(this.index + delta, this.total - 1));
    if (next !== this.index) {
      this.index = next;
      this._render();
    }
  }

  seek(i) {
    this.pause();
    this.index = Math.max(0, Math.min(i, this.total - 1));
    this._render();
  }

  reset() {
    this.pause();
    this.index = 0;
    this._render();
  }

  setFrames(frames, { keepIndex = false } = {}) {
    this.pause();
    this.frames = frames;
    this.index = keepIndex ? Math.max(0, Math.min(this.index, frames.length - 1)) : 0;
    this._render();
  }

  _setRunning(running) {
    const panel = this.host?.closest(".stage-panel");
    const wrap = panel?.querySelector(".status-wrap");
    if (wrap) wrap.classList.toggle("running", running);
  }

  _syncButton() {
    if (!this.playBtn) return;
    this.playBtn.classList.toggle("is-playing", this.playing);
    const ico = this.playBtn.querySelector(".ico-play");
    const lbl = this.playBtn.querySelector(".lbl");
    if (ico) ico.innerHTML = this.playing ? icon("pause") : icon("play");
    if (lbl) lbl.textContent = this.playing ? "暂停" : "播放";
  }

  _render() {
    if (this.destroyed) return;
    const frame = this.frame;
    if (!frame) {
      // 0 帧时没有可回放内容：清空进度与状态，避免残留上一组数据的旧值。
      if (this.progressFill) this.progressFill.style.width = "0%";
      if (this.progressCount) this.progressCount.textContent = "00 / 00";
      // 传空串/空数组而非 undefined，避免各算法的状态与指标回调报错。
      this.onStatus("");
      this.onMetrics([]);
      return;
    }
    if (frame.status) this.onStatus(frame.status, frame.tone);
    if (frame.metrics) this.onMetrics(frame.metrics);
    if (frame.code === null || typeof frame.code === "number") this.onCode(frame.code);
    this.onFrame(frame, this.index, this.total);
    this.onTick(this.index, this.total);
    if (this.progressFill) this.progressFill.style.width = `${(this.index / Math.max(1, this.total - 1)) * 100}%`;
    if (this.progressCount) {
      this.progressCount.textContent = `${String(this.index + 1).padStart(2, "0")} / ${String(this.total).padStart(2, "0")}`;
    }
  }

  destroy() {
    this.destroyed = true;
    document.removeEventListener("visibilitychange", this._onVisibilityChange);
    this.pause();
    if (this.host) this.host.innerHTML = "";
  }
}

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function button(label, { iconName, className = "btn-ctrl", onClick, title } = {}) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = className;
  if (title) btn.title = title;
  if (iconName) {
    const span = document.createElement("span");
    span.innerHTML = icon(iconName);
    span.style.display = "inline-flex";
    btn.appendChild(span);
    const t = document.createElement("span");
    t.textContent = label;
    btn.appendChild(t);
  } else {
    btn.textContent = label;
  }
  if (onClick) btn.addEventListener("click", onClick);
  return btn;
}

// 计算在某个帧索引之前已经完整执行的操作数量。
// opStarts 是每个操作首帧的下标；被多个算法的“追加操作并回放”共用。
export function completedOps(opStarts, frameIndex) {
  let n = 0;
  for (let i = 0; i < opStarts.length; i++) {
    if (opStarts[i] <= frameIndex) n = i + 1;
    else break;
  }
  return n;
}
