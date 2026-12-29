// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The music bed of an episode, made from sine waves and noise with a fixed
// seed, so the same episode gives the same file and no music needs a licence:
// a bed whose energy follows the scenes, light accents on their events (key
// clicks, clicks, chimes, a low tone for a failure), and the music lowered
// while the narration speaks. The narration itself stays in its own <audio>
// elements; the render mixes them over this file.
//
// The plan is window.__episode.sound: { energy: [[t, 0..3]], accents:
// [[t, kind]], speech: [[start, end]] } and the duration. The result is
// assets/music/bed.wav (48 kHz, stereo, 16 bit), with bed.json beside it
// holding the key it was made from. This file is part of the render hash of an
// episode with music (hash.mjs).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readEpisode } from "./publish.mjs";

const SR = 48000;
const midi = (m) => 440 * 2 ** ((m - 69) / 12);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const TAU = 2 * Math.PI;

// ------------------------------------------------------------ building blocks
function random(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.normal = () => Math.sqrt(-2 * Math.log(next() || 1e-12)) * Math.cos(TAU * next());
  next.int = (n) => Math.floor(next() * n);
  return next;
}

// A signal of k samples: fn(seconds, index).
function wave(k, fn) {
  const x = new Float64Array(k);
  for (let i = 0; i < k; i++) x[i] = fn(i / SR, i);
  return x;
}
const samples = (sec) => Math.floor(sec * SR);

// Linear attack and release, in seconds.
function envelope(x, attack, release) {
  const na = Math.min(x.length, samples(attack));
  const nr = Math.min(x.length, samples(release));
  for (let i = 0; i < na; i++) x[i] *= i / Math.max(1, na - 1);
  for (let i = 0; i < nr; i++) x[x.length - nr + i] *= 1 - i / Math.max(1, nr - 1);
  return x;
}

// A two-pole Butterworth filter, in place.
function filter(x, hz, type = "low") {
  const w = (TAU * hz) / SR;
  const alpha = Math.sin(w) / Math.SQRT2;
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  const b1 = (type === "low" ? 1 - cos : -(1 + cos)) / a0;
  const b0 = (type === "low" ? (1 - cos) / 2 : (1 + cos) / 2) / a0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const y = b0 * v + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
  return x;
}

// A reverb of eight damped combs and four all-pass filters; `sec` is its
// decay, `mix` its share.
function reverb(x, sec, mix) {
  const n = x.length;
  const wet = new Float32Array(n);
  for (const d of [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116]) {
    const len = Math.round((d * SR) / 44100);
    const line = new Float64Array(len);
    const g = 10 ** ((-3 * len) / (sec * SR));
    let damp = 0;
    for (let i = 0, j = 0; i < n; i++) {
      const y = line[j];
      damp = y * 0.8 + damp * 0.2;
      line[j] = x[i] + damp * g;
      wet[i] += y / 8;
      j = j + 1 === len ? 0 : j + 1;
    }
  }
  for (const d of [556, 441, 341, 225]) {
    const len = Math.round((d * SR) / 44100);
    const line = new Float64Array(len);
    for (let i = 0, j = 0; i < n; i++) {
      const b = line[j];
      const y = b - wet[i] * 0.5;
      line[j] = wet[i] + b * 0.5;
      wet[i] = y;
      j = j + 1 === len ? 0 : j + 1;
    }
  }
  for (let i = 0; i < n; i++) wet[i] = x[i] * (1 - mix) + wet[i] * mix * 1.6;
  return wet;
}

const delayed = (x, sec) => {
  const out = new Float32Array(x.length);
  out.set(x.subarray(0, Math.max(0, x.length - samples(sec))), Math.min(x.length, samples(sec)));
  return out;
};

// Sum of buffers, each with a gain: mix([[a, 1], [b, 0.25]]).
function mix(parts) {
  const out = new Float32Array(parts[0][0].length);
  for (const [x, g] of parts) for (let i = 0; i < out.length; i++) out[i] += x[i] * g;
  return out;
}

// The timeline of the episode and what the beds read from it.
function track(plan, bpm, progressions, barsPerChord = 2) {
  const dur = plan.duration;
  const n = samples(dur) + SR;
  const rng = random(7);
  // Energy eases over two seconds into each scene's.
  const xs = [];
  const ys = [];
  for (const [t, e] of plan.energy.length ? plan.energy : [[0, 1.5]]) {
    xs.push(t, t + 2);
    ys.push(ys.length ? ys[ys.length - 1] : e, e);
  }
  xs.push(dur + 1);
  ys.push(ys[ys.length - 1]);
  const beat = 60 / bpm;
  const bar = 4 * beat;
  const seg = barsPerChord * bar;
  const e = (t) => {
    let i = 0;
    while (i < xs.length && xs[i] <= t) i++;
    if (i === 0) return ys[0];
    if (i === xs.length) return ys[ys.length - 1];
    const span = xs[i] - xs[i - 1];
    return span > 0 ? ys[i - 1] + ((t - xs[i - 1]) / span) * (ys[i] - ys[i - 1]) : ys[i];
  };
  return {
    dur,
    n,
    rng,
    beat,
    bar,
    seg,
    e,
    chord(t) {
      // Each scene takes the next progression, so the bed changes with them.
      let act = -1;
      for (const [s] of plan.energy) if (s <= t) act++;
      const prog = progressions[Math.max(0, act) % progressions.length];
      return prog[Math.floor(t / seg) % prog.length];
    },
    buf: () => new Float32Array(n),
    add(buf, start, sig, gain = 1) {
      let i = Math.round(start * SR);
      let from = 0;
      if (i < 0) [from, i] = [-i, 0];
      for (let j = from; j < sig.length && i < buf.length; i++, j++) buf[i] += sig[j] * gain;
    },
    noise: (k) => wave(k, () => rng.normal()),
    // Twice differentiated noise: bright, for hats and shakers.
    hiss(k) {
      const x = this.noise(k + 2);
      return wave(k, (_, i) => (x[i + 2] - 2 * x[i + 1] + x[i]) / 4);
    },
    decay: (x, rate) => x.map((v, i) => v * Math.exp((-i / SR) * rate)),
  };
}

function softSaw(f, k, harmonics = 5, detune = 0) {
  return wave(k, (t) => {
    let v = 0;
    for (let h = 1; h <= harmonics; h++) v += Math.sin(TAU * f * h * (1 + detune) * t + h * 0.7) / h ** 1.3;
    return v;
  });
}

function pluck(f, length = 0.5, bright = 1, decay = 7) {
  const x = wave(samples(length), (t) =>
    (Math.sin(TAU * f * t) + 0.5 * bright * Math.sin(2 * TAU * f * t) * Math.exp(-t * 9) + 0.25 * bright * Math.sin(3 * TAU * f * t) * Math.exp(-t * 14)) * Math.exp(-t * decay)
  );
  return envelope(x, 0.002, 0.05);
}

// The kick and the envelope that ducks the other parts with it.
function kickSound(length = 0.4, top = 80, low = 45, sweep = 28, decay = 9) {
  let phase = 0;
  const kick = wave(samples(length), (t) => {
    phase += low + top * Math.exp(-t * sweep);
    return Math.sin((TAU * phase) / SR) * Math.exp(-t * decay);
  });
  return [kick, wave(kick.length, (t) => Math.exp(-t * 6))];
}

// A pad note block for each chord, cross-faded.
function pads(tr, out, { harmonics = 5, attack = 0.8, release = 1, gain = 1 / 12 } = {}) {
  for (let k = 0; k * tr.seg < tr.dur + tr.seg; k++) {
    const m = samples(tr.seg + 1.2);
    const sig = new Float64Array(m);
    for (const note of tr.chord(Math.max(0, k * tr.seg + 0.1)).slice(1)) {
      for (const dt of [-0.004, 0, 0.0045]) {
        const s = softSaw(midi(note), m, harmonics, dt);
        for (let i = 0; i < m; i++) sig[i] += s[i];
      }
    }
    tr.add(out, k * tr.seg - 0.4, envelope(sig, attack, release), gain);
  }
}

// Beats from 0 to the end: fn(time, index).
function every(tr, step, fn) {
  for (let i = 0; i * step < tr.dur - 0.01; i++) fn(i * step, i);
}
// A gentle pumping of x against the kick.
const duckBy = (x, env, depth, floor = 0) => {
  for (let i = 0; i < x.length; i++) x[i] *= floor + (1 - floor) * (1 - depth * clamp(env[i], 0, 1));
};

// ------------------------------------------------------------------- the beds
// Each returns [left, right] without the accents.

// Pop in C at 96 BPM: pad, eighth bass, sixteenth plucks, light drums.
function bright(plan) {
  const tr = track(plan, 96, [
    [[48, 55, 60, 64, 67, 71], [43, 55, 59, 62, 67, 69], [45, 57, 60, 64, 67, 72], [41, 57, 60, 65, 69, 72]],
    [[45, 57, 60, 64, 67, 72], [41, 57, 60, 65, 69, 72], [48, 55, 60, 64, 67, 71], [43, 55, 59, 62, 67, 74]],
  ]);
  const { beat } = tr;
  const [pad, bass, arp, drums, kickEnv] = Array.from({ length: 5 }, tr.buf);
  pads(tr, pad);
  for (let i = 0; i < pad.length; i++) pad[i] *= (0.55 + 0.1 * Math.sin(TAU * 0.11 * (i / SR))) * (0.75 + 0.1 * tr.e(i / SR));
  every(tr, beat / 2, (t, i) => {
    const e = tr.e(t);
    if (e < 0.8) return;
    const f = midi(tr.chord(t)[0]);
    const s = wave(samples(beat * 0.475), (x) => (Math.sin(TAU * f * x) + 0.25 * Math.sin(2 * TAU * f * x) + 0.08 * Math.sin(3 * TAU * f * x)) * Math.exp(-x * 5.5));
    tr.add(bass, t, envelope(s, 0.005, 0.03), (i % 2 ? 0.7 : 1) * 0.3 * Math.min(1, e));
  });
  const pattern = [0, 2, 1, 3, 2, 4, 3, 1];
  every(tr, beat / 4, (t, i) => {
    const e = tr.e(t);
    if (e < 1.6) return;
    const ch = tr.chord(t);
    const notes = [...ch.slice(2).sort((a, b) => a - b), ch[2] + 12];
    const note = notes[pattern[i % 8] % notes.length] + 12;
    tr.add(arp, t, pluck(midi(note), 0.45), (i % 4 ? 0.55 : 0.9) * 0.11 * Math.min(1, e - 1.2));
  });
  const [kick, kenv] = kickSound();
  every(tr, beat, (t, i) => {
    const e = tr.e(t);
    if (e < 1.8) return;
    const g = Math.min(1, e - 1.5);
    tr.add(drums, t, kick, 0.5 * g);
    tr.add(kickEnv, t, kenv, g);
    const h = tr.decay(tr.hiss(samples(0.06)), 70);
    tr.add(drums, t + beat / 2, h, 0.09 * g);
    tr.add(drums, t + beat / 4, h, 0.035 * g);
    tr.add(drums, t + (3 * beat) / 4, h, 0.035 * g);
    if (e >= 2.6 && i % 2 === 1) tr.add(drums, t, filter(tr.decay(tr.noise(samples(0.2)), 22), 1200, "high"), 0.05);
  });
  duckBy(pad, kickEnv, 0.4);
  duckBy(bass, kickEnv, 0.4, 0.6);
  const wet = reverb(mix([[pad, 0.9], [arp, 1]]), 2.4, 0.35);
  return [mix([[wet, 1], [bass, 1], [drums, 1], [delayed(arp, 0.011), 0.25]]), mix([[delayed(wet, 0.013), 1], [bass, 1], [drums, 1], [arp, 0.25]])];
}

// Calm and wide in D at 70 BPM: slow pads, a sub bass, sparse bells; a soft
// shaker in the busiest scenes.
function ambient(plan) {
  const tr = track(plan, 70, [
    [[38, 57, 61, 64, 66, 69], [35, 54, 57, 61, 62, 66], [43, 54, 57, 59, 62, 66], [45, 52, 57, 59, 61, 64]],
    [[35, 54, 57, 61, 62, 66], [43, 54, 57, 59, 62, 66], [38, 57, 61, 64, 66, 69], [45, 55, 57, 61, 64, 69]],
  ]);
  const { beat } = tr;
  const [pad, sub, bells, shaker] = Array.from({ length: 4 }, tr.buf);
  pads(tr, pad, { harmonics: 3, attack: 2.2, release: 2, gain: 1 / 11 });
  for (let i = 0; i < pad.length; i++) pad[i] *= (0.6 + 0.12 * Math.sin(TAU * 0.07 * (i / SR))) * (0.8 + 0.08 * tr.e(i / SR));
  filter(pad, 2200);
  every(tr, tr.seg, (t) => {
    const e = tr.e(t + 0.1);
    if (e < 0.8) return;
    const f = midi(tr.chord(t + 0.1)[0] + 12);
    const s = wave(samples(tr.seg + 0.6), (x) => Math.sin(TAU * f * x) + 0.15 * Math.sin(2 * TAU * f * x));
    tr.add(sub, t, envelope(s, 0.6, 0.8), 0.16 * Math.min(1, e));
  });
  every(tr, beat / 2, (t, i) => {
    const e = tr.e(t);
    if (tr.rng() < 0.06 + 0.07 * e) {
      const ch = tr.chord(t).slice(2).sort((a, b) => a - b);
      const notes = [...ch, ...ch.map((n) => n + 12)];
      const note = notes[tr.rng.int(notes.length)] + 12;
      tr.add(bells, t, pluck(midi(note), 2.4, 0.35, 2.2), 0.05 + 0.02 * tr.rng());
    }
    if (e >= 1.8) {
      const s = tr.hiss(samples(0.09)).map((v, k) => v * Math.sin(Math.PI * clamp(k / SR / 0.09, 0, 1)) ** 2);
      tr.add(shaker, t, s, (i % 2 ? 0.05 : 0.03) * Math.min(1, e - 1.5));
    }
  });
  const wet = reverb(mix([[pad, 1], [bells, 1]]), 4.5, 0.5);
  return [
    mix([[wet, 1], [sub, 1], [delayed(shaker, 0.004), 1], [delayed(bells, 0.19), 0.25]]),
    mix([[delayed(wet, 0.017), 1], [sub, 1], [shaker, 1], [delayed(bells, 0.29), 0.25]]),
  ];
}

// Warm lo-fi at 82 BPM: electric piano sevenths, a round bass, swung soft
// drums and a little vinyl noise.
function lofi(plan) {
  const tr = track(plan, 82, [
    [[41, 57, 60, 64, 69], [40, 55, 59, 62, 67], [38, 57, 60, 64, 65], [36, 55, 59, 64, 67]],
    [[38, 57, 60, 64, 65], [43, 53, 57, 59, 64], [36, 55, 59, 64, 67], [33, 55, 60, 64, 67]],
  ], 1);
  const { beat } = tr;
  const swing = 0.6; // the second eighth of a beat lands at 60 %
  const [keys, bass, drums, kickEnv] = Array.from({ length: 4 }, tr.buf);
  const piano = (f) =>
    envelope(
      wave(samples(2.2), (t) =>
        (Math.sin(TAU * f * t) + 0.35 * Math.sin(2 * TAU * f * t) * Math.exp(-t * 3) + 0.12 * Math.sin(TAU * f * 7.01 * t) * Math.exp(-t * 18)) * Math.exp(-t * 1.6) * (1 + 0.15 * Math.sin(TAU * 4.6 * t))
      ),
      0.004,
      0.2
    );
  // Chords on beat one and on the swung "and" of two.
  every(tr, tr.bar, (t0) => {
    const notes = tr.chord(t0 + 0.05).slice(1).map((n) => piano(midi(n)));
    for (const [hit, vel] of [[0, 1], [1 + swing, 0.7]]) notes.forEach((s, j) => tr.add(keys, t0 + hit * beat + j * 0.012, s, 0.05 * vel));
  });
  filter(keys, 3200);
  // Bass on one and three, with a pickup into the next bar.
  every(tr, tr.bar, (t0) => {
    const e = tr.e(t0);
    if (e < 0.8) return;
    const root = tr.chord(t0 + 0.05)[0];
    for (const [hit, note, len] of [[0, root, 1.6], [2, root, 1], [3 + swing, root + 7, 0.35]]) {
      const f = midi(note);
      const s = wave(samples(len * beat), (t) => (Math.sin(TAU * f * t) + 0.2 * Math.sin(2 * TAU * f * t)) * Math.exp(-t * 1.8));
      tr.add(bass, t0 + hit * beat, envelope(s, 0.01, 0.08), 0.28 * Math.min(1, e));
    }
  });
  // A muffled kick, a soft snare and swung hats.
  let [kick, kenv] = kickSound(0.35, 60, 48, 30, 11);
  kick = filter(kick, 900);
  every(tr, tr.bar, (t0) => {
    const e = tr.e(t0);
    if (e < 1.4) return;
    const g = Math.min(1, e - 1.1);
    for (const hit of [0, 2 + swing]) {
      tr.add(drums, t0 + hit * beat, kick, 0.45 * g);
      tr.add(kickEnv, t0 + hit * beat, kenv, g);
    }
    for (const hit of [1, 3]) {
      const s = filter(tr.noise(samples(0.18)), 4000).map((v, k) => v * Math.exp((-k / SR) * 20) + 0.4 * Math.sin((TAU * 190 * k) / SR) * Math.exp((-k / SR) * 30));
      tr.add(drums, t0 + hit * beat, s, 0.07 * g);
    }
    for (let b = 0; b < 4; b++) {
      for (const [half, vel] of [[0, 0.035], [swing, 0.022]]) {
        if (half && e < 2.5 && b % 2) continue;
        tr.add(drums, t0 + (b + half) * beat, tr.decay(tr.hiss(samples(0.05)), 90), vel * g);
      }
    }
  });
  duckBy(keys, kickEnv, 0.3);
  // Vinyl: a quiet hiss and sparse crackle.
  const vinyl = filter(Float32Array.from(tr.noise(tr.n)), 5000);
  for (let i = 0; i < vinyl.length; i++) vinyl[i] *= 0.004;
  for (let k = 0; k < Math.floor(tr.dur * 6); k++) tr.add(vinyl, tr.rng() * tr.dur, [1, 1, 1], tr.rng.normal() * 0.02);
  const wet = reverb(keys, 1.8, 0.28);
  const low = filter(mix([[bass, 1], [drums, 1]]), 6000);
  return [mix([[wet, 1], [low, 1], [vinyl, 1]]), mix([[delayed(wet, 0.009), 1], [low, 1], [delayed(vinyl, 0.003), 1]])];
}

// Synthwave in A minor at 112 BPM: a pulsing bass, a ducked saw pad, a bright
// arpeggio and four on the floor in the busy scenes.
function drive(plan) {
  const tr = track(plan, 112, [
    [[45, 57, 60, 64, 69], [41, 57, 60, 65, 69], [48, 55, 60, 64, 67], [43, 55, 59, 62, 67]],
    [[41, 57, 60, 65, 69], [43, 55, 59, 62, 67], [45, 57, 60, 64, 69], [40, 56, 59, 64, 68]],
  ]);
  const { beat } = tr;
  const [pad, bass, arp, drums, kickEnv] = Array.from({ length: 5 }, tr.buf);
  pads(tr, pad, { harmonics: 7, attack: 0.4, release: 0.8, gain: 1 / 13 });
  for (let i = 0; i < pad.length; i++) pad[i] *= 0.6 + 0.1 * tr.e(i / SR);
  filter(pad, 3800);
  // Bass: eighths, sixteenths in busy scenes, root and octave.
  for (let t = 0, i = 0; t < tr.dur; i++) {
    const e = tr.e(t);
    const step = e >= 1.9 ? beat / 4 : beat / 2;
    if (e >= 0.8) {
      const note = tr.chord(t)[0] + (i % 4 === 2 ? 12 : 0);
      const s = tr.decay(softSaw(midi(note), samples(step * 0.9), 6), 9);
      tr.add(bass, t, envelope(s, 0.003, 0.02), 0.16 * Math.min(1, e));
    }
    t += step;
  }
  filter(bass, 1400);
  const pattern = [0, 1, 2, 3, 4, 3, 2, 1];
  every(tr, beat / 4, (t, i) => {
    const e = tr.e(t);
    if (e < 1.4) return;
    const ch = tr.chord(t);
    const notes = [...ch.slice(1).sort((a, b) => a - b), ch[1] + 12];
    const note = notes[pattern[i % 8] % notes.length] + 12;
    tr.add(arp, t, pluck(midi(note), 0.3, 1.2, 10), (i % 4 ? 0.6 : 0.9) * 0.09 * Math.min(1, e - 1));
  });
  const [kick, kenv] = kickSound(0.4, 110, 48, 32, 8);
  every(tr, beat, (t, i) => {
    const e = tr.e(t);
    if (e < 1.8) return;
    const g = Math.min(1, e - 1.5);
    tr.add(drums, t, kick, 0.55 * g);
    tr.add(kickEnv, t, kenv, g);
    tr.add(drums, t + beat / 2, tr.decay(tr.hiss(samples(0.12)), 25), 0.06 * g);
    if (e >= 2.4 && i % 2 === 1) {
      const s = filter(tr.decay(tr.noise(samples(0.25)), 16), 1500, "high").map((v, k) => v * 0.6 + 0.5 * Math.sin((TAU * 200 * k) / SR) * Math.exp((-k / SR) * 25));
      tr.add(drums, t, s, 0.12);
    }
  });
  duckBy(pad, kickEnv, 0.55);
  duckBy(bass, kickEnv, 0.55, 0.5);
  const wet = reverb(mix([[pad, 1], [arp, 0.8]]), 2, 0.3);
  return [mix([[wet, 1], [bass, 1], [drums, 1], [delayed(arp, beat * 0.75), 0.18]]), mix([[delayed(wet, 0.012), 1], [bass, 1], [drums, 1], [delayed(arp, beat * 0.5), 0.18]])];
}

export const BEDS = { lofi, bright, ambient, drive };

// -------------------------------------------------------------------- accents
function accentTrack(plan) {
  const tr = track(plan, 60, [[[60]]]);
  const fx = tr.buf();
  const pentatonic = [72, 74, 76, 79, 81, 84, 86, 88, 91];
  let ticks = 0;
  let lastKey = -1;
  for (const [t, kind] of plan.accents) {
    if (kind === "key") {
      if (t - lastKey < 0.035) continue;
      lastKey = t;
      tr.add(fx, t, tr.decay(tr.hiss(samples(0.025)), 260), 0.08 + 0.03 * tr.rng());
    } else if (kind === "enter") tr.add(fx, t, tr.decay(tr.hiss(samples(0.05)), 120), 0.15);
    else if (kind === "click") {
      const n = tr.hiss(samples(0.04));
      tr.add(fx, t, wave(n.length, (x, i) => 0.5 * Math.sin(TAU * 1700 * x) * Math.exp(-x * 180) + 0.5 * n[i] * Math.exp(-x * 300)), 0.2);
    } else if (kind === "tick") tr.add(fx, t, pluck(midi(pentatonic[ticks++ % pentatonic.length]), 0.7, 0.6), 0.09);
    else if (kind === "whoosh") {
      const s = filter(filter(tr.noise(samples(0.9)), 4000), 400, "high");
      tr.add(fx, t - 0.45, s.map((v, i) => v * Math.sin(Math.PI * clamp(i / SR / 0.9, 0, 1)) ** 2), 0.05);
    } else if (kind === "done") [79, 84].forEach((n, j) => tr.add(fx, t + j * 0.09, pluck(midi(n), 0.9, 0.4), 0.11));
    else if (kind === "fail") {
      [52, 51].forEach((n, j) => {
        const f = midi(n);
        const s = wave(samples(0.5), (x) => (Math.sin(TAU * f * x) + 0.3 * Math.sin(2 * TAU * f * x)) * Math.exp(-x * 5));
        tr.add(fx, t + j * 0.16, envelope(s, 0.005, 0.1), 0.12);
      });
    }
  }
  return reverb(fx, 1.2, 0.15);
}

// How far the music is lowered at each sample, 0..1: down just before a line
// starts, up after it ends.
export function duckingAt(speech, t) {
  let d = 0;
  for (const [start, end] of speech) d = Math.max(d, clamp(Math.min((t - (start - 0.35)) / 0.35, (end + 0.5 - t) / 0.5), 0, 1));
  return d;
}

// The bed as { left, right } samples in -1..1.
export function synthesize(plan, settings) {
  const [left, right] = BEDS[settings.style](plan);
  if (settings.accents) {
    const fx = accentTrack(plan);
    for (let i = 0; i < left.length; i++) {
      left[i] += fx[i] * 0.8;
      right[i] += fx[i] * 0.8;
    }
  }
  let power = 0;
  for (let i = 0; i < left.length; i++) power += left[i] ** 2 + right[i] ** 2;
  const gain = power ? 10 ** (settings.level / 20) / Math.sqrt(power / (2 * left.length)) : 0;
  const n = samples(plan.duration);
  const dur = plan.duration;
  const speech = [...plan.speech].sort((a, b) => a[0] - b[0]);
  // The ducking curve in steps of 10 ms, eased between them.
  const step = samples(0.01);
  const curve = Float64Array.from({ length: Math.ceil(n / step) + 2 }, (_, k) => 10 ** ((-settings.duck * duckingAt(speech, (k * step) / SR)) / 20));
  const out = { left: left.subarray(0, n), right: right.subarray(0, n) };
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const fade = clamp(Math.min(t / 0.4, (dur - 0.1 - t) / 2.4), 0, 1);
    const k = Math.floor(i / step);
    const duck = curve[k] + ((i % step) / step) * (curve[k + 1] - curve[k]);
    for (const x of [out.left, out.right]) x[i] = Math.tanh(x[i] * gain * fade * duck * 1.1) / 1.1;
  }
  return out;
}

export function wav({ left, right }) {
  const n = left.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(clamp(left[i], -1, 1) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(clamp(right[i], -1, 1) * 32767), 46 + i * 4);
  }
  return buf;
}

// Write assets/music/bed.wav of an episode, unless it was made from the same
// plan and settings; true if it was written.
export function writeBed(dir, plan, settings) {
  const out = path.join(dir, "assets/music");
  const file = path.join(out, "bed.wav");
  const meta = path.join(out, "bed.json");
  const key = createHash("sha256").update(JSON.stringify([plan, settings])).update(readFileSync(new URL(import.meta.url))).digest("hex").slice(0, 16);
  if (existsSync(file) && existsSync(meta) && JSON.parse(readFileSync(meta, "utf8")).key === key) return false;
  mkdirSync(out, { recursive: true });
  writeFileSync(file, wav(synthesize(plan, settings)));
  writeFileSync(meta, JSON.stringify({ key }) + "\n");
  return true;
}

// The bed of a resolved episode with music: load the page for its plan, then
// write the file. Needs a fresh vendor/ and narration.
export async function prepareMusic(r, ep) {
  if (!r.music) return false;
  const got = ep || (await readEpisode(r.dir)).ep;
  return writeBed(r.dir, { duration: got.duration, ...got.sound }, r.music);
}
