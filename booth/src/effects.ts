import { beats, clamp, rate } from "./model";
import type { State } from "./model";

// Complementary low-pass sections. The residual bands sum to the input at unity.
class Pole {
  a = 0;
  b = 0;
  step(x: number, k: number) {
    this.a += k * (x - this.a);
    this.b += k * (this.a - this.b);
    return this.b;
  }
}
const cutoff = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate);
const bass = cutoff(200),
  middle = cutoff(700),
  treble = cutoff(2000);
export class Equalizer {
  private low = new Pole();
  private mid = new Pole();
  private high = new Pole();
  private filterLow = 0;
  private filterBand = 0;
  process(x: number, l: number, lm: number, hm: number, h: number) {
    const a = this.low.step(x, bass);
    const b = this.mid.step(x, middle);
    const c = this.high.step(x, treble);
    return a * l + (b - a) * lm + (c - b) * hm + (x - c) * h;
  }
  // Topology-preserving state variable filter, with shared resonance.
  filter(x: number, g: number, q: number, high: boolean) {
    if (g === 0) {
      return x;
    }
    const band =
      (this.filterBand + g * (x - this.filterLow)) / (1 + g * (g + q));
    const low = this.filterLow + g * band;
    this.filterBand = 2 * band - this.filterBand;
    this.filterLow = 2 * low - this.filterLow;
    return high ? x - q * band - low : low;
  }
}
class Delay {
  data: Float32Array;
  index = 0;
  available = 0;
  constructor(n: number) {
    this.data = new Float32Array(n);
  }
  read(age: number) {
    const data = this.data;
    if (this.available < age) {
      return 0;
    }
    let p = this.index - clamp(age, 1, data.length - 1);
    if (p < 0) {
      p += data.length;
    }
    const i = Math.floor(p);
    return data[i] + (data[(i + 1) % data.length] - data[i]) * (p - i);
  }
  write(x: number) {
    this.data[this.index] = clamp(x, -8, 8);
    this.index = (this.index + 1) % this.data.length;
    this.available++;
  }
}
class Room {
  private lines: Array<Delay>;
  constructor(side: number) {
    this.lines = [1307, 1583, 1823, 2017, 2237, 2441].map(
      (n) => new Delay(n + side * 47),
    );
  }
  reset() {
    for (const line of this.lines) {
      line.available = 0;
    }
  }
  process(x: number, size: number, decay: number) {
    let out = 0;
    for (const line of this.lines) {
      const delayed = line.read((line.data.length - 1) * (0.35 + size * 0.65));
      line.write(x + delayed * (0.43 + 0.52 * decay));
      out += delayed;
    }
    return out * 0.22;
  }
}
export class Send {
  private previous = 0;
  private line = new Delay(rate * 3);
  private room: Room;
  private tone = new Pole();
  constructor(side: number) {
    this.room = new Room(side);
  }
  process(x: number, s: State) {
    if (s.send !== this.previous) {
      this.previous = s.send;
      this.line.available = 0;
      this.room.reset();
      this.tone.a = this.tone.b = 0;
    }
    if (!s.send) {
      return 0;
    }
    let wet: number;
    if (s.send === 4) {
      wet = this.room.process(x, s.size, s.sendTime);
    } else {
      const ms = [
        0,
        5 + 195 * s.sendTime,
        150 + 1850 * s.sendTime,
        70 + 930 * s.sendTime,
      ][s.send];
      wet = this.line.read((ms * rate) / 1000);
      const feedback = wet * s.size * 0.93;
      this.line.write(
        x + (s.send === 3 ? Math.tanh(1.7 * feedback) * 0.64 : feedback),
      );
    }
    const low = this.tone.step(wet, 0.16);
    return (
      low * Math.min(1, 2 - 2 * s.tone) + (wet - low) * Math.min(1, 2 * s.tone)
    );
  }
}
export function parameterLimit(effect: number) {
  if (effect === 5 || effect === 6) {
    return 100;
  }
  if (effect === 12) {
    return 200;
  }
  if (effect >= 7 && effect <= 9) {
    return 32_000;
  }
  return effect === 10 ? 16_000 : 4000;
}
export function parameter(s: State, bpm: number) {
  const beat = beats[s.beat];
  if (s.effect === 5 || s.effect === 6) {
    return clamp(s.time || beat * 40, 1, 100);
  }
  if (s.effect === 12) {
    return clamp(s.time || beat * 100, 50, 200);
  }
  const fraction = Math.min(s.effect >= 7 && s.effect <= 9 ? 64 : 16, beat);
  return clamp(
    s.time || (60_000 * fraction) / bpm,
    s.effect <= 1 ? 1 : 10,
    parameterLimit(s.effect),
  );
}
export function period(s: State, bpm: number) {
  return parameter(s, bpm) / 1000;
}
export class BeatFX {
  private bank = new Equalizer();
  private line = new Delay(4 * rate + 2);
  private room: Room;
  private tone = new Pole();
  private phaser = new Float32Array(6);
  private pitchPhase = 0;
  private phase = 0;
  private elapsed = 0;
  private running = false;
  private lastEffect = -1;
  private start = 0;
  private side: number;
  feedback = 0;
  constructor(side: number) {
    this.side = side;
    this.room = new Room(side);
  }
  private pitch(ratio: number) {
    const span = rate * 0.042;
    this.pitchPhase = (this.pitchPhase + (1 - ratio) / span + 1) % 1;
    const a = this.pitchPhase,
      b = (a + 0.5) % 1;
    const w = Math.sin(Math.PI * a) ** 2;
    return (
      w * this.line.read(a * span + 1) + (1 - w) * this.line.read(b * span + 1)
    );
  }
  process(x: number, s: State, seconds: number, other: number) {
    const type = s.effect;
    const length = clamp(seconds * rate, 1, 4 * rate);
    const depth = s.depth;
    const on = !!s.fx;
    if (this.lastEffect !== type) {
      this.line.available = 0;
      this.room.reset();
      this.feedback = 0;
      this.tone.a = this.tone.b = 0;
    }
    if (this.lastEffect !== type || (on && !this.running)) {
      this.phase = 0;
      this.elapsed = 0;
      this.start = this.line.index;
      this.lastEffect = type;
    }
    if (!on && (type === 4 || type >= 7)) {
      this.elapsed = 0;
    }
    this.running = on;
    if (!on && this.elapsed === 0) {
      return x;
    }
    const input = this.bank.process(x, s.fxLow, s.fxMid, s.fxMid, s.fxHigh);
    const dry = on ? input : 0;
    const lfo = (1 - Math.cos(2 * Math.PI * this.phase)) * 0.5;
    this.phase = (this.phase + 1 / Math.max(1, seconds * rate)) % 1;
    this.elapsed++;
    let wet = 0,
      write = dry,
      additive = false;
    switch (type) {
      case 0:
      case 1:
      case 2:
      case 3: {
        const echo = this.line.read(length);
        this.feedback = echo;
        if (type === 2) {
          write =
            (this.side ? 0 : dry) +
            other * (this.side ? 1 : 0.2 + 0.66 * depth);
        } else if (type === 1) {
          write += echo * (0.23 + 0.6 * depth);
        } else if (type === 3) {
          write += this.tone.step(echo, 0.42) * 0.78;
        }
        wet =
          type === 3 ? this.room.process(echo, 0.38, 0.32) + echo * 0.55 : echo;
        additive = true;
        break;
      }
      case 4:
      case 11: {
        const cycle = Math.round(length);
        const index = (this.elapsed - 1) % cycle;
        if (this.elapsed <= cycle) {
          wet = dry;
        } else {
          wet = this.line.data[(this.start + index) % this.line.data.length];
        }
        if (type === 4) {
          wet *= Math.pow(
            0.55 + 0.45 * depth,
            Math.floor((this.elapsed - 1) / cycle),
          );
          additive = true;
        }
        if (this.elapsed > cycle) {
          return on ? x + depth * (wet - (additive ? 0 : input)) : x;
        }
        break;
      }
      case 5:
      case 6: {
        const room = seconds * 10;
        wet = this.room.process(dry, room, room);
        if (type === 6) {
          write = wet;
          wet = wet * 0.5 + this.pitch(2) * 0.75;
        }
        additive = true;
        break;
      }
      case 7:
        wet = this.line.read(25 + 185 * lfo);
        write += wet * 0.52;
        wet = 0.6 * (dry + wet);
        break;
      case 8: {
        const a = 0.1 + 0.85 * lfo;
        wet = dry;
        for (let i = 0; i < this.phaser.length; i++) {
          const y = this.phaser[i] - a * wet;
          this.phaser[i] = wet + a * y;
          wet = y;
        }
        wet = 0.5 * (dry + wet);
        break;
      }
      case 9:
        wet = this.tone.step(dry, 0.005 + 0.8 * lfo ** 2);
        break;
      case 10:
        wet = this.phase < 0.5 ? dry : 0;
        break;
      case 12:
        wet = this.pitch(seconds * 10);
        break;
      case 13:
        wet =
          this.elapsed >= length
            ? 0
            : this.line.read((0.5 * this.elapsed * this.elapsed) / length);
        break;
    }
    this.line.write(write);
    return additive ? x + wet * depth : on ? x + (wet - input) * depth : x;
  }
}

export function effectTime(type: number, v: number) {
  if (type === 12) {
    return (v >= 100 ? "+" : "") + Math.round(v - 100) + " %";
  }
  return Math.round(v) + (type === 5 || type === 6 ? " %" : " ms");
}
