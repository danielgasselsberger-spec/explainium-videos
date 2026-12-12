"""Time every word of a narration you recorded yourself: src/films/<film>/words.json, locally and free.

python scripts/words.py --film <name> [audio file]     (default: public/<name>/voice.wav)

Uses faster-whisper (pip install faster-whisper; the reverse-video skill's venv already has it) with word
timestamps, on the CPU. If script.txt exists, each word Whisper hears is matched to the script's word in the same
place, so the captions keep your exact spelling and punctuation; a word Whisper got wrong keeps the script's text
and Whisper's timing. Converts the audio to public/<name>/voice.wav (mono 44.1 kHz) if you gave another file.
"""
import difflib, json, re, sys
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from _common import Film, film_name, args_without_film, ff

f = Film(film_name())
rest = [a for a in args_without_film() if not a.startswith('--')]
src = rest[0] if rest else str(f.voice)
if src != str(f.voice):
    ff(['-i', src, '-ac', '1', '-ar', '44100', str(f.voice)])
    for old in (f.pub / 'voice_orig.wav', f.src / 'words_orig.json'):
        old.unlink(missing_ok=True)

from faster_whisper import WhisperModel  # noqa: E402

model = WhisperModel('medium', device='cpu', compute_type='int8')
# decode with ffmpeg ourselves: some faster-whisper/av pairs refuse a file path (av.open's metadata_errors)
import subprocess, numpy as np  # noqa: E402
pcm = np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', str(f.voice), '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'],
                                   capture_output=True, check=True).stdout, np.float32)
segs, _ = model.transcribe(pcm, word_timestamps=True, vad_filter=False, language='en')
heard = [w for s in segs for w in s.words]
words = []
for w in heard:
    m = re.match(r"\s*([\w'’-]+)(\W*)", w.word)
    if not m:
        continue
    words.append({'w': m.group(1), 's': round(w.start, 3), 'e': round(w.end, 3), 'p': m.group(2).strip()})

script_p = f.src / 'script.txt'
if script_p.exists():
    toks = re.findall(r"([\w'’-]+)([^\w\s'’-]*)", script_p.read_text(encoding='utf-8'))
    norm = lambda s: re.sub(r'[^\w]', '', s.lower())
    sm = difflib.SequenceMatcher(a=[norm(w['w']) for w in words], b=[norm(t[0]) for t in toks], autojunk=False)
    fixed = []
    for tag, a0, a1, b0, b1 in sm.get_opcodes():
        if tag in ('equal', 'replace') and a1 - a0 == b1 - b0:
            for k in range(a1 - a0):
                words[a0 + k]['w'], words[a0 + k]['p'] = toks[b0 + k]
                fixed.append(words[a0 + k])
        elif tag == 'replace' and a1 > a0:
            # Whisper wrote "Twenty thousand" as "20,000" or "nine hundred and eighty-six" as "986": keep the script's
            # words (captions never show digits the narrator spoke as words) and share the heard span between them,
            # by length
            s0, e0 = words[a0]['s'], words[a1 - 1]['e']
            lens = [len(t[0]) + 1 for t in toks[b0:b1]]
            acc = 0
            for t, n in zip(toks[b0:b1], lens):
                s1 = s0 + (e0 - s0) * acc / sum(lens)
                acc += n
                fixed.append({'w': t[0], 's': round(s1, 3), 'e': round(s0 + (e0 - s0) * acc / sum(lens), 3), 'p': t[1]})
        elif tag == 'delete':
            fixed.extend(words[a0:a1])
        elif tag == 'equal':
            fixed.extend(words[a0:a1])
        elif tag == 'insert':
            # a script word Whisper never heard ("It's" swallowed before "still"): it still gets its caption, timed in
            # the gap before the next word, or in the first half of that word when there is no gap
            nxt = words[a0] if a0 < len(words) else None
            g0 = fixed[-1]['e'] if fixed else 0.0
            g1 = nxt['s'] if nxt else g0 + 0.3
            n = b1 - b0
            if g1 - g0 < 0.08 * n and nxt:
                g0, g1 = nxt['s'], nxt['s'] + (nxt['e'] - nxt['s']) / 2
                nxt['s'] = round(g1, 3)
            for k, t in enumerate(toks[b0:b1]):
                fixed.append({'w': t[0], 's': round(g0 + (g1 - g0) * k / n, 3), 'e': round(g0 + (g1 - g0) * (k + 1) / n, 3), 'p': t[1]})
    words = fixed
    print(f'matched to script.txt: {sm.ratio() * 100:.0f}% of words the same')

f.words.write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding='utf-8')
print(f'{len(words)} words -> {f.words}')
for w in words:
    print(f"{w['s']:6.2f}-{w['e']:5.2f} {w['w']}{w['p']}")
