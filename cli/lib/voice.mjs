// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Narration through the voice tool (voice/avatar_voice.py, DESIGN.md "Voice").
// A resolved episode's voice settings (the host's voice.json, the cast
// entry's preset, the merged lexicon files) become the tool's --voices, -v
// and --lexicon flags; narration goes to episodes/<id>/assets/voice/.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { isFile, locate, readJson } from "./project.mjs";
import { voiceTool, voiceToolOutput } from "./run.mjs";

export function voiceFlags(voice) {
  const args = [];
  if (voice.voices) args.push("--voices", voice.voices);
  if (voice.preset) args.push("-v", voice.preset);
  for (const f of voice.lexicons || []) args.push("--lexicon", f);
  for (const [role, v] of Object.entries(voice.roles || {})) {
    if (v.voices) args.push("--role-voices", `${role}=${v.voices}`);
    if (v.preset) args.push("--role-preset", `${role}=${v.preset}`);
    for (const f of v.lexicons || []) args.push("--role-lexicon", `${role}=${f}`);
  }
  return args;
}

const scriptOf = (r) => path.join(r.dir, "script.json");

// Why the narration in an episode directory cannot be rendered, or null: a
// render needs lines.js and audio for every line, which fixture narration
// (fixture-voice) does not have.
export function narrationProblem(dir, id) {
  const file = path.join(dir, "assets/voice/lines.js");
  if (!isFile(file)) return `${id}: no narration, run: avatars voice ${id}`;
  const m = /^window\.AVATAR_LINES = ([\s\S]*);\s*$/.exec(readFileSync(file, "utf8"));
  let lines = {};
  try {
    lines = m ? JSON.parse(m[1]) : {};
  } catch {
    // Not as the voice tools write it; the render reports what is wrong.
  }
  if (Object.values(lines).some((l) => l && l.fixture)) return `${id}: fixture narration has no audio, run: avatars voice ${id}`;
  return null;
}

export function voiceEpisode(r, opts = {}) {
  const args = ["script", scriptOf(r), "-o", path.join(r.dir, "assets", "voice"), ...voiceFlags(r.voice)];
  if (opts.force) args.push("--force");
  voiceTool(args);
}

export function phonemes(r, opts = {}) {
  const args = ["phonemes", "-s", scriptOf(r), ...voiceFlags(r.voice)];
  if (opts.flagged) args.push("--flagged");
  voiceTool(args);
}

// { line id: cache key } of an episode's lines; {} for a script without lines.
// The keys depend on texts, presets and lexicon entries, never on paths.
export function voiceKeys(r) {
  const file = scriptOf(r);
  if (!existsSync(file)) return {};
  const spec = readJson(file);
  if (!Array.isArray(spec.lines) || !spec.lines.length) return {};
  const out = voiceToolOutput(["keys", file, ...voiceFlags(r.voice)]);
  try {
    return JSON.parse(out);
  } catch {
    throw new Error(`the voice tool printed no keys for ${file}: ${out.trim().slice(0, 200)}`);
  }
}

// The voice.json files of a project's cast, for `voice-setup`.
export function castVoiceFiles(project) {
  const files = [];
  for (const entry of Object.values(project.config.cast || {})) {
    if (!entry || !entry.avatar) continue;
    const hit = locate(project, `avatars/${entry.avatar}/avatar.json`);
    if (!hit) throw new Error(`cast avatar "${entry.avatar}" is in neither ${project.lib} nor the package`);
    const avatar = readJson(hit.path);
    if (!avatar.voice) continue;
    const f = path.join(path.dirname(hit.path), avatar.voice);
    if (!files.includes(f)) files.push(f);
  }
  return files;
}

export function voiceSetup(voiceFiles) {
  if (!voiceFiles.length) return voiceTool(["setup"]);
  for (const f of voiceFiles) voiceTool(["setup", "--voices", f]);
}
