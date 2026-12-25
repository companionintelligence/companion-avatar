"""The sounds of the observatory: the orrery's ticking, the hum of the telescope's drive, the star lantern's bells."""

import numpy as np
from loop import noise, put, times, write

TURN = 2 * np.pi


def chime(seconds, partials, soft=0.0008):
    """Something struck: (hertz, strength, seconds it rings) for each way it rings, and how softly it begins."""
    t = times(seconds)
    sound = sum(much * np.sin(TURN * f * t) * np.exp(-t / ring) for f, much, ring in partials)
    return sound * (1 - np.exp(-t / soft)) * np.minimum(1, (seconds - t) / 0.01)


def hiss(low, high):
    """Noise between two frequencies, less of it the higher it is."""
    return lambda f: np.maximum(f, 1) ** -0.7 / (1 + (low / np.maximum(f, 1)) ** 6) / (1 + (f / high) ** 6)


def orrery(long=24, beats=60, teeth=15):
    """Clockwork: the two pallets of an escapement by turns, on a wheel whose teeth each sound a little different."""
    chance = np.random.default_rng(11)
    turn = np.zeros(len(times(long)))
    tick = chime(0.06, [(780, 1, 0.009), (1720, 0.5, 0.006), (3150, 0.16, 0.003)])
    tock = chime(0.06, [(590, 1, 0.011), (1340, 0.45, 0.007), (2600, 0.12, 0.003)])
    late, loud = chance.normal(0, 0.003, teeth), chance.uniform(0.72, 1, teeth)
    for i in range(beats):
        k, at = i % teeth, i * long / beats + 0.01
        put(turn, tock if i % 2 else tick, at + late[k], loud[k])
        # The wheel comes to rest a moment after it is let go.
        put(turn, tock, at + late[k] + 0.021, 0.22 * loud[k])
    # The wheels behind it run through their teeth four times to a beat.
    mesh = np.cos(TURN * 4 * beats * times(long) / long)
    turn += 0.07 * noise(long, hiss(260, 1100), 12) * (1 + 0.5 * mesh)
    write('observatory', 'orrery', turn, peak=0.45, rate='64k')


def drive(long=19.2, turns=8):
    """The clock that turns the telescope: a low hum that leans a little each time its governor comes round."""
    t = times(long)
    lean = np.cos(TURN * turns * t / long)
    # Each part of the hum goes round a whole number of times, so that the end meets the beginning.
    whole = lambda f: round(f * long) / long
    parts = ((98, 0.7), (147, 0.22), (196, 1), (294, 0.42), (392, 0.26), (588, 0.09))
    hum = sum(much * np.sin(TURN * whole(f) * t + f) * (1 + 0.1 * np.cos(TURN * k * t / long + k))
              for k, (f, much) in enumerate(parts, 1))
    turn = hum * (1 + 0.1 * lean)
    turn += 0.55 * noise(long, hiss(320, 900), 21) * (1 + 0.3 * lean)
    tooth = chime(0.05, [(430, 1, 0.012), (910, 0.4, 0.007)], soft=0.002)
    for i in range(48):
        put(turn, tooth, i * long / 48 + 0.02, 0.2 if i % 6 else 0.32)
    write('observatory', 'drive', turn, peak=0.45, rate='64k')


# D major without its fourth and its seventh, so that any of the notes sound well together.
SCALE = [293.66 * 2 ** (n / 12) for n in (0, 2, 4, 7, 9, 12, 14, 16, 19, 21)]


def bells(long=40):
    """Soft bells, few and far between, over a held fifth.

    The notes are drawn by lot, and none is followed by itself or its neighbour, so that they make no tune.
    """
    chance = np.random.default_rng(36)
    turn = np.zeros(len(times(long)))
    at, note = 0.4, 4
    while at < long - 0.9:
        reach = [n for n in range(len(SCALE)) if 2 <= abs(n - note) <= 4]
        note = int(chance.choice(reach))
        f, loud = SCALE[note], chance.uniform(0.55, 1)
        rings = [(f, 1, 1.5), (2.003 * f, 0.32, 0.8), (3.01 * f, 0.13, 0.4), (5.4 * f, 0.04, 0.12)]
        bell = chime(5.5, rings, soft=0.006)
        # It comes back twice from the dome.
        for later, share in ((0, 1), (0.43, 0.26), (0.91, 0.12)):
            put(turn, bell, at + later, loud * share)
        at += chance.choice((1.1, 1.6, 2.1, 2.9), p=(0.2, 0.35, 0.3, 0.15))
    t = times(long)
    for k, (f, much) in enumerate(((146.83, 0.10), (220, 0.13), (293.66, 0.07), (440, 0.025)), 2):
        swell = 0.6 + 0.4 * np.sin(TURN * k * t / long + 2 * k)
        turn += much * swell * np.sin(TURN * round(f * long) / long * t)
    write('observatory', 'bells', turn, peak=0.45, rate='64k')


orrery()
drive()
bells()
