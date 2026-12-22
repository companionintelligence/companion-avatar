"""Felix's shop: the record he puts on, and the hum of the sign over the window. The tune was written for this file."""

import numpy as np
from loop import RATE, noise, put, times, write

BEAT, BARS = 60 / 80, 16
LONG = BARS * 4 * BEAT
dice = np.random.default_rng(12)

# For each bar the note the bass starts on, the one it leans on halfway, and what the left hand holds.
CHORDS = (
    ('D2', 'A2', 'F#3 A3 C#4 E4'),
    ('B1', 'F#2', 'F#3 A3 B3 D4'),
    ('G1', 'D2', 'F#3 A3 B3 D4'),
    ('A1', 'E2', 'E3 G3 B3 D4'),
    ('D2', 'A2', 'F#3 A3 C#4 E4'),
    ('F#1', 'C#2', 'E3 A3 C#4'),
    ('G1', 'D2', 'F#3 A3 B3 D4'),
    ('G1', 'D2', 'E3 G3 Bb3 D4'),
    ('E2', 'B1', 'D3 G3 B3 E4'),
    ('A1', 'E2', 'E3 G3 B3 D4'),
    ('F#1', 'C#2', 'E3 A3 C#4'),
    ('B1', 'F#2', 'D#3 A3 B3 F#4'),
    ('E2', 'B1', 'D3 G3 B3 E4'),
    ('A1', 'G2', 'E3 G3 Bb3 D4'),
    ('D2', 'A1', 'F#3 A3 C#4 E4'),
    ('A1', 'E2', 'G3 B3 D4'),
)
# The right hand, bar by bar, as beat:note*beats. A half beat is played late, as in any slow swing.
TUNE = (
    '2:E5*.5 2.5:C#5*.5 3:A4*2',
    '1.5:B4*.5 2:D5 3:C#5*.5 3.5:A4*1.5',
    '2:F#5*.5 2.5:D5*.5 3:B4 4:A4*.5 4.5:B4*.5',
    '2:G4*.5 2.5:B4*.5 3:E4*2',
    '2:E5*.5 2.5:C#5*.5 3:A4*.5 3.5:C#5*.5 4:E5*1.5',
    '2:C#5 3:A4*2',
    '2:D5*.5 2.5:B4*.5 3:D5 4:E5',
    '2:D5*.5 2.5:Bb4*.5 3:A4*2',
    '1.5:B4*.5 2:G4*.5 2.5:A4*.5 3:B4 4:D5',
    '1:E5*1.5 2.5:D5*.5 3:B4*2',
    '1.5:C#5*.5 2:A4*.5 2.5:B4*.5 3:C#5 4:E5',
    '1:F#5*1.5 2.5:E5*.5 3:D#5*2',
    '2:D5*.5 2.5:B4*.5 3:G4 4:F#4*.5 4.5:G4*.5',
    '1:A4*1.5 2.5:Bb4*.5 3:D5*2',
    '2:C#5*.5 2.5:A4*.5 3:E4*2',
    '3:G4*.5 3.5:A4*.5 4:B4',
)


def pitch(name):
    step = 'C D EF G A B'.index(name[0]) + name.count('#') - name.count('b')
    return 440 * 2 ** ((step + 12 * int(name[-1]) - 57) / 12)


def when(bar, beat):
    """Seconds from the start. Halves of a beat fall on the last third of it, and nobody is quite on time."""
    whole = int(beat)
    late = 2 / 3 if beat > whole else 0
    return ((bar * 4 + whole - 1 + late) * BEAT + dice.normal(0, 0.005)) % LONG


def fade(t, long, rise, fall):
    return np.minimum(1, t / rise) * np.exp(-np.maximum(0, t - long) * fall)


def tine(f, long, loud):
    """An electric piano: a struck fork, whose chime dies first and whose growl grows with the blow."""
    t = times(long + 0.35)
    growl = (0.25 + 1.1 * loud * np.exp(-t * 3.5)) * np.sin(2 * np.pi * f * t)
    chime = 0.28 * loud * np.exp(-t * 13) * np.sin(2 * np.pi * 14 * f * t)
    life = 1.5 * (330 / f) ** 0.5
    return loud * np.sin(2 * np.pi * f * t + growl + chime) * np.exp(-t / life) * fade(t, long, 0.003, 14)


def string(f, long, loud):
    """An upright bass, plucked."""
    t = times(long + 0.2)
    tones = sum(
        a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * d)
        for k, a, d in ((1, 1, 1.5), (2, 0.6, 3), (3, 0.3, 5), (4, 0.14, 8))
    )
    return loud * tones * fade(t, long, 0.006, 22)


def brush(long, low, high, rise, fall, seed):
    """Wires on a drum skin."""
    t = times(long)
    hiss = noise(long, lambda f: (f > low) * (f < high) / np.sqrt(np.maximum(f, 1)), seed)
    return hiss * np.minimum(1, t / rise) * np.exp(-t * fall)


def room(turn, wet):
    """The sound of a small room round it, going round with the loop."""
    t = times(1.1)
    walls = noise(1.1, lambda f: 1 / (1 + (f / 2600) ** 2), 5) * np.exp(-t * 5.5)
    walls /= np.sqrt((walls**2).sum())
    whole = np.zeros(len(turn))
    whole[: len(walls)] = walls
    return turn + wet * np.fft.irfft(np.fft.rfft(turn) * np.fft.rfft(whole), len(turn))


def side_two():
    n = round(LONG * RATE)
    keys, low, drums = np.zeros(n), np.zeros(n), np.zeros(n)
    for bar, (root, lean, chord) in enumerate(CHORDS):
        for beat, long, loud in (
            ((1, 2.3, 0.5), (3.5, 1.3, 0.34)) if bar % 2 == 0 else ((1, 1.4, 0.46), (2.5, 2.2, 0.38))
        ):
            start = when(bar, beat)
            for i, name in enumerate(chord.split()):
                put(keys, tine(pitch(name), long * BEAT, loud * dice.uniform(0.85, 1.1)), start + 0.007 * i, 0.4)
        put(low, string(pitch(root), 1.5 * BEAT, 0.95), when(bar, 1))
        put(low, string(pitch(root), 0.32 * BEAT, 0.55), when(bar, 2.5))
        put(low, string(pitch(lean), 1.8 * BEAT, 0.8), when(bar, 3))
        for note in TUNE[bar].split():
            beat, rest = note.split(':')
            name, _, beats = rest.partition('*')
            put(
                keys,
                tine(pitch(name), float(beats or 1) * BEAT, dice.uniform(0.66, 0.82)),
                when(bar, float(beat)),
                0.62,
            )
        for beat in range(1, 5):
            # The left brush goes round and round on the skin, and the right one taps.
            put(drums, brush(BEAT * 1.15, 900, 6500, 0.22, 2.6, bar * 8 + beat), when(bar, beat) - 0.05, 0.2)
            if beat in (2, 4):
                put(drums, brush(0.16, 500, 7500, 0.002, 26, bar * 8 + beat + 200), when(bar, beat), 0.5)
                put(drums, brush(0.05, 5000, 11000, 0.001, 90, beat), when(bar, beat), 0.22)
                put(drums, brush(0.08, 900, 7000, 0.002, 45, bar * 8 + beat + 400), when(bar, beat + 0.5), 0.2)
            else:
                t = times(0.22)
                put(
                    drums,
                    np.sin(2 * np.pi * (46 * t + 1.1 * (1 - np.exp(-t * 40)))) * np.exp(-t * 17),
                    when(bar, beat),
                    0.5,
                )
    t = times(LONG)
    keys *= 1 + 0.13 * np.sin(2 * np.pi * 243 * t / LONG)
    band = np.tanh(0.75 * (room(keys, 0.22) + 0.62 * low + 0.85 * room(drums, 0.12)))
    # A record is never pressed quite in its middle, so the pitch leans up and down once a turn.
    swing = 9 * np.sin(2 * np.pi * 27 * t / LONG)
    band = np.interp(np.arange(n) + swing, np.arange(n), band, period=n)
    return band + dust(n)


def dust(n):
    """The surface of a record that has been played a good deal."""
    turn = 0.006 * noise(n / RATE, lambda f: (f > 60) / (1 + f / 700), 9)
    t = times(0.004)
    for _ in range(190):
        tick = np.exp(-t * dice.uniform(900, 3000)) * np.sin(2 * np.pi * dice.uniform(1200, 4200) * t)
        put(turn, tick, dice.uniform(0, n / RATE), 0.05 * dice.random() ** 3 + 0.004)
    return turn


def hum():
    """A sign's transformer, and the gas in the glass over it."""
    long = 8
    t = times(long)
    tones = sum(
        a * np.sin(2 * np.pi * 100 * k * t + k)
        for k, a in ((1, 1), (2, 0.5), (3, 0.42), (5, 0.2), (7, 0.12), (9, 0.06))
    )
    gas = noise(long, lambda f: np.exp(-(((f - 4200) / 1700) ** 2)), 3) * (1 + np.sin(2 * np.pi * 100 * t)) ** 2
    slow = noise(long, lambda f: (f < 1.4) * (f > 0), 8)
    return (tones + 0.5 * gas) * (1 + 0.16 * slow)


write('record-shop', 'side-two', side_two())
write('record-shop', 'neon', hum(), peak=0.3)
