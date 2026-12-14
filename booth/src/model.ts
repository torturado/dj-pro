export const rate = 44_100;
export const block = 128;
export const meterRate = 50;
export const effects = [
  "Delay",
  "Echo",
  "Ping Pong",
  "Spiral",
  "Helix",
  "Reverb",
  "Shimmer",
  "Flanger",
  "Phaser",
  "Filter",
  "Trans",
  "Roll",
  "Pitch",
  "Vinyl Brake",
];
export const sends = ["Off", "Short Delay", "Long Delay", "Dub Echo", "Reverb"];
export const beats = [
  1 / 16,
  1 / 8,
  1 / 4,
  1 / 3,
  1 / 2,
  3 / 4,
  1,
  1.5,
  2,
  4,
  8,
  16,
  32,
  64,
];
export const beatNames = [
  "1/16",
  "1/8",
  "1/4",
  "1/3",
  "1/2",
  "3/4",
  "1",
  "3/2",
  "2",
  "4",
  "8",
  "16",
  "32",
  "64",
];
export const inputs = [
  "USB A",
  "USB B",
  "Digital",
  "Line",
  "Phono",
  "Built-in",
  "EXT 1",
  "EXT 2",
  "Returns",
];
export const channels = [1, 2, 3, 4, 5, 6];
export function inputLabels(n: number) {
  const result = inputs.slice();
  if (n === 2 || n === 5) {
    result[4] = "Multi I/O";
  }
  return result;
}
export const aux = ["mic1", "mic2", "ext1", "ext2", "multi", "link"];
export type Point = [number, number, ("step" | "linear" | "smooth" | "gain")?];
export type Lane = number | Array<Point>;
export type Automation = Record<string, Lane>;
export type State = Record<string, number>;
export interface Clip {
  file: string;
  name: string;
  at: number;
  duration: number;
  repeat: number;
  channel: number;
  input: number;
  bpm?: number;
  key?: string;
  stem?: string;
  port?: string;
  controls: Automation;
  sha256: string;
  wave: string;
  reversed?: boolean;
  speed: number;
  scale: number;
}
export interface Session {
  title: string;
  duration: number;
  version: number;
  clips: Array<Clip>;
  controls: Automation;
  masterSha256?: string;
  meters: string;
  overview: string;
  transitions: Array<{ at: number; technique: string }>;
}
export interface Control {
  label: string;
  initial: number;
  min: number;
  max: number;
  options?: Array<string>;
  db?: boolean;
}
export const controls: Record<string, Control> = {};
function dial(
  id: string,
  label: string,
  initial = 0,
  min = 0,
  max = 1,
  db = false,
) {
  controls[id] = { label, initial, min, max, db };
}
function select(
  id: string,
  label: string,
  options: Array<string>,
  initial = 0,
) {
  controls[id] = { label, initial, min: 0, max: options.length - 1, options };
}
function toggle(id: string, label: string, on = 0) {
  select(id, label, ["Off", "On"], on);
}
for (const n of channels) {
  const id = "ch" + n + ".",
    label = "CH " + n + " · ";
  select(id + "input", label + "Entrada", inputLabels(n), 2);
  dial(id + "trim", label + "Trim", 0, -90, 9, true);
  dial(id + "comp", label + "Compresor");
  for (const [key, name] of Object.entries({
    high: "Agudos",
    hiMid: "Medios altos",
    loMid: "Medios bajos",
    low: "Graves",
  })) {
    dial(id + key, label + name, 0, key.endsWith("Mid") ? -26 : -90, 6, true);
  }
  dial(id + "filter", label + "Filtro");
  dial(id + "send", label + "Envío");
  toggle(id + "cueA", label + "Cue A");
  toggle(id + "cueB", label + "Cue B");
  dial(id + "fader", label + "Fader");
  select(id + "assign", label + "Crossfader", ["A", "Thru", "B"], 1);
}
dial("cross", "Crossfader", 0, -1, 1);
select("curve", "Curva de canal", ["Suave", "Lineal", "Rápida"], 1);
select(
  "crossCurve",
  "Curva de cruce",
  ["Lineal", "Potencia constante", "Corte"],
  1,
);
dial("master", "Master", 0, -90, 5, true);
dial("balance", "Balance", 0, -1, 1);
toggle("iso", "Master Isolator");
for (const band of ["Low", "Mid", "High"]) {
  dial("iso" + band, "Isolator " + band, 0, -90, 9, true);
  toggle("fx" + band, "Beat FX " + band, 1);
}
select("filter", "Filtro", ["Off", "LPF", "HPF"]);
dial("masterFilter", "Filtro master");
dial("resonance", "Resonancia", 0.25);
select("send", "Send FX", sends);
dial("size", "Tamaño / feedback", 0.4);
dial("sendTime", "Tiempo de envío", 0.45);
dial("tone", "Tono", 0.5);
toggle("return", "Master Mix", 1);
dial("returnLevel", "Nivel de retorno", 0.5);
select("target", "Beat FX · Destino", [
  "Master",
  ...channels.map((n) => "CH " + n),
  "Mic",
]);
select("effect", "Beat FX", effects, 1);
select("beat", "Pulsos", beatNames, 4);
dial("time", "Tiempo manual (ms)", 0, 0, 32_000);
dial("bpm", "BPM manual", 0, 0, 300);
toggle("quantize", "Quantize");
dial("depth", "Level / Depth", 0.5);
toggle("fx", "Beat FX activo");
select("mic", "Micrófonos", ["Off", "On", "Talk over"]);
dial("mic1", "Mic 1", 0.5);
dial("mic2", "Mic 2", 0.5);
dial("booth", "Cabina", 0.8);
for (const name of ["mic", "booth"]) {
  dial(name + "Low", name + " · Graves", 0, -12, name === "mic" ? 12 : 6, true);
  dial(
    name + "High",
    name + " · Agudos",
    0,
    -12,
    name === "mic" ? 12 : 6,
    true,
  );
}
for (const p of ["A", "B"]) {
  toggle("link" + p, "Link Cue " + p);
  toggle("master" + p, "Master Cue " + p);
  dial("mix" + p, "Cue / Master " + p, 0.2);
  dial("phones" + p, "Volumen " + p, 0.7);
}
toggle("pre", "Pre EQ A");
toggle("split", "Mono Split A");
toggle("ext1", "Ext 1");
toggle("ext2", "Ext 2");
toggle("multi", "Multi I/O");
select("multiMode", "Multi I/O", [
  "Jack insert",
  "Jack CH 2/5",
  "USB insert",
  "USB CH 2/5",
]);
select(
  "multiTarget",
  "Multi I/O · Destino",
  ["Mic", ...channels.map((n) => "CH " + n), "Master"],
  7,
);
dial("multiLevel", "Nivel Multi I/O", 0.5);
for (const output of ["master", "booth"]) {
  toggle(output + "Mono", output + " · Mono");
  select(output + "Att", output + " · Atenuación", [
    "0 dB",
    "−3 dB",
    "−6 dB",
    "−9 dB",
    "−12 dB",
  ]);
}
toggle("limiter", "Limitador master");
toggle("micCut", "Mic · Corte de graves");
select(
  "micBooth",
  "Mic a cabina",
  ["Off", "−18 dB", "−15 dB", "−12 dB", "−9 dB", "−6 dB", "−3 dB", "0 dB"],
  5,
);
export const initial: State = Object.fromEntries(
  Object.entries(controls).map(([k, v]) => [k, v.initial]),
);
export const gain = (v: number) => (v <= -90 ? 0 : 10 ** (v / 20));
export const clamp = (v: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, v));

export function value(lane: Lane, time: number, discrete: boolean) {
  if (typeof lane === "number") {
    return lane;
  }
  let lo = 0,
    hi = lane.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lane[mid][0] <= time) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  if (lo === 0) {
    return lane[0][1];
  }
  const [start, a, shape] = lane[lo - 1];
  if (lo === lane.length || discrete || shape === "step") {
    return a;
  }
  const [end, b] = lane[lo];
  const u = (time - start) / (end - start);
  if (shape === "gain") {
    return Math.max(-90, 20 * Math.log10(gain(a) + (gain(b) - gain(a)) * u));
  }
  return a + (b - a) * (shape === "smooth" ? u * u * (3 - 2 * u) : u);
}
export function local(clip: Clip, t: number) {
  const elapsed = Math.round(t * rate) - Math.round(clip.at * rate);
  return elapsed < 0 ||
    Math.round(t * rate) >=
      Math.round((clip.at + clip.duration * clip.repeat) * rate)
    ? -1
    : (elapsed % Math.round(clip.duration * rate)) / rate;
}
export function atTime(s: Session, t: number, overrides: State = {}) {
  const state = { ...initial };
  for (const key in s.controls) {
    state[key] = value(s.controls[key], t, !!controls[key].options);
  }
  for (const clip of s.clips) {
    if (clip.port || Math.round(t * rate) < Math.round(clip.at * rate)) {
      continue;
    }
    const pos = local(clip, t);
    const prefix = "ch" + clip.channel + ".";
    for (const name in clip.controls) {
      state[prefix + name] = value(
        clip.controls[name],
        pos < 0 ? clip.duration : pos,
        !!controls[prefix + name].options,
      );
    }
  }
  Object.assign(state, overrides);
  if (
    state.quantize &&
    s.controls.fx !== undefined &&
    overrides.fx === undefined
  ) {
    const grid = s.clips.find(
      (c) =>
        c.bpm &&
        local(c, t) >= 0 &&
        !c.port &&
        (!state.target || c.channel === state.target),
    );
    if (grid?.bpm) {
      const beat = 60 / (state.bpm || grid.bpm);
      const start = grid.at + Math.floor((t - grid.at) / beat) * beat;
      state.fx = value(s.controls.fx, start, true);
    }
  }
  return state;
}
export function activeBpm(s: Session, t: number, state: State) {
  const playing = s.clips.filter((c) => c.bpm && local(c, t) >= 0 && !c.port);
  return (
    state.bpm ||
    playing.find((c) => c.channel === state.target)?.bpm ||
    playing[0]?.bpm ||
    120
  );
}

export function initialChannels(session: Session) {
  const ordered = session.clips
    .filter((c) => !c.port)
    .sort((a, b) => Number(!!a.stem) - Number(!!b.stem) || a.at - b.at);
  const used = [...new Set(ordered.map((c) => c.channel))];
  return [used[0] ?? 3, used[1] ?? (used[0] === 4 ? 3 : 4)];
}

export function loaded(
  p: { session: Session; now: number; state: State },
  channel: number,
) {
  const clips = p.session.clips.filter((c) => c.channel === channel && !c.port);
  return (
    clips.find(
      (c) =>
        local(c, p.now) >= 0 && c.input === p.state["ch" + channel + ".input"],
    ) ??
    clips.find((c) => c.at > p.now) ??
    clips.at(-1)
  );
}
