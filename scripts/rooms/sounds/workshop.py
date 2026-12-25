"""The sounds of the workshop: a wheel that ticks round in its stand, and a chain on the move."""

import numpy as np
from loop import noise, put, times, write

# How fast the cranks turn in the model, radians a second, and the wheel in the truing stand twice as fast.
CRANKS = 2.2
# Five turns of the cranks, ten of the wheel.
LONG = 5 * 2 * np.pi / CRANKS


def band(low, high, tilt=0.5):
    """Noise between two frequencies, with soft edges, and less of it the higher it is."""

    def shape(f):
        f = np.maximum(f, 1)
        return f**-tilt / (1 + (low / f) ** 6) / (1 + (f / high) ** 6)

    return shape


def struck(partials):
    """Something small and hard being tapped: (hertz, strength, seconds it rings) for each way it can ring."""
    t = times(0.05)
    sound = sum(much * np.sin(2 * np.pi * f * t) * np.exp(-t / ring) for f, much, ring in partials)
    # Half a millisecond to begin in, so that it is a tick and not a crackle.
    return sound * np.minimum(1, t / 0.0005)


def wheel():
    """The pawls of a freewheel, and once a turn the rim just brushing the gauge."""
    chance = np.random.default_rng(5)
    turn = np.zeros(round(LONG * 44100))
    turns, clicks = 10, 20
    pawl = struck([(420, 0.5, 0.009), (1850, 1, 0.005), (2900, 0.5, 0.004), (4300, 0.22, 0.0025)])
    # Every tooth has its own sound, and has it again the next time round.
    late, loud = chance.normal(0, 0.0011, clicks), chance.uniform(0.72, 1, clicks)
    for i in range(turns * clicks):
        k = i % clicks
        at = i * LONG / (turns * clicks) + late[k]
        put(turn, pawl, at % LONG, loud[k] * chance.uniform(0.94, 1.06))
        put(turn, pawl, (at + 0.0085) % LONG, 0.3 * loud[k])
    round_ = np.cos(2 * np.pi * turns * times(LONG) / LONG)
    turn += 0.11 * noise(LONG, band(250, 900), 2) * (1 + 0.35 * round_)
    turn += 0.2 * noise(LONG, band(1800, 4200), 3) * np.exp(-((1 - round_) / 0.09))
    write('workshop', 'wheel', turn, peak=0.45)


def chain():
    """Link after link of a clean chain running onto its sprockets."""
    chance = np.random.default_rng(8)
    links = 5 * 44
    turn = np.zeros(round(LONG * 44100))
    link = struck([(240, 0.7, 0.012), (690, 1, 0.007), (1230, 0.55, 0.005), (2350, 0.18, 0.003)])
    for i in range(links):
        at = i * LONG / links + chance.normal(0, 0.0012)
        put(turn, link, at % LONG, (0.85 if i % 2 else 1) * chance.uniform(0.85, 1.1))
        # The same link, a moment later and softer, on the little wheels below.
        put(turn, link, (at + 0.031) % LONG, 0.35 * chance.uniform(0.8, 1.2))
    beat = np.cos(2 * np.pi * links * times(LONG) / LONG)
    push = np.cos(2 * np.pi * 10 * times(LONG) / LONG)
    turn += 0.5 * noise(LONG, band(350, 2300), 4) * (0.6 + 0.4 * beat) * (1 + 0.12 * push)
    turn += 0.18 * noise(LONG, band(90, 240), 6)
    write('workshop', 'chain', turn, peak=0.45)


wheel()
chain()
