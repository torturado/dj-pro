import { Midi } from "./midi";
import { atTime, block, clamp, meterRate, rate } from "./model";
import type { Session, State } from "./model";
import type { Source, Monitor, DeckAction } from "./engine";
import { schema, validate } from "./schema";
declare const WORKLET: string;
export interface Bundle {
  session: Session;
  master?: string;
  inputs?: Array<string>;
  mixer: string;
  deck: string;
}
export function unpack(text: string) {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}
export function clock(t: number) {
  const elapsed = Math.floor(Math.max(0, t));
  return (
    String(Math.floor(elapsed / 60)).padStart(2, "0") +
    ":" +
    String(elapsed % 60).padStart(2, "0")
  );
}
async function verify(file: string, bytes: ArrayBuffer, expected?: string) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const actual = Array.from(hash, (v) => v.toString(16).padStart(2, "0")).join(
    "",
  );
  if (expected !== actual) {
    throw Error(file + " pertenece a otra sesión o está dañado.");
  }
}
function view(s: Session) {
  validate(s);
  const meters = unpack(s.meters),
    overview = unpack(s.overview);
  const size = Math.ceil((Math.round(s.duration * rate) * meterRate) / rate);
  if (meters.length !== 8 * size || overview.length !== size) {
    throw Error("Faltan datos de nivel");
  }
  const waves = s.clips.map((c) => unpack(c.wave));
  if (waves.some((w) => !w.length)) {
    throw Error("Falta una forma de onda");
  }
  return { meters, overview, waves };
}
export class Player {
  session: Session;
  midi = new Midi();
  audio = new Audio();
  data: ReturnType<typeof view>;
  inputs?: Array<string>;
  files = new Map<string, File>();
  context?: AudioContext;
  node?: AudioWorkletNode;
  manual = false;
  playing = false;
  loading = false;
  monitor: Monitor = "Master";
  time = 0;
  levels = Array<number>(8).fill(0);
  sources: Array<Source> = [];
  overrides: State = {};
  error = "";
  hint = "";
  private generation = 0;
  private objectURL = "";
  onChange = () => {};
  constructor(bundle: Bundle) {
    this.session = bundle.session;
    this.data = view(bundle.session);
    this.inputs = bundle.inputs;
    this.audio.onended = () => {
      this.playing = false;
      this.onChange();
    };
    this.audio.onerror = () =>
      this.fail(
        "No se pudo abrir session.mp3. Abre los archivos de la sesión juntos.",
      );
    this.setAudio(
      bundle.master
        ? new Blob([unpack(bundle.master)], { type: "audio/mpeg" })
        : undefined,
    );
  }
  private setAudio(blob?: Blob) {
    if (this.objectURL) {
      URL.revokeObjectURL(this.objectURL);
    }
    this.objectURL = blob ? URL.createObjectURL(blob) : "";
    this.audio.src = this.objectURL || "session.mp3";
  }
  private fail(message: string) {
    this.error = message;
    this.playing = false;
    this.loading = false;
    this.audio.pause();
    this.onChange();
  }
  opening = false;
  async open(files: Array<File>) {
    if (this.opening || this.loading) {
      return;
    }
    this.opening = true;
    this.onChange();
    try {
      await this.openFiles(files);
    } finally {
      this.opening = false;
      this.onChange();
    }
  }
  private async openFiles(files: Array<File>) {
    const map = new Map(files.map((f) => [f.name, f]));
    if (map.size !== files.length) {
      throw Error("Selecciona una sola sesión.");
    }
    const manifest = map.get("performance.json"),
      mp3 = map.get("session.mp3");
    if (!manifest || !mp3) {
      throw Error(
        "Selecciona performance.json y session.mp3 juntos. Incluye los .s16 para mezclar.",
      );
    }
    const session: Session = schema.parse(JSON.parse(await manifest.text()));
    const data = view(session);
    await verify(mp3.name, await mp3.arrayBuffer(), session.masterSha256);
    this.stopLive();
    this.midi.connect();
    this.audio.pause();
    this.playing = false;
    this.setAudio(mp3);
    this.files = map;
    this.inputs = undefined;
    this.session = session;
    this.data = data;
    this.error = "";
    this.hint = "";
    this.onChange();
  }
  get now() {
    return this.manual ? this.time : this.audio.currentTime;
  }
  get state() {
    const time = this.now;
    let sample = Math.floor((time * rate) / block) * block;
    for (const c of this.session.clips) {
      for (const at of [c.at, c.at + c.repeat * c.duration]) {
        if (at <= time) {
          sample = Math.max(sample, Math.round(at * rate));
        }
      }
    }
    return atTime(this.session, sample / rate, this.overrides);
  }
  notify(hint: string) {
    this.hint = hint;
    this.onChange();
  }
  release(id: string) {
    delete this.overrides[id];
    this.update();
  }
  async play(on = !this.playing) {
    if (this.loading) {
      return;
    }
    if (on && this.now >= this.session.duration - 0.001) {
      this.seek(0);
    }
    this.error = "";
    this.playing = on;
    this.onChange();
    try {
      if (this.manual) {
        if (on) {
          await this.context?.resume();
        }
        this.node?.port.postMessage({ type: "play", playing: this.playing });
      } else if (on) {
        await this.audio.play();
      } else {
        this.audio.pause();
      }
    } catch (error) {
      if (this.playing) {
        this.fail(String(error));
      }
    }
  }
  seek(t: number) {
    const pos = clamp(t, 0, this.session.duration);
    if (this.manual) {
      this.gate = undefined;
      this.time = pos;
      this.sources = [];
      this.levels.fill(0);
      this.node?.port.postMessage({ type: "seek", time: pos });
    } else {
      this.audio.currentTime = pos;
    }
    this.onChange();
  }
  meter() {
    if (!this.playing) {
      return Array<number>(8).fill(0);
    }
    if (this.manual) {
      return this.levels;
    }
    const i = Math.floor(this.now * meterRate) * 8;
    return Array.from(
      this.data.meters.slice(i, i + 8),
      (v) => 2 * (v / 255) ** 2,
    );
  }
  private gate?: { at: number; value: number };
  quantizedGate(value: number) {
    const grid = this.session.clips.find(
      (c) =>
        c.bpm &&
        this.now >= c.at &&
        this.now < c.at + c.duration * c.repeat &&
        !c.port &&
        (!this.state.target || c.channel === this.state.target),
    );
    if (this.state.quantize && this.playing && grid?.bpm) {
      const beat = 60 / (this.state.bpm || grid.bpm);
      const at = grid.at + Math.ceil((this.now - grid.at) / beat) * beat;
      this.gate = { at, value };
    } else {
      this.update("fx", value);
    }
  }
  update(id?: string, value?: number) {
    if (id && value !== undefined) {
      this.overrides[id] = value;
    }
    this.node?.port.postMessage({
      type: "state",
      controls: this.overrides,
      monitor: this.monitor,
    });
  }
  deck(action: DeckAction) {
    this.node?.port.postMessage({ type: "deck", action });
  }
  stopLive() {
    this.generation++;
    this.node?.disconnect();
    if (this.context) {
      void this.context.close();
    }
    this.context = undefined;
    this.node = undefined;
    this.manual = false;
    this.loading = false;
    this.gate = undefined;
    this.overrides = {};
    this.sources = [];
    this.monitor = "Master";
  }
  async mode() {
    if (this.loading) {
      return;
    }
    if (this.opening) {
      return;
    }
    const wasPlaying = this.playing;
    const time = this.now;
    this.audio.pause();
    this.playing = false;
    this.error = "";
    if (this.manual) {
      this.stopLive();
      this.audio.currentTime = time;
      this.hint = "";
      await this.play(wasPlaying);
      return;
    }
    const gen = ++this.generation;
    this.loading = true;
    this.onChange();
    try {
      if (
        !this.inputs &&
        this.session.clips.some((c) => !this.files.has(c.file))
      ) {
        throw Error(
          "Abre performance.json, session.mp3 y todos los archivos .s16 para mezclar.",
        );
      }
      const context = new AudioContext({ sampleRate: rate });
      this.context = context;
      await context.resume();
      await context.audioWorklet.addModule(
        "data:text/javascript;charset=utf-8," + encodeURIComponent(WORKLET),
      );
      const data: Array<Int16Array> = [];
      for (const [i, c] of this.session.clips.entries()) {
        if (gen !== this.generation) {
          return;
        }
        const raw = this.inputs
          ? unpack(this.inputs[i]).buffer
          : await this.files.get(c.file)?.arrayBuffer();
        if (!raw) {
          throw Error("Falta " + c.file);
        }
        if (Math.abs(raw.byteLength - 4 * Math.round(c.duration * rate)) > 4) {
          throw Error("Longitud incorrecta · " + c.file);
        }
        if (!this.inputs) {
          await verify(c.file, raw, c.sha256);
        }
        data.push(new Int16Array(raw));
      }
      if (gen !== this.generation) {
        return;
      }
      const node = new AudioWorkletNode(context, "dj-console", {
        outputChannelCount: [2],
        numberOfInputs: 0,
      });
      this.node = node;
      node.connect(context.destination);
      node.onprocessorerror = () => {
        if (gen === this.generation) {
          this.stopLive();
          this.fail("Error de audio en la mesa. Vuelve a abrir la mezcla.");
        }
      };
      node.port.onmessage = ({
        data: info,
      }: MessageEvent<
        | { ready: true }
        | {
            ready?: false;
            time: number;
            levels: Array<number>;
            sources: Array<Source>;
            ended: boolean;
          }
      >) => {
        if (gen !== this.generation) {
          return;
        }
        if (info.ready) {
          this.manual = true;
          this.loading = false;
          this.hint = "";
          this.seek(time);
          void this.play(wasPlaying);
          return;
        }
        this.time = info.time;
        if (this.gate && this.time >= this.gate.at) {
          this.update("fx", this.gate.value);
          this.gate = undefined;
        }
        this.levels = info.levels;
        this.sources = info.sources;
        if (info.ended) {
          this.playing = false;
          this.onChange();
        }
      };
      node.port.postMessage(
        { type: "init", data, session: this.session },
        data.map((a) => a.buffer),
      );
    } catch (error) {
      if (gen === this.generation) {
        this.stopLive();
        this.fail(error instanceof Error ? error.message : String(error));
      }
    }
  }
}
