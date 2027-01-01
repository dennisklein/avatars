// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Captions: spoken lines split into phrases, with the spoken words lit.
(function (global) {
  "use strict";
  const S = (global.Scenes = global.Scenes || {});

  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  // Whether a word ends a sentence or a part of it. The full stop of an
  // abbreviation does not, unless a new sentence follows.
  const BEFORE = /^\W*(e\.g|i\.e|cf|vs|approx|no|mr|mrs|ms|dr|prof|st)\.$/i;
  const LETTERS = /^\W*(\p{L}\.){2,}$|^\W*(etc|inc|ltd|al)\.$/iu;
  const ends = (word, next) => /[.!?;:]["')\]”’]*$/.test(word) && !(next && (BEFORE.test(word) ? !/^no\./i.test(word) || /^\d/.test(next) : LETTERS.test(word) && !/^\W*\p{Lu}/u.test(next)));

  // Cut a phrase into parts of about equal length, each with at most max words.
  // A cut moves by a word or two where it would part an article or "that" from
  // what follows; where no such cut leaves parts that fit, one more part does.
  const LEADS = /^["'(\[“‘]*(a|an|the|that)$/i;
  function partsOf(words, max) {
    const least = Math.ceil(words.length / max);
    const cut = (n, strict) => {
      const cuts = [0];
      for (let i = 1; i < n; i++) {
        const even = Math.round((i * words.length) / n);
        const at = (strict ? [0, -1, 1, -2, 2] : [0]).map((d) => even + d).find((k) => {
          const size = k - cuts[i - 1];
          const rest = words.length - k;
          return !strict || (!LEADS.test(words[k - 1].text) && size >= 2 && size <= max && rest >= 2 * (n - i) && rest <= max * (n - i));
        });
        if (at == null) return null;
        cuts.push(at);
      }
      return cuts.map((k, i) => words.slice(k, cuts[i + 1]));
    };
    return least < 2 ? [words] : cut(least, true) || cut(least + 1, true) || cut(least, false);
  }

  // Split spoken lines into caption phrases (shared by on-screen captions and
  // the WebVTT export, so both show the same cues). A phrase ends with a
  // sentence or at a comma; one longer than opts.maxWords is split into parts of
  // about equal length (partsOf). A comma ends a phrase only after opts.commaMin
  // words, and a single word after a comma stays with what is before it, if
  // there is room.
  function phrasesOf(said, opts) {
    opts = opts || {};
    const maxWords = opts.maxWords || 7;
    const commaMin = opts.commaMin || 2;
    const phrases = [];
    for (const s of said) {
      const parts = [[]];
      s.line.words.forEach((w, i, all) => {
        const cur = parts[parts.length - 1];
        cur.push({ text: w.text, t0: s.start + w.start, t1: s.start + w.end });
        if (ends(w.text, (all[i + 1] || {}).text) || (/,$/.test(w.text) && cur.length >= commaMin)) parts.push([]);
      });
      for (let i = parts.length - 1; i > 0; i--) {
        const before = parts[i - 1];
        if (parts[i].length === 1 && /,$/.test(before[before.length - 1].text) && before.length < maxWords) before.push(...parts.splice(i, 1)[0]);
      }
      for (const words of parts) {
        if (!words.length) continue;
        for (const cut of partsOf(words, maxWords)) {
          phrases.push({ words: cut, start: cut[0].t0 - 0.08, end: cut[cut.length - 1].t1 + 0.35 });
        }
      }
    }
    // A phrase never overlaps the next one.
    for (let i = 0; i + 1 < phrases.length; i++) phrases[i].end = Math.min(phrases[i].end, phrases[i + 1].start);
    return phrases;
  }

  // A renderer for the clock: shows the phrase at t in el and lights the
  // words already spoken. It touches the DOM only when the phrase or the
  // number of lit words changes.
  function captions(el, said, opts) {
    opts = opts || {};
    const phrases = phrasesOf(said, opts);
    let shown = -2;
    let lit = -1;
    const box = document.createElement("div");
    box.className = "cap-box";
    el.appendChild(box);
    return function render(t) {
      let idx = -1;
      for (let i = 0; i < phrases.length; i++) {
        if (t >= phrases[i].start && t < phrases[i].end) {
          idx = i;
          break;
        }
      }
      if (idx !== shown) {
        shown = idx;
        lit = -1;
        if (idx < 0) {
          box.style.opacity = "0";
          box.innerHTML = "";
        } else {
          box.style.opacity = "1";
          box.innerHTML = phrases[idx].words.map((w) => `<span class="cap-w">${esc(w.text)}</span>`).join(" ");
        }
      }
      if (idx >= 0) {
        const ws = phrases[idx].words;
        let n = 0;
        while (n < ws.length && ws[n].t0 <= t) n++;
        if (n !== lit) {
          lit = n;
          const spans = box.children;
          for (let i = 0; i < spans.length; i++) spans[i].classList.toggle("on", i < n);
        }
      }
    };
  }

  S.phrasesOf = phrasesOf;
  S.captions = captions;
})(typeof window !== "undefined" ? window : globalThis);
