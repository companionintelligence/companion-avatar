"""What the rooms' sounds are made with. Every one is made by the script named after its room, from nothing but numbers.

    python scripts/rooms/sounds/kitchen.py      needs numpy, and ffmpeg on the path

A sound goes round for as long as its thing is on, so its end has to run into its beginning. The easy way is to build it
on a circle: noise from `noise`, and anything with a beginning and an end laid down with `put`, which wraps round.
"""

import os
import subprocess

import numpy as np

RATE = 44100
rooms = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../assets/environments')


def times(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def noise(seconds, shape, seed=1):
    """Noise that joins up with itself. `shape` gives the strength at each frequency in hertz, as an array function."""
    count = round(seconds * RATE)
    spectrum = np.exp(2j * np.pi * np.random.default_rng(seed).random(count // 2 + 1))
    spectrum *= shape(np.fft.rfftfreq(count, 1 / RATE))
    spectrum[0] = 0
    wave = np.fft.irfft(spectrum, count)
    return wave / np.abs(wave).max()


def put(turn, sound, at, volume=1.0):
    """Adds a sound to one turn of the loop, `at` seconds in. What runs past the end comes in again at the start."""
    np.add.at(turn, (np.arange(len(sound)) + round(at * RATE)) % len(turn), sound * volume)


def write(room, name, turn, peak=0.5, rate='80k'):
    """Writes `<room>/<name>.mp3` and prints the `loop` for its scene. The file runs half a second past one turn."""
    turn = turn / np.abs(turn).max() * peak
    whole = np.concatenate([turn, turn[: RATE // 2]]).astype('<f4')
    folder = os.path.join(rooms, room)
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, name + '.mp3')
    raw = ['-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-']
    coding = ['-c:a', 'libmp3lame', '-b:a', rate, '-map_metadata', '-1', '-fflags', '+bitexact']
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *raw, *coding, path], input=whole.tobytes(), check=True)
    print(f'{room}/{name}.mp3: loop {len(turn) / RATE:g}, {os.path.getsize(path) / 1000:.0f} KB')
