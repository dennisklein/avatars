// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Browser scene: stills of a web page that `avatars capture` took, in a
// window, with a drawn pointer, clicks, a camera that zooms to named elements
// and a lens that enlarges one while the page dims. The content is a pure
// function of time: every still is loaded when the scene is built, and a
// renderer shows, moves and fades them.
//
// Geometry comes from the format: format.json "scenes.browser".
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const part = (t, at, dur) => ease(clamp((t - at) / dur, 0, 1));

  // A value that eases from each key to the next: keys [{ at, dur, to }],
  // sorted by time, each starting from wherever the value is when it starts.
  function track(start, keys) {
    const at = (t, upto) => {
      let v = start;
      for (let i = 0; i < upto; i++) {
        const k = keys[i];
        if (t < k.at) break;
        const from = k.from;
        const x = part(t, k.at, k.dur);
        v = from.map((f, j) => f + (k.to[j] - f) * x);
      }
      return v;
    };
    keys.sort((a, b) => a.at - b.at);
    keys.forEach((k, i) => {
      k.from = at(k.at, i);
    });
    return (t) => at(t, keys.length);
  }

  A.scenes.register("browser", function browser(ctx, o) {
    const { tl, h, svg } = ctx;
    const T = ctx.tokens;
    const G = ctx.format.scenes.browser;
    const capture = ((A.data || {}).captures || {})[o.capture];
    if (!capture) throw new Error(`browser: no capture "${o.capture}"${S.known((A.data || {}).captures, "captures")}; take it with: avatars capture <episode> ${o.capture}`);
    const wide = !!o.wide;
    const shot = o.avatar === "none" ? "hidden" : wide ? "mini" : "cornerR";
    const { el, t } = ctx.begin("browser", o, { transition: "push", shot });
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, "capture", "first", "wide", "avatar", "steps"]);
    (o.steps || []).forEach((v, i) => S.checkOptions(ctx, `step ${i + 1}`, v, ["at", "delay", "after", "shot", "over", "point", "click", "then", "zoom", "scale", "lens", "until", "sound"]));
    if (ctx.shot === "cornerL") console.warn("browser: the cornerL bubble covers the window, which lays out for cornerR");

    // The window keeps the page's aspect ratio inside the format's rectangle.
    const geo = wide ? G.wide : G.normal;
    const bar = T.num("window.bar-height");
    const [vw, vh] = capture.viewport;
    const scale = Math.min(geo.width / vw, (geo.height - bar) / vh);
    const width = Math.round(vw * scale);
    const height = Math.round(vh * scale);
    const left = geo.left + Math.round((geo.width - width) / 2);

    const names = Object.keys(capture.shots);
    const shotOf = (id) => {
      const s = capture.shots[id];
      if (!s) throw new Error(`browser: capture "${o.capture}" has no still "${id}" (it has ${names.join(", ")})`);
      return s;
    };
    const steps = o.steps || [];
    const first = o.first || names[0];

    ctx.P.wait(o.lead != null ? o.lead : 0.6);
    ctx.say(o.say, o.mood || "happy", 0.3);

    // ---- the timeline of the steps ----
    const shows = [{ at: -1, id: first }];
    const zooms = [];
    const moves = [];
    const clicks = [];
    const lenses = [];
    let current = shows[0].id;
    let prevEnd = t + 1;
    // The part of a mark that the still shows: [x, y, w, h] in page pixels.
    const rect = (mark) => {
      const r = shotOf(current).marks[mark];
      if (!r) throw new Error(`browser: the still "${current}" has no mark "${mark}" (it has ${Object.keys(shotOf(current).marks).join(", ") || "none"})`);
      const [x0, y0] = [Math.max(0, r[0]), Math.max(0, r[1])];
      const [w, hh] = [Math.min(vw, r[0] + r[2]) - x0, Math.min(vh, r[1] + r[3]) - y0];
      const where = `the mark "${mark}" of the still "${current}" (${r.join(", ")})`;
      if (w <= 0 || hh <= 0) throw new Error(`browser: ${where} is outside the ${vw}x${vh} page; scroll to it in the capture, or make the viewport larger`);
      // Borders and rounding may reach a pixel over the edge.
      if (r[2] - w > 2 || r[3] - hh > 2) console.warn(`browser: ${where} is partly outside the ${vw}x${vh} page; only the part inside shows`);
      return [x0, y0, w, hh];
    };
    const centre = (r) => [r[0] + r[2] / 2, r[1] + r[3] / 2];
    const show = (at, id, over) => {
      shotOf(id);
      shows.push({ at, id, over });
      current = id;
    };
    for (const st of steps) {
      const at = st.at != null ? ctx.time(st.at) + (st.delay || 0) : prevEnd + (st.after != null ? st.after : 0.6);
      ctx.due(at, `browser step ${steps.indexOf(st) + 1}`);
      prevEnd = at;
      if (st.shot != null) {
        show(at, st.shot, st.over);
        const s = shotOf(st.shot);
        prevEnd = at + Math.max(0.4, s.images.length > 1 ? st.over || (s.images.length - 1) * s.every : 0);
      }
      if (st.point != null || st.click != null) {
        const mark = st.point != null ? st.point : st.click;
        const [x, y] = centre(rect(mark));
        moves.push({ at, dur: 0.6, to: [x, y] });
        prevEnd = at + 0.6;
        if (ctx.shot !== "hidden") ctx.glance(at, 1.2, -0.8, 0);
        if (st.click != null) {
          clicks.push({ at: at + 0.7, x, y });
          ctx.sound(at + 0.7, "click");
          prevEnd = at + 1;
          if (st.then != null) {
            show(at + 0.85, st.then);
            prevEnd = at + 1.3;
          }
        }
      }
      if (st.zoom !== undefined) {
        if (st.zoom === false) zooms.push({ at, dur: 0.9, to: [1, vw / 2, vh / 2] });
        else {
          const r = rect(st.zoom);
          const fit = Math.min((vw * 0.7) / Math.max(1, r[2]), (vh * 0.7) / Math.max(1, r[3]));
          // Never so close that the element does not fit in the window.
          const whole = Math.min(vw / Math.max(1, r[2]), vh / Math.max(1, r[3]));
          const z = st.scale || Math.max(1, Math.min(whole, clamp(fit, 1.2, 2.4)));
          if (z > whole * 1.01) console.warn(`browser: the zoom to "${st.zoom}" at scale ${z} cuts it off; it fits at ${Math.floor(whole * 100) / 100}`);
          const [x, y] = centre(r);
          // The view stays inside the page.
          zooms.push({ at, dur: 0.9, to: [z, clamp(x, vw / (2 * z), vw - vw / (2 * z)), clamp(y, vh / (2 * z), vh - vh / (2 * z))] });
          if (ctx.shot !== "hidden") ctx.glance(at, 1.2, -0.8, 0);
        }
        prevEnd = Math.max(prevEnd, at + 0.9);
      }
      if (st.lens != null) {
        const until = st.until != null ? ctx.time(st.until) : at + 3;
        lenses.push({ at, until, mark: st.lens, rect: rect(st.lens), id: current, scale: st.scale });
        prevEnd = Math.max(prevEnd, until);
      }
      if (st.sound) ctx.sound(at, st.sound);
    }

    // ---- the window ----
    const image = (src) => h("img", { class: "web-still", src, width: String(vw), height: String(vh), alt: "", decoding: "sync" });
    const stills = new Map(names.map((id) => [id, shotOf(id).images.map(image)]));
    const pointer = svg("svg", { class: "web-pointer", viewBox: "0 0 24 24", width: "34", height: "34" }, [
      svg("path", { d: "M4 2 L4 19 L8.6 14.8 L11.6 21.4 L14.3 20.2 L11.4 13.8 L17.6 13.6 Z" }),
    ]);
    const ring = h("div", { class: "web-ring" });
    const page = h("div", { class: "web-page", style: `width:${vw}px;height:${vh}px` }, [...stills.values()].flat().concat([ring, pointer]));
    const dim = h("div", { class: "web-dim" });
    const lensEls = lenses.map((l) => {
      const [x, y, w, hh] = l.rect;
      // Never larger than the window has room for, so the whole mark shows.
      const room = Math.min((width - 40) / (w * scale), (height - 40) / (hh * scale));
      if (l.scale > room) console.warn(`browser: the lens on "${l.mark}" shows it at scale ${room.toFixed(2)}, not ${l.scale}, which would cut it off`);
      const k = Math.min(room, l.scale || clamp(Math.min((width * 0.7) / (w * scale), (height * 0.6) / (hh * scale)), 1.3, 3));
      const bw = Math.round(w * scale * k);
      const bh = Math.round(hh * scale * k);
      const s = scale * k;
      const img = image(shotOf(l.id).images[0]);
      img.style.transform = `translate(${bw / 2 - (x + w / 2) * s}px,${bh / 2 - (y + hh / 2) * s}px) scale(${s})`;
      return h("div", { class: "web-lens", style: `left:${(width - bw) / 2}px;top:${(height - bh) / 2}px;width:${bw}px;height:${bh}px` }, [img]);
    });
    const view = h("div", { class: "web-view", style: `width:${width}px;height:${height}px` }, [page, dim, ...lensEls]);
    const title = ctx.windowBar(o.title || shotOf(shows[0].id).address || "");
    const win = h("div", { class: "web", style: `left:${left}px;top:${geo.top}px;width:${width}px` }, [title, view]);
    el.append(...[h("div", { class: "bg-glow" }), ctx.chapterLabel(o), win].filter(Boolean));
    global.Scenes.enter(tl, win, t + 0.4, { y: 40 });

    // ---- per frame ----
    const camera = track([1, vw / 2, vh / 2], zooms);
    const cursor = track([vw * 0.62, vh * 0.62], moves);
    const addressEl = title.querySelector(".title");
    shows.sort((a, b) => a.at - b.at);
    ctx.renderers.push((now) => {
      let i = 0;
      while (i + 1 < shows.length && shows[i + 1].at <= now) i++;
      const cur = shows[i];
      const prev = i ? shows[i - 1] : null;
      const fade = prev ? part(now, cur.at, 0.4) : 1;
      const indexOf = (s, time) => {
        const images = stills.get(s.id).length;
        if (images < 2) return 0;
        const dur = s.over || (images - 1) * shotOf(s.id).every;
        return clamp(Math.floor(((time - s.at) / dur) * (images - 1)), 0, images - 1);
      };
      for (const [id, imgs] of stills) {
        imgs.forEach((img, k) => {
          let v = 0;
          if (id === cur.id && k === indexOf(cur, now)) v = fade;
          if (prev && fade < 1 && id === prev.id && k === indexOf(prev, cur.at)) v = 1;
          img.style.opacity = String(v);
          img.style.zIndex = id === cur.id ? "2" : "1";
        });
      }
      if (!o.title) addressEl.textContent = shotOf(cur.id).address || "";
      const [z, cx, cy] = camera(now);
      const s = scale * z;
      page.style.transform = `translate(${width / 2 - cx * s}px,${height / 2 - cy * s}px) scale(${s})`;
      const [px, py] = cursor(now);
      pointer.style.transform = `translate(${px - 6}px,${py - 3}px) scale(${1 / s})`;
      pointer.style.opacity = moves.length && now >= moves[0].at - 0.3 ? "1" : "0";
      const click = clicks.find((c) => now >= c.at && now < c.at + 0.5);
      if (click) {
        const k = (now - click.at) / 0.5;
        ring.style.opacity = String(1 - k);
        ring.style.transform = `translate(${click.x - 30}px,${click.y - 30}px) scale(${(0.3 + k) / s})`;
      } else {
        ring.style.opacity = "0";
        ring.style.transform = "none";
      }
      let dimmed = 0;
      lenses.forEach((l, k) => {
        const v = Math.min(part(now, l.at, 0.4), 1 - part(now, l.until, 0.4));
        lensEls[k].style.opacity = String(v);
        lensEls[k].style.transform = `scale(${0.92 + 0.08 * v})`;
        dimmed = Math.max(dimmed, v);
      });
      dim.style.opacity = String(dimmed);
    });
  });
})(typeof window !== "undefined" ? window : globalThis);
