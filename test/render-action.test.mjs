// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The render action (integrations/github/render): its own shell steps, run in
// order against a copy of the demo project whose store already holds every
// render, so nothing needs FFmpeg, the voice model or a browser. Covers which
// episodes a call publishes, its cache keys and what it prunes. Then the script
// that installs FFmpeg, with stand-ins for sudo, timeout and ffmpeg.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { before, describe, test } from "node:test";
import { DEMO, REPO, copyProject, outputOf, pythonAvailable, runCli, tempDir } from "./helpers.mjs";

const ACTION = readFileSync(path.join(REPO, "integrations/github/render/action.yml"), "utf8");

// The `run: |` script of a step.
function script(name) {
  const step = ACTION.split(/^ {4}- name: /m).find((s) => s.startsWith(`${name}\n`));
  assert.ok(step, `no step "${name}"`);
  const body = step.split(/^ {6}run: \|\n/m)[1];
  const lines = body.split("\n");
  const end = lines.findIndex((l) => l && !l.startsWith(" ".repeat(8)));
  return lines.slice(0, end < 0 ? undefined : end).map((l) => l.slice(8)).join("\n");
}

const skip = process.platform !== "linux" ? "the action runs on Linux" : !pythonAvailable() && "needs python3 (or AVATARS_PYTHON) for the render hash";

describe("render action", { skip }, () => {
  let keys;
  before(() => {
    const r = runCli(["hash", "--all", "--project", DEMO]);
    assert.equal(r.status, 0, outputOf(r));
    keys = r.stdout.trim().split("\n");
  });
  const keyOf = (id) => keys.find((k) => k.replace(/-[^-]*$/, "") === id);

  // A workspace with the installed package and a store with every render and
  // an outdated one of `tour` and of `change`.
  function workspace(t) {
    const root = tempDir(t);
    const project = copyProject(DEMO, path.join(root, "work"));
    mkdirSync(path.join(project, "node_modules/@dennisklein"), { recursive: true });
    symlinkSync(REPO, path.join(project, "node_modules/@dennisklein/avatars"), "dir");
    mkdirSync(path.join(root, "temp"));
    const store = path.join(root, "store");
    for (const key of [...keys, "tour-0000000000000000", "change-0000000000000000"]) {
      const id = key.replace(/-[^-]*$/, "");
      mkdirSync(path.join(store, key), { recursive: true });
      for (const ext of ["webm", "jpg", "vtt", "json"]) writeFileSync(path.join(store, key, `${id}.${ext}`), "{}");
    }
    return { root, project, store };
  }

  // Run one step as GitHub does; returns its result and outputs.
  function step(ws, name, env) {
    const out = path.join(ws.root, "output");
    writeFileSync(out, "");
    const r = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script(name)], {
      cwd: ws.project,
      encoding: "utf8",
      env: { ...process.env, GITHUB_OUTPUT: out, GITHUB_WORKSPACE: ws.root, RUNNER_TEMP: path.join(ws.root, "temp"), RUNNER_OS: "Linux", ...env },
    });
    const outputs = Object.fromEntries(readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
    return { ...r, outputs };
  }
  const ok = (r) => (assert.equal(r.status, 0, outputOf(r)), r.outputs);
  const locate = (ws, episodes) => ok(step(ws, "Locate the avatars package", { STORE: "store", CACHE_KEY: "renders", EPISODES: episodes }));
  const envOf = (p) => ({ CLI: p.cli, STORE: p.store, USED: p.used, CACHE_KEY: p["cache-key"], EPISODES: p.episodes });

  function call(ws, episodes) {
    const paths = locate(ws, episodes);
    const plan = ok(step(ws, "Find episodes to render", envOf(paths)));
    ok(step(ws, "Render and publish", envOf(paths)));
    const prune = ok(step(ws, "Prune the render store", { ...envOf(paths), CI_OUTCOME: "success" }));
    return { paths, plan, prune, used: readFileSync(paths.used, "utf8").trim().split("\n") };
  }

  test("without episodes it publishes all and prunes every unused entry", (t) => {
    const ws = workspace(t);
    const r = call(ws, "");
    assert.equal(r.paths["cache-key"], "renders");
    assert.equal(r.plan.missing, "0");
    assert.equal(r.prune.changed, "true");
    assert.deepEqual(r.used, keys);
    assert.deepEqual(readdirSync(ws.store).sort(), [...keys].sort());
  });

  test("with episodes it publishes those and leaves the entries of others", (t) => {
    const ws = workspace(t);
    const r = call(ws, "tour\n  acting\n");
    assert.deepEqual(r.used, [keyOf("acting"), keyOf("tour")]);
    assert.deepEqual(readdirSync(ws.store).sort(), [...keys, "change-0000000000000000"].sort());
    assert.ok(existsSync(path.join(ws.project, "publish/tour.webm")));
    assert.ok(!existsSync(path.join(ws.project, "publish/change.webm")));
  });

  test("every selection has its own cache key, whatever its order and spacing", (t) => {
    const ws = workspace(t);
    const key = (episodes) => locate(ws, episodes)["cache-key"];
    assert.match(key("tour"), /^renders-[0-9a-f]{12}$/);
    assert.notEqual(key("tour"), key("change"));
    assert.equal(key("tour change"), key(" change\n\ntour tour "));
  });

  test("an unknown episode fails before anything is set up", (t) => {
    const ws = workspace(t);
    const r = step(ws, "Find episodes to render", envOf(locate(ws, "tour nope")));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /no episode nope/);
  });
});

describe("install-ffmpeg.sh", { skip: process.platform !== "linux" && "the action runs on Linux" }, () => {
  const ALL = "libx264 libsvtav1 libopus";

  // Run the script with an ffmpeg that has `encoders` (none when null) and
  // attempts that end with the given exit codes; 0 installs a complete ffmpeg.
  function install(t, encoders, codes) {
    const bin = tempDir(t);
    const command = (name, body) => {
      writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`);
      chmodSync(path.join(bin, name), 0o755);
    };
    const ffmpeg = (list) => `printf ' V..... %s  an encoder\\n' ${list}`;
    command("ffmpeg", encoders == null ? "exit 127" : ffmpeg(encoders));
    command("complete", ffmpeg(ALL));
    command("sleep", ":");
    command("sudo", 'exec "$@"');
    command("timeout", `echo "$@" >> ${bin}/log
codes=(${codes.join(" ")})
code=\${codes[$(grep -c -- --kill-after ${bin}/log) - 1]}
[ "$code" != 0 ] || cp ${bin}/complete ${bin}/ffmpeg
exit "$code"`);
    const r = spawnSync("bash", [path.join(REPO, "integrations/github/render/install-ffmpeg.sh")], { encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
    const log = path.join(bin, "log");
    return { ...r, attempts: existsSync(log) ? readFileSync(log, "utf8").match(/--kill-after/g).length : 0 };
  }

  test("it does nothing when FFmpeg has every encoder", (t) => {
    const r = install(t, ALL, []);
    assert.equal(r.status, 0, outputOf(r));
    assert.equal(r.attempts, 0);
  });

  test("it installs FFmpeg when there is none or an encoder is missing", (t) => {
    for (const encoders of [null, "libx264 libopus"]) {
      const r = install(t, encoders, [0]);
      assert.equal(r.status, 0, outputOf(r));
      assert.equal(r.attempts, 1);
    }
  });

  test("it tries again after an attempt that hangs or fails, three times in all", (t) => {
    let r = install(t, null, [124, 100, 0]);
    assert.equal(r.status, 0, outputOf(r));
    assert.equal(r.attempts, 3);
    assert.match(r.stdout, /::warning::attempt 1 .*stopped after 300 seconds/);
    assert.match(r.stdout, /::warning::attempt 2 .*exit code 100/);
    r = install(t, null, [124, 124, 124]);
    assert.equal(r.status, 1, outputOf(r));
    assert.equal(r.attempts, 3);
    assert.match(r.stdout, /::error::FFmpeg was not installed in 3 attempts/);
  });
});
