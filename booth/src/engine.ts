import { BeatFX, Equalizer, Send, period } from "./effects";
import { activeBpm, atTime, channels, clamp, gain, rate } from "./model";
import type { Session, State } from "./model";

export function channelGain(fader: number, curve: number) {
  return fader ** [2, 1, 0.5][curve];
}
export function crossGain(assign: number, s: State) {
  if (assign === 1) {
    return 1;
  }
  const x = (1 + (assign === 0 ? -s.cross : s.cross)) / 2;
  if (s.crossCurve === 0) {
    return x;
  }
  return s.crossCurve === 1 ? Math.sin((x * Math.PI) / 2) : Math.min(1, x * 24);
}
export type Monitor = "Master" | "A" | "B" | "Booth" | "Send" | "Multi";
export interface DeckAction {
  channel: number;
  action: "play" | "seek" | "rate" | "loop" | "reverse" | "cue" | "slip";
  value: number;
}
export class Source {
  index = -1;
  position = 0;
  speed = 1;
  paused = false;
  loop = 0;
  loopStart = 0;
  reverse = false;
  slip = false;
  manual = false;
  action(event: DeckAction) {
    this.manual = true;
    switch (event.action) {
      case "play":
        this.paused = !this.paused;
        break;
      case "seek":
        this.position = event.value * rate;
        this.loop = 0;
        break;
      case "cue":
        this.position = event.value * rate;
        this.paused = true;
        this.loop = 0;
        break;
      case "rate":
        this.speed = event.value;
        break;
      case "loop":
        this.loop = event.value * rate;
        this.loopStart = this.position;
        break;
      case "reverse":
        this.reverse = !this.reverse;
        break;
      case "slip":
        this.slip = !this.slip;
        break;
    }
  }
}
function cutoff(s: State, amount: number) {
  return s.filter && amount
    ? Math.tan(
        (Math.PI * 20 * 950 ** (s.filter === 2 ? amount : 1 - amount)) / rate,
      )
    : 0;
}
class Strip {
  eq = [new Equalizer(), new Equalizer()];
  pre = 0;
  peak = 0;
  amplitude = 0;
  trim = 1;
  compression = 0;
  low = 1;
  loMid = 1;
  hiMid = 1;
  high = 1;
  filter = 0;
  level = 0;
  send = 0;
  cueA = false;
  cueB = false;
  input = 2;
  configure(n: number, s: State) {
    const prefix = "ch" + n + ".";
    this.input = s[prefix + "input"];
    this.trim = gain(s[prefix + "trim"]);
    this.compression = s[prefix + "comp"];
    this.low = gain(s[prefix + "low"]);
    this.loMid = gain(s[prefix + "loMid"]);
    this.hiMid = gain(s[prefix + "hiMid"]);
    this.high = gain(s[prefix + "high"]);
    const amount = s[prefix + "filter"];
    this.filter = cutoff(s, amount);
    this.level =
      channelGain(s[prefix + "fader"], s.curve) *
      crossGain(s[prefix + "assign"], s);
    this.send = s[prefix + "send"];
    this.cueA = !!s[prefix + "cueA"];
    this.cueB = !!s[prefix + "cueB"];
  }
  process(x: number, side: number, s: State) {
    let y = x * this.trim;
    const filter = this.eq[side];

    if (this.compression) {
      this.amplitude = Math.max(Math.abs(y), this.amplitude * 0.99985);
      y *=
        (1 + 1.6 * this.compression) /
        Math.max(1, this.amplitude * (1 + 7 * this.compression)) **
          (0.75 * this.compression);
    }
    this.pre = y;
    y = filter.process(y, this.low, this.loMid, this.hiMid, this.high);
    y = filter.filter(y, this.filter, 1.8 - 1.6 * s.resonance, s.filter === 2);

    return y;
  }
}
class Side {
  master = new Equalizer();
  booth = new Equalizer();
  mic = new Equalizer();
  effect: BeatFX;
  send: Send;
  constructor(side: number) {
    this.effect = new BeatFX(side);
    this.send = new Send(side);
  }
}
export class Mixer {
  strips = channels.map(() => new Strip());
  sides = [new Side(0), new Side(1)];
  sources = channels.map(() => new Source());
  masterPeaks = [0, 0];
  monitor: Monitor = "Master";
  overrides: State = {};
  frame = 0;
  private talk = 0;
  private ports: Record<string, number> = {};
  private samples = new Float32Array(2);
  private cues = new Float32Array(2);
  constructor(
    readonly session: Session,
    readonly pcm: Array<Int16Array>,
  ) {}
  levels() {
    const result = [...this.strips.map((c) => c.peak), ...this.masterPeaks];
    for (const strip of this.strips) {
      strip.peak = 0;
    }
    this.masterPeaks.fill(0);
    return result;
  }
  prepareSources(s = atTime(this.session, this.frame / rate, this.overrides)) {
    this.strips.forEach((strip, i) => strip.configure(i + 1, s));
    const t = this.frame / rate;
    for (const [i, strip] of this.strips.entries()) {
      const source = this.sources[i];
      const index = this.session.clips.findIndex(
        (c) =>
          !c.port &&
          c.channel === i + 1 &&
          c.input === strip.input &&
          this.frame >= Math.round(c.at * rate) &&
          this.frame < Math.round((c.at + c.repeat * c.duration) * rate),
      );
      if (index !== source.index) {
        this.sources[i] = new Source();
        this.sources[i].index = index;
      }
      const next = this.sources[i];
      if (index < 0) {
        continue;
      }
      const c = this.session.clips[index];
      if (!next.manual || (next.slip && !next.loop && !next.reverse)) {
        next.position =
          (this.frame - Math.round(c.at * rate)) % (this.pcm[index].length / 2);
      }
    }
    this.ports = {};
    this.session.clips.forEach((c, i) => {
      if (c.port && t >= c.at && t < c.at + c.duration * c.repeat) {
        this.ports[c.port] = i;
      }
    });
  }
  private port(id: string, side: number, offset: number) {
    const index = this.ports[id];
    if (index === undefined) {
      return 0;
    }
    const pcm = this.pcm[index];
    const at =
      this.frame + offset - Math.round(this.session.clips[index].at * rate);
    return (
      (pcm[(2 * at + side) % pcm.length] * this.session.clips[index].scale) /
      32_768
    );
  }
  private sample(i: number, side: number) {
    const source = this.sources[i];
    if (source.index < 0 || source.paused) {
      return 0;
    }
    const pcm = this.pcm[source.index];
    const f = Math.floor(source.position);
    const fraction = source.position - f;
    const a = pcm[2 * f + side] || 0;
    const b = pcm[2 * f + 2 + side] || 0;
    if (side) {
      source.position += source.reverse ? -source.speed : source.speed;
      if (source.loop && source.position >= source.loopStart + source.loop) {
        source.position -= source.loop;
      }
      if (source.position < 0) {
        source.position = 0;
      }
      if (
        source.position >= pcm.length / 2 &&
        (!source.manual || this.session.clips[source.index].repeat > 1)
      ) {
        source.position -= pcm.length / 2;
      }
    }
    return (
      ((a + (b - a) * fraction) * this.session.clips[source.index].scale) /
      32_768
    );
  }
  process(left: Float32Array, right: Float32Array) {
    // Split a render quantum at source boundaries. Short pickups must start on
    // exactly the same sample on the offline and AudioWorklet paths.
    let count = left.length;
    for (const c of this.session.clips) {
      const first = Math.round(c.at * rate) - this.frame;
      const last =
        Math.round((c.at + c.repeat * c.duration) * rate) - this.frame;
      if (first > 0) {
        count = Math.min(count, first);
      }
      if (last > 0) {
        count = Math.min(count, last);
      }
    }
    if (count < left.length) {
      this.process(left.subarray(0, count), right.subarray(0, count));
      this.process(left.subarray(count), right.subarray(count));
      return;
    }
    const t = this.frame / rate;
    const s = atTime(this.session, t, this.overrides);
    const seconds = period(s, activeBpm(this.session, t, s));
    this.prepareSources(s);
    const master = gain(s.master);
    const masterFilter = cutoff(s, s.masterFilter);
    const booth = this.monitor === "Booth";
    const mono = booth
      ? s.boothMono
      : this.monitor === "Master" && s.masterMono;
    const attenuation = gain(
      -3 * (booth ? s.boothAtt : this.monitor === "Master" ? s.masterAtt : 0),
    );
    const micToBooth = s.micBooth ? gain(3 * (s.micBooth - 7)) : 0;
    const iso = s.iso
      ? [gain(s.isoLow), gain(s.isoMid), gain(s.isoHigh)]
      : [1, 1, 1];
    const micLow = gain(s.micLow),
      micHigh = gain(s.micHigh);
    const boothLow = gain(s.boothLow),
      boothHigh = gain(s.boothHigh);
    const insert = s.multi && s.multiMode % 2 === 0;
    const cueB = this.monitor === "B";
    const mix = cueB ? s.mixB : s.mixA,
      volume = cueB ? s.phonesB : s.phonesA;
    for (let offset = 0; offset < left.length; offset++) {
      for (let side = 0; side < 2; side++) {
        const bus = this.sides[side];
        const other = this.sides[1 - side].effect.feedback;
        const multi = s.multi
          ? this.port("multi", side, offset) * s.multiLevel * 2
          : 0;
        const external1 = s.ext1 ? this.port("ext1", side, offset) : 0;
        const external2 = s.ext2 ? this.port("ext2", side, offset) : 0;
        let sum = 0,
          send = 0,
          cue = 0,
          multiSend = 0;
        const add = (i: number, x: number, returning: boolean) => {
          const strip = this.strips[i];
          let raw = strip.process(x, side, s);
          if (s.multiTarget === i + 1) {
            multiSend = raw;
            if (insert) {
              raw = multi;
            }
          }
          strip.peak = Math.max(strip.peak, Math.abs(raw));
          if (cueB ? strip.cueB : strip.cueA) {
            cue += s.pre && !cueB ? strip.pre : raw;
          }
          let y = raw * strip.level;

          if (s.target === i + 1) {
            y = bus.effect.process(y, s, seconds, other);
          }
          if (!returning) {
            send += y * strip.send;
          }
          sum += y;
        };
        for (let i = 0; i < 6; i++) {
          const input = this.strips[i].input;
          if (input >= 5) {
            continue;
          }
          const io = input === 4 && (i === 1 || i === 4);
          add(i, io ? (s.multiMode % 2 ? multi : 0) : this.sample(i, side), io);
        }
        const wet = bus.send.process(send, s);
        const returns = wet + external1 + external2;
        for (let i = 0; i < 6; i++) {
          const input = this.strips[i].input;
          if (input >= 5) {
            add(
              i,
              input === 5
                ? wet
                : input === 6
                  ? external1
                  : input === 7
                    ? external2
                    : returns,
              true,
            );
          }
        }
        if (s.multiTarget === 7) {
          multiSend = sum;
          if (insert) {
            sum = multi;
          }
        }
        if (s.return) {
          sum += returns * s.returnLevel;
        }
        sum = bus.master.filter(
          sum,
          masterFilter,
          1.8 - 1.6 * s.resonance,
          s.filter === 2,
        );
        if (!s.target) {
          sum = bus.effect.process(sum, s, seconds, other);
        }
        sum =
          bus.master.process(sum, iso[0], iso[1], iso[1], iso[2]) *
          (1 - Math.max(0, side ? -s.balance : s.balance));
        let mic = 0;
        if (s.mic) {
          const x =
            this.port("mic1", side, offset) * s.mic1 +
            this.port("mic2", side, offset) * s.mic2;
          mic = bus.mic.process(
            bus.mic.filter(x, s.micCut ? 0.0071 : 0, Math.SQRT2, true),
            micLow,
            1,
            1,
            micHigh,
          );
          this.talk = Math.max(this.talk * 0.99993, Math.abs(mic));
          if (s.mic === 2) {
            sum *= 1 - 0.8 * clamp(this.talk * 14);
          }
        }
        if (s.multiTarget === 0) {
          multiSend = mic;
          if (insert) {
            mic = multi;
          }
        }
        if (s.target === 7) {
          mic = bus.effect.process(mic, s, seconds, other);
        }
        const out = (sum + mic) * master;
        this.masterPeaks[side] = Math.max(
          this.masterPeaks[side],
          Math.abs(out),
        );
        if (cueB ? s.linkB : s.linkA) {
          cue += this.port("link", side, offset);
        }
        if (cueB ? s.masterB : s.masterA) {
          cue += out;
        }
        this.cues[side] = cue;
        let heard = out;
        if (booth) {
          heard =
            bus.booth.process(
              sum + mic * micToBooth,
              boothLow,
              1,
              1,
              boothHigh,
            ) * s.booth;
        }
        if (this.monitor === "Send") {
          heard = send;
        }
        if (this.monitor === "Multi") {
          heard = multiSend;
        }
        this.samples[side] = heard;
      }
      if (cueB || this.monitor === "A") {
        if (!cueB && s.split) {
          right[offset] = (this.samples[0] + this.samples[1]) * 0.5 * volume;
          left[offset] = (this.cues[0] + this.cues[1]) * 0.5 * volume;
        } else {
          left[offset] =
            (this.cues[0] * (1 - mix) + this.samples[0] * mix) * volume;
          right[offset] =
            (this.cues[1] * (1 - mix) + this.samples[1] * mix) * volume;
        }
      } else {
        const [a, b] = this.samples;
        const peak = mono
          ? Math.abs((a + b) * 0.5)
          : Math.max(Math.abs(a), Math.abs(b));
        const level =
          this.monitor === "Master" && s.limiter
            ? attenuation / Math.max(1, peak)
            : attenuation;
        left[offset] = (mono ? (a + b) * 0.5 : a) * level;
        right[offset] = (mono ? (a + b) * 0.5 : b) * level;
      }
    }
    this.frame += left.length;
  }
}
