import { layoutTree } from "./tree.js";

const VIEW_W = 700;
const VIEW_H = 420;
const EASE = "cubic-bezier(.22, 1, .36, 1)";
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

function edgeKey(from, to) {
  return `${from.key}->${to.key}`;
}

function edgePoints(from, to) {
  const dx = to._x - from._x;
  const dy = to._y - from._y;
  // Collinear control points keep the connector perfectly straight while
  // preserving the same interpolation logic used during tree transitions.
  return {
    x1: from._x,
    y1: from._y,
    c1x: from._x + dx / 3,
    c1y: from._y + dy / 3,
    c2x: from._x + (dx * 2) / 3,
    c2y: from._y + (dy * 2) / 3,
    x2: to._x,
    y2: to._y,
  };
}

function pathOf(p) {
  return `M ${p.x1} ${p.y1} C ${p.c1x} ${p.c1y}, ${p.c2x} ${p.c2y}, ${p.x2} ${p.y2}`;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}
function ease(t) {
  return 1 - Math.pow(1 - t, 3);
}

function animatePath(el, from, to, duration = 520) {
  if (motionQuery.matches) {
    if (el._dRaf) cancelAnimationFrame(el._dRaf);
    el._dRaf = null;
    el.setAttribute("d", pathOf(to));
    return;
  }
  if (!from) {
    el.setAttribute("d", pathOf(to));
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out", fill: "both" });
    return;
  }
  if (el._dRaf) cancelAnimationFrame(el._dRaf);
  const start = performance.now();
  const tick = (now) => {
    const raw = Math.min(1, (now - start) / duration);
    const t = ease(raw);
    el.setAttribute(
      "d",
      pathOf({
        x1: lerp(from.x1, to.x1, t),
        y1: lerp(from.y1, to.y1, t),
        c1x: lerp(from.c1x, to.c1x, t),
        c1y: lerp(from.c1y, to.c1y, t),
        c2x: lerp(from.c2x, to.c2x, t),
        c2y: lerp(from.c2y, to.c2y, t),
        x2: lerp(from.x2, to.x2, t),
        y2: lerp(from.y2, to.y2, t),
      })
    );
    if (raw < 1) el._dRaf = requestAnimationFrame(tick);
    else el._dRaf = null;
  };
  el._dRaf = requestAnimationFrame(tick);
}

/**
 * A persistent SVG tree renderer. It keeps DOM nodes and edges alive between
 * frames, so transforms/classes animate naturally instead of the whole SVG
 * being torn down and rebuilt on every step.
 */
export class TreeView {
  constructor(host, options = {}) {
    this.host = host;
    this.options = options;
    this.nodeEls = new Map();
    this.edgeEls = new Map();
    this.lastLayout = { nodes: [], edges: [] };
    this._timers = new Set();
    this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.svg.setAttribute("class", "tree-svg");
    this.svg.setAttribute("viewBox", `0 0 ${VIEW_W} ${VIEW_H}`);
    this.svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    this.svg.setAttribute("role", "img");
    this.svg.setAttribute("aria-label", this.options.label || "二叉树结构可视化");
    this.host.innerHTML = "";
    this.host.appendChild(this.svg);
    this.edgeLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");
    this.nodeLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");
    this.svg.appendChild(this.edgeLayer);
    this.svg.appendChild(this.nodeLayer);
  }

  update(root, options = {}) {
    const o = { ...this.options, ...options };
    const radius = o.radius ?? 20;
    const layout = root ? layoutTree(root, { xGap: 64, yGap: 84, padX: 52, padY: 46 }) : { nodes: [], edges: [] };
    const contentW = layout.nodes.length ? Math.max(...layout.nodes.map((n) => n._x)) + 52 : VIEW_W;
    const contentH = layout.nodes.length ? Math.max(...layout.nodes.map((n) => n._y)) + 46 : VIEW_H;
    const scrollX = contentW > VIEW_W + 1;
    const scrollY = contentH > VIEW_H + 1;
    this.host.classList.toggle("tree-scroll", scrollX || scrollY);
    this.svg.style.width = scrollX ? `${contentW}px` : "100%";
    this.svg.style.height = scrollY ? `${contentH}px` : "100%";
    this.svg.style.maxHeight = scrollY ? "none" : "";
    this.svg.setAttribute("viewBox", `0 0 ${Math.max(VIEW_W, contentW)} ${Math.max(VIEW_H, contentH)}`);
    const shiftX = Math.max(0, (VIEW_W - contentW) / 2);
    const shiftY = Math.max(8, (VIEW_H - contentH) / 2);
    layout.nodes.forEach((n) => {
      n._x += shiftX;
      n._y += shiftY;
    });

    const nextNodes = new Map(layout.nodes.map((n) => [n.key, n]));
    // Remove nodes that no longer exist, with a soft fade.
    [...this.nodeEls.entries()].forEach(([key, g]) => {
      if (nextNodes.has(key)) return;
      g.classList.add("ghost");
      g.style.opacity = "0";
      g.style.transform += " scale(.82)";
      const t = window.setTimeout(() => {
        this._timers.delete(t);
        if (g.parentNode && !nextNodes.has(key)) g.remove();
      }, 380);
      this._timers.add(t);
      this.nodeEls.delete(key);
    });

    layout.nodes.forEach((n) => {
      let g = this.nodeEls.get(n.key);
      const isNew = !g;
      if (isNew) {
        g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.dataset.key = n.key;
        g.innerHTML = `<circle class="node-halo" r="${radius + 3}"></circle><circle r="${radius}"></circle><text class="node-key"></text><text class="node-badge"></text><text class="node-label" text-anchor="middle"></text>`;
        g.style.transform = `translate(${n._x}px, ${n._y}px)`;
        g.style.transformOrigin = `${n._x}px ${n._y}px`;
        this.nodeLayer.appendChild(g);
        this.nodeEls.set(n.key, g);
      }
      g.dataset.x = n._x;
      g.dataset.y = n._y;
      const cls = ["tree-node", o.classOf?.(n) || ""].filter(Boolean).join(" ");
      g.setAttribute("class", cls + (isNew ? " just" : ""));
      g.querySelector(".node-key").textContent = n.key;
      const badge = o.badgeOf?.(n) || "";
      const badgeEl = g.querySelector(".node-badge");
      badgeEl.textContent = badge;
      badgeEl.setAttribute("x", radius + 4);
      badgeEl.setAttribute("y", -radius - 3);
      const label = o.labelOf?.(n) || "";
      const labelEl = g.querySelector(".node-label");
      labelEl.textContent = label;
      labelEl.setAttribute("y", radius + 14);
      const halo = g.querySelector(".node-halo");
      halo.setAttribute("r", radius + 3);
      g.querySelector("circle:nth-of-type(2)").setAttribute("r", radius);
      if (!isNew) {
        g.style.transform = `translate(${n._x}px, ${n._y}px)`;
      }
    });

    const nextEdges = new Map(layout.edges.map((e) => [edgeKey(e.from, e.to), e]));
    [...this.edgeEls.entries()].forEach(([key, el]) => {
      if (nextEdges.has(key)) return;
      if (motionQuery.matches) el.style.opacity = "0";
      else el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: "both" });
      const t = window.setTimeout(() => {
        this._timers.delete(t);
        el.remove();
      }, 260);
      this._timers.add(t);
      this.edgeEls.delete(key);
    });

    const prevEdges = new Map((this.lastLayout?.edges || []).map((x) => [edgeKey(x.from, x.to), x]));
    layout.edges.forEach((e) => {
      const key = edgeKey(e.from, e.to);
      let el = this.edgeEls.get(key);
      const to = edgePoints(e.from, e.to);
      const oldEdge = prevEdges.get(key);
      let from = null;
      if (oldEdge) from = edgePoints(oldEdge.from, oldEdge.to);
      if (!el) {
        el = document.createElementNS("http://www.w3.org/2000/svg", "path");
        el.setAttribute("class", "tree-edge");
        this.edgeLayer.appendChild(el);
        this.edgeEls.set(key, el);
      }
      el.setAttribute("class", "tree-edge " + (o.edgeClassOf?.(e.from, e.to, e.dir) || ""));
      animatePath(el, from, to);
    });

    this.lastLayout = { nodes: layout.nodes, edges: layout.edges };
    this.lastShift = { x: shiftX, y: shiftY };
  }

  destroy() {
    this._timers.forEach((t) => window.clearTimeout(t));
    this._timers.clear();
    this.edgeEls.forEach((el) => { if (el._dRaf) cancelAnimationFrame(el._dRaf); });
    this.nodeEls.clear();
    this.edgeEls.clear();
    if (this.svg.parentNode) this.svg.remove();
  }
}
