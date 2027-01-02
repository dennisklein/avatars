# SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
# SPDX-License-Identifier: Apache-2.0
"""Kokoro-82M through kokoro-onnx, on the CPU.

The upstream ONNX export only returns audio. `setup` adds the duration
predictor's per-token frame counts as a second output named "duration", which
kokoro-onnx then turns into phoneme timings. Words that no lexicon has are
phonemized by espeak-ng, through kokoro-onnx's tokenizer.

The pauses after punctuation are made here (add_pauses), not by kokoro-onnx:
it puts them into the nearest quiet moment, which can be the closure of a stop
consonant inside a word ("Ma-ke").

Presets: {"engine": "kokoro", "mix": {voice: weight, ...}, "speed": 1.0,
"lang": "en-us"}; the mix blends stock voice styles by weight.
"""

import urllib.request

from . import REQUIREMENTS, SETUP, EngineError, Timing

# Part of every cache key: bump it when kokoro-onnx, the model or this module change the audio or timings.
VERSION = "kokoro-v1.0-timed/2"
PHONEMIZER = "espeak"
RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
MODEL = "kokoro-v1.0-timed.onnx"
UPSTREAM = "kokoro-v1.0.onnx"
VOICES = "voices-v1.0.bin"
# The tensor that holds the duration predictor's frame count per token.
DURATION_TENSOR = "/encoder/Gather_output_0"

# Seconds of silence after the marks that end a sentence and a clause.
PAUSES = {**dict.fromkeys(".!?…", 0.25), **dict.fromkeys(",;:", 0.1)}
SENTENCE_END = ".!?…"
BETWEEN_WORDS = " .!?…,;:—"
FRAME = 0.01  # seconds per loudness measurement
QUIET = -40  # dB under the loudest frame: a pause
DIP = 10  # dB under the next word's first sound: the voice lets go of the word before
RISE = 3  # dB above the lowest frame: the word before is sounding
FADE = 0.01  # seconds of fade where a pause is cut into sound

# The voices in voices-v1.0.bin, so stock names resolve without loading it.
STOCK_VOICES = (
    "af_alloy", "af_aoede", "af_bella", "af_heart", "af_jessica", "af_kore", "af_nicole", "af_nova",
    "af_river", "af_sarah", "af_sky", "am_adam", "am_echo", "am_eric", "am_fenrir", "am_liam",
    "am_michael", "am_onyx", "am_puck", "am_santa", "bf_alice", "bf_emma", "bf_isabella", "bf_lily",
    "bm_daniel", "bm_fable", "bm_george", "bm_lewis", "ef_dora", "em_alex", "em_santa", "ff_siwis",
    "hf_alpha", "hf_beta", "hm_omega", "hm_psi", "if_sara", "im_nicola", "jf_alpha", "jf_gongitsune",
    "jf_nezumi", "jf_tebukuro", "jm_kumo", "pf_dora", "pm_alex", "pm_santa", "zf_xiaobei", "zf_xiaoni",
    "zf_xiaoxiao", "zf_xiaoyi", "zm_yunjian", "zm_yunxi", "zm_yunxia", "zm_yunyang",
)
# The audition pack of `samples`.
STOCK = ("af_heart", "af_bella", "af_nicole", "af_sky", "af_aoede", "af_kore", "af_nova", "bf_emma")

INSTALL = f"run: {REQUIREMENTS} (if a virtual environment has it, name its Python: export AVATARS_PYTHON=.venv/bin/python)"


def stock(name):
    if name not in STOCK_VOICES:
        return None
    return {"engine": "kokoro", "mix": {name: 1.0}, "speed": 1.0, "lang": "en-us"}


# --------------------------------------------------------------- setup --
def _download(name, dest):
    print(f"downloading {name} ...")
    part = dest.with_name(dest.name + ".part")
    try:
        urllib.request.urlretrieve(f"{RELEASE}/{name}", part)
    except OSError as e:
        part.unlink(missing_ok=True)
        raise EngineError(f"downloading {name} failed: {e}") from e
    # Renamed only when complete, so an interrupted download is not mistaken for the file.
    part.replace(dest)


def setup(cache):
    cache.mkdir(parents=True, exist_ok=True)
    model, raw, voices = cache / MODEL, cache / UPSTREAM, cache / VOICES
    for path in (raw, voices):
        if path == raw and model.exists():
            continue
        if not path.exists():
            _download(path.name, path)
    if not model.exists():
        try:
            import onnx
            from onnx import TensorProto, helper
        except ImportError as e:
            raise EngineError(f"onnx is missing; {INSTALL}") from e

        print("exposing the duration predictor as a model output ...")
        m = onnx.load(str(raw))
        names = {o for n in m.graph.node for o in n.output}
        if DURATION_TENSOR not in names:
            raise EngineError(f"tensor {DURATION_TENSOR} not found; the upstream export changed")
        m.graph.node.append(helper.make_node("Identity", [DURATION_TENSOR], ["duration"], name="expose_duration"))
        m.graph.output.append(helper.make_tensor_value_info("duration", TensorProto.INT64, ["sequence_length"]))
        onnx.save(m, str(model))
    raw.unlink(missing_ok=True)  # only the patched model is used
    print(f"ready: {model}")


# -------------------------------------------------------------- pauses --
def _gaps(timings):
    """(first, last) index of every run of marks and spaces that has a mark to pause on."""
    first = None
    for i, t in enumerate([*timings, None]):
        if t is not None and t.phoneme in BETWEEN_WORDS:
            first = i if first is None else first
        elif first is not None:
            if first and any(g.phoneme in PAUSES for g in timings[first:i]):
                yield first, i - 1
            first = None


def _quiet_run(db, lo, hi, at):
    """(start, length) in frames of the quiet run nearest to `at` that reaches into lo..hi, or None."""
    quiet = [i for i in range(max(0, lo), min(len(db), hi + 1)) if db[i] <= QUIET]
    if not quiet:
        return None
    start = end = min(quiet, key=lambda i: abs(i - at))
    while start > 0 and db[start - 1] <= QUIET:
        start -= 1
    while end + 1 < len(db) and db[end + 1] <= QUIET:
        end += 1
    return start, end - start + 1


def _dip(db, lo, hi):
    """The frame in lo..hi where the voice is lowest on the way back from the word that starts at hi."""
    hi = min(hi, len(db) - 1)
    best, peak = hi, db[hi]
    for i in range(hi, max(0, min(lo, hi)) - 1, -1):
        if db[i] < db[best]:
            best = i
        elif db[best] <= peak - DIP and db[i] >= db[best] + RISE:
            break  # the end of the word before, such as the release of a p
        peak = max(peak, db[i])
    return best


def add_pauses(audio, timings, sr):
    """Lengthen the silence after every mark to PAUSES, always between two words.

    Where the model is quiet between the words, the silence grows from its
    middle. Where it speaks on without a pause, a sentence end is cut at the
    lowest point between the words, and a comma stays as it was spoken.
    Returns the audio and the timings moved along with it."""
    import numpy as np

    size = int(FRAME * sr)
    if not timings or len(audio) < size:
        return audio, timings
    rms = np.sqrt((audio[: len(audio) // size * size].reshape(-1, size) ** 2).mean(axis=1))
    db = 20 * np.log10(np.maximum(rms, 1e-9) / max(float(rms.max()), 1e-9))

    audio = audio.copy()
    parts, cut, shift = [], 0, 0.0
    spans = [[t.start, t.end] for t in timings]  # as in the audio without the pauses
    shifts = [0.0] * len(timings)  # of every start; an end moves with its start
    for first, last in _gaps(timings):
        before, gap = timings[first - 1], timings[first : last + 1]
        final = last + 1 == len(timings)
        wanted = max(PAUSES.get(t.phoneme, 0) for t in gap)
        mark = max(i for i in range(first, last + 1) if timings[i].phoneme in PAUSES)
        # The last sound of a line includes the silence after it; elsewhere timings are a frame off at most.
        lo = int((before.start if final else before.end - FRAME) * sr) // size
        hi = len(db) - 1 if final else int(gap[-1].end * sr) // size
        run = _quiet_run(db, lo, hi, int(timings[mark].end * sr) // size)
        if run:
            at, missing, moved = (run[0] + run[1] // 2) * size, wanted - run[1] * FRAME, mark + 1
        elif final:
            at, missing, moved = len(audio), wanted, mark + 1
        elif any(t.phoneme in SENTENCE_END for t in gap):
            # Not before the middle of the last sound: a p or t is silent before its release.
            middle = int((before.start + before.end) / 2 * sr) // size
            at, missing, moved = _dip(db, middle, hi) * size + size // 2, wanted, last + 1
            n = min(int(FADE * sr), at - cut, len(audio) - at)
            audio[at - n : at] *= np.linspace(1, 0, n, dtype=audio.dtype)
            audio[at : at + n] *= np.linspace(0, 1, n, dtype=audio.dtype)
            # The word before ends at the cut and the next word starts there, after the pause.
            spans[first - 1][1] = spans[last + 1][0] = at / sr
            # The first mark takes the pause.
            spans[first : last + 1] = [[at / sr, at / sr + wanted]] + [[at / sr + wanted] * 2 for _ in gap[1:]]
        else:
            continue
        if missing <= 0:
            continue
        parts += [audio[cut:at], np.zeros(int(missing * sr), dtype=audio.dtype)]
        cut, shift = at, shift + missing
        shifts[moved:] = [shift] * (len(timings) - moved)
    out = [Timing(t.phoneme, a + d, b + d) for t, (a, b), d in zip(timings, spans, shifts)]
    return np.concatenate([*parts, audio[cut:]]), out


# ---------------------------------------------------------------- core --
_models = {}


def _kokoro(cache):
    """One Kokoro instance per cache directory, shared by every preset."""
    model = cache / MODEL
    if not model.exists():
        raise EngineError(f"model missing, run: {SETUP}")
    if model not in _models:
        try:
            from kokoro_onnx import Kokoro
        except ImportError as e:
            raise EngineError(f"kokoro-onnx is missing; {INSTALL}") from e
        _models[model] = Kokoro(str(model), str(cache / VOICES))
    return _models[model]


class Speaker:
    """One preset on a shared Kokoro instance: its blended voice style, speed and language."""

    def __init__(self, k, preset):
        self.k = k
        self.speed = preset.get("speed", 1.0)
        self.lang = preset.get("lang", "en-us")
        self.style = self._blend(preset["mix"]) if "mix" in preset else None

    def _blend(self, mix):
        weights = mix.values() if isinstance(mix, dict) else ()
        if not weights or not all(isinstance(w, (int, float)) and not isinstance(w, bool) for w in weights):
            raise EngineError('a kokoro preset needs "mix": {voice: weight, ...}')
        unknown = [name for name in mix if name not in STOCK_VOICES]
        if unknown:
            raise EngineError(f"unknown Kokoro voice {', '.join(unknown)} in the mix")
        total = sum(mix.values())
        if not total > 0:
            raise EngineError("the mix weights must add up to more than 0")
        import numpy as np

        return sum(self.k.get_voice_style(name) * (w / total) for name, w in mix.items()).astype(np.float32)

    def phonemize(self, word):
        return self.k.tokenizer.phonemize(word, lang=self.lang)

    def synth(self, phonemes):
        if self.style is None:
            raise EngineError('the preset has no "mix"')
        import numpy as np

        try:
            audio, sr, timings = self.k.create_timed(
                phonemes,
                voice=self.style,
                speed=self.speed,
                lang=self.lang,
                is_phonemes=True,
                sentence_pause=0,
                clause_pause=0,
            )
        except ValueError as e:
            raise EngineError(f"kokoro: {e}") from e
        if not timings:
            raise EngineError("model returned no timings; re-run setup")
        audio, timings = add_pauses(np.asarray(audio, dtype=np.float32), timings, sr)
        return audio, sr, timings


def load(cache, preset):
    return Speaker(_kokoro(cache), preset)
