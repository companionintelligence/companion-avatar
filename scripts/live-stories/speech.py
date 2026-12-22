"""Local, single-user speech worker. Newline-delimited JSON on private pipes only."""
import base64
import json
import os
import sys
import time

import numpy as np

out = sys.stdout
sys.stdout = sys.stderr
os.environ.update(HF_HUB_OFFLINE="1", TOKENIZERS_PARALLELISM="false")


def recognizer():
    from faster_whisper import WhisperModel
    device = os.getenv("AVATAR_ASR_DEVICE", "cpu")
    engine = WhisperModel("base.en", device=device, compute_type="float16" if device == "mps" else "int8",
                          cpu_threads=5, local_files_only=True)

    def recognize(req):
        audio = np.frombuffer(base64.b64decode(req["pcm"], validate=True), dtype="<i2").astype(np.float32) / 32768
        if not 4000 <= len(audio) <= 16_000 * 20 or np.max(np.abs(audio)) < 0.005:
            raise ValueError("Expected speech")
        segments, _ = engine.transcribe(audio, language="en", beam_size=1, best_of=1, temperature=0,
                                        condition_on_previous_text=False, without_timestamps=True,
                                        hotwords=req.get("vocabulary"),
                                        chunk_length=min(24, len(audio)//16000+2))
        text = " ".join(s.text.strip() for s in segments if s.no_speech_prob < 0.85).strip()
        if not text:
            raise ValueError("No speech")
        return {"text": text}

    # Wake the decoder after idle time. Discard all output from the synthetic tone.
    tone = base64.b64encode((500*np.sin(np.arange(24000)*0.13)).astype("<i2"))
    last_active = None

    def run(req):
        nonlocal last_active
        if req == {"prepare": True}:
            if last_active is None or time.monotonic()-last_active >= 12:
                try:
                    recognize({"pcm": tone})
                except ValueError:
                    pass  # No text from a tone is expected.
                last_active = time.monotonic()
            return {"ready": True}
        result = recognize(req)
        last_active = time.monotonic()
        return result

    run({"prepare": True})
    return run


def room_onnx(engine, voice_path):
    """Adapter for the Companion timestamped Kokoro ONNX service module."""
    import io
    import wave
    from concurrent.futures import ThreadPoolExecutor

    # Load the model and its English dictionary independently. Await both before synthesis.
    with ThreadPoolExecutor(max_workers=1) as pool:
        model = pool.submit(engine._load)
        engine._phonemizer(False)
        model.result()
    style = np.fromfile(voice_path, dtype="<f4").reshape(-1, 1, 256)
    if not style.size or not np.isfinite(style).all():
        raise ValueError("Invalid voice pack")
    engine._voices["af_heart"] = style

    def synthesize(req):
        text = req["text"].strip()
        if not 0 < len(text) <= 320 or req["voice"] != "af_heart":
            raise ValueError("Invalid room phrase")
        buf, _ = engine._synthesize(engine.SpeakRequest(voice="af_heart", text=text, speed=1.09))
        with wave.open(io.BytesIO(buf)) as reader:
            if (reader.getframerate(), reader.getsampwidth(), reader.getnchannels()) != (24000, 2, 1):
                raise ValueError("Unexpected audio format")
            audio = np.frombuffer(reader.readframes(reader.getnframes()), dtype="<i2").astype(np.float32)/32768
        active = np.flatnonzero(np.abs(audio) > .003)
        if not len(active):
            raise ValueError("Silent response")
        clip = audio[max(0, active[0]-480):active[-1]+1700]
        gain = min(2, .125/max(.02, np.sqrt(np.mean(clip**2))))
        pcm = (np.tanh(clip*gain)*32767).astype("<i2")
        return {"pcm": base64.b64encode(pcm).decode(), "rate": 24000}

    synthesize({"text": "Ready.", "voice": "af_heart"})
    return synthesize


def synthesizer():
    if os.getenv("AVATAR_ROOM") == "1" and os.getenv("AVATAR_ROOM_ONNX"):
        import importlib.util
        from pathlib import Path
        module = Path(os.environ["AVATAR_ROOM_ONNX"]).resolve(strict=True)
        spec = importlib.util.spec_from_file_location("companion_room_onnx", module)
        engine = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = engine
        spec.loader.exec_module(engine)
        return room_onnx(engine, Path(os.environ["AVATAR_VOICES"])/"af_heart.bin")

    from kokoro import KPipeline
    import torch
    torch.set_num_threads(int(os.getenv("AVATAR_TTS_THREADS", "4")))
    torch.set_num_interop_threads(1)
    us = KPipeline(lang_code="a", device="cpu", repo_id="hexgrad/Kokoro-82M")
    room_only = os.getenv("AVATAR_ROOM") == "1"
    uk = None if room_only else KPipeline(lang_code="b", model=us.model, repo_id="hexgrad/Kokoro-82M")
    voices = {}
    names = ("af_heart",) if room_only else ("af_heart", "am_michael", "bf_emma", "bm_george")
    for name in names:
        pipe = us if name[0] == "a" else uk
        path = os.path.join(os.environ.get("AVATAR_VOICES", ""), name+".pt")
        voices[name] = pipe, pipe.load_voice(path if os.path.isfile(path) else name)

    def synthesize(req):
        text = req["text"].strip()
        if not 0 < len(text) <= 320:
            raise ValueError("Invalid sentence")
        pipe, voice = voices[req["voice"]]
        result = next(iter(pipe(text, voice=voice, speed=1.06)))
        audio = result.audio.flatten().numpy()
        units = [c for c in result.phonemes if c in pipe.model.vocab]
        lengths = result.pred_dur.flatten().tolist()
        if len(lengths) != len(units)+2 or sum(lengths)*600 != len(audio) or not np.isfinite(audio).all():
            raise ValueError("Misaligned speech")
        active = np.flatnonzero(np.abs(audio) > 0.003)
        if not len(active):
            raise ValueError("Silent response")
        start = max(0, int(active[0])-480)
        end = min(len(audio), int(active[-1])+1700)
        cursor = lengths[0]*600-start
        ipa = []
        for phoneme, frames in zip(units, lengths[1:]):
            ipa.append([round(cursor/24000, 5), phoneme, frames/40])
            cursor += frames*600
        wave = audio[start:end]
        gain = min(2, .125/max(.02, np.sqrt(np.mean(wave**2))))
        buf = (np.tanh(wave*gain)*32767).astype("<i2")
        return {"pcm": base64.b64encode(buf).decode(), "ipa": ipa, "rate": 24000}
    for name in voices:
        synthesize({"text": "Ready." if room_only else "The studio is ready.", "voice": name})
    return synthesize


if __name__ == "__main__":
    run = {"asr": recognizer, "tts": synthesizer}[sys.argv[1]]()
    print('{"ready":true}', file=out, flush=True)
    for row in sys.stdin:
        t = time.monotonic()
        try:
            result = run(json.loads(row))
        except Exception as exc:
            result = {"error": type(exc).__name__}
        result["ms"] = round((time.monotonic()-t)*1000)
        print(json.dumps(result, separators=(",", ":")), file=out, flush=True)
