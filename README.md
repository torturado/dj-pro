# DJ Pro

An agent skill for planning, mixing, and reviewing DJ sets. It pairs a collection of DJ listening notes with local audio tools for cueing, stem separation, rendering, and quality checks.

[![DJM-V10 replay showing the bass handoff from channel 3 to channel 4 as the crossfader moves right](assets/djm-v10.gif)](references/booth.md)

**What would make you leave three beats of silence in a mix?** Count back from the returning kick. If the record sets up a stop and the next one lands exactly where the room expects it, let the silence do its job. If two edits accidentally leave a gap, try the incoming club intro a bar earlier. A meter will flag both.

That distinction is the kind of musical judgment this project collects. [Read the listening notes](references/listening-notes.md) · [Contribute a reference](https://github.com/torturado/dj-pro/issues/new?template=listening-note.yml)

## Share what you hear

DJs, selectors, dancers, engineers, and collectors can contribute without writing code. Pick a moment in a set. Tell us where to listen, what changes, why it works in that room, and when you would do the opposite. A counterexample to an existing note is especially welcome.

- [Submit a listening note](https://github.com/torturado/dj-pro/issues/new?template=listening-note.yml) in your own words. Include a public source and timestamp when citing a performance.
- [Edit a reference](references/) to document a local scene, a transition, a mistake, or a judgment call.
- [Read the contribution guide](CONTRIBUTING.md) for a worked example, credit, and review criteria.

## Explore the collection

| Question | References |
|---|---|
| Which record should come next? | [Musical direction and reading the floor](references/musical-direction.md) · [Selection](references/track-selection.md) · [Energy](references/energy-management.md) |
| What does this room expect? | [Spanish remember](references/genres/remember.md) · [House](references/genres/house.md) · [Techno](references/genres/techno.md) · [Trance](references/genres/trance.md) · [Open format](references/genres/open-format.md) |
| Where can I study real sets and techniques? | [Set studies and scene archives](references/set-studies.md) · [Books and practice sources](references/dj-library.md) · [Mix research](references/mix-research.md) |
| Where should the next record enter? | [Timing](references/beatmatching.md) · [Phrasing](references/phrasing.md) · [Harmony](references/harmonic-mixing.md) · [Specialist models and benchmarks](references/music-models.md) |
| Which move serves the music? | [Listening notes](references/listening-notes.md) · [31 transitions](references/transition-techniques.md) · [Mashup case studies and arrangements](references/creative-mashups.md) |
| Will the mix translate to a club system? | [Engineering](references/audio-engineering.md) · [Review rubric](references/quality-control.md) |
| How can I see and take over the mix? | [Six-channel DJM-V10 booth, replay and automation](references/booth.md) |
| How do I export a YouTube set? | [Fixed 4K booth video with synchronized controls and chapters](references/booth.md#4k-video) |

## Install

For an agent that discovers skills in `~/.agents/skills`, clone the repository into that directory. Open a new session and invoke `$dj-pro`. Other skill hosts can load [SKILL.md](SKILL.md) with its sibling directories.

```bash
git clone https://github.com/torturado/dj-pro.git "$HOME/.agents/skills/dj-pro"
```

Planning and reading the guides work immediately. For audio production, follow the [tool setup and 48-second example](references/tools.md). The scripts use Python 3.12, FFmpeg, ffprobe, and Rubber Band 3. Demucs is optional for stems. Provide local audio for rendering. A playlist link can help identify recordings and versions.

## Try it

> Use $dj-pro to mix these two tracks and export the DJM-V10 booth. Give the vocal its own channel, mark the bass handoff and let me take over the controls in the browser.

> Use $dj-pro to plan a Spanish remember set for a late slot. Here is my crate. Give me two possible routes into the last anthem and explain which you would take.

> Use $dj-pro to mix these two WAVs. Protect the vocal pickup. Compare a percussion bridge with a long blend and render the stronger version.

> Use $dj-pro to turn these three hooks into a live edit on two decks. Mark the reload window and give me a way out if the crowd starts singing through the planned cut.

> Use $dj-pro to audit this mix for mono playback. Give me timestamps and distinguish what you measured from what you heard.

The agent reads relevant references when working on a request. Accepted contributions become available to users when they update their checkout.

## Licensing

Guides and listening notes are licensed under **CC BY 4.0**. Code and configuration are licensed under **MIT**. See [licensing and attribution](LICENSE.md).
