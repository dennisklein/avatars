// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// A small terminal emulator for recorded sessions: enough of xterm for a
// shell and the programs run in it (SGR colours, cursor moves, erase, wrap,
// tabs). Escape sequences it does not know are dropped; every character is
// one cell wide. The screen is a function of what was written to it, so a
// renderer replays the chunks up to time t.
//
//   const screen = new Avatars.vt.Screen(100, 26);
//   screen.write("\x1b[32mok\x1b[0m\r\n");
//   body.innerHTML = screen.html(true, ["ok"]);
//
// The 16 base colours are the terminal.ansi-* tokens. The other colours of
// the 256-colour cube and of 24-bit sequences are the recorded program's own.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  const NAMES = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"];
  const ansi = (n) => `var(--av-terminal-ansi-${n < 8 ? NAMES[n] : `bright-${NAMES[n - 8]}`})`;
  const rgb = (r, g, b) => `rgb(${r},${g},${b})`;
  function xterm256(n) {
    if (n < 16) return ansi(n);
    if (n >= 232) {
      const v = 8 + (n - 232) * 10;
      return rgb(v, v, v);
    }
    const s = [0, 95, 135, 175, 215, 255];
    n -= 16;
    return rgb(s[Math.floor(n / 36)], s[Math.floor(n / 6) % 6], s[n % 6]);
  }

  const PLAIN = { fg: null, bg: null, b: false, d: false, i: false, u: false, inv: false };
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const SEQUENCE = /^\x1b(?:\[([?>=]?)([0-9;:]*)[ -/]*([@-~])|\][^\x07\x1b]*(?:\x07|\x1b\\)|[()][0-9A-Za-z]|[78=>cDEM])/;

  class Screen {
    constructor(cols, rows) {
      this.cols = cols;
      this.rows = rows;
      this.lines = [[]];
      this.homed = false; // the cursor was sent to the top left
      this.first = 0; // the first line after the latest clear
      this.r = 0;
      this.c = 0;
      this.wrap = false;
      this.st = PLAIN;
      this.show = true;
      this.saved = [0, 0];
      this.rest = ""; // an escape sequence split across chunks
    }

    line(r) {
      while (this.lines.length <= r) this.lines.push([]);
      return this.lines[r];
    }

    // The first line on screen: the cursor's row always is, and what a clear
    // took away never is.
    top() {
      return Math.max(this.first, Math.max(this.lines.length, this.r + 1) - this.rows);
    }

    put(ch) {
      if (this.wrap) {
        this.r++;
        this.c = 0;
        this.wrap = false;
        this.line(this.r).goesOn = true; // part of the line above
      }
      this.homed = false;
      const l = this.line(this.r);
      while (l.length < this.c) l.push([" ", PLAIN]);
      l[this.c] = [ch, this.st];
      if (this.c === this.cols - 1) this.wrap = true;
      else this.c++;
    }

    erase(r, from, to) {
      const l = this.line(r);
      for (let j = from; j < Math.min(to, l.length); j++) l[j] = [" ", PLAIN];
      if (to >= l.length) l.length = Math.min(l.length, from);
    }

    sgr(ps) {
      let s = Object.assign({}, this.st);
      if (!ps.length) ps = [0];
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (p === 0 || Number.isNaN(p)) s = Object.assign({}, PLAIN);
        else if (p === 1) s.b = true;
        else if (p === 2) s.d = true;
        else if (p === 3) s.i = true;
        else if (p === 4) s.u = true;
        else if (p === 7) s.inv = true;
        else if (p === 22) s.b = s.d = false;
        else if (p === 23) s.i = false;
        else if (p === 24) s.u = false;
        else if (p === 27) s.inv = false;
        else if (p >= 30 && p <= 37) s.fg = ansi(p - 30);
        else if (p >= 90 && p <= 97) s.fg = ansi(p - 82);
        else if (p === 39) s.fg = null;
        else if (p >= 40 && p <= 47) s.bg = ansi(p - 40);
        else if (p >= 100 && p <= 107) s.bg = ansi(p - 92);
        else if (p === 49) s.bg = null;
        else if ((p === 38 || p === 48) && ps[i + 1] === 5) {
          s[p === 38 ? "fg" : "bg"] = xterm256(ps[i + 2]);
          i += 2;
        } else if ((p === 38 || p === 48) && ps[i + 1] === 2) {
          s[p === 38 ? "fg" : "bg"] = rgb(ps[i + 2], ps[i + 3], ps[i + 4]);
          i += 4;
        }
      }
      this.st = s;
    }

    csi(priv, ps, f) {
      const n = ps[0] || 1;
      const col = (c) => Math.max(0, Math.min(this.cols - 1, c));
      const move = (r, c) => {
        this.r = Math.max(this.top(), r);
        this.c = col(c);
        this.line(this.r);
        this.wrap = false;
      };
      if (f === "m") {
        if (!priv) this.sgr(ps);
      } else if (f === "A") move(this.r - n, this.c);
      else if (f === "B") move(this.r + n, this.c);
      else if (f === "C") move(this.r, this.c + n);
      else if (f === "D") move(this.r, this.c - n);
      else if (f === "E") move(this.r + n, 0);
      else if (f === "F") move(this.r - n, 0);
      else if (f === "G") move(this.r, n - 1);
      else if (f === "H" || f === "f") {
        move(this.top() + (ps[0] || 1) - 1, (ps[1] || 1) - 1);
        this.homed = this.r === this.top() && this.c === 0;
      }
      else if (f === "K") {
        const m = ps[0] || 0;
        if (m === 0) this.erase(this.r, this.c, Infinity);
        else if (m === 1) this.erase(this.r, 0, this.c + 1);
        else this.erase(this.r, 0, Infinity);
      } else if (f === "J") {
        const m = ps[0] || 0;
        if (m === 0) {
          // From the top left it is a clear, so the lines above stay away.
          if (this.homed && this.r === this.top()) this.first = this.r;
          this.erase(this.r, this.c, Infinity);
          this.lines.length = this.r + 1;
        } else if (m >= 2) {
          // A clear screen scrolls the old screen away; the cursor keeps its place.
          const row = this.r - this.top();
          const start = this.lines.length;
          for (let i = 0; i < this.rows; i++) this.lines.push([]);
          this.first = start;
          this.r = start + row;
          this.wrap = false;
        }
      } else if ((f === "h" || f === "l") && priv && ps[0] === 25) this.show = f === "h";
      else if (f === "s") this.saved = [this.r, this.c];
      else if (f === "u") [this.r, this.c] = this.saved;
    }

    write(s) {
      s = this.rest + s;
      this.rest = "";
      let i = 0;
      while (i < s.length) {
        const ch = s[i];
        if (ch === "\x1b") {
          const m = SEQUENCE.exec(s.slice(i, i + 256));
          if (!m) {
            if (s.length - i < 64) {
              this.rest = s.slice(i); // wait for the rest
              return;
            }
            i++;
            continue;
          }
          const seq = m[0];
          if (m[3]) this.csi(m[1], m[2] ? m[2].split(/[;:]/).map((x) => (x === "" ? NaN : Number(x))) : [], m[3]);
          else if (seq === "\x1b7") this.saved = [this.r, this.c];
          else if (seq === "\x1b8") [this.r, this.c] = this.saved;
          else if (seq === "\x1bM") this.r = Math.max(this.top(), this.r - 1);
          i += seq.length;
          continue;
        }
        if (ch === "\r") {
          this.c = 0;
          this.wrap = false;
        } else if (ch === "\n") {
          this.r++;
          this.c = 0;
          this.line(this.r);
          this.wrap = false; // as with onlcr
        } else if (ch === "\b") {
          this.c = Math.max(0, this.c - 1);
          this.wrap = false;
        } else if (ch === "\t") this.c = Math.min(this.cols - 1, (Math.floor(this.c / 8) + 1) * 8);
        else if (ch >= " " && ch !== "\x7f") {
          const g = String.fromCodePoint(s.codePointAt(i));
          this.put(g);
          i += g.length;
          continue;
        }
        i++;
      }
    }

    // Take one entry of a schedule's feed: [t, text, { cols?, last?, clear? }]. `cols`
    // is the width that what follows was recorded at. `last` is the output of a
    // whole command at once: the empty lines that it leaves below the cursor,
    // where it had drawn before, go too, so they do not push its result away.
    // `clear` empties the screen and keeps the prompt that the cursor stands in,
    // of so many lines; `prompt` is its text.
    feed([, text, o]) {
      if (o && o.cols) this.cols = o.cols;
      if (o && o.clear) {
        const { c, wrap } = this;
        let from = this.r + 1;
        for (let i = 0; i < Math.max(1, Number(o.clear)) && from > this.top(); i++) {
          from--;
          while (from > this.top() && this.line(from).goesOn) from--;
        }
        const prompt = this.lines.slice(from, this.r + 1);
        // Output without a final newline stands before the prompt, and goes.
        const text = prompt[0].map((x) => x[0]).join("");
        const at = o.prompt && text.length === prompt[0].length ? text.indexOf(o.prompt.split("\n")[0].trimEnd()) : 0;
        if (o.prompt && o.prompt[0] === "\n" && text.trim()) prompt[0] = [];
        if (at > 0) prompt[0] = Object.assign(prompt[0].slice(at), { goesOn: prompt[0].goesOn });
        this.write("\x1b[H\x1b[2J");
        // Copies: the lines above stay as they were.
        prompt.forEach((l, i) => (this.lines[this.r + i] = Object.assign(l.slice(), { goesOn: l.goesOn })));
        this.r += prompt.length - 1;
        this.c = prompt.length === 1 && at > 0 ? c - at : c;
        this.wrap = wrap;
      }
      this.write(text);
      if (!o || !o.last) return;
      while (this.lines.length > this.r + 1 && this.lines[this.lines.length - 1].every((c) => c[0] === " " && !c[1].bg && !c[1].inv)) this.lines.pop();
    }

    // The text of each line on screen.
    text() {
      const top = this.top();
      return Array.from({ length: this.rows }, (_, k) => (this.lines[top + k] || []).map((c) => c[0]).join(""));
    }

    // The screen as HTML, one line per row. `cursor` draws the cursor; every
    // occurrence of a mark is highlighted (.term-hl).
    html(cursor, marks) {
      const top = this.top();
      const list = [...new Set((marks || []).filter(Boolean))].sort((a, b) => b.length - a.length);
      const re = list.length ? new RegExp(list.map(reEsc).join("|"), "g") : null;
      const out = [];
      for (let i = top; i < top + this.rows; i++) {
        const l = this.lines[i] || [];
        const n = Math.max(l.length, cursor && i === this.r ? this.c + 1 : 0);
        const hl = new Array(n).fill(false);
        if (re) {
          // Cells hold whole code points, so positions in the text are cells
          // only while no cell holds a surrogate pair.
          const cells = l.map((c) => c[0]);
          const text = cells.join("");
          const cellAt = [];
          cells.forEach((g, k) => {
            for (let u = 0; u < g.length; u++) cellAt.push(k);
          });
          for (const m of text.matchAll(re)) for (let u = m.index; u < m.index + m[0].length; u++) hl[cellAt[u]] = true;
        }
        let row = "";
        let key = null;
        let marked = false;
        const close = () => {
          if (key !== null) row += "</span>";
          key = null;
        };
        for (let j = 0; j < n; j++) {
          const [ch, st] = l[j] || [" ", PLAIN];
          if (hl[j] !== marked) {
            close();
            row += hl[j] ? '<span class="term-hl">' : "</span>";
            marked = hl[j];
          }
          const cur = cursor && i === this.r && j === this.c;
          let fg = marked ? null : st.fg;
          let bg = marked ? null : st.bg;
          if (st.inv && !marked) [fg, bg] = [bg || "var(--av-window-bg)", fg || "var(--av-terminal-text)"];
          if (cur) [fg, bg] = ["var(--av-window-bg)", "var(--av-terminal-cursor)"];
          const style = [fg && `color:${fg}`, bg && `background:${bg}`, st.b && "font-weight:700", st.d && "opacity:.6", st.i && "font-style:italic", st.u && "text-decoration:underline"].filter(Boolean).join(";");
          if (style !== key) {
            close();
            if (style) {
              row += `<span style="${style}">`;
              key = style;
            }
          }
          row += esc(ch);
        }
        close();
        if (marked) row += "</span>";
        out.push(`<div class="term-row">${row || "&nbsp;"}</div>`);
      }
      return out.join("");
    }
  }

  // ------------------------------------------------------- playback --
  // When the last output of a command is there. The prompt after it does not
  // count, and nothing after the key that stopped it: a scene may leave a server
  // running.
  function lastOutput(events, prompt) {
    const stop = events.findIndex((e) => e[1] === "^C");
    const own = stop < 0 ? events.slice() : events.slice(0, stop);
    const plain = (s) => s.replace(/\x1b\[[0-9;?]*[@-~]|\r/g, "").trim();
    const empty = () => own.length && !plain(own[own.length - 1][1]);
    while (empty()) own.pop();
    if (stop < 0 && own.length && plain(own[own.length - 1][1]) === plain(prompt || "$")) own.pop();
    while (empty()) own.pop();
    return own.length ? own[own.length - 1][0] : 0;
  }

  // Lay the runs of a recording on the scene's timeline. runs: [{ command,
  // at, speed?, maxReal?, end?, clear?, prompt?, promptLines?, cols? }] in playing order, commands as parsed
  // from a recording, whose width is `cols` if the runs come from several. Each
  // typed command is typed at `cps`, then its output follows with its recorded
  // timing. Output that takes longer than a run's `maxReal` seconds plays in that
  // time; longer than opts.maxReal, in that and 2.2 s more for each doubling. With
  // `end`, the command takes at most `maxReal` seconds, else opts.endWait, and
  // then its last screen appears at once. `clear` empties the screen as the
  // command starts. Returns { feed: [[t, text, how?]],
  // spans: [{ cmd, at, typed, end, speed }] }; Screen.feed takes the entries.
  function schedule(runs, opts) {
    const feed = [];
    const spans = [];
    const cps = opts.cps;
    let free = -Infinity;
    for (const r of runs) {
      const c = r.command;
      let t = Math.max(r.at, free);
      if (r.clear) feed.push([t, "", { clear: r.promptLines || 1, prompt: r.prompt }]);
      if (r.cols) feed.push([t, "", { cols: r.cols }]);
      const span = { cmd: c.cmd, at: t };
      if (c.cmd != null) {
        for (let j = 0; j < c.cmd.length; j++) feed.push([t + (j + 1) / cps, c.cmd[j]]);
        t += c.cmd.length / cps + 0.25;
        feed.push([t, "\r\n"]);
      }
      span.typed = t;
      const real = c.events.length ? c.events[c.events.length - 1][0] : 0;
      const room = r.maxReal != null ? r.maxReal : r.end ? opts.endWait : opts.maxReal;
      const most = r.end || r.maxReal != null ? Math.max(0.01, room) : room + 2.2 * Math.log2(real / room);
      const speed = r.speed || (real > room ? real / most : 1);
      if (r.end) feed.push([t + real / speed, c.events.map((e) => e[1]).join(""), { last: true }]);
      else for (const [dt, text] of c.events) feed.push([t + dt / speed, text]);
      span.speed = speed;
      span.end = t + real / speed;
      span.shown = r.end ? span.end : t + lastOutput(c.events, r.prompt) / speed;
      spans.push(span);
      free = span.end;
    }
    return { feed, spans };
  }

  // The part of the recorded screen that a schedule writes on, from the top
  // left: [columns, rows], the cursor included.
  function extent(recording, plan) {
    const screen = new Screen(recording.cols, recording.rows);
    let cols = 1;
    let rows = 1;
    const measure = (entry) => {
      screen.feed(entry);
      screen.text().forEach((l, i) => {
        const n = l.trimEnd().length;
        cols = Math.max(cols, n);
        if (n) rows = Math.max(rows, i + 1);
      });
      cols = Math.max(cols, Math.min(screen.cols, screen.c + 1));
      rows = Math.max(rows, screen.r - screen.top() + 1);
    };
    measure([0, recording.intro]);
    for (const entry of plan.feed) measure(entry);
    return [cols, rows];
  }

  // The renderer of a terminal window that plays a schedule: the screen after
  // every chunk up to time t, the cursor, marks ([{ at, text, until? }]) and
  // the fast-forward badge of compressed output.
  function player(el, recording, plan, opts) {
    const body = el.querySelector(".term-body");
    const badge = el.querySelector(".term-ff");
    let screen = null;
    let next = 0;
    let last = -Infinity;
    let shown = "";

    return function render(t) {
      if (!screen || t < last) {
        screen = new Screen(recording.cols, recording.rows);
        screen.write(recording.intro);
        next = 0;
      }
      last = t;
      while (next < plan.feed.length && plan.feed[next][0] <= t) screen.feed(plan.feed[next++]);
      const running = plan.spans.find((s) => t >= s.at && t < s.end);
      const cursor = screen.show && (!!running || Math.floor(t * opts.blink) % 2 === 0);
      const marks = opts.marks.filter((m) => t >= m.at && (m.until == null || t < m.until)).map((m) => m.text);
      const html = screen.html(cursor, marks);
      if (html !== shown) {
        body.innerHTML = html;
        shown = html;
      }
      if (badge) {
        const fast = plan.spans.find((s) => s.speed >= 1.5 && t >= s.typed && t < s.end);
        const ff = fast ? `▸▸ ${Math.round(fast.speed * 10) / 10}× faster` : null;
        const hold = opts.badges.find((b) => t >= b.at && t < b.at + b.hold);
        const label = hold ? hold.text : ff;
        badge.style.display = label ? "block" : "none";
        if (label) badge.textContent = label;
      }
    };
  }

  A.vt = { Screen, schedule, extent, player };
})(typeof window !== "undefined" ? window : globalThis);
