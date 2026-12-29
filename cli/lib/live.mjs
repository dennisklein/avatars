// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The live presenter of the gallery: the runtime that episodes draw their
// presenter with (performer, rig, bases, parts, createPresenter), without
// scenes and GSAP, over a cast with one role per theme and look, so a page
// can switch between all of them.
//
//   Avatars.data.cast["midnight/sindy/hoodie"]
//   Avatars.createPresenter("midnight/sindy/hoodie", el, tracks).render(t)
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { bundleJs } from "./bundle.mjs";
import { resolveCast, resolveEpisode } from "./project.mjs";
import { standInProject } from "./sheet.mjs";

export const liveRole = (theme, avatar, look) => `${theme}/${avatar}/${look}`;

// What presenters need of the core; the rest lays out episodes.
const CORE = /^core\/(determinism|tokens|performer|presenter)\.js$/;

// The script for the looks ([{ avatar, look }]) in the themes; its tokens are
// those of the first theme.
export function liveBundle(project, looks, themes) {
  const tmp = mkdtempSync(path.join(tmpdir(), "avatars-live-"));
  try {
    const cast = {};
    const bases = {};
    const parts = {};
    const files = new Map();
    let first = null;
    for (const theme of themes) {
      const p = standInProject(project, tmp, { avatar: looks[0].avatar, look: looks[0].look, theme });
      const r = resolveEpisode(p, ".");
      first = first || r;
      for (const { avatar, look } of looks) {
        const role = liveRole(theme, avatar, look);
        const got = resolveCast(p, { [role]: { avatar, look } }, r.tokens, r.brand.marks);
        Object.assign(cast, got.cast);
        Object.assign(bases, got.acc.bases);
        Object.assign(parts, got.acc.parts);
        for (const f of got.files) files.set(f.label, f);
      }
    }
    const core = first.js.filter((f) => CORE.test(f.label));
    const presenter = core.pop();
    return bundleJs(Object.assign({}, first, { cast, bases, parts, icons: {}, js: [...core, ...files.values(), presenter] }));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// The performer's vocabulary, read by running the core scripts: { moods,
// visemes, exprKeys, temperament }.
export function vocabulary(pkg) {
  const g = {};
  for (const f of ["determinism", "performer"]) new Function("window", readFileSync(path.join(pkg, "core", `${f}.js`), "utf8"))(g);
  const p = g.Avatars.performer;
  return { moods: p.MOODS, visemes: p.VISEMES, exprKeys: p.EXPR_KEYS, temperament: p.TEMPERAMENT };
}
