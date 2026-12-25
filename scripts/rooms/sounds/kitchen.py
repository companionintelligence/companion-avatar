"""The sounds of the kitchen: onions in a pan over a small flame, and the one tune that its radio knows."""

import numpy as np
from loop import RATE, noise, put, times, write

# The tune: sixteen bars of four beats.
BEAT = 60 / 126
BARS = 16
STEPS = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
# Each note is where it starts in its bar, in quavers, then its name and how many quavers it lasts.
OPENING = '0 D5 1, 2 D5 1, 3 E5 1, 4 G5 1, 5 E5 1, 6 B5 3'
MELODY = (
    OPENING,
    '2 G#5 1, 3 F#5 1, 4 E5 2',
    '0 C5 1, 1 E5 1, 2 A5 2, 4 F#5 1, 5 E5 1, 6 C5 2',
    '0 B4 1, 1 D5 1, 2 G4 3',
    OPENING,
    '2 G#5 1, 3 B5 1, 4 E6 3',
    '0 D6 1, 1 C6 1, 2 A5 1, 3 F#5 1, 4 D5 1, 5 F#5 1, 6 A5 2',
    '0 G5 4',
    '0 E5 1, 1 G5 1, 2 C6 1, 3 G5 1, 4 E6 2, 6 C6 2',
    '0 Bb5 1, 1 G5 1, 2 E5 1, 3 G5 1, 4 C#6 3',
    '0 D6 1, 1 B5 1, 2 G5 1, 3 B5 1, 4 D6 2, 6 E6 2',
    '0 D6 2, 3 C6 1, 4 A5 2, 6 F#5 2',
    OPENING,
    '2 G#5 1, 3 F#5 1, 4 E5 2',
    '0 C5 1, 1 E5 1, 2 A5 1, 3 C6 1, 4 A5 1, 5 F#5 1, 6 D5 2',
    '0 G5 1, 1 D5 1, 2 G4 2',
)
# Small bells answer where the melody rests.
BELLS = {
    3: '5 B5 1, 6 D6 1, 7 G6 2',
    7: '4 D6 1, 5 B5 1, 6 G5 1, 7 A5 1',
    13: '6 B5 1, 7 D6 2',
    15: '4 D6 1, 5 C6 1, 6 A5 1, 7 F#5 1',
}
CHORDS = {
    'G': 'G3 B3 D4 E4',
    'E': 'G#3 B3 D4 E4',
    'Am': 'A3 C4 E4 G4',
    'D': 'F#3 A3 C4 D4',
    'C': 'G3 A3 C4 E4',
    'C#': 'G3 Bb3 C#4 E4',
}
# A chord and a bass note for each half of a bar.
UNDER = (
    'G G2 G D3, E E2 E B2, Am A2 D D3, G G2 G B2, G G2 G D3, E E2 E B2, Am A2 D D3, G G2 G D2, '
    'C C3 C G2, C# C#3 C# G2, G D3 G B2, D D3 D A2, G G2 G D3, E E2 E B2, Am A2 D D3, G G2 D D3'
)


def band(low, high, tilt=0.5):
    """Noise between two frequencies, with soft edges, and less of it the higher it is."""

    def shape(f):
        f = np.maximum(f, 1)
        return f**-tilt / (1 + (low / f) ** 6) / (1 + (f / high) ** 6)

    return shape


def sizzle():
    """A lot of small bubbles that burst, over the breath of the gas."""
    long, chance = 16, np.random.default_rng(11)
    slow = noise(long, lambda f: np.where(f < 0.9, 1.0, 0.0), 6)
    turn = 0.16 * noise(long, band(1700, 6500, 0.7), 4) * (1 + 0.5 * slow)
    turn += 0.1 * noise(long, band(70, 240, 0.9), 7)
    fade = times(0.04)
    bursts = [
        noise(0.04, band(0.7 * f, 1.5 * f, 0.3), 20 + i) * np.exp(-fade / ring) * np.minimum(1, fade / 0.0004)
        for i, (f, ring) in enumerate(zip(chance.uniform(1300, 5200, 40), chance.uniform(0.0015, 0.007, 40)))
    ]
    for at in chance.uniform(0, long, long * 55):
        put(turn, bursts[chance.integers(40)], at, min(0.75, 0.13 * np.exp(chance.normal(0, 0.75))))
    write('kitchen', 'sizzle', turn, peak=0.4)


def hertz(name):
    semitone = STEPS[name[0]] + ('#' in name) - ('b' in name) + 12 * (int(name[-1]) - 4)
    return 440 * 2 ** ((semitone - 9) / 12)


def when(bar, quaver):
    """A swung quaver: the second of each pair comes late."""
    return (4 * bar + quaver // 2 + 0.64 * (quaver % 2)) * BEAT


def notes(bar, text):
    """Where each note of a bar begins, its pitch and how long it lasts, all in seconds and hertz."""
    for note in text.split(', '):
        quaver, name, long = note.split()
        begin = when(bar, int(quaver))
        yield begin, hertz(name), when(bar, int(quaver) + int(long)) - begin


def reed(f, long):
    """Something like a clarinet: odd overtones, a soft start, and a slight shake once it is held."""
    t = times(long)
    shake = 0.005 * np.clip((t - 0.2) / 0.2, 0, 1) * np.sin(2 * np.pi * 5.3 * t)
    phase = 2 * np.pi * f * np.cumsum(1 + shake) / RATE
    sound = sum(much * np.sin(k * phase) for k, much in ((1, 1), (2, 0.07), (3, 0.38), (5, 0.17), (7, 0.07)))
    return sound * np.minimum(1, t / 0.02) * np.clip((long - t) / 0.045, 0, 1) * (0.75 + 0.25 * np.exp(-6 * t))


def string(f, long, ring):
    """A plucked string, whose high overtones die first."""
    t = times(long)
    sound = sum(
        0.68**k * np.sin(0.8 * k) * np.sin(2 * np.pi * f * k * t) * np.exp(-t * (1 + 0.45 * k) / ring)
        for k in range(1, 11)
    )
    return sound * np.minimum(1, t / 0.002) * np.clip((long - t) / 0.02, 0, 1)


def bell(f, long=0.7):
    t = times(long)
    sound = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.22) + 0.3 * np.sin(2 * np.pi * 4 * f * t) * np.exp(-t / 0.04)
    return sound * np.minimum(1, t / 0.002) * np.clip((long - t) / 0.05, 0, 1)


def tune():
    """Reed, bells, guitar, bass and a brush, as a small speaker in a wooden box gives them back."""
    chance = np.random.default_rng(3)
    long = 4 * BARS * BEAT
    turn = np.zeros(round(long * RATE))
    for bar, text in enumerate(MELODY):
        for at, f, length in notes(bar, text):
            put(turn, reed(f, 0.92 * length), at + chance.uniform(0, 0.008), 0.3 * chance.uniform(0.9, 1.05))
    for bar, text in BELLS.items():
        for at, f, _ in notes(bar, text):
            put(turn, bell(f), at, 0.17)
    brush = noise(0.09, band(2500, 7000, 0.2), 9) * np.exp(-times(0.09) / 0.022)
    for bar, text in enumerate(UNDER.split(', ')):
        halves = text.split()
        for half in (0, 1):
            chord, low = halves[2 * half : 2 * half + 2]
            put(turn, string(hertz(low), 0.62, 0.5), when(bar, 4 * half), 0.62)
            # Four in a bar, the second and the fourth short and loud.
            for beat, loud, length in ((0, 0.13, 0.2), (1, 0.21, 0.12)):
                for i, name in enumerate(CHORDS[chord].split()):
                    late = 0.007 * i + chance.uniform(0, 0.004)
                    put(turn, string(hertz(name), length, 0.3), when(bar, 4 * half + 2 * beat) + late, loud)
            put(turn, brush, when(bar, 4 * half + 2), 0.09)
            put(turn, brush, when(bar, 4 * half + 3), 0.05)
    pushed = np.fft.rfft(np.tanh(1.5 * turn / np.abs(turn).max()))
    f = np.maximum(np.fft.rfftfreq(len(turn), 1 / RATE), 1)
    pushed *= (1 + 0.8 * np.exp(-(((f - 1900) / 900) ** 2))) / (1 + (260 / f) ** 4) / (1 + (f / 4200) ** 6)
    turn = np.fft.irfft(pushed, len(turn))
    turn = turn / np.abs(turn).max() + 0.01 * noise(long, band(600, 3600, 0.2), 5)
    write('kitchen', 'tune', turn, peak=0.45)


sizzle()
tune()
