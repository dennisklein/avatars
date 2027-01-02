# SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
# SPDX-License-Identifier: Apache-2.0
"""The engine registry and the parts of the Kokoro engine that need no model."""

import unittest

import engines
from engines import EngineError, Timing

from .support import HAS_NUMPY, FakeEngine, tempdir


class RegistryTest(unittest.TestCase):
    def test_builtin_engines_have_the_interface(self):
        for name in engines.NAMES:
            with self.subTest(engine=name):
                engine = engines.get(name)
                self.assertIs(engines.get(name), engine)
                self.assertIsInstance(engine.VERSION, str)
                self.assertIsInstance(engine.PHONEMIZER, str)
                for fn in ("stock", "setup", "load"):
                    self.assertTrue(callable(getattr(engine, fn)), fn)
                for voice in engine.STOCK:
                    self.assertEqual(engine.stock(voice)["engine"], name)

    def test_register_and_unknown_names(self):
        fake = FakeEngine()
        engines.register("fake", fake)
        self.addCleanup(engines._loaded.pop, "fake", None)
        self.assertIs(engines.get("fake"), fake)
        self.assertEqual(engines.names()[: len(engines.NAMES)], list(engines.NAMES))
        self.assertIn("fake", engines.names())
        with self.assertRaisesRegex(EngineError, 'unknown engine "nope"'):
            engines.get("nope")


class FakeKokoro:
    """What Speaker uses of kokoro_onnx.Kokoro: voice styles and the tokenizer."""

    def __init__(self, styles=None):
        self.styles = styles or {}

    def get_voice_style(self, name):
        return self.styles[name]


class KokoroTest(unittest.TestCase):
    def setUp(self):
        self.kokoro = engines.get("kokoro")

    def test_stock_voices(self):
        self.assertEqual(
            self.kokoro.stock("af_heart"),
            {"engine": "kokoro", "mix": {"af_heart": 1.0}, "speed": 1.0, "lang": "en-us"},
        )
        self.assertIsNone(self.kokoro.stock("sindy"))
        self.assertLessEqual(set(self.kokoro.STOCK), set(self.kokoro.STOCK_VOICES))

    def test_load_without_the_model(self):
        with self.assertRaisesRegex(EngineError, "model missing"):
            self.kokoro.load(tempdir(self), {"mix": {"af_heart": 1.0}})

    def test_bad_mixes(self):
        for mix, message in [
            ({}, "needs \"mix\""),
            (["af_heart"], "needs \"mix\""),
            ({"af_heart": "1"}, "needs \"mix\""),
            ({"af_nobody": 1.0}, "unknown Kokoro voice af_nobody"),
            ({"af_heart": 0, "af_bella": 0}, "more than 0"),
        ]:
            with self.subTest(mix=mix), self.assertRaisesRegex(EngineError, message):
                self.kokoro.Speaker(FakeKokoro(), {"mix": mix})

    def test_no_mix_phonemizes_but_does_not_speak(self):
        speaker = self.kokoro.Speaker(FakeKokoro(), {"engine": "kokoro"})
        self.assertEqual((speaker.lang, speaker.speed), ("en-us", 1.0))
        with self.assertRaisesRegex(EngineError, "no \"mix\""):
            speaker.synth("hˈaɪ")

    @unittest.skipUnless(HAS_NUMPY, "needs numpy")
    def test_mix_weights_are_normalized(self):
        import numpy as np

        k = FakeKokoro({"af_heart": np.full(4, 1.0), "af_bella": np.full(4, 3.0)})
        style = self.kokoro.Speaker(k, {"mix": {"af_heart": 3, "af_bella": 1}}).style
        self.assertEqual(style.dtype, np.float32)
        self.assertEqual(style.tolist(), [1.5] * 4)


@unittest.skipUnless(HAS_NUMPY, "needs numpy")
class PausesTest(unittest.TestCase):
    """add_pauses on tones: every sound is (phoneme, seconds, dB), its level one value or one per 10 ms."""

    SR = 24000

    def pauses(self, *sounds):
        import numpy as np

        timings, levels, t = [], [], 0.0
        for phoneme, seconds, db in sounds:
            frames = round(seconds * 100)
            timings.append(Timing(phoneme, t, t + seconds))
            levels += db if isinstance(db, list) else [db] * frames
            t += seconds
        gain = np.repeat(10 ** (np.array(levels) / 20), self.SR // 100)
        audio = (gain * np.sin(np.arange(len(gain)) * 2 * np.pi * 200 / self.SR)).astype(np.float32)
        out, moved = engines.get("kokoro").add_pauses(audio, timings, self.SR)
        self.assertEqual([m.phoneme for m in moved], [x.phoneme for x in timings])
        self.assertTrue(all(m.end >= m.start for m in moved))
        for a, b in zip(moved, moved[1:]):
            self.assertLessEqual(a.end, b.start + 1e-9)
        return audio, out, {m.phoneme: m for m in moved}

    def silences(self, audio):
        """(start, length) in seconds of every digital silence of 20 ms or more."""
        import numpy as np

        loud = np.flatnonzero(np.concatenate([[1], audio, [1]]))
        return [(round(float(a / self.SR), 3), round(float((b - a) / self.SR), 3)) for a, b in zip(loud, loud[1:]) if b - a > 0.02 * self.SR]

    def test_a_sentence_end_without_a_pause_is_cut_between_the_words(self):
        # "problem. Make": the voice only dips at the full stop; the closure of the k is quiet.
        _, out, t = self.pauses(
            ("m", 0.05, [-4, -6, -12, -13, -13]), (".", 0.02, [-24, -20]), (" ", 0.04, [-6, -3, 0, 0]),
            ("M", 0.03, 0), ("e", 0.05, [0, 0, -13, -26, -30]), ("k", 0.05, [-50, -50, -5, 0, 0]), ("ɐ", 0.2, 0),
        )
        self.assertEqual(self.silences(out), [(0.055, 0.25)])
        self.assertAlmostEqual(t["M"].start, 0.305, places=3)  # the next word starts after the pause
        self.assertAlmostEqual(t["m"].end, 0.055, places=3)

    def test_the_closure_of_the_last_consonant_is_not_the_pause(self):
        # "Stop. Now": silence, then the release of the p, then the next word without a pause.
        _, out, t = self.pauses(
            ("ɑ", 0.1, 0), ("p", 0.08, [-50, -50, -50, -50, -50, -20, -20, -28]), (".", 0.02, [-10, 0]),
            (" ", 0.02, 0), ("n", 0.2, 0),
        )
        self.assertEqual(self.silences(out), [(0.175, 0.25)])
        self.assertGreater(t["n"].start, 0.4)

    def test_a_short_pause_grows_from_its_middle(self):
        audio, out, t = self.pauses(("m", 0.1, 0), (".", 0.1, -60), (" ", 0.02, 0), ("n", 0.1, 0))
        self.assertEqual(self.silences(out), [(0.15, 0.15)])
        self.assertEqual(len(out) - len(audio), round(0.15 * self.SR))
        self.assertAlmostEqual(t["n"].start, 0.37, places=3)

    def test_a_long_pause_and_a_comma_without_one_stay(self):
        for name, sounds in {
            "long": (("m", 0.1, 0), (".", 0.3, -60), (" ", 0.02, 0), ("n", 0.1, 0), ("ɐ", 0.1, 0)),
            "comma": (("m", 0.1, 0), (",", 0.02, -20), (" ", 0.02, 0), ("k", 0.05, [0, -50, -50, 0, 0])),
        }.items():
            with self.subTest(name):
                audio, out, _ = self.pauses(*sounds)
                self.assertEqual(out.tolist(), audio.tolist())

    def test_marks_together_share_one_pause(self):
        _, out, _ = self.pauses(("m", 0.1, 0), ("?", 0.05, -60), ("!", 0.05, -60), (" ", 0.02, 0), ("n", 0.1, 0))
        self.assertEqual(self.silences(out), [(0.15, 0.15)])

    def test_a_word_of_one_sound_between_two_cuts(self):
        _, out, t = self.pauses(("m", 0.1, 0), (".", 0.02, -20), ("ɐ", 0.1, 0), ("!", 0.02, -20), ("n", 0.1, 0))
        self.assertEqual(self.silences(out), [(0.115, 0.25), (0.485, 0.25)])
        self.assertAlmostEqual(t["ɐ"].start, 0.365, places=3)
        self.assertAlmostEqual(t["ɐ"].end, 0.485, places=3)
        self.assertAlmostEqual(t["n"].start, 0.735, places=3)

    def test_the_end_of_a_line(self):
        for tail in (-60, 0):
            with self.subTest(tail=tail):
                audio, out, _ = self.pauses(("m", 0.1, 0), ("n", 0.1, [0] * 5 + [tail] * 5), (".", 0.0, []))
                self.assertEqual(len(out) - len(audio), round((0.2 if tail else 0.25) * self.SR))
