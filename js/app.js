import {
  chapters,
  algorithms,
  algorithmMap,
  getChapter,
  algorithmsOf,
  algoIndexInChapter,
  searchTextOf,
  ALIASES,
} from "./registry.js";
import { VERSION } from "./version.js";

const indexNav = document.getElementById("index-nav");
const indexCount = document.getElementById("index-count");
const searchInput = document.getElementById("algo-search");
const viewRoot = document.getElementById("view-root");
const mainCanvas = document.getElementById("main-canvas");
const rail = document.getElementById("index-rail");
const railScrim = document.getElementById("rail-scrim");
const menuToggle = document.getElementById("menu-toggle");
const railToggle = document.getElementById("rail-toggle");
const railExpand = document.getElementById("rail-expand");
const toastStack = document.getElementById("toast-stack");
const RAIL_KEY = "atlas-rail-collapsed";
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

let currentLab = null;
let activeTimeline = null;
let renderToken = 0;
let currentAlgoId = null;

/* ---------------- utilities ---------------- */

function escapeHTML(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function iconSvg(name) {
  const paths = {
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>',
    code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13 5l-2 14"/>',
    dice: '<path d="M4 4h16v16H4z"/><circle cx="8.5" cy="8.5" r=".8" fill="currentColor"/><circle cx="15.5" cy="8.5" r=".8" fill="currentColor"/><circle cx="8.5" cy="15.5" r=".8" fill="currentColor"/><circle cx="15.5" cy="15.5" r=".8" fill="currentColor"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;
}

export function toast(message) {
  const node = document.createElement("div");
  node.className = "toast";
  node.textContent = message;
  toastStack.appendChild(node);
  window.setTimeout(() => {
    node.style.opacity = "0";
    node.style.transform = "translateY(6px)";
    node.style.transition = "opacity .25s, transform .25s";
    window.setTimeout(() => node.remove(), 280);
  }, 1900);
}

function renderNav() {
  indexCount.textContent = String(algorithms.length).padStart(2, "0");
  indexNav.innerHTML = chapters
    .map((ch) => {
      const links = algorithmsOf(ch.id)
        .map((a) => {
          const idx = String(algoIndexInChapter(a.id)).padStart(2, "0");
          return `
            <a class="algo-link" href="#/algo/${a.id}" data-algo="${a.id}" data-search="${escapeHTML(
              searchTextOf(a)
            )}">
              <span class="algo-no">${idx}</span>
              <span class="algo-name">${escapeHTML(a.title)}</span>
              <span class="algo-arrow">↗</span>
            </a>`;
        })
        .join("");
      return `
        <section class="index-group" data-chapter="${ch.id}">
          <div class="group-title"><b>${ch.no}</b><span>${escapeHTML(ch.title)}</span><span class="group-en">${ch.en}</span></div>
          ${links}
        </section>`;
    })
    .join("");
  syncActiveLink();
  originalNavOrder.clear();
  indexNav.querySelectorAll(".index-group").forEach((group) => {
    originalNavOrder.set(group, [...group.querySelectorAll(".algo-link")]);
  });
}

const originalNavOrder = new Map();

function syncActiveLink() {
  const route = parseRoute();
  const activeId = route.type === "algo" ? route.id : null;
  indexNav.querySelectorAll(".algo-link").forEach((link) => {
    const active = link.dataset.algo === activeId;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const active = indexNav.querySelector(".algo-link.active");
  if (active) {
    const railRect = rail.getBoundingClientRect();
    const linkRect = active.getBoundingClientRect();
    if (linkRect.top < railRect.top || linkRect.bottom > railRect.bottom) {
      rail.scrollTo({ top: rail.scrollTop + (linkRect.top - railRect.top) - 110, behavior: motionQuery.matches ? "auto" : "smooth" });
    }
  }
}

function parseRoute() {
  const hash = window.location.hash || "#/";
  const algoMatch = hash.match(/^#\/algo\/([a-z0-9-]+)/);
  if (algoMatch && algorithmMap.has(algoMatch[1])) return { type: "algo", id: algoMatch[1] };
  if (hash.startsWith("#/about")) return { type: "about" };
  return { type: "home" };
}

/* ---------------- landing ---------------- */

function renderLanding() {
  const bars = [38, 62, 44, 88, 55, 73, 31, 96, 49, 68];
  const chapterRows = chapters
    .map((ch) => {
      const algos = algorithmsOf(ch.id);
      const links = algos
        .map(
          (a, i) => `
          <a class="chapter-algo" href="#/algo/${a.id}">
            <span class="tag">${String(i + 1).padStart(2, "0")}</span>
            <span>${escapeHTML(a.title)}</span>
            <span class="arrow">→</span>
          </a>`
        )
        .join("");
      return `
        <article class="chapter-row" id="chapter-${ch.id}">
          <div class="chapter-index">${ch.no}</div>
          <div class="chapter-ident">
            <h3>${escapeHTML(ch.title)}</h3>
            <span class="en">${ch.en}</span>
            <p>${escapeHTML(ch.desc)}</p>
          </div>
          <div class="chapter-algos">${links}</div>
        </article>`;
    })
    .join("");

  viewRoot.innerHTML = `
    <div class="landing">
      <section class="hero">
        <div class="hero-copy">
          <div class="hero-kicker"><span class="eyebrow">数据结构 · 计算机考研 408</span></div>
          <h1>把抽象算法，<br>变成<span class="accent">看得见</span>的推理。</h1>
          <p class="hero-desc">只保留 408 考纲真正会考的内容。每一次比较、交换、旋转与松弛，都被拆成可以暂停、回放、单步的视觉轨迹。</p>
          <div class="hero-actions">
            <a class="btn btn-primary" href="#/algo/bubble-sort">进入排序实验 ${iconSvg("arrow")}</a>
            <button class="btn btn-ghost" id="random-algo" type="button">随机漫游 ${iconSvg("dice")}</button>
          </div>
          <ol class="hero-howto" aria-label="三步上手">
            <li><b>1</b><span>在左侧目录选算法，或直接搜名字</span></li>
            <li><b>2</b><span>播放动画，或用「单步」逐帧推进<span class="hide-sm">（<kbd>空格</kbd> / <kbd>→</kbd>）</span></span></li>
            <li><b>3</b><span>对照下方 C 骨架，看它同步高亮到第几行</span></li>
          </ol>
          <div class="hero-stats">
            <div class="hero-stat"><strong>${chapters.length}</strong><span>考纲章节</span></div>
            <div class="hero-stat"><strong>${algorithms.length}</strong><span>交互可视化</span></div>
            <div class="hero-stat"><strong>408</strong><span>只学考点</span></div>
          </div>
        </div>
        <div class="hero-visual" aria-hidden="true">
          <div class="hero-visual-head">
            <span class="dotline"><i></i>BUBBLE SORT / RUNNING</span>
            <span class="mono">PASS 03</span>
          </div>
          <div class="hero-bars">
            ${bars
              .map(
                (v, i) =>
                  `<div class="hero-bar ${i === 7 ? "hot" : i === 4 ? "cool" : ""}" style="height:${v}%; animation-delay:${i * 55}ms"><span>${v}</span></div>`
              )
              .join("")}
          </div>
          <div class="hero-visual-foot">
            <span>COMPARE <b>i ↔ i+1</b></span>
            <span>STEP 18 / 45</span>
          </div>
          <div class="hero-note">先理解，<br>再记忆。</div>
        </div>
      </section>

      <section class="ledger" id="chapters">
        <div class="section-head">
          <h2>考纲覆盖</h2>
          <p>六个章节 · ${algorithms.length} 个可交互实验 · 按目录顺序推进</p>
        </div>
        ${chapterRows}
        <div class="ledger-foot">
          <span>依据 408 数据结构考试大纲整理</span>
          <span class="foot-mono">CLICK ANY ALGORITHM TO BEGIN</span>
        </div>
      </section>
    </div>
  `;

  const randomBtn = document.getElementById("random-algo");
  randomBtn?.addEventListener("click", () => {
    let idx = Math.floor(Math.random() * algorithms.length);
    if (algorithms[idx].id === currentRandomId) idx = (idx + 1) % algorithms.length;
    currentRandomId = algorithms[idx].id;
    location.hash = `#/algo/${algorithms[idx].id}`;
  });
}

let currentRandomId = null;

/* ---------------- detail ---------------- */

function renderAlgoShell(algo) {
  const ch = getChapter(algo.chapter);
  const idx = String(algoIndexInChapter(algo.id)).padStart(2, "0");
  const flatIndex = algorithms.findIndex((a) => a.id === algo.id);
  const prev = algorithms[(flatIndex - 1 + algorithms.length) % algorithms.length];
  const next = algorithms[(flatIndex + 1) % algorithms.length];
  const codeLines = (algo.code || [])
    .map(
      (line, i) =>
        `<span class="code-line" data-line="${i}"><span class="ln">${String(i + 1).padStart(2, "0")}</span>${escapeHTML(line) || " "}</span>`
    )
    .join("\n");
  const points = (algo.points || [])
    .map((p, i) => `<li data-n="${String(i + 1).padStart(2, "0")}">${escapeHTML(p)}</li>`)
    .join("");
  const tags = (algo.tags || []).map((t) => `<span class="tag-pill">${escapeHTML(t)}</span>`).join("");

  viewRoot.innerHTML = `
    <div class="algo-view" data-algo="${algo.id}">
      <nav class="breadcrumb" aria-label="面包屑">
        <a href="#/">图谱</a><span class="sep">/</span>
        <span>${String(ch.no)} ${escapeHTML(ch.title)}</span><span class="sep">/</span>
        <span>${escapeHTML(algo.title)}</span>
      </nav>

      <header class="algo-hero">
        <div class="algo-title-wrap">
          <div class="algo-title-meta">
            <span class="num">${ch.no}.${idx}</span>
            <span class="chapter-name">${ch.en}</span>
            <span class="en">${algo.en}</span>
          </div>
          <h1 class="algo-title">${escapeHTML(algo.title)}</h1>
          <p class="algo-subtitle">${escapeHTML(algo.tagline)}</p>
          <div class="tags-row">${tags}</div>
        </div>
        <div>
          <div class="algo-meta-grid">
            <div class="meta-cell"><span class="label">TIME / 时间</span><span class="value">${escapeHTML(algo.complexity)}</span></div>
            <div class="meta-cell"><span class="label">SPACE / 空间</span><span class="value">${escapeHTML(algo.space)}</span></div>
            <div class="meta-cell"><span class="label">STABLE / 稳定性</span><span class="value">${escapeHTML(algo.stability)}</span></div>
            <div class="meta-cell"><span class="label">EXAM / 考点</span><span class="value" style="font-family:var(--font-body);font-size:11px">${escapeHTML(algo.exam)}</span></div>
          </div>
        </div>
      </header>

      <section class="lab-grid">
        <div class="lab-main">
          <div class="stage-panel">
            <div class="stage-topbar">
              <div class="status-wrap">
                <span class="status-dot" aria-hidden="true"></span>
                <span class="status-text" id="stage-status" aria-live="polite" aria-atomic="true">准备就绪。默认 0.75× 播放；按空格播放，或用「单步」逐帧观察。</span>
              </div>
              <div class="stage-metrics" id="stage-metrics"></div>
            </div>
            <div class="stage" id="stage"></div>
            <div class="stage-controls" id="stage-controls"></div>
            <div class="stage-caption">
              <span>${escapeHTML(algo.exam)}</span>
              <span class="stage-legend" aria-label="配色说明：当前操作、完成、候选、辅助"><i class="lg-current" aria-hidden="true"></i>当前<i class="lg-done" aria-hidden="true"></i>完成<i class="lg-candidate" aria-hidden="true"></i>候选<i class="lg-aux" aria-hidden="true"></i>辅助</span>
              <span class="mono">默认 0.75× · SPACE 播放 · ← → 单步 · R 重置</span>
            </div>
          </div>
        </div>

        <section class="lab-dock">
          <div class="dock-tabs" role="tablist" aria-label="算法说明">
            <button class="dock-tab active" id="tab-overview" type="button" role="tab" aria-selected="true" aria-controls="panel-overview" tabindex="0" data-tab="overview">考点拆解</button>
            <button class="dock-tab" id="tab-code" type="button" role="tab" aria-selected="false" aria-controls="panel-code" tabindex="-1" data-tab="code">C 语言骨架</button>
            <button class="dock-tab" id="tab-complexity" type="button" role="tab" aria-selected="false" aria-controls="panel-complexity" tabindex="-1" data-tab="complexity">复杂度</button>
          </div>
          <div class="dock-panels">
            <div class="dock-panel active" id="panel-overview" role="tabpanel" aria-labelledby="tab-overview" data-panel="overview">
              <div class="overview-grid">
                <div>
                  <h2 class="dock-heading">算法速写</h2>
                  <p class="dock-copy">${escapeHTML(algo.summary)}</p>
                </div>
                <div>
                  <h2 class="dock-heading">考点拆解</h2>
                  <ul class="point-list">${points}</ul>
                </div>
              </div>
            </div>
            <div class="dock-panel" id="panel-code" role="tabpanel" aria-labelledby="tab-code" data-panel="code">
              <pre id="code-pre">${codeLines}</pre>
            </div>
            <div class="dock-panel" id="panel-complexity" role="tabpanel" aria-labelledby="tab-complexity" data-panel="complexity">
              <div class="complexity-grid">
                <div class="complexity-card"><span>时间复杂度</span><strong>${escapeHTML(algo.complexity)}</strong></div>
                <div class="complexity-card"><span>空间复杂度</span><strong>${escapeHTML(algo.space)}</strong></div>
                <div class="complexity-card"><span>稳定性</span><strong>${escapeHTML(algo.stability)}</strong></div>
                <div class="complexity-card"><span>核心考点</span><strong>${escapeHTML(algo.exam)}</strong></div>
              </div>
            </div>
          </div>
        </section>
      </section>

      <nav class="algo-pager" aria-label="上一篇 / 下一篇">
        <a class="pager-link prev" href="#/algo/${prev.id}">
          <span class="pager-dir">← PREVIOUS / 上一个</span>
          <span class="pager-name">${escapeHTML(prev.title)}</span>
        </a>
        <a class="pager-link next" href="#/algo/${next.id}">
          <span class="pager-dir">NEXT / 下一个 →</span>
          <span class="pager-name">${escapeHTML(next.title)}</span>
        </a>
      </nav>
    </div>
  `;

  return {
    stage: document.getElementById("stage"),
    controls: document.getElementById("stage-controls"),
    status: document.getElementById("stage-status"),
    metrics: document.getElementById("stage-metrics"),
    statusWrap: document.querySelector(".status-wrap"),
    codePre: document.getElementById("code-pre"),
  };
}

function bindDockTabs() {
  const dock = document.querySelector(".lab-dock");
  if (!dock) return;
  const tabs = [...dock.querySelectorAll(".dock-tab")];
  const activate = (tab) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
    });
    dock.querySelectorAll(".dock-panel").forEach((p) => {
      p.classList.toggle("active", p.dataset.panel === tab.dataset.tab);
    });
    if (tab.dataset.tab === "code") {
      const pre = dock.querySelector("#code-pre");
      const active = pre?.querySelector(".code-line.active");
      if (pre && active) {
        const preRect = pre.getBoundingClientRect();
        const lineRect = active.getBoundingClientRect();
        pre.scrollTop += lineRect.top - preRect.top - pre.clientHeight / 2 + lineRect.height / 2;
      }
    }
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => activate(tab));
    tab.addEventListener("keydown", (e) => {
      let target = null;
      if (e.key === "ArrowRight") target = tabs[(i + 1) % tabs.length];
      else if (e.key === "ArrowLeft") target = tabs[(i - 1 + tabs.length) % tabs.length];
      else if (e.key === "Home") target = tabs[0];
      else if (e.key === "End") target = tabs[tabs.length - 1];
      if (target) {
        e.preventDefault();
        // role=tab 的方向键/Home/End 只切换 tab，阻止冒泡到 document 的全局步进。
        e.stopPropagation();
        activate(target);
        target.focus();
      }
    });
  });
}

async function renderAlgo(id) {
  const algo = algorithmMap.get(id);
  if (!algo) {
    location.hash = "#/";
    return;
  }
  const token = ++renderToken;
  destroyLab();
  currentAlgoId = id;
  const els = renderAlgoShell(algo);
  els.stage.innerHTML = `<div class="module-state" role="status"><div class="module-loader"></div><strong>正在准备可视化</strong><p>加载算法模块与教学帧…</p></div>`;
  els.status.textContent = "正在加载可视化…";
  document.title = `${algo.title} · 408 算法图谱`;
  window.scrollTo({ top: 0, behavior: "instant" });
  syncActiveLink();
  bindDockTabs();

  const codeLines = new Map(
    [...els.codePre.querySelectorAll(".code-line")].map((node) => [Number(node.dataset.line), node])
  );
  let activeCodeLine = null;
  const setCodeLines = (lines) => {
    activeCodeLine?.classList.remove("active");
    activeCodeLine = null;
    els.codePre.innerHTML = lines
      .map(
        (line, i) =>
          `<span class="code-line" data-line="${i}"><span class="ln">${String(i + 1).padStart(2, "0")}</span>${escapeHTML(line) || " "}</span>`
      )
      .join("\n");
    codeLines.clear();
    els.codePre.querySelectorAll(".code-line").forEach((node) => {
      codeLines.set(Number(node.dataset.line), node);
    });
    els.codePre.scrollTop = 0;
  };
  const setCode = (line) => {
    const target = typeof line === "number" ? codeLines.get(line) || null : null;
    if (target === activeCodeLine) return;
    activeCodeLine?.classList.remove("active");
    activeCodeLine = target;
    if (!target) return;
    target.classList.add("active");
    const panel = els.codePre.closest(".dock-panel");
    if (!panel?.classList.contains("active")) return;
    // Scroll only inside the code panel. scrollIntoView would also scroll
    // the page down because the panel now sits below the visualization.
    const preRect = els.codePre.getBoundingClientRect();
    const lineRect = target.getBoundingClientRect();
    const delta = lineRect.top - preRect.top - els.codePre.clientHeight / 2 + lineRect.height / 2;
    els.codePre.scrollTo({ top: els.codePre.scrollTop + delta, behavior: motionQuery.matches ? "auto" : "smooth" });
  };

  let statusAnimation = null;
  const metricNodes = new Map();
  const ctx = {
    algo,
    stage: els.stage,
    controls: els.controls,
    status(el) {
      const next = String(el ?? "");
      // 播放时每帧都改状态，若保持 polite 会让读屏连续排队播报；暂停/单步时再恢复。
      const playing = els.controls.querySelector(".btn-ctrl.is-playing");
      els.status.setAttribute("aria-live", playing ? "off" : "polite");
      if (els.status.textContent === next) return;
      els.status.textContent = next;
      statusAnimation?.cancel();
      if (!motionQuery.matches) {
        statusAnimation = els.status.animate(
          [{ opacity: 0.25, transform: "translateY(2px)" }, { opacity: 1, transform: "none" }],
          { duration: 320, easing: "cubic-bezier(.22, 1, .36, 1)" }
        );
      }
    },
    metrics(items = []) {
      const labels = new Set();
      items.forEach((m) => {
        labels.add(m.label);
        let entry = metricNodes.get(m.label);
        if (!entry) {
          const el = document.createElement("span");
          el.className = "metric";
          el.dataset.label = m.label;
          el.innerHTML = `<span class="m-label"></span><span class="m-value"></span>`;
          els.metrics.appendChild(el);
          entry = { el, label: el.querySelector(".m-label"), value: el.querySelector(".m-value"), animation: null };
          metricNodes.set(m.label, entry);
        }
        if (entry.label.textContent !== m.label) entry.label.textContent = m.label;
        const next = String(m.value);
        if (entry.value.textContent === next) return;
        entry.value.textContent = next;
        entry.animation?.cancel();
        if (!motionQuery.matches) {
          entry.animation = entry.value.animate(
            [{ opacity: 0.45, transform: "translateY(-3px)" }, { opacity: 1, transform: "none" }],
            { duration: 260, easing: "cubic-bezier(.22, 1, .36, 1)" }
          );
        }
      });
      metricNodes.forEach((entry, label) => {
        if (labels.has(label)) return;
        entry.animation?.cancel();
        entry.el.remove();
        metricNodes.delete(label);
      });
    },
    code: setCode,
    setCodeLines,
    toast,
    get timeline() { return activeTimeline; },
    setTimeline(t) {
      activeTimeline = t;
      window.__activeTimeline = t;
    },
  };

  try {
    const mod = await import(`./algos/${id}.js`);
    if (token !== renderToken) return;
    currentLab = mod.default(ctx);
    // 恢复上次停留的帧：帧数一致说明数据集没变，位置才仍然有效。
    const saved = savedPositions.get(id);
    if (saved && activeTimeline && activeTimeline.total === saved.total && saved.index > 0) {
      activeTimeline.seek(saved.index);
      const idx = saved.index;
      const total = saved.total;
      setTimeout(() => {
        ctx.toast(`已回到上次的进度（第 ${idx} / ${total} 帧）`);
      }, 260);
    }
  } catch (err) {
    console.error(err);
    if (token !== renderToken) return;
    els.status.textContent = "可视化模块加载失败";
    els.stage.innerHTML = `<div class="module-state" role="alert">
      <strong>可视化模块加载失败</strong>
      <p>请检查文件 <code>js/algos/${id}.js</code>，或稍后重试。</p>
      <p><code>${escapeHTML(err.message)}</code></p>
      <button class="btn-ctrl" type="button">重新加载</button>
    </div>`;
    els.stage.querySelector("button").addEventListener("click", () => renderAlgo(id));
  }
}

function destroyLab() {
  // 记下当前算法停在第几帧，切回来时才能接着看。
  if (activeTimeline && currentAlgoId) {
    savedPositions.set(currentAlgoId, {
      index: activeTimeline.index,
      total: activeTimeline.total,
    });
  }
  if (activeTimeline) {
    activeTimeline.destroy();
    activeTimeline = null;
    window.__activeTimeline = null;
  }
  if (currentLab?.destroy) {
    try { currentLab.destroy(); } catch (e) { console.warn(e); }
  }
  currentLab = null;
  currentAlgoId = null;
}

/* ---------------- about ---------------- */

function renderAbout() {
  document.title = "使用说明 · 408 算法图谱";
  viewRoot.innerHTML = `
    <article class="about-view">
      <div class="eyebrow" style="margin-bottom:16px">ABOUT THE ATLAS</div>
      <h1>不是动画，<br>是可拆解的推演过程。</h1>
      <p class="about-lede">这个站点把 408 数据结构考纲中的核心算法做成可交互实验。每个可视化都能暂停、单步、回放，并同步高亮 C 语言骨架与关键状态。目标是让你在考试时能“看见”算法下一步会做什么。</p>
      <div class="about-grid">
        <section class="about-block">
          <h2>只保留考点</h2>
          <p>目录依据 408 数据结构大纲整理，去掉了课程演示型内容。线性表、树、图、查找、排序、串六大板块，覆盖选择题与算法设计题的高频模型。</p>
        </section>
        <section class="about-block">
          <h2>怎么使用</h2>
          <p>先选一个算法，按空格开始播放；遇到关键步骤时按 → 单步推进。下方的 C 语言骨架会同步高亮，舞台上方的状态栏会解释当前发生了什么。</p>
        </section>
        <section class="about-block">
          <h2>视觉约定</h2>
          <p>蓝色（主色）表示当前操作或比较位置，绿色表示已经确定 / 已加入结果，金色表示候选或基准，青色表示辅助结构（队列、栈、已访问集合）。</p>
        </section>
        <section class="about-block">
          <h2>快捷键</h2>
          <p>空格：播放 / 暂停；← →：上一步 / 下一步；R：重置；/：聚焦搜索框。所有操作都可以用鼠标完成。</p>
        </section>
      </div>
      <div class="about-keys">
        <span><kbd>Space</kbd> 播放 / 暂停</span>
        <span><kbd>←</kbd><kbd>→</kbd> 单步</span>
        <span><kbd>R</kbd> 重置</span>
        <span><kbd>/</kbd> 搜索</span>
      </div>
    </article>
  `;
  window.scrollTo({ top: 0, behavior: "instant" });
}

/* ---------------- router ---------------- */

// 每个算法各自的播放位置：切走再切回来时恢复到上次那一帧，
// 而不是把学生推回第 1 帧重新看一遍。
const savedPositions = new Map();

async function render() {
  let route = parseRoute();
  // 无效的算法 id：同步回退 URL 并当作首页处理，不依赖 hashchange 二次触发。
  const algoIdInHash = (window.location.hash || "").match(/^#\/algo\/([a-z0-9-]+)/)?.[1];
  if ((route.type === "algo" && !algorithmMap.has(route.id)) ||
      (route.type !== "algo" && algoIdInHash && !algorithmMap.has(algoIdInHash))) {
    history.replaceState(null, "", "#/");
    route = { type: "home" };
  }
  closeRail({ restoreFocus: false });
  destroyLab();
  if (route.type === "algo") {
    await renderAlgo(route.id);
  } else if (route.type === "about") {
    renderToken++;
    renderAbout();
    syncActiveLink();
  } else {
    renderToken++;
    document.title = "408 算法图谱 · Algorithm Atlas";
    renderLanding();
    syncActiveLink();
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  // 读屏用户在路由切换后感知新页面；启动引导提示此时可安全移除。
  document.getElementById("boot-hint")?.remove();
  mainCanvas.focus({ preventScroll: true });
}

/* ---------------- search ---------------- */

// 中文学生很少在「AVL树」「B树」里打空格，去空白后再比对可以救回这类查询。
const normalizeQuery = (s) => s.trim().toLowerCase().replace(/\s+/g, "");

// 零结果时给出的高频词建议，用学生真正会输的叫法而不是站点的规范名。
const SUGGESTIONS = ["二分查找", "快排", "哈希表", "最小生成树", "哈夫曼编码", "KMP"];

/**
 * 相关性打分：命中「标题 / 别名」比命中正文更贴近用户意图。
 * 例：搜「最短路径」时 BFS 因正文里的「无权图最短路径」排在 Dijkstra 之前，
 * 打分后 Dijkstra / Floyd 才会靠前。
 */
function relevance(algo, q) {
  if (!q) return 0;
  const title = normalizeQuery(algo.title);
  const tags = (algo.tags || []).map(normalizeQuery);
  const aliases = (ALIASES[algo.id] || []).map(normalizeQuery);
  const body = normalizeQuery(searchTextOf(algo));
  let score = 0;
  if (title === q) score += 100;
  else if (title.includes(q)) score += 60;
  if (aliases.some((a) => a === q)) score += 80;
  else if (aliases.some((a) => a.includes(q) || q.includes(a))) score += 40;
  if (tags.some((t) => t === q)) score += 30;
  else if (tags.some((t) => t.includes(q))) score += 18;
  if (body.includes(q)) score += 8;
  return score;
}

function filterNav(query) {
  const q = normalizeQuery(query);
  let shown = 0;
  // 先算出每个分组的匹配项与分数，再按分数重排，保证高相关项在前。
  const groups = [...indexNav.querySelectorAll(".index-group")];
  const ranked = groups.map((group) => {
    const sourceItems = originalNavOrder.get(group) || [...group.querySelectorAll(".algo-link")];
    const items = sourceItems.map((link) => {
      const hay = normalizeQuery(`${link.dataset.search} ${link.textContent}`);
      const algo = algorithmMap.get(link.dataset.algo);
      const match = !q || hay.includes(q);
      return { link, match, score: match ? relevance(algo, q) : 0 };
    });
    return { group, items, matched: items.filter((i) => i.match) };
  });

  groups.forEach((group) => {
    const entry = ranked.find((r) => r.group === group);
    const matched = entry.matched;
    matched.sort((a, b) => b.score - a.score);
    // 把高分项依次插到分组最前（保持原有 DOM 顺序作为同分的稳定序）。
    let ref = null;
    matched.forEach(({ link }) => {
      link.style.display = "";
      if (ref) ref.after(link);
      else group.querySelector(".group-title").after(link);
      ref = link;
    });
    entry.items.filter((i) => !i.match).forEach(({ link }) => {
      link.style.display = "none";
    });
    const noHit = group.querySelector(".group-nohit");
    if (noHit) noHit.remove();
    group.style.display = q && !matched.length ? "none" : "";
    shown += matched.length;
  });
  let empty = indexNav.querySelector(".empty-search");
  if (!shown) {
    if (!empty) {
      empty = document.createElement("div");
      empty.className = "empty-search";
      empty.setAttribute("role", "status");
      empty.innerHTML = `
        <p>没有匹配的算法。</p>
        <p class="empty-search-hint">试试这些高频叫法：</p>
        <div class="empty-search-chips">
          ${SUGGESTIONS.map((s) => `<button type="button" class="chip-btn" data-suggest="${escapeHTML(s)}">${escapeHTML(s)}</button>`).join("")}
        </div>
        <button type="button" class="chip-btn chip-clear" data-clear-search>清除搜索，看全部 ${algorithms.length} 个算法</button>`;
      indexNav.prepend(empty);
      empty.querySelectorAll("[data-suggest]").forEach((b) => {
        b.addEventListener("click", () => {
          const input = document.getElementById("algo-search");
          input.value = b.dataset.suggest;
          filterNav(input.value);
          input.focus();
        });
      });
      empty.querySelector("[data-clear-search]")?.addEventListener("click", () => {
        const input = document.getElementById("algo-search");
        input.value = "";
        filterNav("");
        input.focus();
      });
    }
    empty.style.display = "";
  } else if (empty) {
    empty.style.display = "none";
  }
  return shown;
}

/** 搜索结果里的第一个可见链接（Enter 跳转用）。 */
function firstVisibleResult() {
  return [...indexNav.querySelectorAll(".algo-link")].find((l) => l.style.display !== "none");
}

/* ---------------- mobile rail ---------------- */

// 关闭/折叠的 rail 仍留在 Tab 序列会形成幽灵焦点：JS 用 inert 移除，
// CSS 的 visibility:hidden 作为不支持 inert 的浏览器回退。
let railReturnFocus = null;

function canRestoreFocus(el) {
  return el instanceof HTMLElement && el.isConnected && !el.closest("[inert]") && el.getClientRects().length > 0;
}

function syncRailInert() {
  const mobile = window.innerWidth <= 860;
  const mobileOpen = mobile && document.body.classList.contains("rail-open");
  const collapsedOnDesktop = !mobile && document.body.classList.contains("rail-collapsed");
  rail.inert = mobileOpen ? false : mobile || collapsedOnDesktop;
  mainCanvas.inert = mobileOpen;
}

function openRail(trigger = menuToggle) {
  if (!document.body.classList.contains("rail-open")) {
    railReturnFocus = trigger instanceof HTMLElement && trigger !== document.body ? trigger : menuToggle;
  }
  document.body.classList.add("rail-open");
  railScrim.hidden = false;
  menuToggle.setAttribute("aria-expanded", "true");
  menuToggle.setAttribute("aria-label", "关闭算法目录");
  syncRailInert();
}
function closeRail({ restoreFocus = true } = {}) {
  const wasOpen = document.body.classList.contains("rail-open");
  document.body.classList.remove("rail-open");
  railScrim.hidden = true;
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "打开算法目录");
  const collapsed = document.body.classList.contains("rail-collapsed");
  railToggle?.setAttribute("aria-expanded", collapsed ? "false" : "true");
  railExpand?.setAttribute("aria-expanded", collapsed ? "false" : "true");
  syncRailInert();
  const returnTo = railReturnFocus;
  railReturnFocus = null;
  // 遮罩点击会先把焦点移到 body，因此不能依赖关闭瞬间的 activeElement。
  if (wasOpen && restoreFocus) {
    const target = canRestoreFocus(returnTo) ? returnTo : canRestoreFocus(menuToggle) ? menuToggle : mainCanvas;
    target.focus({ preventScroll: true });
  }
}

function setRailCollapsed(collapsed, persist = true) {
  const active = document.activeElement;
  const focusInside = rail.contains(active);
  document.body.classList.toggle("rail-collapsed", collapsed);
  railToggle?.setAttribute("aria-expanded", collapsed ? "false" : "true");
  railExpand?.setAttribute("aria-expanded", collapsed ? "false" : "true");
  syncRailInert();
  if (persist) {
    try {
      localStorage.setItem(RAIL_KEY, collapsed ? "1" : "0");
    } catch { /* storage may be unavailable */ }
  }
  // 桌面折叠后收起按钮自身也会 inert，把焦点交给可见的展开按钮。
  if (collapsed && focusInside) {
    const target = canRestoreFocus(railExpand) ? railExpand : mainCanvas;
    target.focus({ preventScroll: true });
  } else if (!collapsed && active === railExpand) {
    // 展开后原触发按钮会隐藏，顺势进入目录，避免焦点重新落到 body。
    const target = canRestoreFocus(railToggle) ? railToggle : mainCanvas;
    target.focus({ preventScroll: true });
  }
}

function restoreRailState() {
  try {
    if (window.innerWidth > 860 && localStorage.getItem(RAIL_KEY) === "1") {
      setRailCollapsed(true, false);
    }
  } catch { /* ignore */ }
}

/* ---------------- events ---------------- */

window.addEventListener("hashchange", render);

menuToggle.addEventListener("click", () => {
  if (document.body.classList.contains("rail-open")) closeRail();
  else openRail(menuToggle);
});
railScrim.addEventListener("click", () => closeRail());
railToggle?.addEventListener("click", () => {
  if (window.innerWidth <= 860) closeRail();
  else setRailCollapsed(true);
});
railExpand?.addEventListener("click", () => setRailCollapsed(false));

window.addEventListener("resize", () => {
  if (window.innerWidth > 860 && document.body.classList.contains("rail-open")) {
    closeRail({ restoreFocus: false });
  }
  syncRailInert();
});

searchInput.addEventListener("input", (e) => filterNav(e.target.value));
searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    searchInput.value = "";
    filterNav("");
    // 不在此处 blur：保留焦点，交由 document 的 closeRail 统一回焦到触发元素。
    return;
  }
  // 输入后按回车是找算法的下一个自然手势：直接跳到首个匹配结果。
  if (e.key === "Enter") {
    e.preventDefault();
    const first = firstVisibleResult();
    if (first) {
      location.hash = first.getAttribute("href");
      closeRail({ restoreFocus: false });
    }
  }
});

indexNav.addEventListener("click", (e) => {
  if (e.target.closest(".algo-link")) closeRail({ restoreFocus: false });
});

document.addEventListener("keydown", (e) => {
  const active = document.activeElement;
  // 只有真正的文本输入态才屏蔽全局快捷键；按钮/链接上的 R、←、→、Escape 依然生效。
  const typing = !!active && (
    active.tagName === "INPUT" ||
    active.tagName === "TEXTAREA" ||
    active.tagName === "SELECT" ||
    active.isContentEditable
  );

  if (window.innerWidth <= 860 && document.body.classList.contains("rail-open") && e.key === "Tab") {
    const focusable = [...rail.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable.at(-1);
    if (first && (!rail.contains(active) || (e.shiftKey && active === first) || (!e.shiftKey && active === last))) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
      return;
    }
  }

  // Escape 先于 typing 判断，确保焦点在按钮/链接/抽屉内时也能关闭抽屉。
  if (e.key === "Escape") {
    closeRail();
    return;
  }
  if (e.key === "/" && !typing) {
    e.preventDefault();
    // 先移除 rail 的 inert，再聚焦搜索框，否则焦点无法进入 inert 子树。
    // 移动端抽屉的 visibility 有 .35s 过渡，需等两帧真正可见后再聚焦。
    if (window.innerWidth <= 860) {
      openRail(active);
      requestAnimationFrame(() => requestAnimationFrame(() => searchInput.focus()));
    } else {
      if (document.body.classList.contains("rail-collapsed")) {
        setRailCollapsed(false);
        requestAnimationFrame(() => searchInput.focus());
      } else {
        searchInput.focus();
      }
    }
    return;
  }
  if (typing) return;
  if (e.key === " " || e.code === "Space") {
    // 焦点在按钮/链接上时让浏览器原生激活，避免与全局播放键双触发。
    if (e.target instanceof Element && e.target.closest('button, a, summary, [role="button"]')) return;
    if (!activeTimeline) return;
    e.preventDefault();
    activeTimeline.toggle();
  } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    let scroller = e.target instanceof Element ? e.target : null;
    while (scroller && scroller !== document.body) {
      const overflowX = getComputedStyle(scroller).overflowX;
      if (scroller.scrollWidth > scroller.clientWidth && (overflowX === "auto" || overflowX === "scroll")) break;
      scroller = scroller.parentElement;
    }
    if (scroller && scroller !== document.body) {
      e.preventDefault();
      const direction = e.key === "ArrowRight" ? 1 : -1;
      scroller.scrollBy({ left: direction * Math.max(80, scroller.clientWidth * 0.6), behavior: "auto" });
      return;
    }
    if (!activeTimeline) return;
    e.preventDefault();
    activeTimeline.step(e.key === "ArrowRight" ? 1 : -1);
  } else if (e.key === "r" || e.key === "R") {
    if (!activeTimeline) return;
    e.preventDefault();
    activeTimeline.reset();
  }
});

/* ---------------- boot ---------------- */

restoreRailState();
renderNav();
const railVersion = document.getElementById("rail-version");
if (railVersion) railVersion.textContent = `v${VERSION}`;
render();
