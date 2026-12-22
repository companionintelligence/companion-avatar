"""Exercise first-turn readiness without microphone, network or model weights."""
import base64
import types
import unittest
from unittest.mock import patch

import numpy as np
import speech


class ReadinessTest(unittest.TestCase):
    def test_idle_probe_and_vocabulary(self):
        seen = []

        class Decoder:
            def __init__(self, *args, **kwargs):
                pass

            def transcribe(self, audio, **options):
                seen.append(options.get("hotwords"))
                # A tone with no transcript still primes the decoder.
                if len(audio) == 24000:
                    return [], None
                return [types.SimpleNamespace(text="test", no_speech_prob=0.1)], None

        stub = types.SimpleNamespace(WhisperModel=Decoder)
        with patch.dict("sys.modules", {"faster_whisper": stub}), patch("speech.time.monotonic") as clock:
            clock.return_value = 0
            recognize = speech.recognizer()
            self.assertEqual(seen, [None])
            self.assertEqual(recognize({"prepare": True}), {"ready": True})
            self.assertEqual(seen, [None])

            clock.return_value = 14
            self.assertEqual(recognize({"prepare": True}), {"ready": True})
            self.assertEqual(seen, [None, None])
            clip = base64.b64encode(np.full(18000, 500, dtype="<i2"))
            result = recognize({"pcm": clip, "vocabulary": "pasta"})
            self.assertEqual(result, {"text": "test"})
            self.assertEqual(seen[-1], "pasta")

            clock.return_value = 25
            recognize({"prepare": True})
            self.assertEqual(len(seen), 3)
            clock.return_value = 26
            recognize({"prepare": True})
            self.assertEqual(seen, [None, None, "pasta", None])
            with self.assertRaises(ValueError):
                recognize({"pcm": base64.b64encode(bytes(8000))})


if __name__ == "__main__":
    unittest.main()
