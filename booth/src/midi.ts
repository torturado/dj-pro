import { controls, clamp } from "./model";
import type { State } from "./model";

// Virtual control mapping. Each strip has its own MIDI channel. Global controls use 7.
const keys = Object.keys(controls);
const strip = keys.filter((k) => k.startsWith("ch1.")).map((k) => k.slice(4));
const global = keys.filter((k) => !k.startsWith("ch"));
export class Midi {
  port?: MIDIOutput;
  running = false;
  private previous: State = {};
  private next = 0;
  connect(port?: MIDIOutput) {
    if (this.running) {
      this.startStop();
    }
    this.port = port;
    this.previous = {};
  }
  startStop() {
    if (!this.port) {
      return;
    }
    this.running = !this.running;
    this.port.send([this.running ? 0xfa : 0xfc]);
    this.next = performance.now();
  }
  tick(s: State, bpm: number) {
    const output = this.port;
    if (!output || output.state !== "connected") {
      return;
    }
    if (this.running) {
      const now = performance.now();
      this.next = Math.max(this.next, now);
      while (this.next < now + 40) {
        output.send([0xf8], this.next);
        this.next += 60_000 / (24 * bpm);
      }
    }
    for (const id of keys) {
      const spec = controls[id];
      const value = Math.round(
        127 * clamp((s[id] - spec.min) / (spec.max - spec.min)),
      );
      if (value === this.previous[id]) {
        continue;
      }
      this.previous[id] = value;
      const ch = id.startsWith("ch") ? Number(id[2]) : 7;
      const cc = ch === 7 ? global.indexOf(id) : strip.indexOf(id.slice(4));
      output.send([0xb0 + ch - 1, 16 + cc, value]);
    }
  }
}
