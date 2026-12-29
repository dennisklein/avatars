// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The gallery page's script. AvatarStage draws a presenter live with the
// library's runtime (live/avatars.js); the rest filters, zooms and seeks.
(function () {
  "use strict";
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // A presenter in an element, played from now on. The performer's tracks are
  // what an episode writes ahead of time; here they grow as the visitor acts.
  // With reduced motion it draws a frame only when something changes.
  class AvatarStage {
    constructor(el) {
      this.el = el;
      this.t0 = performance.now() - 1000;
      this.mood = "happy";
      this.visible = true;
      new IntersectionObserver((e) => {
        this.visible = e[0].isIntersecting;
        if (this.visible) this.play();
      }).observe(el);
    }
    now() {
      return (performance.now() - this.t0) / 1000;
    }
    show(role) {
      this.el.textContent = "";
      this.presenter = window.Avatars.createPresenter(role, this.el, { expressions: [{ t: 0, name: this.mood }], maxDuration: 7200 });
      this.play();
    }
    push(track, entry) {
      const list = this.presenter.tracks[track];
      list.push(Object.assign({ t: this.now() }, entry));
      if (list.length > 8) list.splice(0, list.length - 8);
      this.play();
    }
    feel(name) {
      this.mood = name;
      this.push("expr", { name });
    }
    look(x, y) {
      const list = this.presenter.tracks.gaze;
      const last = list[list.length - 1];
      // One gaze change at a time, or the eyes never arrive.
      if (this.now() - last.t < 0.2 || Math.hypot(last.x - x, last.y - y) < 0.12) return;
      this.push("gaze", { x, y });
    }
    gesture(name) {
      // One gesture at a time: this one ends the last.
      const last = this.presenter.tracks.gestures.at(-1);
      if (last) last.dur = Math.min(last.dur || Infinity, this.now() - last.t) || 0.001;
      this.push("gestures", { name });
    }
    hold(viseme) {
      this.presenter.tracks.vis.length = 0;
      this.presenter.tracks.envs.length = 0;
      if (viseme) this.presenter.tracks.vis.push({ s: this.now(), e: 1e9, v: viseme, w: 1 });
      this.play();
    }
    // Speak a voiced line, with its audio when there is one; `on` gets the
    // time in the line on every frame and null at the end.
    speak(line, audio, on) {
      this.hush();
      const { vis, envs } = this.presenter.tracks;
      const start = (t0) => {
        const off = this.now() - t0;
        vis.length = 0;
        envs.length = 0;
        for (const [s, e, v, w] of line.visemes) vis.push({ s: s + off, e: e + off, v, w: w == null ? 1 : w });
        envs.push({ off, fps: line.envelope.fps, values: line.envelope.values });
        this.line = { off, end: off + line.duration, on };
        this.play();
      };
      if (!audio) return start(0);
      this.audio = new Audio(audio);
      this.audio.addEventListener("playing", () => start(this.audio.currentTime), { once: true });
      this.audio.play().catch(() => start(0));
    }
    hush() {
      if (this.audio) this.audio.pause();
      this.audio = null;
      if (this.line) this.line.on(null);
      this.line = null;
      this.hold(null);
    }
    play() {
      if (this.running || !this.presenter) return;
      this.running = true;
      const frame = () => {
        const t = this.now();
        if (this.line) {
          if (t > this.line.end) {
            this.line.on(null);
            this.line = null;
          } else this.line.on(t - this.line.off);
        }
        // A still visitor's page settles on the mood's final frame.
        this.presenter.render(still && !this.line ? t + 1 : t);
        this.running = this.visible && (!still || !!this.line);
        if (this.running) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }
    // The eyes follow the pointer, anywhere on the page.
    follow() {
      addEventListener("pointermove", (e) => {
        const r = this.el.getBoundingClientRect();
        const clamp = (v) => Math.max(-1, Math.min(1, v));
        this.look(clamp((e.clientX - r.left - r.width / 2) / (r.width * 0.8)), clamp((e.clientY - r.top - r.height * 0.4) / (r.height * 0.7)));
      });
    }
  }
  window.AvatarStage = AvatarStage;

  function copy(button, text) {
    const label = button.querySelector("span") || button;
    const was = label.textContent;
    const done = (word) => {
      label.textContent = word;
      setTimeout(() => (label.textContent = was), 1200);
    };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => done("Copied"), () => done("Not copied"));
    else done("Not copied");
  }
  window.copyText = copy;

  const data = window.GALLERY;
  if (!data) return;
  let theme = data.theme;

  // ------------------------------------------------------ live presenter --
  const figure = $("[data-stage]");
  if (figure && window.Avatars) {
    const stage = new AvatarStage(figure);
    const live = data.avatars.filter((a) => a.looks.some((l) => l.roles));
    let avatar = live[0];
    const usual = (a) => a.looks.find((l) => l.roles && l.id === a.look) || a.looks.find((l) => l.roles);
    let look = usual(avatar);
    const radios = (box, name, values, checked, pick) => {
      box.textContent = "";
      for (const [value, text] of values) {
        const label = document.createElement("label");
        const input = Object.assign(document.createElement("input"), { type: "radio", name, value, checked: value === checked });
        const span = document.createElement("span");
        span.textContent = text;
        label.append(input, span);
        input.addEventListener("change", () => pick(value));
        box.append(label);
      }
    };
    const show = () => {
      if (stage.presenter) stage.hush();
      stage.show(look.roles[theme]);
      $("[data-snippet]").textContent = `"cast": { "host": { "avatar": "${avatar.id}", "look": "${look.id}" } }`;
      for (const a of $$("[data-sheet]")) a.href = look.sheets[a.dataset.sheet] || "#";
    };
    const setAvatar = () => {
      $("[data-name]").textContent = avatar.name;
      const doc = $("[data-avatar-link]");
      if (doc) doc.href = data.avatarDocs[avatar.id];
      radios($("[data-looks]"), "look", avatar.looks.filter((l) => l.roles).map((l) => [l.id, l.title]), look.id, (id) => {
        look = avatar.looks.find((l) => l.id === id);
        show();
      });
      if (!avatar.moods.includes(stage.mood)) stage.mood = "neutral";
      radios($("[data-moods]"), "mood", avatar.moods.map((m) => [m, m]), stage.mood, (m) => stage.feel(m));
      radios($("[data-visemes]"), "viseme", data.visemes.map((v) => [v, v]), "sil", (v) => {
        stage.hush();
        stage.hold(v);
      });
      const actions = $("[data-actions]");
      actions.textContent = "";
      const add = (text, fn) => {
        const b = Object.assign(document.createElement("button"), { type: "button", textContent: text });
        b.addEventListener("click", fn);
        actions.append(b);
      };
      const { line, audio } = avatar.sample;
      add(audio ? "Play voice sample" : "Talk (no sound)", () => {
        const cap = $("[data-caption]");
        cap.textContent = "";
        const words = line.words.map((w) => {
          const s = document.createElement("span");
          s.textContent = w.text;
          cap.append(s, " ");
          return s;
        });
        $('[name="viseme"][value="sil"]').checked = true;
        stage.speak(line, audio, (t) => words.forEach((s, i) => s.classList.toggle("on", t == null || line.words[i].start <= t)));
      });
      for (const g of avatar.gestures) add(g.charAt(0).toUpperCase() + g.slice(1), () => stage.gesture(g));
      show();
    };
    for (const r of $$('[name="avatar"]')) {
      r.addEventListener("change", () => {
        avatar = live.find((a) => a.id === r.value);
        look = usual(avatar);
        setAvatar();
      });
    }
    setAvatar();
    stage.follow();
    document.addEventListener("gallery-theme", show);
  }

  // -------------------------------------------------------------- theme --
  const shots = $$(".shot");
  function setTheme(t) {
    theme = t;
    shots.forEach((s, i) => {
      const f = data.shots[i][t];
      if (f) $("img", s).src = f;
    });
    for (const e of $$("[data-theme-of]")) {
      e.hidden = e.dataset.themeOf !== t;
      const v = $("video", e);
      if (v && e.hidden) v.pause();
    }
    document.dispatchEvent(new Event("gallery-theme"));
  }
  for (const r of $$('[name="theme"]')) r.addEventListener("change", () => setTheme(r.value));
  // Start with the library theme that matches the page.
  const match = $(`[name="theme"][value="${matchMedia("(prefers-color-scheme: dark)").matches ? "midnight" : "daylight"}"]`);
  if (match && match.value !== theme) {
    match.checked = true;
    setTheme(match.value);
  }

  // ------------------------------------------------------------- filter --
  const filter = $("#gallery-filter");
  filter.addEventListener("input", () => {
    const words = filter.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const li of $$("[data-find]")) li.hidden = !words.every((w) => li.dataset.find.includes(w));
    $("[data-none]").hidden = $$(".shots > li:not([hidden])").length > 0;
  });

  // --------------------------------------------------------------- zoom --
  const zoom = $("dialog.zoom");
  let at = 0;
  const open = (i) => {
    const list = shots.filter((s) => !s.closest("li").hidden);
    at = (i + list.length) % list.length;
    const s = list[at];
    $("img", zoom).src = $("img", s).src;
    $("img", zoom).alt = $("img", s).alt;
    $("p", zoom).textContent = s.dataset.caption;
    if (!zoom.open) zoom.showModal();
  };
  for (const s of shots) s.addEventListener("click", () => open(shots.filter((x) => !x.closest("li").hidden).indexOf(s)));
  zoom.addEventListener("click", (e) => {
    if (e.target === zoom || e.target.closest("[data-close]")) zoom.close();
    const step = e.target.closest("[data-step]");
    if (step) open(at + Number(step.dataset.step));
  });
  zoom.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") open(at - 1);
    if (e.key === "ArrowRight") open(at + 1);
  });

  for (const b of $$("[data-copy]")) b.addEventListener("click", () => copy(b, b.dataset.copy));

  // A browser that cannot decode the AV1 video gets a download link instead
  // of a player that never starts.
  for (const p of $$(".player")) {
    const source = $("source", p);
    if (source && !$("video", p).canPlayType(source.type)) $(".unsupported", p).hidden = false;
  }
  for (const b of $$("[data-seek]")) {
    b.addEventListener("click", () => {
      const v = $("video", b.closest(".episode"));
      v.currentTime = Number(b.dataset.seek);
      v.play();
    });
  }
})();
