// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Canvas scene: one continuous picture. Nodes stand in a world larger than
// the page, items travel between them, and a camera moves over it all, so a
// thing that leaves one place is the thing that arrives at the next.
//
// Everything on the canvas is a function of time: the times of all moves are
// resolved while the scene is built, and one renderer computes the camera and
// every element from t. Nothing here tweens, so nothing depends on the order
// in which frames are rendered.
//
// Scenes.canvas draws the picture into any scene element; the effect scene
// uses it too. Geometry comes from the format: format.json "scenes.canvas".
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  const STATES = ["accent", "info", "ok", "warn", "danger", "off"];
  // The options of a picture and of the things in it.
  const PARTS = ["nodes", "edges", "items", "moves", "changes", "camera"];
  const OPTIONS = {
    node: ["id", "title", "text", "icon", "pos", "size", "accent", "at", "until", "point", "place", "terminal", "chat"],
    terminal: ["title", "steps", "prompt", "cps", "recording"],
    chat: ["title", "messages", "wps"],
    edge: ["from", "to", "id", "label", "dashed", "accent", "arrow", "at", "until", "flow"],
    flow: ["at", "until", "back", "every"],
    item: ["id", "title", "text", "icon", "in", "slot", "size", "plain", "progress", "at", "until"],
    progress: ["at", "until"],
    move: ["item", "to", "at", "dur", "slot", "stagger", "arc", "point"],
    change: ["on", "at", "until", "state", "title", "text", "icon", "cause", "point"],
    camera: ["to", "at", "dur", "zoom", "margin", "chapter"],
  };
  const SHORT = 24; // px, the shortest edge: its head and a bit of line
  const r2 = (v) => Math.round(v * 100) / 100;
  const r4 = (v) => Math.round(v * 10000) / 10000;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const cubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  // Progress of a move of dur seconds that starts at `at`, eased, 0..1.
  const ease = (t, at, dur) => cubic(clamp((t - at) / dur, 0, 1));
  const ramp = (t, at, dur) => clamp((t - at) / dur, 0, 1);
  const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

  // The camera between two views: the visible rectangle grows or shrinks
  // evenly on a logarithmic scale and its centre follows its width, so the
  // view never leaves the hull of both rectangles.
  function between(a, b, k) {
    const zoom = Math.exp(mix(Math.log(a.zoom), Math.log(b.zoom), k));
    const wa = 1 / a.zoom;
    const wb = 1 / b.zoom;
    const p = Math.abs(wa - wb) < 1e-3 * wa ? k : (1 / zoom - wa) / (wb - wa);
    return { x: mix(a.x, b.x, p), y: mix(a.y, b.y, p), zoom };
  }

  // Draw the picture of o into el. opt: { name, area: { x, y, w, h } the part
  // of the page the camera fits its targets into, home: a view that "all"
  // means instead of every node, font: { max, min } of terminals, dots: the dotted ground }. Returns { run(t) },
  // called after the narration with the scene's start.
  function canvas(ctx, el, o, opt) {
    const { h, svg } = ctx;
    const T = ctx.tokens;
    const G = ctx.format.scenes.canvas;
    const area = opt.area;
    const fail = (msg) => {
      throw new Error(`${opt.kind} "${opt.name}": ${msg}`);
    };
    const warn = (msg) => console.warn(`${opt.kind} "${opt.name}": ${msg}`);

    const sizeOf = ({ size }, what) => {
      if (size != null && !(Array.isArray(size) && size.length === 2 && size.every((v) => v > 0))) fail(`the size of ${what} is [width, height] in px, not ${JSON.stringify(size)}`);
      return size;
    };
    const check = (kind, what, spec) => S.checkOptions(ctx, what, spec, OPTIONS[kind]);
    list(o.nodes).forEach((n, i) => {
      check("node", `node "${n.id || i}"`, n);
      if (n.terminal) check("terminal", `the terminal of node "${n.id || i}"`, n.terminal);
      if (n.chat) check("chat", `the chat of node "${n.id || i}"`, n.chat);
      if (n.terminal && n.chat) fail(`node "${n.id || i}" has a terminal and a chat; give each its own node`);
    });
    list(o.edges).forEach((e) => {
      const name = `edge "${e.id || `${e.from}-${e.to}`}"`;
      check("edge", name, e);
      if (e.flow && e.flow !== true) check("flow", `the flow of ${name}`, e.flow);
    });
    list(o.items).forEach((it, i) => {
      check("item", `item "${it.id || i}"`, it);
      if (it.progress) check("progress", `the progress of item "${it.id || i}"`, it.progress);
    });
    list(o.moves).forEach((m) => check("move", `the move to "${m.to}"`, m));
    list(o.changes).forEach((c) => check("change", `the change on "${c.on}"`, c));
    list(o.camera).forEach((c, i) => check("camera", `camera entry ${i + 1}`, c));

    const things = new Map(); // id -> node, item or edge
    const messages = []; // of the chats, to point at: { kind, where, w, h, until }
    const add = (id, thing) => {
      if (things.has(id)) fail(`two things are called "${id}"`);
      things.set(id, Object.assign(thing, { id, changes: [] }));
      return thing;
    };
    const node = (id, what) => {
      const n = things.get(id);
      return n && n.kind === "node" ? n : fail(`${what} names no node "${id}"`);
    };

    // ---- nodes ----
    const nodes = list(o.nodes).map((spec, i) => {
      // A chat is a window like a terminal, in its size.
      const type = spec.terminal || spec.chat ? "terminal" : spec.place ? "place" : "card";
      const [w, ht] = sizeOf(spec, `the node "${spec.id}"`) || [G[type].width, G[type].height];
      const [x, y] = spec.pos || fail(`node "${spec.id || i}" has no pos`);
      const t1 = h("div", { class: "cv-title", text: spec.title || (type === "card" ? spec.id : "") });
      const t2 = h("div", { class: "cv-text", text: spec.text || "" });
      const n = add(spec.id || `n${i}`, { kind: "node", type, spec, x, y, w, h: ht, t1, t2, head: 0 });
      n.el = h("div", { class: `cv-node cv-${type}${spec.accent ? " accent" : ""}`, "data-id": n.id, style: `left:${r2(x - w / 2)}px;top:${r2(y - ht / 2)}px;width:${w}px;height:${ht}px` });
      if (type === "card") {
        // A narrow card stacks its icon and text.
        if (ht > w * 0.6) n.el.classList.add("stack");
        n.icon = spec.icon === false ? null : ctx.icon(spec.icon || "nodes");
        n.body = [n.icon, h("div", { class: "cv-txt" }, [t1, t2])];
      } else {
        n.body = [];
        if (spec.chat) {
          n.chat = S.chatWindow(ctx, spec.chat, `${opt.kind} "${opt.name}"`);
          n.body.push(n.chat.el);
        } else if (type === "terminal") {
          n.term = S.terminalWindow(ctx, spec.terminal, { width: w, height: ht, max: (opt.font || G.terminal).max, min: (opt.font || G.terminal).min, hint: spec.terminal.recording || (spec.terminal.steps || []).some((st) => st.recording) ? "record a smaller terminal (cols, rows) or shorter lines" : "make the node wider (size) or shorten the lines", crop: true });
          n.body.push(n.term.el);
        }
        if (spec.title || spec.text) {
          n.head = G.head;
          n.body.push(h("div", { class: "cv-head", style: `top:${-G.head}px` }, [t1, t2]));
        }
      }
      return n;
    });
    if (!nodes.length) fail("no nodes");

    // ---- items ----
    const items = list(o.items).map((spec, i) => {
      const [w, ht] = sizeOf(spec, "an item") || [G.item.width, G.item.height];
      const t1 = h("div", { class: "cv-title", text: spec.title || spec.id || "" });
      const t2 = spec.text ? h("div", { class: "cv-text", text: spec.text }) : null;
      const it = add(spec.id || `i${i}`, { kind: "item", spec, w, h: ht, t1, t2 });
      it.home = node(spec.in, `item "${it.id}": in`);
      it.icon = spec.icon ? ctx.icon(spec.icon) : null;
      it.bar = spec.progress ? h("i") : null;
      it.el = h("div", { class: `cv-item${spec.plain ? " plain" : ""}`, "data-id": it.id, style: `left:${-w / 2}px;top:${-ht / 2}px;width:${w}px;height:${ht}px` });
      it.body = [it.icon, h("div", { class: "cv-txt" }, [t1, t2, it.bar ? (it.track = h("div", { class: "cv-bar" }, [it.bar])) : null])];
      return it;
    });

    // ---- edges ----
    // A curve from border to border that leaves and arrives square to it.
    const route = (a, b) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const gapX = Math.abs(dx) - (a.w + b.w) / 2;
      const gapY = Math.abs(dy) - (a.h + b.h) / 2;
      const [g0, g1] = G.edgeGap;
      // Too short for a curve that turns: a straight line between the parts of
      // the borders that face each other, so its head points at the node.
      const [gap, side] = gapX >= gapY ? [gapX, dy] : [gapY, dx];
      // A title above the lower node is in the way of the edge, where there is
      // room for both; else the edge runs beside it to the border.
      const above = gapX < gapY ? (dy < 0 ? a : b).head : 0;
      const head = gap - above >= SHORT ? above : 0;
      const span = gap - head - g0 - g1;
      if (gap >= 0 && (span < SHORT || span < 0.4 * Math.abs(side))) {
        const cut = Math.max(0, SHORT - span) / 2;
        const facing = (p, q, n) => {
          const mid = (Math.max(p.x0, q.x0) + Math.min(p.x1, q.x1)) / 2;
          const inset = Math.min(40, (n.x1 - n.x0) / 4);
          return clamp(mid, n.x0 + inset, n.x1 - inset);
        };
        const across = (n) => (gapX >= gapY ? { x0: n.y - n.h / 2, x1: n.y + n.h / 2 } : { x0: n.x - n.w / 2, x1: n.x + n.w / 2 });
        const [p, q] = [across(a), across(b)];
        const [u, v] = [facing(p, q, p), facing(p, q, q)];
        const s = Math.sign(gapX >= gapY ? dx : dy) || 1;
        if (gapX >= gapY) return `M${r2(a.x + s * (a.w / 2 + g0 - cut))},${r2(u)} L${r2(b.x - s * (b.w / 2 + g1 - cut))},${r2(v)}`;
        return `M${r2(u)},${r2(a.y + s * (a.h / 2 + g0 - cut) - (s < 0 ? head : 0))} L${r2(v)},${r2(b.y - s * (b.h / 2 + g1 - cut) - (s > 0 ? head : 0))}`;
      }
      if (gapX >= gapY) {
        const s = Math.sign(dx) || 1;
        const x0 = a.x + s * (a.w / 2 + g0);
        const x1 = b.x - s * (b.w / 2 + g1);
        const m = (x0 + x1) / 2;
        return `M${r2(x0)},${r2(a.y)} C${r2(m)},${r2(a.y)} ${r2(m)},${r2(b.y)} ${r2(x1)},${r2(b.y)}`;
      }
      const s = Math.sign(dy) || 1;
      const y0 = a.y + s * (a.h / 2 + g0) - (s < 0 ? head : 0);
      const y1 = b.y - s * (b.h / 2 + g1) - (s > 0 ? head : 0);
      const m = (y0 + y1) / 2;
      return `M${r2(a.x)},${r2(y0)} C${r2(a.x)},${r2(m)} ${r2(b.x)},${r2(m)} ${r2(b.x)},${r2(y1)}`;
    };
    const wires = svg("svg", { class: "cv-wires", width: 1, height: 1 });
    // The first len px of a route, which is one straight or cubic segment.
    function cutAt(d, len) {
      const n = d.match(/-?[\d.]+/g).map(Number);
      let pts = [];
      for (let i = 0; i < n.length; i += 2) pts.push([n[i], n[i + 1]]);
      const head = (k) => {
        const left = [pts[0]];
        for (let row = pts; row.length > 1; ) {
          row = row.slice(1).map((p, i) => [mix(row[i][0], p[0], k), mix(row[i][1], p[1], k)]);
          left.push(row[0]);
        }
        const [a, ...rest] = left.map((p) => `${r2(p[0])},${r2(p[1])}`);
        return `M${a} ${pts.length > 2 ? "C" : "L"}${rest.join(" ")}`;
      };
      let [lo, hi] = [0, 1];
      for (let i = 0; i < 16; i++) {
        const k = (lo + hi) / 2;
        if (svg("path", { d: head(k) }).getTotalLength() < len) lo = k;
        else hi = k;
      }
      return head(lo);
    }
    // A line that draws itself with a head at its end: draw(k), k in 0..1.
    // Dashed lines fade in, because their dashes cannot also hide the rest.
    // With a head, the stroke ends inside it, so its round cap does not blunt
    // the tip; `path` is the whole way, for what runs along the line.
    function line(cls, d, dashed, arrow) {
      const path = svg("path", { d });
      const L = path.getTotalLength();
      const p = path.getPointAtLength(L);
      const q = path.getPointAtLength(Math.max(0, L - 2));
      const head = arrow === "none" ? null : svg("path", { class: "cv-arrow", d: "M2,0 L-15,-9 L-15,9 Z", transform: `translate(${r2(p.x)} ${r2(p.y)}) rotate(${r2((Math.atan2(p.y - q.y, p.x - q.x) * 180) / Math.PI)})` });
      const shaft = svg("path", { class: "cv-line", d: head ? cutAt(d, Math.max(0, L - 10)) : d });
      const g = svg("g", { class: cls }, [shaft]);
      wires.append(g);
      if (head) g.append(head);
      if (!dashed) shaft.setAttribute("stroke-dasharray", `${r2(L)} ${r2(L + 40)}`);
      return {
        g,
        path,
        shaft,
        L,
        draw(k) {
          shaft.setAttribute(dashed ? "opacity" : "stroke-dashoffset", dashed ? r4(k) : r2((L + 20) * (1 - k)));
          if (head) head.setAttribute("opacity", r4(clamp(k * 8 - 7, 0, 1)));
        },
      };
    }
    // The way from a cause to its effect: straight there, else from below or
    // from above when another node is in between at t.
    const around = (a, b, t) => {
      const s = Math.sign(b.x - a.x) || 1;
      const x0 = a.x + s * (a.w / 2 + G.edgeGap[0]);
      const swing = (side) => {
        const y1 = b.y + side * (b.h / 2 + G.edgeGap[1]) - (side < 0 ? b.head : 0);
        const y0 = clamp(y1 + side * 30, a.y - a.h / 2 + 30, a.y + a.h / 2 - 30);
        const y = y1 + side * 110;
        return `M${r2(x0)},${r2(y0)} C${r2(mix(x0, b.x, 0.4))},${r2(y)} ${r2(b.x)},${r2(y)} ${r2(b.x)},${r2(y1)}`;
      };
      const free = (d) => {
        const path = svg("path", { d });
        const L = path.getTotalLength();
        for (let i = 1; i < 40; i++) {
          const p = path.getPointAtLength((L * i) / 40);
          if (nodes.some((n) => n !== a && n !== b && n.until > t && Math.abs(p.x - n.x) < n.w / 2 && Math.abs(p.y - n.y) < n.h / 2)) return false;
        }
        return true;
      };
      return [route(a, b), swing(1), swing(-1)].find(free) || route(a, b);
    };
    const edges = list(o.edges).map((spec) => {
      const a = node(spec.from, "an edge");
      const b = node(spec.to, "an edge");
      const e = add(spec.id || `${spec.from}-${spec.to}`, { kind: "edge", spec, a, b, body: [] });
      // Edges that run both ways stand side by side.
      const both = a !== b && list(o.edges).some((x) => x.from === spec.to && x.to === spec.from);
      const lane = both ? 16 * (Math.sign(b.x - a.x) || Math.sign(b.y - a.y)) : 0;
      const gaps = [Math.abs(b.x - a.x) - (a.w + b.w) / 2, Math.abs(b.y - a.y) - (a.h + b.h) / 2];
      const shift = (n) => (gaps[0] >= gaps[1] ? { y: n.y - lane } : { x: n.x + lane });
      e.d = both ? route(Object.assign({}, a, shift(a)), Object.assign({}, b, shift(b))) : route(a, b);
      e.line = line(`cv-edge${spec.accent ? " accent" : ""}${spec.dashed ? " dashed" : ""}`, e.d, spec.dashed, spec.arrow);
      const mid = e.line.path.getPointAtLength(e.line.L / 2);
      e.x = mid.x;
      e.y = mid.y;
      return e;
    });
    // Labels, once every node is known: not on a line that they would hide.
    const boxes = new Map(nodes.map((n) => [n, { x: n.x, y: n.y - n.head / 2, w: n.w, h: n.h + n.head }]));
    const labels = [];
    for (const e of edges) {
      if (!e.spec.label) continue;
      const size = S.labelSize(e.spec.label, T.num("canvas.text-size"), 18, 6);
      const p = S.placeLabel({ path: e.line.path, size, a: boxes.get(e.a), b: boxes.get(e.b), nodes: [...boxes.values()], labels, others: edges.filter((x) => x !== e).map((x) => x.line.path), page: opt.home ? { w: ctx.format.width, h: ctx.format.height } : null });
      if (!p.free) warn(`the label "${e.spec.label}" of the edge "${e.id}" hides its line or a node, because there is no free place for it at its edge; shorten it, or move the nodes apart`);
      labels.push((e.labelBox = p.box));
      e.label = h("div", { class: `cv-label-at ${p.side}`, style: `left:${r2(p.x)}px;top:${r2(p.y)}px` }, [h("span", { class: "cv-label", text: e.spec.label })]);
    }

    // ---- the world ----
    const dots = opt.dots ? h("div", { class: "cv-dots" }) : null;
    const world = h("div", { class: "cv-world" }, [wires, ...nodes.map((n) => n.el), ...edges.map((e) => e.label), ...items.map((it) => it.el)]);
    el.append(...[dots, world].filter(Boolean));

    // ---- camera ----
    const bounds = (ns) => ({
      x0: Math.min(...ns.map((n) => n.x - n.w / 2)),
      x1: Math.max(...ns.map((n) => n.x + n.w / 2)),
      y0: Math.min(...ns.map((n) => n.y - n.h / 2 - n.head)),
      y1: Math.max(...ns.map((n) => n.y + n.h / 2)),
    });
    function view(key) {
      const to = key.to == null ? "all" : key.to;
      if (to === "all" && opt.home) return Object.assign({}, opt.home, key.zoom ? { zoom: key.zoom } : null);
      const b = bounds(to === "all" ? nodes : list(to).map((id) => node(id, "the camera")));
      const m = 2 * (key.margin != null ? key.margin : G.margin);
      const fit = Math.min(area.w / (b.x1 - b.x0 + m), area.h / (b.y1 - b.y0 + m));
      const zoom = key.zoom || Math.min(fit, G.zoom[1]);
      if (zoom < G.zoom[0]) warn(`the camera shows ${to === "all" ? "everything" : list(to).join(", ")} at zoom ${zoom.toFixed(2)}, too small to read; move the nodes closer together`);
      return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, zoom };
    }
    const keys = list(o.camera).slice();
    const first = keys.length && keys[0].at == null ? keys.shift() : { to: "all" };
    const start = view(first);
    const shots = []; // { at, dur, a, b }: the camera's moves in order
    const camera = (t) => {
      let v = start;
      for (const s of shots) {
        if (t < s.at) break;
        v = t >= s.at + s.dur ? s.b : between(s.a, s.b, ease(t, s.at, s.dur));
      }
      return v;
    };
    const centre = [area.x + area.w / 2, area.y + area.h / 2];
    // A world position on the page at t.
    const onPage = (p, t) => {
      const c = camera(t);
      return { x: centre[0] + (p.x - c.x) * c.zoom, y: centre[1] + (p.y - c.y) * c.zoom };
    };

    // Where an item is at t: { x, y, scale, opacity }; filled in by run().
    const placeOf = (it, t) => {
      let p = it.first;
      for (const m of it.legs || []) {
        if (t < m.at) break;
        const k = ease(t, m.at, m.dur);
        p = {
          x: mix(m.a.x, m.b.x, k),
          y: mix(m.a.y, m.b.y, k) - m.arc * Math.sin(Math.PI * k),
          scale: mix(m.a.scale, m.b.scale, k),
          // Out of a card and into one: solid for most of the way.
          opacity: Math.min(m.a.opacity || ramp(k, 0.02, 0.15), m.b.opacity || 1 - ramp(k, 0.85, 0.13)),
        };
      }
      return p;
    };

    // Everything has a name that gestures can aim at, wherever the camera is.
    for (const th of things.values()) {
      th.where = (t) => onPage(th.kind === "item" ? placeOf(th, t) : th, t);
      ctx.object(th.id, th.where);
    }

    // The presenter's hand is small in these scenes, so what it points at or
    // presents gets a mark: an arrow that flies there from the presenter.
    const marks = svg("svg", { class: "cv-marks" });
    const ARROW = 96; // px, from its tip to its tail
    const TIP = 8; // px between the tip and the thing
    const FLY = 0.5; // s
    // The box of a thing on the page at t, its title included: centre and half sizes.
    const boxOf = (th, t) => {
      const p = th.where(t);
      const k = camera(t).zoom * (th.kind === "item" ? placeOf(th, t).scale : 1);
      const head = th.head || 0;
      return { x: p.x, y: p.y - (head * k) / 2, w: ((th.w || 0) * k) / 2, h: (((th.h || 0) + head) * k) / 2 };
    };
    // The point `far` px outside a box, in the direction a from its centre.
    const outside = (b, a, far) => {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const edge = Math.min(b.w / Math.max(1e-6, Math.abs(c)), b.h / Math.max(1e-6, Math.abs(s)));
      return { x: b.x + c * (edge + far), y: b.y + s * (edge + far) };
    };
    const frame = (ctx.shot !== "hidden" && (ctx.format.shots[ctx.shot] || {}).frame) || null;
    const host = frame && { x: frame.left + frame.width / 2, y: frame.top + frame.height / 2, w: frame.width / 2, h: frame.height / 2 };
    // Where the arrow at a thing stands, { a, size }: on the presenter's side,
    // or turned from it as little as keeps it on the page and off everything
    // else that is there until `end`; smaller where there is no room, and else
    // where it covers least.
    function stand(th, t, end) {
      const b = boxOf(th, t);
      const toHost = host ? Math.atan2(host.y - b.y, host.x - b.x) : Math.PI / 2;
      const there = (o) => o !== th && (o.at == null || o.at < end) && t < o.until && (o.kind !== "item" || Math.max(placeOf(o, t).opacity, placeOf(o, end).opacity) > 0.5);
      // Of the messages, only those of the same chat: a chat is a node to the rest.
      const others = [...nodes, ...items, ...messages.filter((m) => m.node === th.node)].filter(there).map((o) => boxOf(o, t));
      for (const e of edges) {
        if (!e.spec.label || !there(e)) continue;
        const { x, y } = onPage(e.labelBox, t);
        const k = camera(t).zoom;
        others.push({ x, y, w: (e.labelBox.w * k) / 2, h: (e.labelBox.h * k) / 2 });
      }
      // Not what the thing is in, which is around it.
      const inTheWay = others.filter((o) => Math.abs(b.x - o.x) > o.w || Math.abs(b.y - o.y) > o.h).concat(host || []);
      let best = null;
      for (const size of [1, 0.7]) {
        for (let i = 0; i < 24; i++) {
          const a = toHost + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 12;
          const covers = [0.2, 0.45, 0.7, 1].filter((k) => {
            const p = outside(b, a, TIP + k * ARROW * size);
            const off = p.x < 20 || p.y < 20 || p.x > ctx.format.width - 20 || p.y > ctx.format.height - 20;
            return off || inTheWay.some((o) => Math.abs(p.x - o.x) < o.w + 24 * size && Math.abs(p.y - o.y) < o.h + 24 * size);
          }).length;
          if (!best || covers < best.covers) best = { a, size, covers };
          if (!covers) return best;
        }
      }
      return best;
    }
    // The marks of every gesture at a thing: a function of t that draws them.
    function pointers() {
      const all = [...things.values(), ...messages].flatMap((th) => ctx.pointings(th.where).map((g) => Object.assign({ at: g.t, end: g.t + g.dur, th }, stand(th, g.t + FLY, g.t + g.dur))));
      for (const m of all) {
        m.arrow = svg("path", { class: "cv-pointer", d: "M0,0 L38,-31 Q46,-37 46,-27 L46,-13 L88,-13 Q96,-13 96,-5 L96,5 Q96,13 88,13 L46,13 L46,27 Q46,37 38,31 Z" });
        m.ring = svg("rect", { class: "cv-ring" });
        marks.append(m.ring, m.arrow);
      }
      return (t) => {
        for (const m of all) {
          const on = ramp(t, m.at, 0.12) * (1 - ramp(t, m.end - 0.3, 0.3)) * (1 - ramp(t, m.th.until, 0.3));
          m.arrow.setAttribute("opacity", r4(on));
          const k = ease(t, m.at, FLY);
          const b = boxOf(m.th, t);
          // At rest it nudges the thing.
          const nudge = k < 1 ? 0 : 9 * (1 - Math.cos(2 * Math.PI * 1.1 * (t - m.at - FLY)));
          const p = outside(b, m.a, TIP + nudge);
          const from = host || outside(b, m.a, 160);
          m.arrow.setAttribute("transform", `translate(${r2(mix(from.x, p.x, k))} ${r2(mix(from.y, p.y, k))}) rotate(${r2((m.a * 180) / Math.PI)}) scale(${r4(m.size * mix(0.5, 1, k))})`);
          const q = ramp(t, m.at + FLY, 0.6);
          const out = 4 + 26 * q;
          m.ring.setAttribute("opacity", r4(on * (q > 0 ? 1 - q : 0)));
          for (const [name, v] of [["x", b.x - b.w - out], ["y", b.y - b.h - out], ["width", 2 * (b.w + out)], ["height", 2 * (b.h + out)], ["rx", 22 + out]]) m.ring.setAttribute(name, r2(v));
        }
      };
    }

    function run(t0) {
      const glances = [];
      const glanceAt = (at, th, o) => glances.push(Object.assign({ at, th, hold: 0.8 }, o));

      // Terminals first: their typed commands are the first thing to look at.
      for (const n of nodes) if (n.term) n.term.run(t0, (at, hold) => glanceAt(at, n, { hold }));
      for (const n of nodes) {
        if (!n.chat) continue;
        for (const m of n.chat.run(t0)) {
          if (things.has(m.id)) fail(`a message and a thing are both called "${m.id}"`);
          // Measured in the frame: the fonts may not have loaded yet.
          const inWorld = (b) => ({ x: n.x - n.w / 2 + b.x, y: n.y - n.h / 2 + b.y });
          const at = (t) => onPage(inWorld(m.box(t)), t);
          messages.push({
            kind: "message",
            where: at,
            node: n,
            at: m.at,
            get w() { return m.box(0).w; },
            get h() { return m.box(0).h; },
            get until() { return n.until; },
          });
          if (m.done != null) messages.push({ kind: "output", node: n, at: m.done, where: (t) => onPage(inWorld(m.out(t) || m.box(t)), t), get w() { return (m.out(0) || m.box(0)).w; }, get h() { return (m.out(0) || m.box(0)).h; }, get until() { return n.until; } });
          ctx.object(m.id, at);
          if (m.point) ctx.point(m.at, m.id);
          else if (m.kind !== "ask") glanceAt(m.at, n, { hold: 1 });
        }
      }
      const cue = (th) => (th.spec.at == null ? null : ctx.due(th.spec.at, `${th.kind} "${th.id}"`));
      // When a thing goes: its own `until`, or earlier with what it belongs to.
      const goes = (th, ...owners) => {
        const own = th.spec.until != null ? ctx.time(th.spec.until) : Infinity;
        th.until = Math.min(own, ...owners.map((n) => n.until));
        if (th.at != null && th.at >= th.until) fail(`${th.kind} "${th.id}" goes at ${th.until.toFixed(1)} s, before it appears at ${th.at.toFixed(1)} s (at, until)`);
        if (own < Infinity && own === th.until) glanceAt(own, th);
      };
      for (const n of nodes) {
        n.at = cue(n);
        if (n.at != null) glanceAt(n.at, n, { point: n.spec.point });
        goes(n);
      }
      // A node may take the place of one that is gone.
      const meet = (a, b) => Math.max(a.at == null ? -Infinity : a.at, b.at == null ? -Infinity : b.at) < Math.min(a.until, b.until);
      nodes.forEach((a, i) => {
        for (const b of nodes.slice(i + 1)) if (meet(a, b) && Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2) warn(`nodes "${a.id}" and "${b.id}" overlap; move them apart (pos) or make them smaller (size)`);
      });
      for (const e of edges) {
        // An edge without a cue comes with the later of its ends.
        const own = cue(e);
        const ends = [e.a.at, e.b.at].filter((v) => v != null);
        e.at = own != null ? own : ends.length ? Math.max(...ends) + 0.2 : null;
        goes(e, e.a, e.b);
        if (e.spec.flow) {
          const f = e.spec.flow === true ? {} : e.spec.flow;
          const every = f.every || T.num("canvas.flow-every");
          const travel = e.line.L / T.num("canvas.flow-speed");
          const n = Math.max(1, Math.ceil(travel / every));
          e.flow = {
            at: f.at != null ? ctx.due(f.at, `the flow of the edge "${e.id}"`) : e.at != null ? e.at + 0.6 : -travel,
            until: f.until != null ? ctx.time(f.until) : Infinity,
            back: !!f.back,
            every,
            travel,
            dots: Array.from({ length: n }, () => svg("circle", { class: "cv-flow", r: 8 })),
          };
          e.line.g.append(...e.flow.dots);
        }
      }

      // Camera moves: each starts once the previous one has ended.
      let free = -Infinity;
      for (const key of keys) {
        if (key.at == null) fail("only the first camera entry may leave out at");
        const dur = key.dur || T.num("canvas.camera-dur");
        const at = Math.max(ctx.time(key.at), free);
        ctx.due(at, `the camera's move to ${list(key.to == null ? "all" : key.to).join(", ")}`, at + dur);
        shots.push({ at, dur, a: camera(Infinity), b: view(key), key });
        free = at + dur;
        if (key.chapter) ctx.chapters.push({ title: key.chapter, start: at });
        ctx.layouts.push({ name: `${opt.kind}:${list(key.to == null ? "all" : key.to).join("+")}`, start: at });
      }

      // ---- items: who is in which slot, in the order of time ----
      const slots = new Map(nodes.map((n) => [n, new Map()]));
      const take = (it, n, slot) => {
        const used = slots.get(n);
        let i = slot != null ? slot : 0;
        if (slot == null) while (used.has(i)) i++;
        used.set(i, it);
        it.leave = () => {
          if (used.get(i) === it) used.delete(i);
        };
        return i;
      };
      // An item in a card is inside it and not visible; in a place or a
      // terminal it has a slot: rows from the top, in a terminal from the
      // bottom, where the output ends last.
      const seat = (it, n, slot) => {
        if (n.type === "card") {
          it.leave = () => {};
          return { x: n.x, y: n.y, scale: 0.3, opacity: 0 };
        }
        const inner = n.w - 2 * G.pad;
        const scale = Math.min(1, inner / it.w);
        const w = it.w * scale;
        const ht = it.h * scale;
        const cols = Math.max(1, Math.floor((inner + G.gap) / (w + G.gap)));
        const i = take(it, n, slot);
        const row = Math.floor(i / cols);
        const off = G.pad + ht / 2 + row * (ht + G.gap);
        if (off + ht / 2 > n.h - G.pad / 2) warn(`item "${it.id}" does not fit in "${n.id}"; make the node larger (size) or the items smaller`);
        return {
          x: n.x - (cols * (w + G.gap) - G.gap) / 2 + (i % cols) * (w + G.gap) + w / 2,
          y: n.type === "terminal" ? n.y + n.h / 2 - off : n.y - n.h / 2 + off,
          scale,
          opacity: 1,
        };
      };
      const events = [];
      for (const it of items) {
        it.at = cue(it);
        it.legs = [];
        if (it.at != null) glanceAt(it.at, it);
        goes(it);
        // Before what appears or arrives at the same time, which takes its slot.
        if (it.until < Infinity) events.unshift({ at: it.until, it, goes: true });
        events.push({ at: it.at == null ? -Infinity : it.at, it });
      }
      for (const m of list(o.moves)) {
        if (m.at == null) fail(`a move to "${m.to}" has no at`);
        list(m.item).forEach((id, i) => {
          const it = things.get(id);
          if (!it || it.kind !== "item") fail(`a move names no item "${id}"`);
          events.push({ at: ctx.time(m.at) + i * (m.stagger != null ? m.stagger : 0.25), it, to: node(m.to, "a move"), m, i });
        });
        glanceAt(ctx.time(m.at), things.get(list(m.item)[0]), { hold: 1.2, point: m.point });
      }
      // sort() is stable: events at one time keep the order they are written in.
      for (const ev of events.sort((a, b) => (a.at === b.at ? 0 : a.at - b.at))) {
        const { it, m } = ev;
        if (ev.goes) {
          it.leave();
          continue;
        }
        if (!ev.to) {
          it.now = it.first = seat(it, it.home, it.spec.slot);
          it.in = it.home;
          continue;
        }
        if (!it.first) fail(`item "${it.id}" moves before it appears`);
        const prev = it.legs[it.legs.length - 1];
        const at = Math.max(ev.at, prev ? prev.at + prev.dur : -Infinity);
        const dur = m.dur || T.num("canvas.move-dur");
        ctx.due(at, `the move of "${it.id}" to "${ev.to.id}"`, at + dur);
        if (at >= Math.min(it.until, it.in.until)) fail(`item "${it.id}" moves at ${at.toFixed(1)} s, after ${it.until <= it.in.until ? "it" : `"${it.in.id}" with it`} has gone (until)`);
        if (at + dur > ev.to.until) fail(`item "${it.id}" moves to "${ev.to.id}", which has gone when it arrives at ${(at + dur).toFixed(1)} s (until)`);
        it.leave();
        it.in = ev.to;
        const b = seat(it, ev.to, m.slot != null ? m.slot + ev.i : null);
        const arc = m.arc != null ? m.arc : Math.min(110, Math.hypot(b.x - it.now.x, b.y - it.now.y) * 0.14);
        it.legs.push({ at, dur, a: it.now, b, arc });
        it.now = b;
        // A card that takes an item in swells as it arrives.
        if (ev.to.type === "card") ev.to.changes.push({ at: at + dur * 0.85, until: Infinity });
      }
      // What is in a node goes with it.
      for (const it of items) it.until = Math.min(it.until, it.in.until);
      for (const it of items) if (it.bar) it.fill = { at: ctx.time(it.spec.progress.at), until: ctx.due(it.spec.progress.until, `the end of the progress of "${it.id}"`) };

      // ---- changes ----
      for (const spec of list(o.changes)) {
        const th = things.get(spec.on) || fail(`a change names nothing on the canvas: "${spec.on}"`);
        if (spec.at == null) fail(`the change on "${spec.on}" has no at`);
        if (spec.state && !STATES.includes(spec.state)) fail(`unknown state "${spec.state}" (${STATES.join(", ")})`);
        const c = { at: ctx.due(spec.at, `the change on "${spec.on}"`), until: spec.until != null ? ctx.time(spec.until) : Infinity, spec };
        if (spec.cause) {
          // An arrow from the cause runs to the thing, which then changes.
          if (th.kind !== "node") fail(`"${th.id}" is no node, so it cannot have a cause`);
          const from = node(spec.cause, "a cause");
          c.wire = line("cv-cause", around(from, th, c.at), false, "end");
          c.start = c.at;
          c.at += T.num("canvas.cause-dur");
        }
        if (c.at >= th.until) fail(`the change on "${th.id}" shows at ${c.at.toFixed(1)} s, but it has gone at ${th.until.toFixed(1)} s (until)`);
        glanceAt(c.at, th, { point: spec.point });
        th.changes.push(c);
      }
      for (const th of things.values()) {
        th.changes.sort((a, b) => a.at - b.at);
        // A state lasts until the next one.
        const stated = th.changes.filter((c) => c.spec && c.spec.state);
        stated.forEach((c, i) => {
          c.end = Math.min(c.until, i + 1 < stated.length ? stated[i + 1].at : Infinity);
          if (c.spec.state === "off") return;
          if (th.kind === "edge") {
            const head = th.line.g.querySelector(".cv-arrow");
            c.tint = svg("g", { class: `cv-state-${c.spec.state}` }, [svg("path", { class: "cv-line", d: th.line.shaft.getAttribute("d") }), head && svg("path", { class: "cv-arrow", d: head.getAttribute("d"), transform: head.getAttribute("transform") })]);
            th.line.g.append(c.tint);
          } else {
            c.tint = h("div", { class: `cv-tint cv-state-${c.spec.state}` });
          }
        });
        if (th.kind !== "edge") th.el.append(...[...stated.map((c) => c.tint), ...th.body].filter(Boolean));
      }

      el.append(marks);

      // Look at what happens, once per moment: a glance that starts while
      // another one lasts is left out. `point: true` points at it instead.
      let last = -Infinity;
      for (const g of glances.sort((a, b) => a.at - b.at)) {
        if (g.point) ctx.point(g.at, g.th.id);
        if (ctx.shot === "hidden") continue;
        if (g.point || g.at < last) continue;
        const s = ctx.format.shots[ctx.shot].frame;
        const p = onPage(g.th.kind === "item" ? placeOf(g.th, g.at) : g.th, g.at);
        ctx.glance(g.at, g.hold, clamp((p.x - s.left - s.width / 2) / 1400, -0.9, 0.9), clamp((p.y - s.top - s.height / 2) / 900, -0.5, 0.3));
        last = g.at + g.hold;
      }

      // ---- the frame at t ----
      const label = el.querySelector(".chapter b");
      const title = label && label.textContent;
      // Every icon the picture shows, made once: an unknown name warns here.
      const icons = new Map();
      for (const th of [...nodes, ...items]) {
        if (!th.icon) continue;
        for (const c of [th, ...th.changes]) {
          const name = (c.spec && c.spec.icon) || "nodes";
          if (!icons.has(name)) icons.set(name, ctx.icon(name).innerHTML);
        }
      }
      // The state of a thing at t: its texts and icon, dimming and swelling.
      function look(th, t) {
        let pop = 0;
        let dim = 0;
        let text = th.spec.text || "";
        let name = th.spec.title || (th.kind === "node" && th.type !== "card" ? "" : th.spec.id || "");
        let icon = th.spec.icon;
        for (const c of th.changes) {
          pop += Math.sin(Math.PI * ramp(t, c.at, 0.45));
          if (c.wire) {
            c.wire.draw(ease(t, c.start, c.at - c.start));
            c.wire.g.setAttribute("opacity", r4(ramp(t, c.start, 0.05) * (1 - ramp(t, Math.min(c.at + 1.6, th.until), 0.5))));
          }
          if (!c.spec) continue;
          if (c.spec.state) {
            const k = ramp(t, c.at, 0.35) * (1 - ramp(t, c.end, 0.35));
            if (c.tint) c.tint.style.opacity = r4(k);
            else dim = Math.max(dim, k);
          }
          if (t >= c.at && t < c.until) {
            if (c.spec.text != null) text = c.spec.text;
            if (c.spec.title != null) name = c.spec.title;
            if (c.spec.icon != null) icon = c.spec.icon;
          }
        }
        if (th.t1 && th.t1.textContent !== name) th.t1.textContent = name;
        if (th.t2 && th.t2.textContent !== text) th.t2.textContent = text;
        if (th.icon && th.shownIcon !== icon) {
          th.icon.innerHTML = icons.get(icon || "nodes");
          th.shownIcon = icon;
        }
        // A thing that goes shrinks a little and fades.
        const left = ramp(t, th.until, 0.35);
        return { scale: (1 + 0.06 * pop) * (1 - 0.15 * left), opacity: (1 - 0.62 * dim) * (1 - left) };
      }
      // 0..1 with a slight overshoot, for things that appear.
      const appear = (at, t) => {
        if (at == null) return { scale: 1, opacity: 1 };
        const k = ramp(t, at - 0.15, 0.45);
        const back = 1 + 2.6 * Math.pow(k - 1, 3) + 1.6 * Math.pow(k - 1, 2);
        return { scale: mix(0.85, 1, back), opacity: ramp(k, 0, 0.6) };
      };

      let pointer = null; // made in the first frame, when every gesture is known
      ctx.renderers.push(function render(t) {
        if (!pointer) pointer = pointers();
        const c = camera(t);
        world.style.transform = `translate(${r2(centre[0] - c.x * c.zoom)}px, ${r2(centre[1] - c.y * c.zoom)}px) scale(${r4(c.zoom)})`;
        if (dots) {
          const step = G.dots * c.zoom;
          dots.style.backgroundSize = `${r2(step)}px ${r2(step)}px`;
          dots.style.backgroundPosition = `${r2(centre[0] - c.x * c.zoom)}px ${r2(centre[1] - c.y * c.zoom)}px`;
        }
        if (label) {
          const s = shots.findLast((m) => m.at <= t && m.key.chapter);
          const text = s ? ` · ${s.key.chapter}` : title;
          if (label.textContent !== text) label.textContent = text;
        }
        for (const n of nodes) {
          const a = appear(n.at, t);
          const l = look(n, t);
          n.el.style.opacity = r4(a.opacity * l.opacity);
          n.el.style.transform = `scale(${r4(a.scale * l.scale)})`;
        }
        for (const it of items) {
          const a = appear(it.at, t);
          const l = look(it, t);
          const p = placeOf(it, t);
          it.el.style.opacity = r4(a.opacity * l.opacity * p.opacity);
          it.el.style.transform = `translate(${r2(p.x)}px, ${r2(p.y)}px) scale(${r4(a.scale * l.scale * p.scale)})`;
          if (it.bar) {
            // While it runs, the bar stands in the second line's place.
            const runs = t >= it.fill.at && (!it.t2 || t < it.fill.until + 0.3);
            it.track.style.visibility = runs || !it.t2 ? "visible" : "hidden";
            if (it.t2) it.t2.style.visibility = runs ? "hidden" : "visible";
            it.bar.style.width = `${r2(100 * ramp(t, it.fill.at, Math.max(0.1, it.fill.until - it.fill.at)))}%`;
          }
        }
        for (const e of edges) {
          const k = e.at == null ? 1 : ease(t, e.at, 0.8);
          e.line.draw(k);
          const l = look(e, t);
          e.line.g.setAttribute("opacity", r4(l.opacity));
          if (e.label) e.label.style.opacity = r4(ramp(k, 0.5, 0.4) * l.opacity);
          if (!e.flow) continue;
          const f = e.flow;
          const N = f.dots.length;
          f.dots.forEach((dot, i) => {
            // The latest departure of this dot: every N-th one is its own.
            const d = i + N * Math.floor((Math.floor((Math.min(t, f.until) - f.at) / f.every) - i) / N);
            const p = (t - f.at - d * f.every) / f.travel;
            const on = d >= 0 && p >= 0 && p <= 1;
            const q = e.line.path.getPointAtLength(e.line.L * clamp(f.back ? 1 - p : p, 0, 1));
            dot.setAttribute("cx", r2(q.x));
            dot.setAttribute("cy", r2(q.y));
            dot.setAttribute("opacity", on ? r4(Math.min(1, 8 * p, 8 * (1 - p))) : 0);
          });
        }
        pointer(t);
      });
    }
    return { run };
  }
  S.canvas = canvas;
  canvas.PARTS = PARTS;

  A.scenes.register("canvas", function canvasScene(ctx, o) {
    const G = ctx.format.scenes.canvas;
    const { el, t } = ctx.begin("canvas", o, { transition: "push", shot: "mini" });
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, ...PARTS]);
    const { x, y, w, h: ht } = G.areas[ctx.shot] || G.areas.wide;
    const top = o.title ? G.titledTop : y;
    el.append(ctx.h("div", { class: "bg-glow" }));
    const picture = S.canvas(ctx, el, o, { kind: "canvas", name: o.title || o.chapter || el.id, area: { x, y: top, w, h: ht - (top - y) }, dots: true });
    const title = o.title ? ctx.h("div", { class: "slide-title", text: o.title }) : null;
    // The label and title stand on the page, not in the world.
    el.append(...[ctx.chapterLabel(o), title].filter(Boolean));
    if (title) S.enter(ctx.tl, title, t + 0.5);
    ctx.P.wait(o.lead != null ? o.lead : 0.6);
    ctx.say(o.say, o.mood || "neutral");
    picture.run(t);
  });
})(typeof window !== "undefined" ? window : globalThis);
