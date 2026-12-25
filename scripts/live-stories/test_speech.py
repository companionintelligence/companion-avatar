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

    def test_onnx_room_waits_for_both_loaders_and_only_plays_june(self):
        import io
        import tempfile
        import threading
        import wave
        from pathlib import Path

        model = threading.Event()
        dictionary = threading.Event()
        played = []
        rate = 24000

        def load():
            model.set()
            self.assertTrue(dictionary.wait(2))

        def phonemizer(british):
            self.assertFalse(british)
            self.assertTrue(model.wait(2))
            dictionary.set()

        def audio(req):
            self.assertTrue(model.is_set() and dictionary.is_set())
            played.append(req.text)
            buf = io.BytesIO()
            with wave.open(buf, "wb") as w:
                w.setparams((1, 2, rate, 0, "NONE", "not compressed"))
                w.writeframes(np.full(2400, 0 if req.text == "silent" else 500, dtype="<i2"))
            return buf.getvalue(), {}

        engine = types.SimpleNamespace(_load=load, _phonemizer=phonemizer, _synthesize=audio,
                                       _voices={}, SpeakRequest=types.SimpleNamespace)
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/"af_heart.bin"
            np.ones(256, dtype="<f4").tofile(path)
            run = speech.room_onnx(engine, path)
        self.assertEqual(played, ["Ready."])
        self.assertEqual(list(engine._voices), ["af_heart"])
        phrase = dict(text="Hello.", voice="af_heart")
        result = run(phrase)
        self.assertEqual(result["rate"], 24000)
        self.assertEqual(len(base64.b64decode(result["pcm"])), 4800)
        for wrong in (dict(text="silent"), dict(text=" "), dict(text="x"*321), dict(voice="other")):
            with self.assertRaises(ValueError):
                run({**phrase, **wrong})
        rate = 16000
        with self.assertRaises(ValueError):
            run(phrase)


if __name__ == "__main__":
    unittest.main()
