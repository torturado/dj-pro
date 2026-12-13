import { Mixer } from "./engine";
import type { DeckAction, Monitor } from "./engine";
import { rate } from "./model";
import type { Session, State } from "./model";
declare class AudioWorkletProcessor {
  port: MessagePort;
}
declare function registerProcessor(
  name: string,
  ctor: typeof AudioWorkletProcessor,
): void;
type Command =
  | { type: "init"; session: Session; data: Array<Int16Array> }
  | { type: "state"; controls: State; monitor: Monitor }
  | { type: "deck"; action: DeckAction }
  | { type: "seek"; time: number }
  | { type: "play"; playing: boolean };
class ConsoleProcessor extends AudioWorkletProcessor {
  mixer?: Mixer;
  playing = false;
  next = 0;
  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<Command>) => {
      if (data.type === "init") {
        this.mixer = new Mixer(data.session, data.data);
        this.port.postMessage({ ready: true });
      }
      const bus = this.mixer;
      if (!bus) {
        return;
      }
      if (data.type === "state") {
        bus.overrides = data.controls;
        bus.monitor = data.monitor;
      }
      if (data.type === "deck") {
        bus.prepareSources();
        bus.sources[data.action.channel - 1].action(data.action);
        if (!this.playing) {
          this.port.postMessage({
            time: bus.frame / rate,
            levels: bus.levels(),
            sources: bus.sources,
            ended: false,
          });
        }
      }
      if (data.type === "play") {
        this.playing = data.playing;
      }
      if (data.type === "seek") {
        const next = new Mixer(bus.session, bus.pcm);
        next.frame = Math.round(data.time * rate);
        next.overrides = bus.overrides;
        next.monitor = bus.monitor;
        this.mixer = next;
        this.next = next.frame;
      }
    };
  }
  process(_: Array<Array<Float32Array>>, outputs: Array<Array<Float32Array>>) {
    const bus = this.mixer;
    if (!bus || !this.playing) {
      return true;
    }
    const [l, r] = outputs[0];
    bus.process(l, r);
    for (let i = 0; i < l.length; i++) {
      l[i] = Math.max(-1, Math.min(1, l[i]));
      r[i] = Math.max(-1, Math.min(1, r[i]));
    }
    if (bus.frame >= bus.session.duration * rate) {
      this.playing = false;
    }
    if (bus.frame >= this.next || !this.playing) {
      this.port.postMessage({
        time: Math.min(bus.frame / rate, bus.session.duration),
        levels: bus.levels(),
        sources: bus.sources,
        ended: !this.playing,
      });
      this.next = bus.frame + rate / 60;
    }
    return true;
  }
}
registerProcessor("dj-console", ConsoleProcessor);
