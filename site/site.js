// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The documentation site's script: search, copy buttons, the presenter of the
// start page and the drawn poses of the reference.
(function () {
  "use strict";
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
  const root = document.body.dataset.root;
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;

  // On a small screen the list of pages starts closed.
  if (matchMedia("(max-width: 860px)").matches) for (const d of $$(".side details")) d.open = false;

  const flash = (b, text) => {
    const was = b.textContent;
    b.textContent = text;
    setTimeout(() => (b.textContent = was), 1200);
  };
  const copy = (text, b) => (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => flash(b, "Copied"), () => flash(b, "Not copied"));
  for (const b of $$("[data-copy-code]")) b.addEventListener("click", () => copy($("code", b.parentNode).textContent, b));
  const prompt = $("#copy-prompt");
  if (prompt) prompt.addEventListener("click", () => copy(prompt.dataset.text, $("span", prompt)));

  // Search: every word must occur; titles count more than text.
  const dialog = $("dialog.search");
  const input = $("input", dialog);
  const list = $("ol", dialog);
  let on = 0;
  const mark = (i) => {
    const links = $$("a", list);
    if (!links.length) return;
    on = (i + links.length) % links.length;
    links.forEach((a, k) => a.classList.toggle("on", k === on));
    links[on].scrollIntoView({ block: "nearest" });
  };
  function find() {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    list.textContent = "";
    if (!words.length || !window.SEARCH) return;
    const hits = [];
    for (const [href, title, page, text] of window.SEARCH) {
      const [t, p, x] = [title, page, text].map((s) => s.toLowerCase());
      let score = 0;
      for (const w of words) {
        const s = (t === w ? 12 : t.startsWith(w) ? 8 : t.includes(w) ? 5 : 0) + (p.includes(w) ? 2 : 0) + (x.includes(w) ? 1 : 0);
        if (!s) {
          score = 0;
          break;
        }
        score += s;
      }
      if (score) hits.push({ href, title, page, text, score });
    }
    hits.sort((a, b) => b.score - a.score);
    for (const h of hits.slice(0, 20)) {
      const a = Object.assign(document.createElement("a"), { href: root + h.href });
      const b = document.createElement("b");
      b.textContent = h.title;
      a.append(b, h.title === h.page ? h.text.slice(0, 110) : `${h.page}: ${h.text.slice(0, 90)}`);
      a.addEventListener("click", () => dialog.close());
      const li = document.createElement("li");
      li.append(a);
      list.append(li);
    }
    if (!hits.length) {
      const li = document.createElement("li");
      const p = document.createElement("p");
      p.textContent = "No page has all of these words. Try one word.";
      li.append(p);
      list.append(li);
    }
    mark(0);
  }
  function open() {
    if (dialog.open) return;
    dialog.showModal();
    input.select();
    if (window.SEARCH) return;
    const s = Object.assign(document.createElement("script"), { src: `${root}search.js` });
    s.addEventListener("load", find);
    document.head.append(s);
  }
  $("[data-search-open]").addEventListener("click", open);
  addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if ((e.key === "/" && !typing) || (e.key === "k" && (e.metaKey || e.ctrlKey))) {
      e.preventDefault();
      open();
    }
  });
  input.addEventListener("input", find);
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      mark(on + (e.key === "ArrowDown" ? 1 : -1));
    }
    if (e.key === "Enter" && e.target === input) {
      const a = $("a.on", list);
      if (a) a.click();
    }
  });
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });

  // A role of the live cast in the page's theme, for an avatar and look if given.
  function role(avatar, look) {
    const roles = Object.keys(window.Avatars.data.cast);
    const fit = roles.filter((r) => (!avatar || r.split("/")[1] === avatar) && (!look || r.split("/")[2] === look));
    return fit.find((r) => r.startsWith(dark ? "midnight/" : "daylight/")) || fit[0] || roles[0];
  }
  window.startHero = () => {
    const stage = new window.AvatarStage($("[data-hero]"));
    stage.show(role("sindy", "hoodie"));
    stage.follow();
    stage.gesture("wave");
  };
  // One frame per pose: { avatar, look, mood, viseme, gesture },
  // of Sindy unless it names an avatar.
  window.drawPoses = () => {
    for (const el of $$("[data-pose]")) {
      const d = JSON.parse(el.dataset.pose);
      const tracks = { seed: 3, expressions: [{ t: 0, name: d.mood }] };
      if (d.viseme) tracks.speech = { offset: 0, visemes: [[0, 1, d.viseme]] };
      if (d.gesture) tracks.gestures = [{ t: 0, name: d.gesture, dur: 1, aim: d.gesture === "point" ? [-500, -200] : undefined }];
      const p = window.Avatars.createPresenter(role(d.avatar || "sindy", d.look), el, tracks);
      p.render(0.5);
      // The mouth, the figure of a look or with its arms, or the head and its symbols.
      p.svg.setAttribute("viewBox", d.viseme ? "190 300 220 220" : d.look ? "0 30 600 600" : d.gesture ? "-130 -80 880 880" : "20 10 560 560");
    }
  };
})();
