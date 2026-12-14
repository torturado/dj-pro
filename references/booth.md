# DJM-V10 booth replay

Write the moves while arranging the audio. The renderer and the browser read the same control lanes. A transition label is a bookmark. To make an audible bass swap, schedule the two EQ moves on the actual channels. An existing stereo master alone cannot establish fader positions, send levels or headphone cues.

## Build and export

Use the [audio environment](tools.md#setup) and a recent Node.js with pnpm, curl and ImageMagick 7. Build once per checkout and after editing the booth.

```bash
S="$HOME/.agents/skills/dj-pro/scripts"
P="$HOME/.local/share/dj-pro/venv/bin/python"
pnpm --dir "$S/../booth" install --frozen-lockfile
pnpm --dir "$S/../booth" check
pnpm --dir "$S/../booth" lint
pnpm --dir "$S/../booth" build
```

In a session directory, save this as `booth.json`. Use two local stereo tracks already on a 128 BPM grid, each with at least 30 seconds from its first downbeat. Pick a passage with active bass on B when its LOW opens. Leave space for the last echo.

```json
{
  "title": "Two decks at 128 BPM",
  "duration": 47,
  "chapters": [[0, "A"], [30, "B"]],
  "transitions": [
    {"at": 15, "bars": 8, "technique": "Entra B sin graves"},
    {"at": 28.125, "bars": 1, "technique": "Cambio de bajo"},
    {"at": 43.125, "technique": "Eco a tres cuartos"}
  ],
  "controls": {
    "master": -4, "bpm": 128, "target": 4, "effect": 1, "beat": 5,
    "depth": 0.45, "fx": [[0, 0], [43.125, 1], [45, 0]]
  },
  "clips": [
    {"deck": "A", "file": "A.wav", "at": 0, "duration": 30, "bpm": 128,
     "controls": {
       "low": [[28.125, 0, "gain"], [30, -90]],
       "fader": [[28.125, 1], [30, 0]]
     }},
    {"deck": "B", "file": "B.wav", "at": 15, "duration": 30, "bpm": 128,
     "controls": {
       "low": [[13.125, -90, "gain"], [15, 0]],
       "fader": [[0, 0, "smooth"], [12, 1], [28.125, 1], [29, 0]]
     }}
  ]
}
```

```bash
"$P" -B "$S/export_booth.py" booth.json take-01 --portable
"$P" -B "$S/audit_session.py" take-01/session.mp3 --plan booth.json
```

Open `take-01/Cabina.html` in desktop Chromium. Each export needs a fresh directory. Extend the plan with more clips, curves and cues and export the next take. The first export downloads two official panel photographs, checks their SHA-256 digests and keeps resized copies under `~/.local/share/dj-pro/panels`. The built player works offline.

- **Short demo.** `--portable` embeds the master, performance, panels and isolated inputs in the HTML. Anyone receiving it can extract the audio, including stems.
- **Long set.** Omit `--portable`. Keep the HTML beside `session.mp3` for direct replay. For manual mixing, use **Abrir** to select `performance.json`, `session.mp3` and every `input-*.s16` together. The importer checks the file digests. Budget 635 MB per hour of summed clip lengths for the stereo inputs, plus the master and scratch space. Manual mixing loads the inputs into memory. For low-memory devices export shorter sections.
- **Reproduction.** Keep the original plan, edits and source files for future renders. The exported performance references prepared PCM. Use the same export's master for replay. To hear a change to the plan, render again.

## 4K video

The fixed wide shot shows both players and all six channel strips for the entire performance. It uses the original 3300-pixel panel photos, rotates the photographed knobs and moves the fader caps along their rails. The two players follow the same initial channel selection as the interactive booth. The video reads the performance clock, channel automation, effects, waveform data and meters from the export.

Build the booth as above. Video rendering also needs a C++17 compiler, pkg-config, development files for Cairo, libswscale, x264 and json-c, and FFmpeg with the `setts` bitstream filter. Use a destination with space for both the encoded parts and the MP4. The example commands below use the `P` and `S` variables from the setup section.

For a new cue plan, include the MP4 in the same export.

```bash
"$P" -B "$S/export_booth.py" booth.json take-4k --video-4k
```

For a previous export, point the renderer at the folder containing `performance.json`, `session.mp3` and every `input-*.s16`. Choose a fresh MP4 path, including a different drive if needed.

```bash
"$P" -B "$S/export_video.py" take-01 set-4k.mp4
```

The first command creates `take-4k/session-4k.mp4`. Both paths encode 3840 × 2160 at 25 fps with H.264, BT.709 and stereo AAC at 48 kHz from the mastered MP3. Chapters come from that MP3. Check a transition at 100% scale, follow the two meters and faders through the handoff, and decode the whole file.

```bash
ffmpeg -v error -xerror -i take-4k/session-4k.mp4 -map 0:v:0 -map 0:a:0 -f null -
```

## Control lanes

Inspect `booth/dist/controls.json` for every accepted ID, range, label, initial value and ordered list of choices. The build generates the catalog from the mixer registry. Choices use zero-based integer indices. A lane is a number or a nonempty array of strictly increasing `[second, value, shape?]` points. A shape applies to the segment **leaving** that point. The default is linear in the displayed unit. Use `smooth` for an eased sweep, `step` for a hold or `gain` to interpolate a dB control in linear amplitude. Switches always step. Endpoints hold. A value of −90 dB denotes a kill on controls that support it.

- Top-level `controls` use seconds from session start, e.g. `"ch3.low": [[0,0],[24,-90]]`. Clip `controls` use seconds from the clip start and repeat with the clip. Local controls omit the prefix. Choose a single owner per control. A physical strip holds its last setting across reloads. Set every reused EQ, send and assignment explicitly for the next track. The default clip fader is 1 unless assigned globally.
- Supply `channel` 1–6 or `deck` A/B for CH 3/4. Use `name`, performed `bpm`, `key` and `stem` for display. Give simultaneous layers separate channels. A clip's `input` identifies its source, default 2 (Digital). Match `chN.input` to that index when using a different source. Overlapping inputs on one strip require separate input indices and exclusively global strip controls. CH 2 and 5 reserve index 4 for Multi I/O.
- Source timing, pitch, reverse, width, mono bass, edge and anchor edits follow the [cue plan](tools.md#write-the-cue-plan). Audio is prepared before the mixer. For simple plans `gain` maps to the linear channel fader up to 0 dB, `mid` drives both mids and `low` and `high` map directly. Use trim for boost. The V10 middle bands stop at −26 dB. Adapt deeper three-band cuts to the available controls.
- `assign` 0/1/2 selects A/Thru/B. `cross` runs from −1 to +1. `filter` on the mixer selects Off/LPF/HPF. The strip's `filter` or `masterFilter` sets the amount. `send` on the mixer selects Off/Short Delay/Long Delay/Dub Echo/Reverb. A strip's `send` feeds the bus after the fader and crossfader. Set `return` and `returnLevel` for Master Mix or select the return as an input on a free strip.
- Beat FX use `target` 0 for master, 1–6 for a channel or 7 for mic. Set `effect`, `beat`, `depth`, `fxLow/Mid/High` and automate `fx` to engage. `time` 0 follows the beat selection. Positive values set milliseconds within the effect's range, reverb or shimmer level 1–100, or pitch ratio 50–200 where 100 is unity. Specify `bpm` globally to control the clock through gaps. Auto follows supplied clip BPM, default 120. Quantize uses a beat grid anchored at the clip start.
- Optional clips with `port` feed virtual mic1, mic2, ext1, ext2, multi or link inputs. Supply a prerecorded return for external devices. Activate the corresponding routing on the mixer. Port clips use global controls.

## Operating the player

**Cabina** shows two CDJ-3000 panels around the mixer. Select an individual device to enlarge it. Assign the visible players to any two channels. Use the transport, waveform or transition list to seek. Space toggles playback and arrows skip five seconds when focus is outside a control.

**Mezclar** takes over at the playhead with a Web Audio mixer. Drag knobs vertically, use the arrows or hold Shift for fine adjustment. A blue outline marks manual control. Double-click to return a control to automation. Reset restores the whole panel. Cycle through Master, Cue A, Cue B, Booth, Send and Multi to hear individual routes. The gear on the Beat FX screen opens curves, balance, master, booth and mic options. **Volver al replay** resumes the mastered recording.

## Coverage and limits

The [DJM-V10 manual DRI1643-C](https://downloads.support.alphatheta.com/manuals/dj-mixers/DJM-V10/DJM-V10_DRI1643C_manual.pdf) defines the panel and routing reference. Photographs belong to their respective owners. [DJM-V10](https://www.pioneerdj.com/en/product/mixer/djm-v10/black/overview/) · [CDJ-3000](https://www.pioneerdj.com/en/product/player/cdj-3000/black/overview/)

| Manual section | Browser behavior |
|---|---|
| Audio output, curves, master isolator, headphones, booth, mic and filters, pp. 26–43 | Six strips, compression, four EQ bands, filter, two cue buses, pre-EQ A, mono split A, channel and crossfader curves, isolator, balance, two mic inputs and talk-over. One monitored stereo pair at a time. |
| Send, Multi I/O, block diagram, pp. 44–55 and 84 | Four internal send effects, two external returns, Master Mix, return channels and virtual insert or CH 2/5. Physical converters, phono preamps and USB connections are outside the emulation. |
| Beat FX, pp. 56–66 | All 14 effect types process audio. Algorithms, timing limits, X-Pad mapping, EQ, compressor and limiter responses approximate the hardware. Beat FX on a channel use a post-fader insert. |
| MIDI and settings, pp. 67–79 | Web MIDI output with permission. Start/Stop and 24 clocks per beat. Control changes start at CC 16 in catalog order on channels 1–6 per strip and 7 for global controls. This is a custom map. Selected utility settings are available. Firmware, saved device profiles, driver utilities, physical recording outputs and Pro DJ Link are outside the player. |
| Players | Waveform seek, transport, jog position, beat jumps, hot cues, loop, slip, reverse and tempo on scheduled clips. Source preparation is baked in. Tempo display uses the average source-to-output ratio for anchored edits. Browsing a media library, scratching and full CDJ firmware are outside the template. |

Replay follows the MP3 clock. Mixer automation runs at 44.1 kHz in blocks of up to 128 samples. Eight peak streams at 50 Hz come from the six pre-fader strips and the stereo master before output attenuation and final mastering. The browser refresh rate and audio device affect visible timing. In live mode the same engine runs before the MP3 mastering stage, with a final safety clamp. Seeking there clears effect buffers and local deck gestures. Use replay to check an existing echo tail. Verify critical cues in both modes and listen for audible artifacts before judging a set.
