# SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
# SPDX-License-Identifier: Apache-2.0
"""Every voiced line is equally loud, whatever its peaks."""

import unittest

import avatar_voice as av

from .support import HAS_NUMPY

SR = 24000


@unittest.skipUnless(HAS_NUMPY, "needs numpy")
class LoudnessTest(unittest.TestCase):
    def tone(self, amplitude, seconds=2.0, hz=997.0):
        import numpy as np

        return amplitude * np.sin(2 * np.pi * hz * np.arange(int(seconds * SR)) / SR)

    def test_a_full_scale_tone_reads_minus_three(self):
        # BS.1770: a 997 Hz sine at full scale is -3.01 LUFS.
        self.assertAlmostEqual(av.loudness(self.tone(1.0), SR), -3.01, delta=0.1)
        self.assertAlmostEqual(av.loudness(self.tone(0.1), SR), -23.01, delta=0.1)

    def test_pauses_do_not_count(self):
        import numpy as np

        spoken = self.tone(0.2)
        paused = np.concatenate([spoken, np.zeros(3 * SR)])
        self.assertAlmostEqual(av.loudness(paused, SR), av.loudness(spoken, SR), delta=0.6)

    def test_one_sharp_peak_does_not_make_a_line_quieter(self):
        import numpy as np

        for amplitude in (0.05, 0.5):
            clean = self.tone(amplitude)
            spiked = clean.copy()
            spiked[SR : SR + 8] = 0.95
            for audio in (clean, spiked):
                out = av.level(audio, SR)
                self.assertAlmostEqual(av.loudness(out, SR), av.LOUDNESS, delta=0.2)
                self.assertLessEqual(float(np.abs(out).max()), av.CEILING + 1e-6)

    def test_silence_and_short_audio_pass(self):
        import numpy as np

        self.assertIsNone(av.loudness(np.zeros(SR), SR))
        self.assertEqual(len(av.level(np.zeros(0), SR)), 0)
        self.assertAlmostEqual(av.loudness(av.level(self.tone(0.3, 0.2), SR), SR), av.LOUDNESS, delta=0.2)


if __name__ == "__main__":
    unittest.main()
