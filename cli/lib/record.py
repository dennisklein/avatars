#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
# SPDX-License-Identifier: Apache-2.0
"""Record a shell session as an asciicast v3 file for the terminal scene.

    record.py SPEC.json OUT.cast [--cwd DIR]

The commands of the spec run for real, in an interactive bash in a
pseudo-terminal, so programs draw their progress and colours as they do for a
user. The terminal's echo is off: the output holds only what the programs
print, and each command is one "i" event that the scene types. Needs Linux or
macOS (or WSL) with bash.
"""
import argparse
import codecs
import fcntl
import json
import os
import pty
import re
import select
import shutil
import signal
import struct
import sys
import tempfile
import termios
import time

ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[=>]")
KEYS = {"ctrl-c": ("\x03", "^C"), "ctrl-d": ("\x04", ""), "enter": ("\n", "\r\n"), "q": ("q", "")}
# What the recorded shell sees of this process's environment; a spec adds
# names with "inherit" and values with "env", so secrets do not leak into the
# output.
INHERIT = ["PATH", "HOME", "USER", "LOGNAME", "SHELL", "TMPDIR"]


def plain(s):
    return ANSI.sub("", s).replace("\r", "")


class Session:
    def __init__(self, cwd, env, cols, rows, prompt):
        pid, fd = pty.fork()
        if pid == 0:
            os.chdir(cwd)
            fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
            os.execvpe("bash", ["bash", "--noprofile", "--norc", "--noediting", "-i"], env)
        self.pid, self.fd = pid, fd
        self.decoder = codecs.getincrementaldecoder("utf-8")("replace")
        self.events = []  # (seconds since start, code, data)
        self.recording = False
        self.t0 = time.monotonic()
        self.pending = ""
        self.prompt = prompt
        self.drawn = ""
        self.host = re.escape(prompt) + "$"
        self.color = "\x1b[1;36m"
        ps1 = "\\[\\e[1;36m\\]" + prompt.replace("\\", "\\\\").replace("'", "'\\''") + "\\[\\e[0m\\]"
        self.read(r"[$#] $", 30)
        self.hidden(f"stty -echo; PS1='{ps1}'; PROMPT_COMMAND=")

    def emit(self, code, data):
        self.events.append((time.monotonic() - self.t0, code, data))

    def receive(self, data):
        s = self.decoder.decode(data)
        if s:
            if self.recording:
                self.emit("o", s)
            else:
                self.pending += s
        return s

    def chunk(self, left):
        ready, _, _ = select.select([self.fd], [], [], max(0, min(left, 0.5)))
        if not ready:
            return ""
        try:
            data = os.read(self.fd, 65536)
        except OSError:
            raise RuntimeError("the shell ended")
        return self.receive(data)

    def read(self, pattern, timeout):
        """Read until the output since the call ends with pattern."""
        try:
            rx = re.compile(pattern)
        except re.error as e:
            raise RuntimeError(f"wait is no regular expression: {pattern!r}: {e}")
        seen = ""
        end = time.monotonic() + timeout
        while True:
            left = end - time.monotonic()
            if left <= 0:
                raise RuntimeError(f"no {pattern!r} within {timeout} s; the output ends {plain(seen)[-400:]!r}")
            seen += self.chunk(left)
            if rx.search(plain(seen)):
                return

    def pause(self, seconds):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            self.chunk(end - time.monotonic())

    def write(self, text):
        os.write(self.fd, text.encode())

    def hidden(self, line, wait=None, timeout=120):
        """Run a line that the recording does not show, such as a wait. With
        the echo off, the prompt that follows lands where the cursor is, so the
        recorded screen keeps the prompt it has."""
        was, self.recording = self.recording, False
        self.pending = ""
        self.write(line + "\n")
        self.read(wait or self.host, timeout)
        self.recording = was
        # The prompt as the shell drew it, with all of its lines and its colour;
        # another shell, such as a remote one, has its own.
        at = self.pending.rfind(self.color + self.prompt.replace("\n", "\r\n")[:1])
        self.drawn = self.pending[at:] if at >= 0 else self.pending.rsplit("\n", 1)[-1]
        self.pending = ""

    def start(self):
        self.t0 = time.monotonic()
        self.recording = True
        self.emit("o", self.drawn)

    def run(self, step):
        line = step["run"]
        timeout = step.get("timeout", 120)
        self.emit("i", line)
        self.write(line + "\n")
        if "stopAfter" in step:
            self.pause(step["stopAfter"])
            char, label = KEYS[step.get("stop", "ctrl-c")]
            if label:
                self.emit("o", label)
            self.write(char)
        self.read(step.get("wait") or self.host, timeout)

    def close(self):
        try:
            os.kill(self.pid, signal.SIGHUP)
            os.waitpid(self.pid, 0)
        except OSError:
            pass
        os.close(self.fd)


def cast(spec, events):
    """The events as asciicast v3: intervals between events, not times."""
    # A shell without line editing prints "exit" when it exits; a user's
    # terminal shows only the typed word.
    events = list(events)
    for i in range(len(events) - 1):
        t, code, data = events[i + 1]
        if events[i][1] == "i" and events[i][2] == "exit" and code == "o" and data.startswith("exit\r\n"):
            events[i + 1] = (t, code, data[len("exit\r\n"):])
    header = {"version": 3, "term": {"cols": spec.get("cols", 100), "rows": spec.get("rows", 26), "type": "xterm-256color"}, "tags": ["avatars:line-input"]}
    if spec.get("title"):
        header["title"] = spec["title"]
    lines = [json.dumps(header)]
    last = 0.0
    for t, code, data in events:
        lines.append(json.dumps([round(t - last, 3), code, data], ensure_ascii=False))
        last = round(last + round(t - last, 3), 3)
    return "\n".join(lines) + "\n"


def record(spec, cwd):
    env = {n: os.environ[n] for n in INHERIT + spec.get("inherit", []) if n in os.environ}
    env.update({"TERM": "xterm-256color", "COLORTERM": "truecolor", "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8"})
    env.update(spec.get("env", {}))
    s = Session(cwd, env, spec.get("cols", 100), spec.get("rows", 26), spec.get("prompt", "$ "))
    try:
        for line in spec.get("setup", []):
            s.hidden(line)
        s.start()
        for step in spec["steps"]:
            if "run" in step:
                print(f"+ {step['run']}", flush=True)
                s.run(step)
            elif "hidden" in step:
                s.hidden(step["hidden"], step.get("wait"), step.get("timeout", 120))
            else:
                s.pause(step["sleep"])
        s.pause(0.3)
        events = list(s.events)
        s.recording = False
        return events
    finally:
        for line in spec.get("teardown", []):
            try:
                s.hidden(line, spec.get("teardownWait"))
            except RuntimeError as e:
                print(f"record: teardown {line!r}: {e}", file=sys.stderr)
        s.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("spec")
    ap.add_argument("out")
    ap.add_argument("--cwd", help="directory to run in (default: a new temporary one)")
    args = ap.parse_args()
    with open(args.spec, encoding="utf-8") as f:
        spec = json.load(f)
    tmp = None
    cwd = args.cwd
    if cwd and not os.path.isdir(cwd):
        print(f"record: cwd is no directory: {cwd}", file=sys.stderr)
        return 1
    if not cwd:
        cwd = tmp = tempfile.mkdtemp(prefix="avatars-record-")
    try:
        for name in spec.get("files", []):
            shutil.copy(os.path.join(os.path.dirname(os.path.abspath(args.spec)), name), cwd)
        events = record(spec, cwd)
    except (RuntimeError, OSError) as e:
        print(f"record: {e}", file=sys.stderr)
        return 1
    finally:
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)
    with open(args.out, "w", encoding="utf-8", newline="\n") as f:
        f.write(cast(spec, events))
    return 0


if __name__ == "__main__":
    signal.signal(signal.SIGINT, signal.default_int_handler)
    sys.exit(main())
