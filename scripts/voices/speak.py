"""
Speaks lines with Kokoro-82M (Apache-2.0) and says when each sound of them falls. record.mjs starts it.

    python speak.py [folder of voice files] < jobs.json

Standard input is a list of {"voice", "words", "out"}. Each job leaves its samples in `out`, 24 kHz floats, and one line of
JSON on standard output: the sounds Kokoro chose, how many frames of 25 ms each lasts, and the words its dictionary does
not know, whose sounds are a guess. Without a folder the voices come from Kokoro's own cache. Nothing is downloaded.
"""

import json
import os
import sys

os.environ.setdefault('HF_HUB_OFFLINE', '1')

import torch  # noqa: E402
from kokoro import KModel, KPipeline  # noqa: E402

REPO = 'hexgrad/Kokoro-82M'
torch.set_num_threads(4)


def pipeline(accent, model, guessed):
    """Kokoro for one accent, a for American and b for British. It notes the words it has to guess in `guessed`."""
    pipe = KPipeline(lang_code=accent, repo_id=REPO, model=model)
    spell = pipe.g2p.fallback

    def fallback(token):
        guessed.append(token.text)
        return spell(token)

    pipe.g2p.fallback = fallback
    return pipe


def words_of(result, vocab):
    """[[word, [[sound, frames], ...]], ...] in order, each word with the punctuation and the space after it."""
    frames = iter(result.pred_dur.tolist()[1:-1])
    words = []
    new = True
    for token in result.tokens:
        if new:
            words.append(['', []])
        words[-1][0] += token.text
        spoken = (token.phonemes or '') + (' ' if token.whitespace else '')
        words[-1][1] += [[sound, next(frames, 0)] for sound in spoken if sound in vocab]
        new = bool(token.whitespace)
    return words


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else None
    model = KModel(repo_id=REPO).eval()
    pipes, guessed = {}, []
    for job in json.load(sys.stdin):
        voice = job['voice']
        pipe = pipes.get(voice[0]) or pipes.setdefault(voice[0], pipeline(voice[0], model, guessed))
        guessed.clear()
        pack = os.path.join(folder, voice + '.pt') if folder else voice
        [result] = pipe(job['words'], voice=pack, split_pattern=None)
        with open(job['out'], 'wb') as file:
            file.write(result.audio.numpy().astype('<f4').tobytes())
        lead = result.pred_dur[0].item()
        print(json.dumps({'lead': lead, 'words': words_of(result, model.vocab), 'guessed': [*guessed]}), flush=True)


main()
