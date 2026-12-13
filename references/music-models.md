# Specialist models for DJ analysis

## Find the one before choosing a phrase

Use the [Beat This! setup](tools.md#optional-beat-this-setup) for a record with competing kicks and offbeat hats, an ambiguous pickup or a sparse breakdown. Run `detect_phrases.py TRACK --beat-this` on a full track or an excerpt with several phrases. Use a single clock for both grids.

1. Compare top-level `beats_s` from librosa against `beat_this.beats_s`. The top-level BPM and grid residual describe librosa only. A matching BPM can hide half a beat of displacement. If the grids alternate, solo the kick and snare and locate the return from a fill. Check at least one later phrase.
2. Read `beat_this.downbeats_s` as estimates of beat one. In steady 4/4, count the pulses between successive estimates. Check missing or extra pulses against the recording before counting bars through that region. The model outputs at 50 Hz. Refine the chosen cue at the actual transient in the waveform.
3. Check `beat_this.changes_s` for changes in mean mel-band levels across the four beats on each side. The same detector runs on both grids when each has at least 20 beats. `beat_this.downbeat_changes_s` keeps peaks that coincide with a predicted downbeat. Start there, then examine pickups and other changes if the shortlist misses the hook.
4. Count forward and backward from a confirmed arrival. Try the nearest musically complete 8-, 16- or 32-bar phrase and inspect the last word, bass exchange and next downbeat. A fill can change timbre on beat one without starting a new section. A change of section may preserve the same drums.

**Example.** In a prepared excerpt of Tiësto's *Adagio for Strings*, the planned return was 185.481 s from the start of the deck. The baseline flagged 185.520 s, the small model's downbeat shortlist included 185.480 s and CUE-DETR proposed 185.50 s. That agreement justifies auditioning this cue. In the Da Hool excerpt the learned grid instead followed a strong low-frequency attack about half a beat away from the render clock. Check the original kick before shifting either deck.

## Compare phrases with sections

Run `detect_phrases.py TRACK --hierarchy --songformer` on each record with [both models installed](tools.md#optional-phrase-hierarchy). Either flag also works alone.

- **Count bars.** `--hierarchy` includes Beat This! and runs the [music-x-lab audio TCN and CRF](https://github.com/music-x-lab/Self-Supervised-Metrical-Structure) in 4/4. Check `hierarchy.irregular_bars` first. Each entry counts pulses between successive estimated downbeats. Missing pulses, pickups and meter changes can all interrupt the count. The decoder restarts after each interruption. Only runs with at least two complete four-pulse bars appear in `hierarchy.runs`.
- **Read the layers.** Within each run, bar 1 begins at `start_s`. Each boundary stores the strongest nested `level` present. In regular binary phrasing, 1, 2, 3 and 4 typically correspond to groups of 2, 4, 8 and 16 bars. The decoder permits shorter and longer groups. `bars_to_next` counts the observed bars to the next boundary of equal or higher level when one exists in the run. For a 32-bar blend, count across two verified 16-bar groups. Recheck the edges of short runs and any unexpected counts.
- **Identify musical roles.** `--songformer` returns consecutive `songformer` intervals in seconds from the decoded start. The eight labels are `intro`, `verse`, `pre-chorus`, `chorus`, `bridge`, `inst`, `outro` and `silence`. Consecutive sections can share a label. A trance drop may occur inside an instrumental or a chorus. Confirm the point of release using bass, melody and drums.
- **Choose a cue.** With both flags, an interior section start within half a local beat of a predicted phrase boundary gets a `phrase` match. Positive `offset_ms` means the phrase lands later. Keep the section time for the arrangement and audition the phrase time for the handoff. Inspect unmatched starts for a vocal pickup or a grid error. Both kinds of estimate can miss the same event.

**Worked example.** On a tempo-adjusted Gala deck, SongFormer marked an instrumental at 75.00 s. The level-3 boundary at 75.14 s leads into eight bars ending at 90.18 s. Check the first kick near 75.14 s and the vocal pickup before the return. The 140 ms difference is a cue to inspect the waveform. Applying it as a delay to the entire deck would shift every beat.

The local [SongFormer snapshot by Chunbo Hao et al.](https://huggingface.co/ASLP-lab/SongFormer/tree/a75880ed1b7375ac71860ec6c4fc9c899cf99515) uses the SongForm-HX eight-class mapping. DJ Pro feeds 24 kHz mono, uses 120-second context windows on CPU to bound attention memory and keeps the model's 30-second local windows. The frame clock is 25/3 Hz. Check boundaries around each two-minute join where the longer context restarts. The final interval ends at the decoded duration. [Paper](https://arxiv.org/abs/2510.02797) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## Which other tasks could benefit?

The stem tool uses HTDemucs. CUE-DETR was run separately for comparison. The other candidates below are research leads.

| Decision | Candidate and scope | Check before adopting |
|---|---|---|
| Locate mix-in and mix-out options | [CUE-DETR](https://github.com/ETH-DISCO/cue-detr) predicts candidate positions from mel spectrograms. | Merge nearby proposals on a verified grid. Score the top few against independent DJ marks for this exact edition, including which cues let B take over alone. |
| Cross-check SongFormer | [All-In-One](https://github.com/mir-aidj/all-in-one) analyzes separated tracks and predicts functional segments. | Mark a vocal radio edit, its extended mix and a long instrumental. Score boundary timing separately from label accuracy. |
| Decide whether two sustained parts can coexist | [BTC](https://github.com/jayg996/BTC-ISMIR19) estimates a chord timeline. [S-KEY](https://github.com/deezer/skey) estimates musical key. Its weights are limited to non-commercial research. | Compare chord changes on the pitched layers that remain after EQ. Judge the exposed bass note and vocal together. A global key prediction alone cannot resolve a clash in the last bar. |
| Locate lead-vocal collisions | [HTDemucs](https://github.com/facebookresearch/demucs) plus the existing aligned `--voices` check can isolate each singer. [Essentia voice/instrumental](https://essentia.upf.edu/models/classification-heads/voice_instrumental/voice_instrumental-discogs-effnet-1.json) can flag regions to inspect. | Annotate first and last syllables, spoken pickups, backing vocals and stem leakage. Measure missed overlaps and false alarms. A single mix-level voice score cannot distinguish two leads. |

Keep sample offsets, clipping, loudness, true peak, channel balance, mono loss and exported duration as direct measurements. Use a model to prioritize a passage for inspection when its musical role is unclear.

## Local comparison and limits

Beat This! 1.1.0, CPU, minimal postprocessing, `small0` and `final0` checkpoints. Input decoded to stereo 44.1 kHz, averaged and resampled to 22.05 kHz. Baseline used DJ Pro's librosa 1.0.1 tracker. Pair each event at most once in time order within ±70 ms, with a stricter ±20 ms check for beats. Pool hits across tracks. Compute F1 as `2 × hits / (reference count + prediction count)`. [Model, training exclusions and weight license](https://github.com/CPJKU/beat_this)

| Method | Disco beats ±70 ms | Disco beats ±20 ms | Disco downbeats ±70 ms | Remember grid ±70 ms | Remember grid ±20 ms |
|---|---:|---:|---:|---:|---:|
| librosa | 87.01% | 51.51% | unavailable | 40.94% | 3.28% |
| Beat This! small0 | 98.01% | 91.77% | 96.40% | 91.34% | 68.87% |
| Beat This! final0 | 97.79% | 84.18% | 96.51% | 91.51% | 70.51% |

- **Independent labels.** Use every disco path in [M-A-P GTZAN's beat test manifest](https://huggingface.co/datasets/m-a-p/GTZAN/blob/main/GTZANBeatTracking.test.jsonl). Match the 29 WAVs to `gtzan_disco_XXXXX.beats` in [Beat This! annotations on Zenodo](https://zenodo.org/records/13922116). Use all 1,787 timestamps for beats and the 445 labeled 1 for downbeats. This subset is small and genre-specific. The tiny differences between the learned models give little reason to prefer the larger checkpoint for routine CPU checks.
- **Production grid agreement.** The 25 isolated, tempo-adjusted decks of a one-hour remember mix supplied 9,016 scheduled pulses, including tempo ramps and quiet passages. Compare the grids before crossfades, counting the opening pre-roll once. The reference is an editing plan with potential phase errors. Treat this as a consistency check. Phrase accuracy and dancefloor response require separate evidence.
- **Candidate workload.** On those decks the original detector produced 317 changes. The same detector on small0 beats produced 359, of which 172 coincided with predicted downbeats. One deck had an empty shortlist. Keep the other candidates available.

## Why CUE-DETR needs a separate evaluation

The [EDM-CUE training split](https://huggingface.co/datasets/disco-eth/edm-cue) contains 4,609 entries. Counting the stored `beat_grid.bpm` values gives a median of 174 BPM, 4,000 entries at 170–175 and 346 at 124–140 inclusive. The metadata includes DJ cues and references to tracks. The supplied validation and test parquet files had identical SHA-256 digests in this snapshot. Count them once. [Paper](https://arxiv.org/abs/2407.06823)

Using the [released checkpoint](https://huggingface.co/disco-eth/cue-detr/tree/caca89ab48f3187a98beb0fdf782e7f0626dcad2) on the 25 decks yielded 99 proposals, 69 inside the region from beat index 4 inclusive to the fourth-last beat exclusive. Inputs used the authors' spectrogram and sliding windows with WAV decoding, batches of 12, sensitivity 0.9 and radius 16. The [example code](https://github.com/ETH-DISCO/cue-detr/blob/main/cue_points.py) passes that radius to peak finding on a sorted list of detections. Measure actual bar spacing separately. Nearby suggestions can refer to the same event.

For a fair comparison, have DJs mark acceptable entrance, handoff and exit windows on full, unseen versions before showing model suggestions. Include long intros, sparse breakdowns and vocal pickups. Compare equal-sized shortlists from both approaches by hit rate, coverage, duplicate cues and time spent correcting them. Keep alternate edits of the same recording together when splitting data.
