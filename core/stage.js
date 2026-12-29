// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Presenter framing. The frame is the visible window; the stage inside it
// holds the presenter's SVG at the aspect ratio of its base canvas. Shots are
// the format's presets (format.json "shots"); the presenter glides between
// them on the episode timeline.
//
//   <div class="presenter-frame" data-role="host">
//     <div class="presenter-crop"> <div class="presenter-bg"></div> <div class="presenter-stage"></div> </div>
//     <div class="presenter-ring"></div>
//     <div class="presenter-front"> <div class="presenter-stage"></div> </div>
//   </div>
//
// The crop follows the frame's rounded box. The front layer holds the arms and
// symbols: they may reach past the frame, but below a bubble's lower arc they
// stay inside it, so an arm comes out of the bubble and not from under it.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  const data = () => A.data || {};
  // The format's shots (Avatars.data.format.shots). GSAP writes its
  // bookkeeping (duration, parent, ease) into the vars it is given, so every
  // tween gets a copy and the format data stays as the format wrote it.
  S.SHOTS = (data().format && data().format.shots) || {};

  // The base of the cast member a frame shows (data-role, default "host").
  function baseOf(frame) {
    const d = data();
    const role = (frame.getAttribute && frame.getAttribute("data-role")) || "host";
    const member = d.cast && d.cast[role];
    const base = member && d.bases && d.bases[member.base];
    if (!base || !base.canvas) throw new Error(`shot: no base canvas for presenter "${role}"`);
    return base;
  }

  // Stage box of a shot for a base: the height follows the canvas. A base
  // with `framing` is scaled by framing.scale about its face centre
  // (anchors.face.center) and moved by framing.offset base units, so every
  // face sits where the shot expects it.
  function stageBox(st, base) {
    const cw = base.canvas[0];
    const ch = base.canvas[1];
    const f = base.framing;
    if (!f) return Object.assign({}, st, { height: (st.width * ch) / cw });
    const k = f.scale == null ? 1 : f.scale;
    const u = st.width / cw;
    const face = (base.anchors && base.anchors.face && base.anchors.face.center) || [cw / 2, ch / 2];
    const off = f.offset || [0, 0];
    const width = st.width * k;
    return Object.assign({}, st, {
      width,
      height: (width * ch) / cw,
      left: st.left + face[0] * u * (1 - k) + off[0] * u,
      top: st.top + face[1] * u * (1 - k) + off[1] * u,
    });
  }

  // The front layer's clip, in percent of the frame: everything around it, down
  // to the frame's bottom, or in a bubble down to BAND and then the inside of
  // its lower arc. --av-bubble goes from 0 to 1 between the two outlines.
  const BLEED = 70;
  const BAND = 88;
  const ARC = 12;
  const RADIUS = 48.5;
  const FRONT_CLIP = (() => {
    const right = 100 + BLEED;
    const pts = [[right, 100, right, BAND]]; // x, y in a plain frame, then in a bubble
    const a0 = Math.asin((BAND - 50) / RADIUS);
    for (let i = 0; i <= ARC; i++) {
      const k = i / ARC;
      const a = a0 + k * (Math.PI - 2 * a0);
      pts.push([right - k * (right + BLEED), 100, 50 + RADIUS * Math.cos(a), 50 + RADIUS * Math.sin(a)]);
    }
    pts.push([-BLEED, 100, -BLEED, BAND]);
    const mix = (from, to) => `calc(${from.toFixed(2)}% + ${(to - from).toFixed(2)}% * var(--av-bubble, 0))`;
    return `polygon(${[`${-BLEED}% ${-BLEED}%`, `${right}% ${-BLEED}%`, ...pts.map(([x, y, bx, by]) => `${mix(x, bx)} ${mix(y, by)}`)].join(", ")})`;
  })();

  // A page position in base units of the presenter's canvas in a shot.
  function toBase(name, base, x, y) {
    const s = S.SHOTS[name];
    const st = stageBox(s.stage, base);
    const u = st.width / base.canvas[0];
    return [(x - s.frame.left - st.left) / u, (y - s.frame.top - st.top) / u];
  }

  function shot(tl, frame, name, at, dur, ease) {
    const s = S.SHOTS[name];
    if (!s) throw new Error(`unknown shot ${name}`);
    const stage = frame.querySelectorAll(".presenter-stage");
    const front = frame.querySelectorAll(".presenter-front");
    front.forEach((el) => {
      if (el.style.clipPath) return;
      el.style.clipPath = FRONT_CLIP;
      el.style.setProperty("--av-bubble", "0");
    });
    const bubble = { "--av-bubble": s.ring > 0 ? 1 : 0 };
    const deco = frame.querySelectorAll(".presenter-ring, .presenter-bg");
    const stageVars = stageBox(s.stage, baseOf(frame));
    if (!dur) {
      tl.set(frame, Object.assign({}, s.frame), at);
      tl.set(stage, stageVars, at);
      tl.set(deco, { opacity: s.ring }, at);
      tl.set(front, bubble, at);
      return;
    }
    const e = ease || "power3.inOut";
    // The frame cuts to "hidden" (off screen) instead of gliding there; the
    // stage and ring inside it still move.
    tl.to(frame, Object.assign({ duration: name === "hidden" ? 0 : dur, ease: e }, s.frame), at);
    tl.to(stage, Object.assign({ duration: dur, ease: e }, stageVars), at);
    tl.to(front, Object.assign({ duration: dur, ease: e }, bubble), at);
    tl.to(deco, { opacity: s.ring, duration: dur * 0.6, ease: "power1.inOut" }, at + (s.ring ? dur * 0.4 : 0));
  }

  Object.assign(S, { shot, toBase, baseOf });
})(typeof window !== "undefined" ? window : globalThis);
