const VIEW_W = 780;
const VIEW_H = 460;
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

function edgePoints(from, to) {
  const dx = to._x - from._x;
  const dy = to._y - from._y;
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
function lerp(a, b, t) { return a + (b - a) * t; }
function ease(t) { return 1 - Math.pow(1 - t, 3); }

function animatePath(el, from, to, duration = 520) {
  if (motionQuery.matches) {
    if (el._dRaf) cancelAnimationFrame(el._dRaf);
    el._dRaf = null;
    el.setAttribute("d", pathOf(to));
    return;
  }
  if (!from) {
    el.setAttribute("d", pathOf(to));
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, fill: "both" });
    return;
  }
  if (el._dRaf) cancelAnimationFrame(el._dRaf);
  const start = performance.now();
  const tick = (now) => {
    const raw = Math.min(1, (now - start) / duration);
    const t = ease(raw);
    el.setAttribute("d", pathOf({
      x1: lerp(from.x1, to.x1, t), y1: lerp(from.y1, to.y1, t),
      c1x: lerp(from.c1x, to.c1x, t), c1y: lerp(from.c1y, to.c1y, t),
      c2x: lerp(from.c2x, to.c2x, t), c2y: lerp(from.c2y, to.c2y, t),
      x2: lerp(from.x2, to.x2, t), y2: lerp(from.y2, to.y2, t),
    }));
    if (raw < 1) el._dRaf = requestAnimationFrame(tick);
    else el._dRaf = null;
  };
  el._dRaf = requestAnimationFrame(tick);
}

export class BoxTreeView {
  constructor(host) {
    this.host = host;
    this.nodeEls = new Map();
    this.edgeEls = new Map();
    this.linkEls = new Map();
    this.lastLayout = null;
    this._timers = new Set();
    this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.svg.setAttribute("class", "btree-svg");
    this.svg.setAttribute("viewBox", `0 0 ${VIEW_W} ${VIEW_H}`);
    this.svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    this.svg.setAttribute("role", "img");
    this.svg.setAttribute("aria-label", "B 树 / B+ 树结构可视化");
    this.svg.innerHTML = `<defs><marker id="leafArrowPersistent" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto"><path d="M0,0 L5,2.5 L0,5 z" fill="var(--teal)"/></marker></defs>`;
    this.edgeLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");
    this.nodeLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");
    this.svg.appendChild(this.edgeLayer);
    this.svg.appendChild(this.nodeLayer);
    host.innerHTML = "";
    host.appendChild(this.svg);
  }

  update(layout, options = {}) {
    const viewW = Math.max(VIEW_W, layout.width + 40);
    const viewH = Math.max(VIEW_H, layout.height + 40);
    this.svg.setAttribute("viewBox", `0 0 ${viewW} ${viewH}`);
    const shiftX = Math.max(0, (viewW - layout.width) / 2);
    const shiftY = Math.max(6, (viewH - layout.height) / 2);
    layout.nodes.forEach((n) => { n._x += shiftX; n._y += shiftY; });

    const next = new Map(layout.nodes.map((n) => [n.id, n]));
    [...this.nodeEls.entries()].forEach(([id, g]) => {
      if (next.has(id)) return;
      g.style.opacity = "0";
      g.style.transform += " scale(.8)";
      const t = window.setTimeout(() => {
        this._timers.delete(t);
        if (!next.has(id)) g.remove();
      }, 320);
      this._timers.add(t);
      this.nodeEls.delete(id);
    });

    layout.nodes.forEach((n) => {
      let g = this.nodeEls.get(n.id);
      const isNew = !g;
      if (isNew) {
        g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.dataset.key = n.id;
        g.style.transform = `translate(${n._x}px, ${n._y}px)`;
        this.nodeLayer.appendChild(g);
        this.nodeEls.set(n.id, g);
      }
      const signature = `${n.keys.join(",")}|${n.leaf ? "L" : "I"}|${n._w}|${n._h}`;
      if (g.dataset.signature !== signature) {
        g.dataset.signature = signature;
        g.innerHTML = options.renderNode(n);
      }
      const cls = ["bt-node", n.leaf ? "leaf" : "internal", options.classOf?.(n) || ""].filter(Boolean).join(" ");
      g.setAttribute("class", cls + (isNew ? " just" : ""));
      g.style.transform = `translate(${n._x}px, ${n._y}px)`;
    });

    const nextEdges = new Map(layout.edges.map((e) => [`${e.from.id}->${e.to.id}`, e]));
    [...this.edgeEls.entries()].forEach(([key, el]) => {
      if (nextEdges.has(key)) return;
      if (motionQuery.matches) el.style.opacity = "0";
      else el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "both" });
      const t = window.setTimeout(() => {
        this._timers.delete(t);
        el.remove();
      }, 240);
      this._timers.add(t);
      this.edgeEls.delete(key);
    });
    const prevEdges = new Map((this.lastLayout?.edges || []).map((x) => [`${x.from.id}->${x.to.id}`, x]));
    layout.edges.forEach((e) => {
      const key = `${e.from.id}->${e.to.id}`;
      let el = this.edgeEls.get(key);
      if (!el) {
        el = document.createElementNS("http://www.w3.org/2000/svg", "path");
        el.setAttribute("class", "bt-edge");
        this.edgeLayer.appendChild(el);
        this.edgeEls.set(key, el);
      }
      const old = prevEdges.get(key);
      animatePath(el, old ? edgePoints(old.from, old.to) : null, edgePoints(e.from, e.to));
    });

    if (layout.links) {
      const nextLinks = new Map(layout.links.map((l) => [`${l.from.id}->${l.to.id}`, l]));
      [...this.linkEls.entries()].forEach(([key, el]) => {
        if (nextLinks.has(key)) return;
        el.remove();
        this.linkEls.delete(key);
      });
      layout.links.forEach((l) => {
        const key = `${l.from.id}->${l.to.id}`;
        let el = this.linkEls.get(key);
        if (!el) {
          el = document.createElementNS("http://www.w3.org/2000/svg", "path");
          el.setAttribute("class", "leaf-link");
          el.setAttribute("marker-end", "url(#leafArrowPersistent)");
          this.edgeLayer.appendChild(el);
          this.linkEls.set(key, el);
        }
        const x1 = l.from._x + l.from._w / 2 + 3;
        const x2 = l.to._x - l.to._w / 2 - 3;
        const y = l.from._y + 26;
        el.setAttribute("d", `M ${x1} ${y} L ${x2} ${y}`);
      });
    }

    this.lastLayout = layout;
  }

  destroy() {
    this._timers.forEach((t) => window.clearTimeout(t));
    this._timers.clear();
    this.edgeEls.forEach((el) => { if (el._dRaf) cancelAnimationFrame(el._dRaf); });
    this.nodeEls.clear();
    this.edgeEls.clear();
    this.linkEls.clear();
    if (this.svg.parentNode) this.svg.remove();
  }
}
