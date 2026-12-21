"""Optional local animation worker. Processes approved 24 kHz s16le reply PCM only."""
import hashlib
import queue
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import onnxruntime as ort

HASHES = {
    'wav2arkit_cpu.onnx': 'cdecbfad3915dd20b2f0718942d0b8894b2ee11edcc5a9a9da45d29a46af2ed9',
    'wav2arkit_cpu.onnx.data': 'c0f0364673c6e50be126b193e2b56809c16ac6bee4805aea9b8251ce53429bf8',
}


def resample(samples):
    # Windowed sinc low pass on the 48 kHz common grid, 2 up then 3 down.
    x = np.arange(-48, 49) / 3
    taps = np.sinc(x) * np.kaiser(len(x), 8.6)
    up = np.zeros(len(samples)*2, np.float32)
    up[::2] = samples
    return np.convolve(up, (taps * (2 / taps.sum())).astype(np.float32), 'same')[::3].copy()


class MotionWorker:
    """One active task and one waiting. Bind one instance to each private session."""
    def __init__(self, directory):
        root = Path(directory)
        for name, expected in HASHES.items():
            h = hashlib.sha256()
            with (root/name).open('rb') as f:
                for block in iter(lambda: f.read(1024*1024), b''):
                    h.update(block)
            if h.hexdigest() != expected:
                raise ValueError('Unexpected model file ' + name)
        options = ort.SessionOptions()
        options.intra_op_num_threads = 4
        options.inter_op_num_threads = 1
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        self.session = ort.InferenceSession(str(root/'wav2arkit_cpu.onnx'), options,
                                            providers=['CPUExecutionProvider'])
        self.infer(bytes(24000))
        self.executor = ThreadPoolExecutor(max_workers=1)
        self.capacity = threading.BoundedSemaphore(2)
        self.lock = threading.Lock()
        self.jobs = {}

    def infer(self, pcm):
        x = np.frombuffer(pcm, dtype='<i2').astype(np.float32)/32768
        wave = resample(x)
        y = self.session.run(['blendshapes'], {'audio_waveform': wave[None, :]})[0][0]
        n = (len(x)+799)//800
        if y.shape[1] != 52 or abs(len(y)-n) > 1 or not np.isfinite(y).all():
            raise ValueError('Unexpected motion shape')
        y = y[np.minimum(np.arange(n), len(y)-1)]
        return np.rint(np.clip(y, 0, 1)*255).astype('uint8').tobytes()

    def stream(self, pcm, packets, stop):
        """Process 500 ms at a time, retaining 300 ms between 100 ms margins."""
        try:
            # Keep repeated resampling out of the motion loop. One 30 Hz frame
            # spans exactly 800 samples at 24 kHz, and 3 frames span 1600 at 16 kHz.
            x = np.frombuffer(pcm, dtype='<i2').astype(np.float32)/32768
            wave = np.pad(resample(x), (1600, 8000))
            frames = (len(x)+799)//800
            for i in range(0, frames, 9):
                if stop.is_set():
                    break
                start = (i//9)*4800
                block = wave[start:start+8000]
                y = self.session.run(['blendshapes'], {'audio_waveform': block[None, :]})[0][0]
                if y.shape != (15,52) or not np.isfinite(y).all():
                    break
                packet = y[3:3+min(9,frames-i)]
                packets.put(np.rint(np.clip(packet, 0, 1)*255).astype('uint8').tobytes())
        finally:
            packets.put(None)

    def submit(self, pcm):
        """Return an unguessable one-use handle immediately, or None under load."""
        if not 4800 <= len(pcm) <= 48000*12 or len(pcm)%2 or not self.capacity.acquire(False):
            return None
        packets = queue.SimpleQueue()  # At most 40 packets, bounded by the duration check.
        stop = threading.Event()
        try:
            future = self.executor.submit(self.stream, pcm, packets, stop)
        except RuntimeError:
            self.capacity.release()
            return None
        future.add_done_callback(lambda _: self.capacity.release())
        key = secrets.token_hex(16)
        with self.lock:
            now = time.monotonic()
            for old, entry in list(self.jobs.items()):
                if entry[0] <= now or len(self.jobs) >= 4:
                    self.jobs.pop(old)[3].set()
            self.jobs[key] = (now+15, ((len(pcm)+1599)//1600)*52, packets, stop)
        return key

    def open(self, key):
        with self.lock:
            item = self.jobs.pop(key, None)
        if item is None or item[0] <= time.monotonic():
            return None
        def chunks():
            try:
                while True:
                    chunk = item[2].get(timeout=1.5)
                    if chunk is None:
                        return
                    yield chunk
            except queue.Empty:
                return
            finally:
                item[3].set()
        return item[1], chunks()

    def close(self):
        with self.lock:
            for job in self.jobs.values():
                job[3].set()
            self.jobs.clear()
        self.executor.shutdown(wait=True, cancel_futures=True)
