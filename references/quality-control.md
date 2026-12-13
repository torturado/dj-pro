# Quality control

## Before delivery

1. Identify the exact version. Run `audit_session.py` on the whole export. Pass `--plan` when the matching cue plan exists. Compare duration, chapter boundaries, and ending. Verify the actual musical content of each chapter separately from the metadata check.
2. Investigate errors, then warnings. The scanner flags 250 ms below −46 dB RMS, mono losses greater than 3 dB, channel differences above 2 dB, sustained weak lows or highs, and dominant patterns in the annotated plan. Check each flag in context. A break or pan may be intentional. Transition statistics depend on the plan's annotations.
3. Inspect the lead-in, overlap, and exit of every handoff. Check transients, phrase resolutions, chords, consonants, bass, and effect tails. Verify starts, endings, and tempo changes against isolated sources. Compare at matched loudness. Audition stereo and mono when direct listening is available. Report method and coverage.
4. Reproduce suspected faults. Fix a render error at its source, check related cues, and rerender from originals. For an artistic choice, compare alternatives and explain what the winning option preserves. Retain the previous mix when revising.
5. Resolve accidental cuts, confirmed timing errors, unintended vocal collisions, clipping, cancellation of essential parts, unintended pitch shifts, and missed delivery specifications before sign-off. Identify concrete blockers when a repair depends on missing material.

## Rubric

| Dimension | Weight | Evidence |
|---|---:|---|
| Timing | 15% | Attack alignment across the overlap, drift, swing |
| Phrasing | 15% | Resolutions, pickups, exit cadence |
| Harmony and vocals | 10% | Simultaneous notes, intelligibility, formants |
| Selection | 10% | Identity, versions, audience fit |
| Narrative | 15% | Tension, recovery, payoff, ending |
| Creativity | 15% | Intention, variation, development |
| Sources | 10% | Fidelity, provenance, alternatives |
| Mix and master | 10% | Dynamics, mono, stereo, delivered file |

Score each dimension from 0 to 10 when a score is useful. A 5 functions with clear defects, a 7 holds together with identifiable improvements, and a 9 is exceptional with few reservations. Aim for 9 when the evidence supports it. Compute `Σ(score × percentage) / 100` only when all dimensions were assessed. With signal analysis alone, report technical results and leave unheard qualities unscored.

## Investigate before changing the music

| Symptom | Cross-check |
|---|---|
| Early first overlap after a free intro | Compare samples across the join and check for double-counted pre-roll. |
| Two foreground lyrics | Check stem activity, syllables, and complete phrases. |
| Chords a semitone apart | Check local key and what survives the filters simultaneously. |
| Two-second hole | Compare source edition, edit point, and return of the pulse. |
| A returning voice sounds higher | Check speed ratio and pitch against the first appearance. |
| A part vanishes in mono | Compare mid and side by band and inspect polarity and delay. |
| A minute of breakdown | Assess anticipation and first impact, with and without added percussion. |
| Dull closing anthem | Compare source, premaster, and export spectra at matched cues. |
| Repeated transitions | Compare length, bass exchange, timbre, and musical result. |

For an independent review, share the same audio version and brief without revealing suspected defects. Ask for timestamps, evidence, impact, and listening method. Resolve disagreements against the recording. Keep scores for different versions separate.
