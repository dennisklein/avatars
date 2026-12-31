// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Episode builder: an episode is a sequence of scene calls. Each call builds
// its scene's DOM, lays its narration on the timeline, moves the presenter to
// the scene's shot and adds the transition from the previous scene. Scenes
// register here (Avatars.scenes) and become methods of every builder.
//
//   const tl = gsap.timeline({ paused: true });
//   Episode.create({ tl, id: "first-steps", title: "…", series: "Getting started" })
//     .intro({ kicker: "Getting started", title: "First steps", say: "intro" })
//     .talk({ chapter: "What you'll build", title: "…", say: "welcome" })
//     .slide({ chapter: "…", title: "…", bullets: [{ icon: "network", title: "…", text: "…", at: "what:network" }], say: "what" })
//     .terminal({ chapter: "…", say: ["create", "check"], steps: [{ cmd: "make run", at: "create:Run" }] })
//     .outro({ chapter: "Wrap-up", next: "…", say: "outro" })
//     .done();                              // builds the presenter, captions, audio, clock
//   window.__timelines["main"] = tl;         // in the page, so HyperFrames' lint sees it
//
// Narration (`say`): a line id, or { id, mood, cues: { word: mood }, look, gap, read },
// or an array of those; `gestures: { word: name }` adds gestures. Times are written as "line:word" (the start of the
// first word beginning with "word" in the line's latest occurrence;
// "line:word#2" for the third match), and every helper accepts seconds instead.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});
  const data = (A.data = A.data || {});

  // ------------------------------------------------------------- DOM --
  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === "class") el.className = attrs[k];
      else if (k === "text") el.textContent = attrs[k];
      else if (k === "html") el.innerHTML = attrs[k];
      else if (k === "style") el.setAttribute("style", attrs[k]);
      else el.setAttribute(k, attrs[k]);
    }
    for (const c of [].concat(children || [])) if (c) el.appendChild(c);
    return el;
  }

  const SVG_NS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs, children) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const k in attrs || {}) el.setAttribute(k, attrs[k]);
    for (const c of [].concat(children || [])) if (c) el.appendChild(c);
    return el;
  }

  // Icons: name -> inner markup of a 24x24 stroke icon, from the project's
  // icon packs. Episodes may add their own: Episode.ICON_PATHS.chat = "<path …/>".
  const ICON_PATHS = (data.icons = data.icons || {});

  const unknownIcons = new Set(); // warned about, by scene and name

  // An icon tile: a .icon box with the icon stroked in the icon.stroke colour.
  // Unknown names fall back to "check", with a warning that names the scene.
  function icon(name, where) {
    const key = `${where}|${name}`;
    if (name && !ICON_PATHS[name] && !unknownIcons.has(key)) {
      unknownIcons.add(key);
      console.warn(`${where ? `${where}: ` : ""}unknown icon "${name}" shows as a check mark (icons: ${Object.keys(ICON_PATHS).sort().join(", ")})`);
    }
    const paths = ICON_PATHS[name] || ICON_PATHS.check || "";
    const stroke = A.tokens.get("icon.stroke");
    return h("div", { class: "icon", html: `<svg viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>` });
  }

  // The accents of the music bed, and how busy it is under each kind of scene
  // (0 calm .. 3 full); a scene's `energy` option overrides that.
  const SOUNDS = ["key", "enter", "click", "tick", "whoosh", "done", "fail"];
  const ENERGY = { intro: 0.5, outro: 0.5, talk: 1, slide: 1.5, diagram: 2, code: 2, terminal: 2, "terminal-wide": 2, browser: 2, canvas: 1.5, effect: 2, sequence: 1.5, diff: 2, quiz: 1, board: 1.5, chart: 1.5, compare: 1.5, gallery: 1.5, chat: 1.5, dialog: 1 };

  // Words match cues ignoring case and punctuation, as in Scenes.planner.
  const norm = (w) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

  // ------------------------------------------------------ registries --
  // Builder members a scene may not replace.
  const RESERVED = new Set(["tl", "P", "root", "time", "lineEnd", "feel", "look", "wave", "gesture", "point", "object", "glance", "say", "custom", "done", "sound"]);
  const sceneBuilders = new Map();
  A.scenes = {
    register(name, build) {
      if (RESERVED.has(name)) throw new Error(`scene "${name}" would replace the builder's own ${name}`);
      if (typeof build !== "function") throw new Error(`scene "${name}": build is not a function`);
      sceneBuilders.set(name, build);
    },
    get(name) {
      return sceneBuilders.get(name);
    },
    names() {
      return [...sceneBuilders.keys()];
    },
  };

  // Code highlighters: lang -> (line) => HTML with spans for keys (k),
  // strings (s), comments (c), keywords (w) and punctuation (p). The helpers
  // work on raw text and escape it.
  const highlighters = {};
  const escHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  A.highlight = {
    register(lang, fn) {
      if (typeof fn !== "function") throw new Error(`highlighter ${lang}: not a function`);
      highlighters[lang] = fn;
    },
    get(lang) {
      return Object.prototype.hasOwnProperty.call(highlighters, lang) ? highlighters[lang] : undefined;
    },
    names() {
      return Object.keys(highlighters);
    },
    esc: escHtml,
    span: (cls, s) => (s ? `<span class="${cls}">${escHtml(s)}</span>` : ""),
    // [code, comment]: the line split where the comment pattern first matches.
    splitComment(l, re) {
      const i = l.search(re);
      return i < 0 ? [l, ""] : [l.slice(0, i), l.slice(i)];
    },
  };

  // ------------------------------------------------------------ builder --
  const CREATE = ["tl", "id", "title", "series", "lines", "root", "seed"];
  function create(opts) {
    opts = opts || {};
    const root = typeof opts.root === "string" ? document.querySelector(opts.root) : opts.root || document.querySelector("[data-composition-id]");
    const compId = root.getAttribute("data-composition-id");
    // The page creates and registers the timeline itself (HyperFrames' lint
    // reads only inline scripts).
    const tl = opts.tl;
    if (!tl) throw new Error("Episode.create needs { tl: gsap.timeline({ paused: true }) }");
    unknownOptions("episode", "Episode.create", opts, CREATE);
    const T = A.tokens;
    const P = S.planner(opts.lines || global.AVATAR_LINES);
    const series = opts.series || opts.title || "";
    const brand = data.brand || {};
    const member = (data.cast && data.cast.host) || {};
    const presenter = { name: member.name || "", role: brand.role || "", disclosure: member.disclosure || "" };

    const expressions = [{ t: 0, name: "happy" }];
    const gaze = [{ t: 0, x: 0, y: 0 }];
    const gestures = [];
    const renderers = [];
    const chapters = [];
    const scenes = [];
    const layouts = []; // { name, start }: what the picture is laid out as, for `avatars check`
    const shown = []; // terminal commands and output, code lines: for `avatars check`
    const objects = new Map(); // name -> what is on screen under that name, for pointing
    const shots = []; // { t, name }: the shot from each move's start
    const sounds = []; // [time, kind]: accents for the music bed
    const energy = []; // [scene start, 0..3]: how busy the music is
    const pauses = []; // { start, end }: silences a scene means, for `avatars check`
    // Presenters beside the host, by role: their acting tracks and the frames
    // scenes placed them in. The host's tracks are the arrays above.
    const guests = new Map();
    const customs = []; // the scenes of custom(), with their options
    const dues = []; // { scene, at, what, shown }: what scenes show when, for `due`
    const starts = []; // the start of each scene
    let shotName = null;
    let shotEnd = 0; // when the last presenter move ends
    let sceneCount = 0;
    let building = ""; // the scene being built, as warnings name it

    // Layers above the scenes: presenter, name tag, captions, fade.
    function presenterFrame(role) {
      const stage = h("div", { class: "presenter-stage" });
      const front = h("div", { class: "presenter-stage" });
      const frame = h("div", { class: "presenter-frame", "data-role": role }, [
        h("div", { class: "presenter-crop" }, [h("div", { class: "presenter-bg" }), stage]),
        h("div", { class: "presenter-ring" }),
        h("div", { class: "presenter-front" }, [front]),
      ]);
      return { frame, stage, front };
    }
    const { frame, stage, front } = presenterFrame("host");
    const hostTracks = { expressions, gaze, gestures };
    // The acting tracks of a role; the host's without one.
    function tracksOf(role) {
      if (!role || role === "host") return hostTracks;
      if (!(data.cast && data.cast[role])) throw new Error(`the cast has no role "${role}" (roles: ${Object.keys(data.cast || {}).join(", ")})`);
      if (!guests.has(role)) guests.set(role, { expressions: [{ t: 0, name: "happy" }], gaze: [{ t: 0, x: 0, y: 0 }], gestures: [], frames: [] });
      return guests.get(role);
    }
    const captionsEl = h("div", { id: "captions" });
    const blackout = h("div", { id: "blackout" });
    root.appendChild(frame);
    root.appendChild(captionsEl);
    root.appendChild(blackout);

    // ---- time references ----
    function time(ref) {
      if (typeof ref === "number") return ref;
      const m = /^([^:]+):([^#+-]+)(?:#(\d+))?([+-][\d.]+)?$/.exec(String(ref));
      if (!m) throw new Error(`bad time reference "${ref}" (want "line:word", "line:word#n" or seconds)`);
      const said = P.said.findLast((s) => s.id === m[1]);
      if (!said) throw new Error(`line "${m[1]}" has not been said yet (reference "${ref}")`);
      const word = m[2].trim();
      if (m[3] == null) {
        // A prefix that matches several words picks the first; say so.
        const key = norm(word);
        const hits = said.line.words.filter((w) => norm(w.text).startsWith(key)).map((w) => w.text);
        if (hits.length > 1) console.warn(`cue "${ref}" matches ${hits.length} words (${hits.join(", ")}); write "${m[1]}:${word}#0" for the first, or a longer prefix`);
      }
      return said.word(word, m[3] ? Number(m[3]) : 0) + (m[4] ? Number(m[4]) : 0);
    }
    // The time of something that the scene being built shows at `at`, which is
    // all there at `shown`. Once every scene is known, what comes after the end
    // of its scene, where no viewer sees it, is a warning.
    const due = (at, what, shown) => {
      const t = time(at);
      if (what.length > 72) what = `${what.slice(0, 71)}…`;
      dues.push({ scene: scenes.length - 1, at: t, what, shown: shown != null ? shown : t });
      return t;
    };
    function checkDues(end) {
      for (const d of dues) {
        const over = d.scene + 1 < starts.length ? starts[d.scene + 1] : end;
        const { scene } = scenes[d.scene].dataset;
        if (d.at > over - 0.2) console.warn(`${scene}: ${d.what} comes at ${d.at.toFixed(1)} s, but the scene ends at ${over.toFixed(1)} s, so nobody sees it; give it an earlier time, or add a pause to the last line (read: 3)`);
        else if (d.shown > over + 0.1) console.warn(`${scene}: ${d.what} is still going on when the scene ends at ${over.toFixed(1)} s; it needs ${(d.shown - over).toFixed(1)} s more: start it earlier, add a pause to the last line (read: 3), or play it faster`);
      }
    }
    const lineEnd = (id) => {
      const said = P.said.findLast((s) => s.id === id);
      if (!said) throw new Error(`line "${id}" has not been said yet`);
      return said.end;
    };

    // ---- acting ----
    // A time named by a word belongs to the scene of that word; seconds may
    // mean a later scene.
    const cueAt = (at, what) => (typeof at === "string" && scenes.length ? due(at, `${what} at "${at}"`) : time(at));
    const feel = (at, mood, blend, role) => tracksOf(role).expressions.push({ t: cueAt(at, `the mood ${mood}`), name: mood, blend });
    const look = (at, x, y, role) => tracksOf(role).gaze.push({ t: cueAt(at, "the look"), x, y: y || 0 });
    // o: { side: "left" | "right", count: 1..5, at: what the gesture aims at,
    // role: who makes it (default the host) }.
    const gesture = (at, name, dur, o) => {
      o = o || {};
      const g = { t: cueAt(at, `the gesture ${name}`), name, dur: dur || 2.2 };
      if (o.side) g.side = o.side;
      if (o.count != null) g.count = o.count;
      if (o.at != null) g.target = target(o.at);
      tracksOf(o.role).gestures.push(g);
      return g;
    };
    const wave = (at, dur, role) => {
      gesture(at, "wave", dur || 2.2, { role });
    };
    // Point at something on screen and look at it, then back to the camera.
    const point = (at, what, dur, role) => {
      gesture(at, "point", dur, { at: what, role }).look = true;
    };

    // ---- what is on screen ----
    // Scenes name what they show (diagram nodes, bullets), pages may add names.
    // An object is an element, a box { x, y, w, h } in page pixels with x and y
    // its centre, or a function of t that returns a box (under a camera). A
    // name used again means the latest object.
    const object = (name, what) => {
      objects.set(String(name), what);
    };
    // When any presenter points at or presents an object: [{ t, dur }] in
    // order. Complete once the episode is built, so ask in a renderer.
    const pointings = (what) =>
      [hostTracks, ...guests.values()]
        .flatMap((who) => who.gestures.filter((g) => g.target === what && (g.name === "point" || g.name === "present")))
        .map((g) => ({ t: g.t, dur: g.dur }))
        .sort((a, b) => a.t - b.t);
    // An object's name, else a CSS selector in the current scene or the page,
    // an element, a box or [x, y].
    function target(what) {
      if (Array.isArray(what)) return { x: what[0], y: what[1] };
      if (typeof what !== "string") return what;
      if (objects.has(what)) return objects.get(what);
      const scene = scenes[scenes.length - 1];
      let el = null;
      try {
        el = (scene && scene.querySelector(what)) || root.querySelector(what);
      } catch (e) {
        el = null; // a name that is no selector
      }
      if (!el) throw new Error(`nothing on screen is called "${what}" (names: ${[...objects.keys()].join(", ") || "none"}; a CSS selector works too)`);
      return el;
    }
    // The centre of an element in page pixels, from its layout alone: tweens
    // move elements with transforms, which would make a frame depend on the
    // order in which the timeline applies them.
    function centre(el) {
      let x = 0;
      let y = 0;
      let w = el.offsetWidth;
      let ht = el.offsetHeight;
      let node = el;
      if (el.ownerSVGElement) {
        const b = el.getBBox();
        const m = el.getCTM();
        const cx = b.x + b.width / 2;
        const cy = b.y + b.height / 2;
        x = m.a * cx + m.c * cy + m.e;
        y = m.b * cx + m.d * cy + m.f;
        w = ht = 0;
        node = el.ownerSVGElement.parentElement;
      }
      for (; node && node !== root; node = node.offsetParent) {
        x += node.offsetLeft;
        y += node.offsetTop;
      }
      return { x: x + w / 2, y: y + ht / 2 };
    }
    // The gestures as the performer takes them: in the shot on screen while
    // they are held, aimed in base units, with the arm on the content's side.
    function stagedGestures(who) {
      const { frame, shots, gestures, gaze } = who;
      const base = S.baseOf(frame);
      const width = (data.format && data.format.width) || root.offsetWidth;
      const [fx, fy] = (base.anchors && base.anchors.face && base.anchors.face.center) || [0, 0];
      return gestures.map((g) => {
        const out = { t: g.t, name: g.name, dur: g.dur };
        for (const key of ["side", "count"]) if (g[key] != null) out[key] = g[key];
        const at = shots.findLast((s) => s.t <= g.t + 0.3) || shots[0];
        const s = at && S.SHOTS[at.name];
        if (!s) return out;
        if (s.ring > 0) out.near = true;
        const where = g.target;
        if (where != null) {
          out.aim = (t) => {
            const p = where.nodeType ? centre(where) : typeof where === "function" ? where(t) : where;
            return S.toBase(at.name, base, p.x, p.y);
          };
          if (!out.side) out.side = out.aim(g.t)[0] < fx ? "left" : "right";
          if (g.look) {
            const to = (t) => {
              const [x, y] = out.aim(t);
              const far = Math.hypot(x - fx, y - fy) || 1;
              return { x: (0.85 * (x - fx)) / far, y: (0.5 * (y - fy)) / far };
            };
            gaze.push({ t: g.t, to });
            // Back to the camera, unless another target follows.
            const back = g.t + Math.min(g.dur, 1.2);
            if (!gestures.some((o) => o !== g && o.look && o.t >= g.t && o.t <= back)) gaze.push({ t: back, x: 0, y: 0 });
          }
        } else if (!out.side && (g.name === "point" || g.name === "present")) {
          out.side = s.frame.left + s.frame.width / 2 > width / 2 ? "left" : "right";
        }
        return out;
      });
    }

    // Glance at content (on the left of the screen) and back to the camera.
    const glance = (at, hold, x, y) => {
      const t = time(at);
      look(t, x == null ? -0.7 : x, y == null ? 0.1 : y);
      look(t + (hold || 0.8), 0, 0);
    };
    // Glance at a place on the page, from where the host's shot stands.
    const glanceTo = (at, p, hold) => {
      const shot = data.format && data.format.shots && data.format.shots[shotName];
      if (!shot || shotName === "hidden") return;
      const c = shot.frame;
      const to = (v, far, lo, hi) => Math.max(lo, Math.min(hi, v / far));
      glance(at, hold, to(p.x - c.left - c.width / 2, 1400, -0.9, 0.9), to(p.y - c.top - c.height / 2, 900, -0.5, 0.3));
    };
    // A silence the scene means, such as time to think.
    const pause = (start, end) => {
      pauses.push({ start: time(start), end: time(end) });
    };
    // A second presenter inside `parent` (a scene's section), standing in the
    // shot `name`. It speaks the narration lines of its role.
    function addPresenter(role, parent, name) {
      if (role === "host") throw new Error("the host is on every scene; name another role of the cast");
      const who = tracksOf(role);
      const view = presenterFrame(role);
      parent.appendChild(view.frame);
      S.shot(tl, view.frame, name, 0);
      who.frames.push(Object.assign(view, { shot: name, parent }));
      return view.frame;
    }

    function say(items, defaultMood, gap) {
      const list = [].concat(items || []);
      const out = [];
      list.forEach((item, i) => {
        const spec = typeof item === "string" ? { id: item } : item;
        const last = i === list.length - 1;
        optionsOf(`line "${spec.id}"`, spec, ["id", "mood", "cues", "look", "gestures", "gap", "read", ...(/^dialog /.test(building) ? ["bubble"] : [])]);
        // `read`: seconds of silence for the viewers to read, before the gap.
        const read = spec.read != null ? spec.read : 0;
        if (!(typeof read === "number" && read >= 0 && read < Infinity)) throw new Error(`line "${spec.id}": read is a number of seconds, not ${JSON.stringify(spec.read)}`);
        const s = P.say(spec.id, { gap: read + (spec.gap != null ? spec.gap : last ? (gap != null ? gap : 0.2) : 0.25) });
        if (read) pause(s.end, s.end + read);
        // A line of another role is that presenter's acting.
        const role = s.line.role;
        if (role && role !== "host") {
          const scene = scenes[scenes.length - 1];
          if (!tracksOf(role).frames.some((f) => f.parent === scene)) console.warn(`line "${spec.id}" is spoken by the ${role}, who is not on screen (the dialog scene shows both)`);
        }
        if (spec.mood || defaultMood) feel(s.start, spec.mood || defaultMood, undefined, role);
        for (const [word, mood] of Object.entries(spec.cues || {})) feel(`${spec.id}:${word}`, mood, undefined, role);
        for (const [word, x] of Object.entries(spec.look || {})) {
          if (x !== "camera" && !Number.isFinite(x)) throw new Error(`line "${spec.id}": look is a number from -1 (left) to 1 (right) or "camera", not ${JSON.stringify(x)}`);
          look(`${spec.id}:${word}`, x === "camera" ? 0 : x, 0, role);
        }
        // { word: "count" } or { word: { name, dur, side, count, at } }
        for (const [word, g] of Object.entries(spec.gestures || {})) {
          if (typeof g !== "string") optionsOf(`the gesture at "${word}" of line "${spec.id}"`, g, ["name", "dur", "side", "count", "at"]);
          if (typeof g === "string") gesture(`${spec.id}:${word}`, g, undefined, { role });
          else if (g.name === "point") point(`${spec.id}:${word}`, g.at, g.dur, role);
          else gesture(`${spec.id}:${word}`, g.name, g.dur, Object.assign({ role }, g));
        }
        out.push(s);
      });
      return out;
    }

    // The options of what a line's acting has, named by its scene.
    const optionsOf = (what, spec, names) => unknownOptions(scenes.length ? scenes[scenes.length - 1].dataset.scene : "episode", what, spec, names);

    // An accent of the music bed (SOUNDS) at a time reference.
    const sound = (at, kind) => {
      if (!SOUNDS.includes(kind)) throw new Error(`unknown sound "${kind}" (one of ${SOUNDS.join(", ")})`);
      sounds.push([cueAt(at, `the sound ${kind}`), kind]);
    };

    // ---- scenes ----
    // A move starts once the previous one has ended: a `to` tween starts
    // from what is on screen when it first renders, so an overlap would
    // depend on the frame a render worker's seek starts from.
    function setShot(name, at, dur, ease) {
      at = Math.max(at, shotEnd);
      S.shot(tl, frame, name, at, dur, ease);
      shotName = name;
      shots.push({ t: at, name });
      shotEnd = at + (dur || 0);
    }

    // A transition's duration: its motion.transition.<kind> token, else the default one.
    const transitionDur = (kind) => T.num(T.has(`motion.transition.${kind}`) ? `motion.transition.${kind}` : "motion.transition.default");

    // Start a scene: its section, the transition from the previous scene, the
    // presenter's shot and the chapter. defaults: { transition, shot }.
    function begin(kind, o, defaults) {
      o = o || {};
      defaults = defaults || {};
      const id = `s${++sceneCount}-${kind}`;
      building = `${kind} "${o.title || o.chapter || id}"`;
      const el = h("section", { class: `scene scene-${kind}`, id, "data-scene": building });
      root.insertBefore(el, frame);
      const t = P.t;
      starts.push(t);
      const prev = scenes[scenes.length - 1];
      if (!prev) {
        S.show(tl, el, 0);
      } else {
        const kindT = o.transition || defaults.transition;
        // An iris opens near the presenter's hero position.
        S.transition(tl, kindT, prev, el, t, o.transitionDur || transitionDur(kindT), kindT === "iris" ? { x: "70%", y: "45%" } : undefined);
        if (kindT === "iris") sounds.push([t, "whoosh"]);
      }
      energy.push([t, o.energy != null ? o.energy : ENERGY[kind] != null ? ENERGY[kind] : 1.5]);
      const shot = o.shot !== undefined ? o.shot : defaults.shot;
      if (shot && shot !== shotName) setShot(shot, t, prev ? T.num("motion.shot") : 0);
      if (o.chapter) chapters.push({ title: o.chapter, start: t });
      layouts.push({ name: kind, start: t });
      scenes.push(el);
      return { el, t };
    }

    function chapterLabel(o) {
      const label = o.label != null ? o.label : o.chapter;
      if (!label) return null;
      return h("div", { class: "chapter" }, [h("span", { class: "dot" }), document.createTextNode(series), h("b", { text: ` · ${label}` })]);
    }

    // The bar of a terminal or file window: three window dots and a title.
    function windowBar(title) {
      return h("div", { class: "term-bar" }, [h("i", { class: "dot-close" }), h("i", { class: "dot-min" }), h("i", { class: "dot-max" }), h("span", { class: "title", text: title || "" })]);
    }

    // The frame shared by slide layouts (bullets, diagram, code): background,
    // chapter label and title, with the presenter in the corner. The layout
    // fills the area below the title, then calls narrate() so that its items
    // can refer to the lines, and shows each item at cue(item, i): just
    // before its cue word (`at`), or one after another when it has none.
    function slideFrame(kind, o) {
      const { el, t } = begin(kind, o, { transition: "push", shot: "cornerR" });
      const title = h("div", { class: "slide-title", text: o.title || "" });
      el.append(...[h("div", { class: "bg-glow" }), chapterLabel(o), title].filter(Boolean));
      S.enter(tl, title, t + 0.5);
      return {
        el,
        t,
        narrate() {
          P.wait(o.lead != null ? o.lead : 0.6);
          say(o.say, o.mood || "neutral");
        },
        cue(item, i) {
          const name = item.title || item.id || item.text;
          const at = item.at != null ? time(item.at) - 0.15 : t + 0.9 + i * 0.5;
          return due(at, `item ${i + 1}${typeof name === "string" && name ? ` ("${name}")` : ""}`);
        },
      };
    }

    // Anything else (a custom scene): returns { el, t } to fill in by hand. The
    // chapter label follows in done(), because the page may set el.innerHTML.
    function custom(kind, o) {
      const scene = begin(kind, o || {}, { transition: "push", shot: shotName || "cornerR" });
      customs.push({ el: scene.el, o: o || {} });
      return scene;
    }

    function done(o) {
      o = o || {};
      unknownOptions("episode", "done()", o, ["tail"]);
      const END = P.t + (o.tail != null ? o.tail : T.num("motion.tail"));
      const fade = T.num("motion.fade-out");
      checkDues(END - fade);
      tl.to(blackout, { opacity: 1, duration: fade, ease: "power1.in" }, END - fade);
      for (const { el, o: spec } of customs) {
        const label = !el.querySelector(".chapter") && chapterLabel(spec);
        if (label) el.append(label);
      }
      const grids = root.querySelectorAll(".bg-grid");
      if (grids.length) tl.fromTo(grids, { backgroundPosition: "0px 0px" }, { backgroundPosition: `${Math.round(END * T.num("grid.drift-x"))}px ${Math.round(END * T.num("grid.drift-y"))}px`, duration: END, ease: "none" }, 0);
      P.audio(root);
      // The music bed that the CLI writes before a render (avatars.json
      // "music"); the narration's <audio> elements are mixed over it.
      if (data.music) root.appendChild(h("audio", { id: "music-bed", src: "assets/music/bed.wav", "data-start": "0", "data-duration": END.toFixed(3) }));
      // Staging adds glances, so it comes before the gaze is used.
      const acts = stagedGestures({ frame, shots, gestures, gaze });
      const host = A.createPresenter("host", stage, { speech: P.speech("host"), expressions, gaze, gestures: acts, seed: opts.seed || member.seed || 11, maxDuration: END + 5 }, { front });
      const list = [host.render];
      for (const [role, who] of guests) {
        for (const view of who.frames) {
          const own = who.gaze.slice();
          const staged = stagedGestures({ frame: view.frame, shots: [{ t: 0, name: view.shot }], gestures: who.gestures, gaze: own });
          const guest = A.createPresenter(role, view.stage, { speech: P.speech(role), expressions: who.expressions, gaze: own, gestures: staged, maxDuration: END + 5 }, { front: view.front });
          list.push(guest.render);
        }
      }
      list.push(...renderers);
      // Docs renders turn burned-in captions off and ship a WebVTT track instead.
      if (S.vars({ captions: true }).captions) list.push(S.captions(captionsEl, P.said));
      S.clock(tl, END, list);
      S.episode({ id: opts.id || compId, title: opts.title || series, duration: END, said: P.said, chapters, layouts, pauses, terminal: shown, sounds, energy });
      return tl;
    }

    const api = { tl, P, root, time, lineEnd, feel, look, wave, gesture, point, object, glance, say, custom, done, sound: (at, kind) => (sound(at, kind), api) };

    // The scene context (DESIGN.md, "Scenes").
    const ctx = {
      tl,
      P,
      root,
      api,
      h,
      svg,
      icon: (name) => icon(name, building),
      time,
      due,
      lineEnd,
      feel,
      look,
      glance,
      glanceTo,
      gesture,
      point,
      object,
      pointings,
      wave,
      sound,
      say,
      pause,
      addPresenter,
      begin,
      slideFrame,
      chapterLabel,
      windowBar,
      get shot() {
        return shotName;
      },
      setShot,
      frame,
      stage,
      captionsEl,
      chapters,
      scenes,
      layouts,
      renderers,
      shown,
      series,
      opts,
      brand,
      presenter,
      tokens: T,
      format: data.format || {},
    };

    for (const name of A.scenes.names()) {
      const build = A.scenes.get(name);
      api[name] = function (o) {
        build(ctx, o || {});
        return api;
      };
    }
    return api;
  }

  // Publish episode metadata on window.__episode for the CLI: chapters (for
  // the docs player) and caption cues (for WebVTT). Narration spans and
  // terminal and code content are for `avatars check`.
  function episode(meta) {
    const r3 = (v) => Math.round(v * 1000) / 1000;
    global.__episode = {
      id: meta.id,
      title: meta.title,
      duration: r3(meta.duration),
      chapters: meta.chapters.map((c) => ({ title: c.title, start: r3(c.start) })),
      cues: S.phrasesOf(meta.said, { maxWords: 12, commaMin: 5 }).map((p) => ({
        start: r3(Math.max(0, p.start)),
        end: r3(p.end),
        text: p.words.map((w) => w.text).join(" "),
      })),
      lines: meta.said.map((s) => ({ id: s.id, text: s.line.text, start: r3(s.start), end: r3(s.end) })),
      layouts: (meta.layouts || []).map((l) => ({ name: l.name, start: r3(l.start) })),
      pauses: (meta.pauses || []).map((p) => ({ start: r3(p.start), end: r3(p.end) })),
      terminal: meta.terminal || [],
      // What the music bed is made from (avatars music).
      sound: {
        energy: (meta.energy || []).map(([t, e]) => [r3(t), e]),
        accents: (meta.sounds || []).map(([t, k]) => [r3(t), k]).sort((a, b) => a[0] - b[0]),
        speech: meta.said.map((s) => [r3(s.start), r3(s.end)]),
      },
    };
    return global.__episode;
  }

  // Composition variables (HyperFrames --variables), with defaults outside the runtime.
  function vars(defaults) {
    const hf = global.__hyperframes;
    const got = hf && hf.getVariables ? hf.getVariables() : {};
    return Object.assign({}, defaults, got);
  }

  // Warn about the options of `spec` that the scene being built does not know,
  // such as a typing error; `what` names the thing they are on.
  function unknownOptions(where, what, spec, known) {
    for (const key of Object.keys(spec || {})) {
      if (spec[key] !== undefined && !known.includes(key)) console.warn(`${where}: ${what} has no option "${key}" (options: ${known.join(", ")})`);
    }
  }
  const checkOptions = (ctx, what, spec, known) => unknownOptions(ctx.scenes[ctx.scenes.length - 1].dataset.scene, what, spec, known);
  // The names in an object of the bundle, for a message about one that is not there.
  const known = (map, what) => {
    const names = Object.keys(map || {});
    return ` (${names.length ? `${what}: ${names.join(", ")}` : `the episode has no ${what}`})`;
  };
  // The options that most scenes share.
  const SCENE_OPTIONS = ["chapter", "label", "title", "say", "mood", "lead", "transition", "transitionDur", "shot", "energy"];

  Object.assign(S, { episode, vars, checkOptions, known, SCENE_OPTIONS });
  global.Episode = { create, icon, ICON_PATHS };
})(typeof window !== "undefined" ? window : globalThis);
