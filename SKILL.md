---
name: dj-pro
description: Plan, produce, master, and critique DJ mixes, from a two-track transition to a full set. Use for DJ sets from playlists or audio files, 4K YouTube videos with synchronized decks and mixer, track selection, cue sheets, beatmatching, phrasing, harmonic mixing, creative transitions, mashups, stem edits, timestamped mix reviews, researching DJ techniques, and studying published sets. Covers Spanish remember, eurodance, mákina, trance, techno, house, and open format. Respond in the user's language.
---

# DJ Pro

Decide what the listener gains from hearing these records together. Give each passage a clear focal point. Pick the simplest move that delivers the intended effect.

## Establish the brief

- Identify the requested outcome. For a mix, deliver playable audio. For a cue sheet, provide actionable timings. For an opinion, leave the recording intact. For a revision, keep the previous version and verify the replacement.
- Establish duration, room, audience, time slot, style, must-plays, exclusions, source restrictions, playback system, and output format. Infer reasonable defaults. Ask only for missing information that would materially change the result.
- For two records, design the handoff and its aftermath. For a full set, work in chapters and assess the complete arc. For an existing recording, start with the delivered file, [quality control](references/quality-control.md) and [timestamped handoff annotation](references/set-studies.md#annotate-a-handoff-without-guessing-the-controls).
- Resolve paths relative to this skill. Follow the [audio tools and cue plan](references/tools.md) for setup and commands. Work in a fresh session directory outside the skill. Keep sources, stems, intermediates, and deliverables separate.

## Make musical decisions

1. **Check the crate.** Verify playlist coverage, versions, provenance, and source quality. Secure the opening, peaks, and closer before building around them. Follow [track selection](references/track-selection.md).
2. **Choose a direction.** Describe what the listener should remember. Work backward from a few arrivals, leave room for recovery, and budget the closing phrase and tail. For live sets, name a signal to watch and a second route if the room changes. Use [musical direction and crowd reading](references/musical-direction.md) and [energy management](references/energy-management.md).
3. **Read the relevant scene guide.** Choose [Spanish remember](references/genres/remember.md), [techno](references/genres/techno.md), [house](references/genres/house.md), [trance](references/genres/trance.md), or [open format](references/genres/open-format.md). Use the user's taste, actual versions, and time slot to decide which advice applies.
4. **Use a reference to make a choice.** Consult the [listening notes](references/listening-notes.md) for a similar musical problem. For a specific DJ, era or programming approach, use the [set studies and scene archives](references/set-studies.md). For new techniques and further sources, use the [book selection and research method](references/dj-library.md). Identify the cue, intended effect and a condition that would change the decision. Try the alternatives on the current records.
5. **Map the records.** Mark the first downbeat, drift, phrase boundaries, vocal pickups, bass pattern, hook, and local key changes. Check estimates against the recording. See [beatmatching](references/beatmatching.md), [phrasing](references/phrasing.md), and [harmonic mixing](references/harmonic-mixing.md). For exposed 4/4 handoffs, use `detect_phrases.py TRACK --hierarchy --songformer` when installed. Compare the [phrase and section maps](references/music-models.md) with the actual kick return and vocal pickup. Recount across any grid gaps before committing a cue.
6. **Design each handoff.** Decide who owns the vocal, low end, and lead at each stage. Pick the moment the crowd recognizes the incoming record. Choose a [transition technique](references/transition-techniques.md) and justify its duration musically. Compare recent handoffs for repetition in both timing and outcome.
7. **Develop a signature moment.** Use the [mashups, edits and arrangements](references/creative-mashups.md) to build a conversation, tease, or reprise when the material supports it. Check the actual deck count, reload time and recovery cue. Compare the idea with a stripped-back version at equal loudness.

## Produce and verify

- For a visual replay, interactive booth or DJM-V10 performance, use the [booth workflow](references/booth.md) from the first edit. Write the channel moves into the cue plan as you mix. Export the audio and player together with `export_booth.py`. Check the recorded controls, meter levels and sound before, during and after a handoff, including a backward seek. Label a reconstruction from a finished mix as an interpretation.

- For booth videos and YouTube sets, default to the [fixed 4K export](references/booth.md#4k-video). Keep both CDJ-3000s and the original six-channel DJM-V10 fully visible throughout. Use `--video-4k` for new mixes or `export_video.py` for existing booth folders. Inspect a decoded frame at native size for legible labels and check the audio and chapter times before delivery.

- When an estimate or a published statistic drives an edit, check the [mix research and diagnostic examples](references/mix-research.md) for assumptions, counterexamples and ways to verify it.
- Render the most exposed transitions first, including a phrase on both sides. Check each deck and the sum. Fix overlapping lyrics, drift, bass holes, and artifacts at their source. Assemble the full set and apply [audio engineering](references/audio-engineering.md).
- Decode the entire export. Inspect difficult moments against the sources and premaster. Use the [review rubric](references/quality-control.md). Correct confirmed defects within scope and verify the new file. When asked for independent reviews, give each reviewer the same version and brief without suggesting diagnoses.
- Link the requested deliverables. Report decoded duration, format, chapters where available, and a few meaningful timestamps. Disclose incomplete coverage, source limitations, significant artistic assumptions, and outstanding checks.
- Distinguish measurements, musical inferences, and direct listening. Claim a listening judgment only for audio actually heard. Rank review findings by impact, give evidence and remedies, and identify what to keep. Attribute reviews to the exact version assessed.
