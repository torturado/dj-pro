import {
  readFileSync,
  writeFileSync,
  openSync,
  writeSync,
  closeSync,
} from "node:fs";
import { Mixer } from "./engine";
import { block, meterRate, rate } from "./model";
import { schema, validate } from "./schema";
import type { Session } from "./model";
import { join } from "node:path";

const folder = process.argv[2];
const manifest = join(folder, "performance.json");
const session: Session = schema.parse(
  JSON.parse(readFileSync(manifest, "utf8")),
);
validate(session);
const total = Math.round(session.duration * rate);
const meterFrames = Math.ceil((total * meterRate) / rate);
const meters = Buffer.alloc(meterFrames * 8);
const overview = Buffer.alloc(meterFrames);
const pcm: Array<Int16Array> = [];
const empty = new Int16Array();
const mixer = new Mixer(session, pcm);
const fd = openSync(join(folder, "mix.f32"), "wx");
const output = new Float32Array(2 * block);
const left = new Float32Array(block),
  right = new Float32Array(block);
let maximum = 0;
for (let f = 0; f < total; f += block) {
  const count = Math.min(block, total - f);
  for (const [index, c] of session.clips.entries()) {
    const start = Math.round(c.at * rate);
    if (start >= f + count) {
      continue;
    }
    if (Math.round((c.at + c.duration * c.repeat) * rate) <= f) {
      if (pcm[index]?.length) {
        pcm[index] = empty;
      }
    } else if (!pcm[index]) {
      const file = readFileSync(join(folder, c.file));
      const data = new Int16Array(
        file.buffer,
        file.byteOffset,
        file.byteLength / 2,
      );
      pcm[index] = data;
      const wave = Buffer.alloc(
        Math.ceil(((data.length / 2) * meterRate) / rate),
      );
      for (let i = 0; i < data.length; i += 2) {
        const bin = Math.floor((i * 0.5 * meterRate) / rate);
        wave[bin] = Math.max(
          wave[bin],
          Math.round(
            (Math.max(Math.abs(data[i]), Math.abs(data[i + 1])) * 255) / 32_768,
          ),
        );
      }
      c.wave = wave.toString("base64");
    }
  }
  mixer.process(left.subarray(0, count), right.subarray(0, count));
  for (let i = 0; i < count; i++) {
    output[2 * i] = left[i];
    output[2 * i + 1] = right[i];
    maximum = Math.max(maximum, Math.abs(left[i]), Math.abs(right[i]));
  }
  writeSync(fd, Buffer.from(output.buffer, 0, 8 * count));
  const slot = Math.floor((f * meterRate) / rate);
  if (
    Math.floor(((f + count) * meterRate) / rate) !== slot ||
    f + count === total
  ) {
    const peaks = mixer.levels();
    for (let i = 0; i < 8; i++) {
      meters[8 * slot + i] = Math.min(
        255,
        Math.round(255 * Math.sqrt(peaks[i] / 2)),
      );
    }
    overview[slot] = Math.min(
      255,
      Math.round(Math.max(peaks[6], peaks[7]) * 255),
    );
  }
}
closeSync(fd);
if (!Number.isFinite(maximum) || maximum === 0) {
  throw Error("Master silencioso o no finito");
}
session.meters = meters.toString("base64");
session.overview = overview.toString("base64");
writeFileSync(manifest, JSON.stringify(session));
process.stdout.write(
  "Sample peak (dBFS) " + (20 * Math.log10(maximum)).toFixed(2) + "\n",
);
