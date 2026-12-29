// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Base anime-600x800: a slim anime upper body on a 600x800 canvas, the face
// centred at (300, 283), the neck pivot at (300, 500). It nests the slots in
// bones (head-back, body, head, arm, hand), fakes a head turn by shifting
// near layers more than far ones (parallax), and has two arms that rise from
// below the frame for a gesture. The arms and the symbols beside the head go
// to the front layer, so they can reach past a cropped frame.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  // Arm poses, for the arm on the viewer's right; the left one mirrors them.
  // s, e, w: shoulder, elbow and wrist (base units); rot: the hand's turn
  // (degrees, 0 = fingers up); flip: -1 puts the thumb on the other side.
  // `far` poses suit the wide shots. `near` poses suit a
  // bubble, which shows the canvas down to about y 499: only the forearm
  // shows, and the hand comes out over the ring.
  const POSES = {
    far: {
      wave: { s: [488, 735], e: [512, 750], w: [512, 548], rot: 4 },
      point: { s: [488, 735], e: [550, 716], w: [652, 560], rot: 62, hand: "point" },
      present: { s: [488, 735], e: [556, 716], w: [626, 565], rot: 38 },
      "thumbs-up": { s: [488, 735], e: [540, 755], w: [478, 605], rot: 4, hand: "thumb", flip: -1 },
      count: { s: [488, 735], e: [552, 735], w: [545, 545], rot: 6, hand: "count", flip: -1 },
      think: { s: [488, 735], e: [500, 790], w: [362, 570], rot: -22, hand: "point", flip: -1 },
      shrug: { s: [488, 735], e: [560, 740], w: [620, 600], rot: 48 },
    },
    near: {
      wave: { e: [390, 590], w: [426, 412], rot: 10 },
      point: { e: [370, 545], w: [436, 402], rot: 62, hand: "point" },
      present: { e: [366, 550], w: [424, 410], rot: 40 },
      "thumbs-up": { e: [400, 590], w: [430, 414], rot: 6, hand: "thumb", flip: -1 },
      count: { e: [396, 590], w: [430, 414], rot: 10, hand: "count", flip: -1 },
      think: { e: [450, 620], w: [386, 502], rot: -16, hand: "point", flip: -1 },
      shrug: { e: [370, 550], w: [428, 412], rot: 46 },
    },
  };
  const SIZE = { far: 1.1, near: 0.95 }; // the hand's size
  const WIDTH = { far: 1, near: 0.82 }; // the sleeve's width
  const DROP = { far: 440, near: 330 }; // how far below its pose an arm starts
  const RAISE = 0.35; // seconds to raise and to lower an arm
  // The sleeve parts draw a forearm and an upper arm of these lengths, upwards
  // from the elbow and the shoulder; a pose stretches them to its own.
  const FOREARM = 180;
  const UPPER = 100;

  const degrees = (dx, dy) => (Math.atan2(dx, -dy) * 180) / Math.PI; // 0 = up, clockwise

  // The arm that makes a gesture without a side: the one towards its aim, the
  // left one for showing content, else the right one.
  function sideOf(g) {
    if (g.aim) return g.aim[0] < 300 ? "left" : "right";
    return g.name === "point" || g.name === "present" ? "left" : "right";
  }

  // The arm of a gesture at one moment, in the right arm's coordinates.
  function armPose(math, g, side) {
    const { clamp, lerp, smooth } = math;
    const set = g.near ? "near" : "far";
    const base = POSES[set][g.name];
    let { e, w, rot } = base;
    const d = g.d;
    const up = (g.joined ? 1 : smooth(d / RAISE)) * (g.held ? 1 : smooth((g.dur - d) / RAISE));
    // One beat once the arm is up.
    const beat = Math.sin(Math.PI * clamp((d - 0.3) / 0.35, 0, 1));
    let fore = degrees(w[0] - e[0], w[1] - e[1]);
    const len = Math.hypot(w[0] - e[0], w[1] - e[1]);

    if (g.aim && (g.name === "point" || g.name === "present")) {
      // The forearm turns part of the way to the target, the finger all of it.
      const tx = side === "left" ? 600 - g.aim[0] : g.aim[0];
      const ty = g.aim[1];
      const want = clamp(degrees(tx - w[0], ty - w[1]), -60, 135);
      fore = lerp(fore, want, g.near ? 0.12 : 0.35);
      const a = (fore * Math.PI) / 180;
      w = [e[0] + Math.sin(a) * len, e[1] - Math.cos(a) * len];
      const exact = clamp(degrees(tx - w[0], ty - w[1]), -60, 135);
      rot = g.name === "point" ? exact : lerp(rot, exact, 0.5);
    }
    if (g.name === "wave") {
      const wag = Math.sin(d * Math.PI * 2 * 2.2) * smooth(d / 0.3);
      fore += wag * 7;
      rot += wag * 17;
    } else if (g.name === "thumbs-up" || g.name === "count") {
      rot += beat * -6;
      w = [w[0], w[1] - beat * 12];
    } else if (g.name === "point") {
      const a = (rot * Math.PI) / 180;
      w = [w[0] + Math.sin(a) * beat * 14, w[1] - Math.cos(a) * beat * 14];
    } else if (g.name === "think") {
      rot += Math.sin(d * 4.2) * 3; // the finger taps the chin
    } else if (g.name === "shrug") {
      w = [w[0], w[1] - beat * 14];
    }
    if (g.name === "wave") {
      const a = (fore * Math.PI) / 180;
      w = [e[0] + Math.sin(a) * len, e[1] - Math.cos(a) * len];
    }
    // The hand turns in from the body while it rises.
    rot = lerp(rot * 0.4, rot, up);
    return { s: base.s, e, w, rot, flip: base.flip || 1, k: SIZE[set], width: WIDTH[set], shape: base.hand || "open", drop: (1 - up) * DROP[set] };
  }

  A.bases.register("anime-600x800", {
    layers(ctx) {
      const { svg, el } = ctx;
      const faceClip = `url(#${ctx.clip("face").id})`;
      const b = {}; // bones and parallax groups, for apply
      const s = {}; // slot groups

      // Hair behind everything (moves with the head).
      b.headBack = el("g", {}, svg);
      s["hair-back"] = el("g", {}, b.headBack);

      // Body: breathes independently of the head.
      b.body = el("g", {}, svg);
      s.neck = el("g", {}, b.body);
      s.top = el("g", {}, b.body);
      s.chest = el("g", {}, b.body);

      // Head (front layers).
      b.head = el("g", {}, svg);
      s.face = el("g", {}, b.head);
      // Shadow cast by the bangs onto the forehead: the clip stays with the
      // face, the shadow inside shifts with the hair.
      const shade = el("g", { "clip-path": faceClip }, b.head);
      b.faceShadow = el("g", {}, shade);
      s["face-shadow"] = b.faceShadow;
      b.features = el("g", {}, el("g", { "clip-path": faceClip }, b.head));
      for (const name of ["blush", "nose", "eyes", "mouth"]) s[name] = el("g", {}, b.features);
      b.eyewear = el("g", {}, b.head);
      s.eyewear = b.eyewear;
      b.hairFront = el("g", {}, b.head);
      s["hair-front"] = b.hairFront;
      // Side locks, top strands and hair accessories animate their own sway.
      s["hair-side"] = el("g", {}, b.head);
      s["hair-top"] = el("g", {}, b.head);
      b.headwear = el("g", {}, b.head);
      s.headwear = b.headwear;
      s["hair-accessory"] = el("g", {}, b.head);
      // Brows live in their own layer above the bangs (anime convention).
      b.brows = el("g", {}, b.head);
      s.brows = b.brows;

      // The arms, over everything else, hidden between gestures. The left one
      // is the right one mirrored, so a part draws both alike.
      b.arms = {};
      for (const side of ["left", "right"]) {
        const suffix = side === "left" ? "-left" : "";
        const mirror = side === "left" ? { transform: `translate(${ctx.base.canvas[0]},0) scale(-1,1)` } : {};
        const root = el("g", { display: "none" }, el("g", mirror, ctx.front));
        const arm = { root };
        for (const name of ["upper-arm", "hand", "sleeve", "cuff"]) s[name + suffix] = arm[name] = el("g", {}, root);
        b.arms[side] = arm;
      }

      // Symbols beside the head and on the cheeks.
      b.symbols = el("g", {}, ctx.front);
      s.symbols = b.symbols;

      ctx.bones = b;
      return s;
    },

    apply(ctx, pose) {
      const { f1, smooth } = ctx.math;
      const b = ctx.bones;
      const hd = pose.head;
      const breath = pose.breath;
      const gesture = pose.gestures.find((g) => POSES.far[g.name]);
      // A shrug lifts the shoulders.
      const lift = gesture && gesture.name === "shrug" ? smooth(gesture.d / RAISE) * smooth((gesture.dur - gesture.d) / RAISE) * 12 : 0;

      // Body: breathing.
      b.body.setAttribute("transform", `translate(0,${f1(-breath * 2 - lift)}) translate(300,800) scale(1,${(1 + breath * 0.006).toFixed(4)}) translate(-300,-800)`);

      // Head: rotation about the neck, small translation, breathing follow.
      const headT = `translate(${f1(hd.x)},${f1(hd.y - breath * 3)}) rotate(${hd.rot.toFixed(2)},300,500)`;
      b.head.setAttribute("transform", headT);
      b.headBack.setAttribute("transform", `${headT} translate(${f1(-hd.yaw * 6)},0)`);
      // Fake yaw: features shift more than the face outline.
      const near = `translate(${f1(hd.yaw * 10)},0)`;
      const mid = `translate(${f1(hd.yaw * 6)},0)`;
      b.features.setAttribute("transform", near);
      b.eyewear.setAttribute("transform", near);
      b.brows.setAttribute("transform", near);
      b.hairFront.setAttribute("transform", mid);
      b.headwear.setAttribute("transform", mid);
      b.faceShadow.setAttribute("transform", mid);
      b.symbols.setAttribute("transform", `${headT} ${near}`);

      // Gestures. pose.arms tells the hand part which hands to draw. Between
      // gestures the arms return to their rest state, so a frame's markup
      // never depends on the frames rendered before it.
      pose.arms = {};
      for (const side of ["left", "right"]) {
        const arm = b.arms[side];
        const own = gesture && (gesture.name === "shrug" || (gesture.side || sideOf(gesture)) === side);
        if (!own) {
          arm.root.setAttribute("display", "none");
          for (const name of ["root", "upper-arm", "hand", "sleeve", "cuff"]) arm[name].removeAttribute("transform");
          continue;
        }
        const p = armPose(ctx.math, gesture, side);
        pose.arms[side] = { shape: p.shape, count: gesture.count == null ? 2 : gesture.count };
        const at = (q) => `translate(${f1(q[0])},${f1(q[1])})`;
        const bone = (from, to, len, width) => {
          const dx = to[0] - from[0];
          const dy = to[1] - from[1];
          return `${at(from)} rotate(${degrees(dx, dy).toFixed(2)}) scale(${width},${(Math.hypot(dx, dy) / len).toFixed(3)})`;
        };
        arm.root.removeAttribute("display");
        arm.root.setAttribute("transform", `translate(${f1(hd.x * (side === "left" ? -0.5 : 0.5))},${f1(p.drop)})`);
        // A near pose has no upper arm: it would lie below the bubble.
        if (p.s) arm["upper-arm"].setAttribute("transform", bone(p.s, p.e, UPPER, p.width));
        else arm["upper-arm"].setAttribute("transform", "translate(0,2000)");
        arm.sleeve.setAttribute("transform", bone(p.e, p.w, FOREARM, p.width));
        arm.cuff.setAttribute("transform", `${at(p.w)} rotate(${degrees(p.w[0] - p.e[0], p.w[1] - p.e[1]).toFixed(2)}) scale(${p.width})`);
        arm.hand.setAttribute("transform", `${at(p.w)} rotate(${p.rot.toFixed(2)}) scale(${(p.k * p.flip).toFixed(3)},${p.k})`);
      }
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
