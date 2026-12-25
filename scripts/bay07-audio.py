"""Generate an original seamless eight-second machine-room loop, mono PCM16."""
import math
from pathlib import Path
import random
import struct
import wave

rate = 22050
rng = random.Random(1976)
samples = bytearray()
fan = 0.0
for n in range(8 * rate):
    t = n / rate
    phase = math.tau * t
    fan = .92 * fan + .08 * rng.uniform(-1, 1)
    value = .12 * math.sin(60 * phase) + .05 * math.sin(120 * phase) + .32 * fan
    for start, speed in [(.6, 310), (3.8, 222), (5.54, 330)]:
        u = t - start
        if 0 <= u < 1.35:
            value += .046 * math.sin(math.pi * u / 1.35)**2 * math.sin(math.tau * speed * (u + u*u*.05))
            value += math.exp(-72 * u) * (.22 * rng.uniform(-1, 1) + .16 * math.sin(1700 * u))
    value *= min(1., t * 30, (8 - t) * 30)
    samples.extend(struct.pack('<h', round(value * 32767)))
with wave.open(str(Path(__file__).resolve().parents[1] / 'assets/environments/bay07.wav'), 'wb') as out:
    out.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
    out.writeframes(samples)
