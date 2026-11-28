import { graphIndex } from "./graph.js";

function marker(id, color) {
  return `<marker id="${id}" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${color}"/></marker>`;
}

const SVG_NS = "http://www.w3.org/2000/svg";

export class GraphView {
  constructor(host, graph, { radius = 21 } = {}) {
    this.host = host;
    this.graph = graph;
    this.radius = radius;
    this._onNodeClick = null;
    const { edges } = graphIndex(graph);
    this.edgeData = edges;

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "graph-svg");
    svg.setAttribute("viewBox", "0 0 760 430");
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "图结构可视化");
    svg.innerHTML = `<defs>${marker("gArrow", "var(--ink-mute)")}${marker("gArrowHot", "var(--red)")}${marker("gArrowTree", "var(--green)")}${marker("gArrowCand", "var(--gold)")}</defs>`;
    this.svg = svg;
    this.edgeLayer = document.createElementNS(SVG_NS, "g");
    this.nodeLayer = document.createElementNS(SVG_NS, "g");
    svg.appendChild(this.edgeLayer);
    svg.appendChild(this.nodeLayer);

    this.edgeEls = new Map();
    edges.forEach((ed) => {
      const u = ed.uNode;
      const v = ed.vNode;
      const dx = v.x - u.x;
      const dy = v.y - u.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", u.x + ux * (radius + 1));
      line.setAttribute("y1", u.y + uy * (radius + 1));
      line.setAttribute("x2", v.x - ux * (radius + 3));
      line.setAttribute("y2", v.y - uy * (radius + 3));
      line.setAttribute("class", "graph-edge");
      this.edgeLayer.appendChild(line);
      const label = document.createElementNS(SVG_NS, "text");
      label.setAttribute("x", (u.x + v.x) / 2 - uy * 10);
      label.setAttribute("y", (u.y + v.y) / 2 + ux * 10);
      label.setAttribute("class", "graph-edge-label");
      label.style.dominantBaseline = "central";
      this.edgeLayer.appendChild(label);
      this.edgeEls.set(ed.id, { line, label, ed });
    });

    this.nodeEls = new Map();
    this.nodeData = new Map();
    this.nodeParts = new Map();
    graph.nodes.forEach((node) => {
      const g = document.createElementNS(SVG_NS, "g");
      g.setAttribute("class", "graph-node");
      g.setAttribute("data-node", node.id);
      g.setAttribute("transform", `translate(${node.x} ${node.y})`);
      this.syncNodeInteraction(g, node);
      g.innerHTML = `<circle class="node-halo" r="${radius + 2}"></circle><circle r="${radius}"></circle><text>${node.label}</text><text class="dist-label" text-anchor="middle" y="${radius + 17}"></text>`;
      g.addEventListener("click", () => this.onNodeClick?.(node.id));
      g.addEventListener("keydown", (e) => {
        if (typeof this.onNodeClick !== "function") return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          this.onNodeClick(node.id);
        }
      });
      this.nodeLayer.appendChild(g);
      this.nodeEls.set(node.id, g);
      this.nodeData.set(node.id, node);
      this.nodeParts.set(node.id, {
        halo: g.querySelector(".node-halo"),
        circle: g.querySelector("circle:nth-of-type(2)"),
        dist: g.querySelector(".dist-label"),
      });
    });

    host.innerHTML = "";
    host.appendChild(svg);
  }

  set onNodeClick(handler) {
    const interactive = typeof handler === "function";
    if (this._interactive === interactive) {
      this._onNodeClick = interactive ? handler : null;
      return;
    }
    this._interactive = interactive;
    this._onNodeClick = interactive ? handler : null;
    this.nodeEls?.forEach((g, id) => {
      this.syncNodeInteraction(g, this.nodeData.get(id));
    });
  }

  get onNodeClick() {
    return this._onNodeClick;
  }

  syncNodeInteraction(g, node) {
    const interactive = typeof this._onNodeClick === "function";
    g.classList.toggle("is-interactive", interactive);
    if (interactive) {
      g.setAttribute("role", "button");
      g.setAttribute("tabindex", "0");
      g.setAttribute("aria-label", `顶点 ${node.label}`);
    } else {
      g.removeAttribute("role");
      g.removeAttribute("tabindex");
      g.removeAttribute("aria-label");
    }
  }

  update({ nodeClass = () => "", edgeClass = () => "", edgeLabel = (e) => (e.w !== null && e.w !== undefined ? e.w : ""), nodeBadge = () => "", radius = this.radius } = {}) {
    this.edgeEls.forEach(({ line, label, ed }) => {
      const cls = edgeClass(ed);
      line.setAttribute("class", ["graph-edge", cls].filter(Boolean).join(" "));
      if (ed.directed) {
        const markerId = cls === "active" ? "gArrowHot" : cls === "tree" ? "gArrowTree" : cls === "candidate" ? "gArrowCand" : "gArrow";
        line.setAttribute("marker-end", `url(#${markerId})`);
      }
      const text = edgeLabel(ed);
      label.textContent = text === null || text === undefined ? "" : text;
      label.setAttribute("class", ["graph-edge-label", cls].filter(Boolean).join(" "));
    });
    this.nodeEls.forEach((g, id) => {
      const node = this.nodeData.get(id);
      const parts = this.nodeParts.get(id);
      g.setAttribute("class", ["graph-node", this._onNodeClick ? "is-interactive" : "", nodeClass(node)].filter(Boolean).join(" "));
      const badge = nodeBadge(node);
      if (parts.dist.textContent !== String(badge ?? "")) parts.dist.textContent = badge ?? "";
      parts.dist.setAttribute("y", radius + 17);
      parts.halo.setAttribute("r", radius + 2);
      parts.circle.setAttribute("r", radius);
    });
  }
}
