# From DJ research to a mix decision

Consult this guide when a proposed edit rests on a statistic, an automated warning or an inference about what another DJ did. The checks below are applications of the sources. The local scripts use simpler measurements than the published research models.

## Is an eight-bar transition too predictable?

Kim, Choi, Sacks, Yang and Nam matched 1,557 mixes to 13,728 unique tracks, yielding 20,765 transitions. Their duration histogram peaks at multiples of 32 beats. House and trance dominate the sample. Their cue extraction looks for a run of 32 aligned beats, a method that deserves caution when studying fast cuts, short vocal quotes and loops. [ISMIR 2020 abstract](https://arxiv.org/abs/2008.10267) · [Authors' data, examples and limitations](https://mir-aidj.github.io/djmix-analysis/)

- At four beats per bar, test 8, 16 and 32 bars against the available phrases. With a one-bar pickup, mark the pickup separately from the structural downbeat.
- When several exchanges run eight bars, compare what arrives on bar nine. A vocal over a bare kick, the return of a bass line and a deliberate stop create different outcomes at equal duration. If the gesture repeats, vary the reveal or bass handoff first.
- Check shape at three scales. What changes inside one track, across the handoff and over the set? Greasley and Prior interviewed three professional DJs about these scales. Use them as questions when planning a set. The small interview sample leaves room for different performance traditions. [Empirical Musicology Review, 2013](https://emusicology.org/article/id/4518/)

## Which deck caused the hole?

Compare solo renders on the same clock before and after the planned EQ. Mark each deck's activity by band and inspect the sum around the last kick of A and first of B. Kim, Yang and Nam estimated time-varying gains by sub-band from two aligned source tracks. Their evaluation compared reconstruction with linear fades and single-band estimates. This motivates investigating individual bands. A stereo recording alone leaves the original mixer settings uncertain. [NIME 2021, paper 87](https://nime.org/proc/nime21_87) · [Authors' implementation](https://github.com/mir-aidj/transition-analysis)

| Observation | Next check | Decision |
|---|---|---|
| Both original decks go quiet | Count from the next return and compare with the original arrangement. | Keep an intentional stop. For a missed handoff, try a different cue or longer intro. |
| Both solos carry bass but the sum thins | Compare synchronized low-passed solos, sum and channel polarity over several kicks. | Let one deck carry the low end. Retest the attack before changing timing. |
| The sum fills the floor but folds poorly to mono | Compare each source, the loop, the effects return and the combined passage. | Treat the smallest responsible layer. Preserve the width of unrelated phrases. |
| The kick aligns but the hats start to flam | Check alternating offbeats, then the next downbeat. | Preserve intentional swing by exchanging hats. Correct the grid only when structural hits drift. |

## Separate estimation from musical evidence

- **Timing.** The beat tracker returns pulse locations. Confirm bar one with changes in harmony, backbeat and arrangement. When the error grows through the blend, measure local tempo on both sides before inserting warp markers. [librosa beat tracking](https://librosa.org/doc/latest/generated/librosa.beat.beat_track.html) · [Ableton Live 12, 9.2.3](https://www.ableton.com/en/manual/audio-clips-tempo-and-warping/)
- **Key.** From 8A, audition 8A, 7A, 9A and 8B as candidates. Compare the actual sustained notes after filtering. Different global keys may coexist when only a drum stem survives. [Mixed In Key](https://mixedinkey.com/workflows/how-to-use-the-camelot-wheel/) · [Mixxx 2.5, 12.2–12.7](https://manual.mixxx.org/2.5/en/chapters/djing_with_mixxx.html)
- **Voice.** A dominant spectral peak may be a harmonic. On a clean monophonic stem, compare corresponding voiced vowels with a fundamental-frequency estimator, skipping uncertain or unvoiced frames. Compute `1200 × log2(F0 processed / F0 source)` in cents. Compare the same syllable at matched musical positions. For speech, check prosody and timbre before proposing pitch correction. [librosa pYIN](https://librosa.org/doc/latest/generated/librosa.pyin.html)
- **Tempo.** Taking 128 BPM to 136 BPM by varispeed raises pitch by about 105 cents. With time stretching, compare duration and pitch independently. In Rubber Band, `--tempo 128:136` changes the tempo, `--pitch` sets semitones and `--formant` requests formant preservation during pitch shifts. Check the first and last consonants after processing. [Rubber Band CLI](https://breakfastquay.com/rubberband/usage.txt)
- **Stems.** Treat separated parts as estimates. Compare the original with the recombined parts at their relative levels. Check the alleged vocal overlap on aligned post-fader solos. Leakage or a backing harmony can trigger simultaneous activity. [Demucs model and stem definitions](https://github.com/facebookresearch/demucs)

## A reproducible mono comparison

Use `audit_session.py` on each decoded export. Inspect `warnings.mono_loss_over_3db_s` and pair the same seconds in both versions. For each one-second stereo window compute `10 log10(mean(((L+R)/2)²) / ((mean(L²)+mean(R²))/2))`. Record the overall stereo RMS change separately. For shifted arrangements align the same musical event first.

Example from two measured one-hour remember renders at 44.1 kHz. Each row uses the same one-second window on both timelines. The figures describe signal level.

| Start | Original | Revised | What to investigate |
|---|---:|---:|---|
| 27:53 | −4.12 dB | −1.36 dB | Check the percussion stem on its own. |
| 31:01 | −4.16 dB | −0.89 dB | Check the borrowed loop again when it returns over another synth. |
| 45:00 | −3.96 dB | −0.45 dB | Compare the center and sides through the chord change. |
| 48:37 | −5.76 dB | −0.89 dB | Protect the center of the string break while retaining space. |

The revised file's worst remaining second was the opening, at −3.61 dB. Inspect its level and musical function before narrowing the intro. Reducing the side alone improves the ratio even when the mono signal is identical. Compare absolute mono level, intelligibility, stereo level and true peak. A centered signal reads 0 dB. Two equal-power uncorrelated channels read about −3 dB, so treat that threshold as a review cue.

Both examples measured −12.7 LUFS integrated and −1.4 dBTP. Those global readings hide the local changes. Use ITU-R BS.1770 for measurement and apply a loudness target appropriate to the destination. EBU R 128's −23 LUFS recommendation concerns programme normalization for broadcast. [ITU-R BS.1770-5](https://www.itu.int/rec/R-REC-BS.1770-5-202311-I/en) · [EBU R 128](https://tech.ebu.ch/publications/r128)
