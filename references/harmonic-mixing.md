# Local harmonic compatibility

Check the bass note and exposed melody alongside the chroma estimate for the actual overlap. `analyze_track.py` compares major and minor profiles in windows of up to 16 seconds. `fit` is profile correlation. `margin` is the gap to the second candidate. Reassess ambiguous keys on the exact excerpt or harmonic stem, especially for short clips, percussion, modal writing, and chord changes.

| Camelot | Minor A | Major B |
|---|---|---|
| 1 | G♯ | B |
| 2 | E♭ | F♯ |
| 3 | B♭ | D♭ |
| 4 | F | A♭ |
| 5 | C | E♭ |
| 6 | G | B♭ |
| 7 | D | F |
| 8 | A | C |
| 9 | E | G |
| 10 | B | D |
| 11 | F♯ | A |
| 12 | C♯ | E |

- Start with the same position, the relative major or minor at the same number, or adjacent numbers on the same ring, wrapping 12 to 1. Check sustained notes against the actual chord changes. Even neighboring keys can rub at the cadence.
- For distant keys, let A resolve, remove its bass and motif, retain percussion, and expose B's harmony cleanly. Try a phrase cut, a shorter exit, or a different running order before forcing a transposition.
- Varispeed changes pitch by `12 × log2(target BPM / source BPM)` semitones. Compare a returning voice with its first appearance. Stretch to keep pitch and preserve formants when transposing. Check consonants, sibilance, vibrato, and sustained notes after processing.
- For a deliberate lift, prepare the cadence and reveal a new tonal center at the scene change. Moving seven positions clockwise on one Camelot ring raises the tonic by one semitone modulo the octave. Check the direction by note name.
