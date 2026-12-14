import { closeSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { effectTime, parameter } from "./effects";
import {
  activeBpm,
  atTime,
  beatNames,
  controls,
  effects,
  initialChannels,
  loaded,
  local,
  meterRate,
  rate,
} from "./model";
import { schema, validate } from "./schema";

const [, , manifest, partSize] = process.argv;
const session = schema.parse(JSON.parse(readFileSync(manifest, "utf8")));
validate(session);
const channels = initialChannels(session);
const levels = Buffer.from(session.meters, "base64");
const samples = Math.round(session.duration * rate);
if (levels.length !== 8 * Math.ceil((samples * meterRate) / rate)) {
  throw Error(
    "Incomplete meter data. Export the booth before rendering video.",
  );
}

const fps = meterRate / 2;
const count = Math.ceil((samples * fps) / rate);
const part = Number(partSize);
if (!Number.isSafeInteger(part) || part < 1) {
  throw Error("Expected a positive part length in frames.");
}
const starts = session.clips.filter((c) => !c.port && !c.stem).map((c) => c.at);
writeFileSync(
  "session.json",
  JSON.stringify({
    title: session.title,
    duration: session.duration,
    count,
    fps,
    starts,
  }),
);

for (let start = 0; start < count; start += part) {
  const fd = openSync(start + ".jsonl", "wx");
  try {
    for (let frame = start; frame < Math.min(start + part, count); frame++) {
      const now = frame / fps;
      const state = atTime(session, now);
      const bpm = activeBpm(session, now, state);
      const decks = channels.map((channel) => {
        const clip = loaded({ session, now, state }, channel);
        const pos = clip ? local(clip, now) : -1;
        const position =
          pos >= 0 ? pos : clip && now >= clip.at ? clip.duration : 0;
        return {
          channel,
          file: clip?.file ?? "",
          title: clip?.name ?? "",
          note: clip?.stem || clip?.key || "",
          length: clip?.duration ?? 1,
          bpm: clip?.bpm ?? bpm,
          position,
          status: !clip ? "" : pos >= 0 ? "PLAY" : position ? "END" : "CUE",
          fader: state["ch" + channel + ".fader"],
        };
      });
      const peaks = Array.from({ length: 8 }, (_, i) => {
        const slot = frame * 16 + i;
        const peak = Math.max(levels[slot], levels[slot + 8] ?? 0) / 255;
        return 2 * peak * peak;
      });
      const data = {
        state,
        decks,
        peaks,
        bpm,
        effect: effects[state.effect].toUpperCase(),
        beat: beatNames[state.beat],
        target: controls.target.options?.[state.target] ?? "",
        time: effectTime(state.effect, parameter(state, bpm)),
      };
      writeFileSync(fd, JSON.stringify(data) + "\n");
    }
  } finally {
    closeSync(fd);
  }
}
