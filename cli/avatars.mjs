#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The avatars command line: one entry point for a project's episodes, from a
// template to the published video (DESIGN.md, "CLI"). The commands are thin;
// their work lives in cli/lib/.
//
// Exit codes: 0 success, 1 a failure (printed as "avatars: <message>"),
// 2 a usage error.
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { bundleFiles, writeVendor } from "./lib/bundle.mjs";
import { capture } from "./lib/capture.mjs";
import { checkEpisode } from "./lib/check.mjs";
import { ciEpisode } from "./lib/ci.mjs";
import { writeFixtureVoice } from "./lib/fixture-voice.mjs";
import { DEMO, buildGallery, themeNames } from "./lib/gallery.mjs";
import { renderHash } from "./lib/hash.mjs";
import { prepareMusic } from "./lib/music.mjs";
import { episodeIds, findProjectRoot, isFile, loadProject, readJson, resolveEpisode } from "./lib/project.mjs";
import { requirePictures } from "./lib/pictures.mjs";
import { publishEpisode } from "./lib/publish.mjs";
import { hyperframes, python, run } from "./lib/run.mjs";
import { SHEET_MODES, renderSheet } from "./lib/sheet.mjs";
import { UNSAFE_CHARS, isSafeText, newEpisode, newProject } from "./lib/templates.mjs";
import { packageManifests, projectManifests, uniqueItems, validateData, validateItems, validateNames } from "./lib/validate.mjs";
import { refreshVendor } from "./lib/vendor.mjs";
import { castVoiceFiles, narrationProblem, phonemes, voiceEpisode, voiceSetup } from "./lib/voice.mjs";

const RECORDER = fileURLToPath(new URL("./lib/record.py", import.meta.url));
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();

const USAGE = `usage: avatars <command> [options] [--project DIR]

  new project DIR [--title T]          a project from the template
  new episode ID [--title T]           an episode from the template
  vendor ID...                         write episodes/<id>/vendor/
  voice ID... [--force]                narration through the voice tool
  voice-setup                          download and prepare the voice model
  phonemes ID... [--flagged]           how the narration will be pronounced
  fixture-voice ID...                  synthetic narration without TTS
  record ID [NAME...]                  run recordings/<name>.json for real, keep <name>.cast
  capture ID [NAME...]                 drive a browser through captures/<name>.json, keep stills
  music ID...                          the music bed, assets/music/bed.wav
  lint ID...                           HyperFrames lint
  check ID... [--quick]                timeline, warnings, narration, grounding,
                                       project checks, lint, contact sheets
  render ID... [--draft]               renders/<id>.mp4 with burned-in captions
  publish ID... [--static DIR] [--data DIR]
                                       web video (AV1, Opus), poster, WebVTT, manifest
  hash ID...                           the render hash, as <id>-<hash>
  ci ID... --store DIR [--used FILE]   render on a cache miss, then publish
  validate                             every manifest: its schema, and that the
                                       names in it exist
  gallery --out DIR [--theme T] [--videos [--video-themes T,T] [--store DIR]]
                                       avatar sheets, demo contact sheets and videos
  sheet AVATAR [--look L] [--mode expr|visemes|gaze|gestures|big] [--theme T] -o PNG
                                       one avatar sheet

--all instead of ids selects every episode. The project is --project DIR, else
the nearest directory with avatars.json at or above the working directory.`;

class UsageError extends Error {}

function parse(argv) {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        project: { type: "string" },
        all: { type: "boolean" },
        quick: { type: "boolean" },
        draft: { type: "boolean" },
        force: { type: "boolean" },
        videos: { type: "boolean" },
        "video-themes": { type: "string" },
        flagged: { type: "boolean" },
        static: { type: "string" },
        data: { type: "string" },
        store: { type: "string" },
        used: { type: "string" },
        out: { type: "string" },
        output: { type: "string", short: "o" },
        look: { type: "string" },
        mode: { type: "string" },
        theme: { type: "string" },
        title: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (e) {
    throw new UsageError(e.message);
  }
}

// The project of --project, else the nearest one; null where it is optional.
function projectOf(opt, required = true) {
  if (opt.project || required) return loadProject(opt.project);
  return findProjectRoot(process.cwd()) ? loadProject() : null;
}

// Episode ids from the arguments or --all; each must have the file the
// command needs (narration can be voiced before the composition exists).
function idsOf(project, opt, targets, needs) {
  if (opt.all && targets.length) throw new UsageError("pass episode ids or --all, not both");
  const has = (id) => isFile(path.join(project.episodesDir, id, needs));
  if (opt.all) {
    const ids = episodeIds(project).filter(has);
    if (!ids.length) throw new Error(`no episodes with ${needs} in ${project.episodesDir}`);
    return ids;
  }
  if (!targets.length) throw new UsageError("name one or more episodes, or pass --all");
  for (const id of targets) {
    if (!has(id)) throw new Error(`no episode ${id} (expected ${path.join(project.episodesDir, id, needs)})`);
  }
  return targets;
}

function requireVoiced(dir, id) {
  const problem = narrationProblem(dir, id);
  if (problem) throw new Error(problem);
}

const relTo = (project, p) => path.relative(project.root, p) || ".";
// Relative to the working directory unless that climbs out of it.
const shownPath = (p) => {
  const rel = path.relative(process.cwd(), p);
  return !rel || rel.startsWith("..") || path.isAbsolute(rel) ? p : rel;
};
const outDirs = (project, opt) => {
  const pub = project.config.publish || {};
  const dir = (flag, key) => (flag ? path.resolve(flag) : path.resolve(project.root, pub[key] || "publish"));
  return { static: dir(opt.static, "static"), data: dir(opt.data, "data") };
};

const SOURCES = { record: ["recordings", "recording"], capture: ["captures", "capture"] };

// Run the specs of an episode's recordings or captures. They act on the world
// (commands run, pages open), so only these commands run them.
async function takeSources(project, cmd, id, names) {
  const [dirName, kind] = SOURCES[cmd];
  const dir = path.join(project.episodesDir, id);
  const specs = path.join(dir, dirName);
  const found = isDir(specs) ? readdirSync(specs).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort() : [];
  if (!found.length) throw new Error(`no specs: ${path.join(specs, "<name>.json")}`);
  for (const name of names.length ? names : found) {
    if (!found.includes(name)) throw new Error(`no ${kind} "${name}" in ${specs} (there is ${found.join(", ")})`);
    const file = path.join(specs, `${name}.json`);
    const spec = readJson(file);
    const problems = validateData(kind, spec);
    if (problems.length) throw new Error(`${file}: ${problems.join("; ")}`);
    console.log(`${cmd}: ${relTo(project, file)}`);
    if (cmd === "capture") await capture(project, dir, name, spec);
    else {
      const out = path.join(specs, `${name}.cast`);
      const args = [RECORDER, file, out];
      if (spec.cwd) args.push("--cwd", path.resolve(project.root, spec.cwd));
      run(python(), args, { what: "the recorder", hint: "set AVATARS_PYTHON to a Python 3.10 or newer (Linux, macOS or WSL)" });
      console.log(`record: ${relTo(project, out)}`);
    }
  }
}

async function main(argv) {
  const { values: opt, positionals } = parse(argv);
  const [cmd, ...targets] = positionals;
  if (opt.help || cmd === "help") {
    console.log(USAGE);
    return 0;
  }
  if (!cmd) throw new UsageError("");

  switch (cmd) {
    case "new": {
      const [kind, arg, ...rest] = targets;
      if (!arg || rest.length || !["project", "episode"].includes(kind)) throw new UsageError("new project DIR, or new episode ID");
      if (opt.title != null && !isSafeText(opt.title)) throw new UsageError(`--title must not contain ${UNSAFE_CHARS}`);
      if (kind === "project") {
        const root = newProject(arg, { title: opt.title });
        console.log(`created ${path.relative(process.cwd(), root) || "."}`);
      } else {
        const project = projectOf(opt);
        const dir = newEpisode(project, arg, { title: opt.title });
        console.log(`created ${relTo(project, dir)}`);
      }
      return 0;
    }
    case "voice-setup": {
      if (targets.length) throw new UsageError("voice-setup takes no arguments");
      const project = projectOf(opt, false);
      voiceSetup(project ? castVoiceFiles(project) : []);
      return 0;
    }
    case "validate": {
      if (targets.length) throw new UsageError("validate takes no arguments");
      const project = projectOf(opt, false);
      const items = [...packageManifests()];
      // The demo project is part of the package.
      if (isFile(path.join(DEMO, "avatars.json"))) items.push(...projectManifests(loadProject(DEMO)));
      if (project) items.push(...projectManifests(project));
      const list = uniqueItems(items);
      const problems = validateItems(list);
      const bad = new Set(problems.map((p) => p.file));
      const warnings = [];
      for (const p of [null, ...(isFile(path.join(DEMO, "avatars.json")) ? [loadProject(DEMO)] : []), ...(project && project.root !== DEMO ? [project] : [])]) {
        const names = validateNames(p, bad);
        problems.push(...names.problems);
        warnings.push(...names.warnings);
      }
      for (const p of problems) console.error(`${shownPath(p.file)}: ${p.message}`);
      for (const w of warnings) console.error(`${shownPath(w.file)}: warning: ${w.message}`);
      const n = (k, word) => `${k} ${word}${k === 1 ? "" : "s"}`;
      console.log(`validate: ${n(list.length, "file")}, ${n(problems.length, "problem")}${warnings.length ? `, ${n(warnings.length, "warning")}` : ""}`);
      return problems.length ? 1 : 0;
    }
    case "sheet": {
      const out = opt.output || opt.out;
      if (targets.length !== 1 || !out) throw new UsageError("sheet AVATAR [--look L] [--mode M] [--theme T] -o PNG");
      const mode = opt.mode || "expr";
      if (!SHEET_MODES.includes(mode)) throw new UsageError(`--mode is one of ${SHEET_MODES.join(", ")}`);
      await renderSheet(projectOf(opt, false), { avatar: targets[0], look: opt.look, theme: opt.theme, mode, out: path.resolve(out) });
      return 0;
    }
    case "gallery": {
      const out = opt.out || opt.output;
      if (targets.length || !out) throw new UsageError("gallery --out DIR");
      if (opt.store && !opt.videos) throw new UsageError("gallery --store needs --videos");
      if (opt["video-themes"] && !opt.videos) throw new UsageError("gallery --video-themes needs --videos");
      const { failures } = await buildGallery(projectOf(opt, false), out, { theme: opt.theme, videos: opt.videos, videoThemes: themeNames(opt["video-themes"]), store: opt.store });
      return failures.length ? 1 : 0;
    }
  }

  if (cmd === "record" || cmd === "capture") {
    const [id, ...names] = targets;
    if (!id) throw new UsageError(`${cmd} ID [NAME...]`);
    await takeSources(projectOf(opt), cmd, id, names);
    return 0;
  }

  const NEEDS = { voice: "script.json", phonemes: "script.json", "fixture-voice": "script.json" };
  const KNOWN = ["vendor", "voice", "phonemes", "fixture-voice", "lint", "check", "render", "publish", "hash", "ci", "music"];
  if (!KNOWN.includes(cmd)) throw new UsageError(`unknown command "${cmd}"`);
  if (cmd === "ci" && !opt.store) throw new UsageError("ci needs --store DIR");
  const project = projectOf(opt);
  const ids = idsOf(project, opt, targets, NEEDS[cmd] || "index.html");
  let failed = 0;
  for (const id of ids) {
    const dir = path.join(project.episodesDir, id);
    switch (cmd) {
      case "vendor":
        writeVendor(dir, bundleFiles(resolveEpisode(project, id)));
        console.log(`vendor: ${relTo(project, dir)}`);
        break;
      case "voice":
        voiceEpisode(resolveEpisode(project, id), { force: opt.force });
        break;
      case "phonemes":
        phonemes(resolveEpisode(project, id), { flagged: opt.flagged });
        break;
      case "fixture-voice":
        writeFixtureVoice(path.join(dir, "script.json"), path.join(dir, "assets/voice"));
        console.log(`fixture voice: ${relTo(project, dir)}`);
        break;
      case "lint":
        refreshVendor(resolveEpisode(project, id));
        hyperframes(["lint"], dir);
        break;
      case "check":
        if (!(await checkEpisode(project, id, { quick: opt.quick }))) failed++;
        break;
      case "render": {
        const r = resolveEpisode(project, id);
        refreshVendor(r);
        requireVoiced(dir, id);
        await requirePictures(dir);
        await prepareMusic(r);
        const out = path.join(project.rendersDir, `${id}.mp4`);
        hyperframes(["render", "-q", opt.draft ? "draft" : "standard", "-o", out], dir);
        break;
      }
      case "publish": {
        const r = resolveEpisode(project, id);
        refreshVendor(r);
        requireVoiced(dir, id);
        await requirePictures(dir);
        await prepareMusic(r);
        await publishEpisode(dir, id, outDirs(project, opt));
        break;
      }
      case "music": {
        const r = resolveEpisode(project, id);
        if (!r.music) throw new Error(`${id}: no music; set "music" in avatars.json or episode.json`);
        refreshVendor(r);
        requireVoiced(dir, id);
        const made = await prepareMusic(r);
        console.log(`music: ${relTo(project, path.join(dir, "assets/music/bed.wav"))}${made ? "" : " (unchanged)"}`);
        break;
      }
      case "hash":
        console.log(`${id}-${renderHash(resolveEpisode(project, id))}`);
        break;
      case "ci":
        await ciEpisode(project, id, { store: path.resolve(opt.store), used: opt.used && path.resolve(opt.used), out: outDirs(project, opt) });
        break;
    }
  }
  if (failed) throw new Error(`${failed} of ${ids.length} ${ids.length === 1 ? "episode" : "episodes"} failed the check`);
  return 0;
}

// The reader of a pipe has seen enough, as in "avatars check … | head".
process.stdout.on("error", (e) => {
  // The work goes on, so that the exit code is right.
  if (e.code !== "EPIPE") throw e;
});

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e) => {
    if (e instanceof UsageError) {
      if (e.message) console.error(`avatars: ${e.message}`);
      console.error(USAGE);
      process.exit(2);
    }
    console.error(`avatars: ${e.message}`);
    process.exit(1);
  }
);
