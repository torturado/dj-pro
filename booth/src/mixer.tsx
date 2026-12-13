import { memo, useRef, useState, useLayoutEffect } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { Button } from "./components/ui";
import {
  activeBpm,
  beatNames,
  channels,
  clamp,
  controls,
  effects,
  gain,
} from "./model";
import type { State } from "./model";
import { parameter, parameterLimit } from "./effects";
import type { Player } from "./player";

export function skin(photo: string): CSSProperties & { "--photo": string } {
  return { "--photo": "url(" + photo + ")" };
}
export function box(
  x: number,
  y: number,
  width: number,
  height = width,
): CSSProperties {
  return { left: x - width / 2, top: y - height / 2, width, height };
}
type Kind =
  "knob" | "button" | "fader" | "assign" | "cross" | "selector" | "mic" | "led";
interface Hardware {
  key: string;
  x: number;
  y: number;
  size: number;
  kind: Kind;
  offset: number;
  choice?: number;
  name: string;
}
const hardware: Array<Hardware> = [];
function add(
  key: string,
  x: number,
  y: number,
  size: number,
  kind: Kind = "knob",
  offset = 0,
  choice?: number,
) {
  const spec = controls[key];
  const name =
    spec.label + (choice === undefined ? "" : " · " + spec.options?.[choice]);
  hardware.push({ key, x, y, size, kind, offset, choice, name });
}
function led(key: string, x: number, y: number, size = 22, choice?: number) {
  add(key, x, y, size, "led", 0, choice);
}
function button(key: string, x: number, y: number, size = 26, choice?: number) {
  add(key, x, y, size, "button", 0, choice);
}
for (const n of channels) {
  const x = [241.5, 327, 412.5, 498.5, 584, 670][n - 1],
    id = "ch" + n + ".";
  add(id + "input", x, 144, 31, "selector");
  add(id + "trim", x - 17.5, 196, 31);
  add(id + "comp", x + 23, 221, 25, "knob", 148);
  for (const [i, key] of ["high", "hiMid", "loMid", "low"].entries()) {
    add(id + key, x, 267 + 65.2 * i, 35);
  }
  add(id + "filter", x, 539, 31, "knob", 148);
  button("target", x, 595, 27, n);
  add(id + "send", x, 652, 35, "knob", 148);
  button(id + "cueA", x - 20, 706, 27);
  led(id + "cueB", x + 20, 711, 21);
  add(id + "fader", x, 816, 46, "fader");
  add(id + "assign", x, 928, 37, "assign");
}
add("cross", 456, 1001, 117, "cross");
add("master", 756, 197, 38, "knob", -59);
led("iso", 841, 182);
for (const [i, name] of ["High", "Mid", "Low"].entries()) {
  add("iso" + name, 841, 244 + 97 * i, 60);
}
add("filter", 95, 477, 29, "button", 0, 1);
button("filter", 157, 477, 29, 2);
add("resonance", 126, 538, 34);
for (const [i, x] of [83, 126, 83, 126].entries()) {
  button("send", x, i < 2 ? 596 : 647, 29, i + 1);
}
button("ext1", 170, 596, 29);
button("ext2", 170, 647, 29);
led("return", 126, 691);
add("size", 93, 741, 35);
add("sendTime", 158, 741, 35);
add("tone", 93, 807, 35);
add("returnLevel", 158, 807, 35);
add("masterFilter", 756, 539, 31, "knob", 148);
button("target", 756, 595, 27, 0);
button("masterA", 736, 637, 26);
led("masterB", 775, 641);
add("boothHigh", 756, 696, 27);
add("boothLow", 756, 743, 27);
add("booth", 756, 798, 37);
add("mic1", 99, 290, 29);
add("mic2", 152, 290, 29);
add("micLow", 99, 349, 29);
add("micHigh", 152, 349, 29);
button("target", 157, 419, 27, 7);
add("mic", 97, 420, 39, "mic");
led("linkA", 89, 873, 20);
led("pre", 126, 873, 20);
led("split", 164, 873, 20);
add("mixA", 89, 926, 36);
add("phonesA", 164, 926, 36);
led("linkB", 756, 864, 20);
add("mixB", 756, 921, 36);
add("phonesB", 756, 990, 36);
button("multiMode", 933, 246, 21);
add("multiTarget", 932, 298, 31, "selector", 76);
add("multiLevel", 933, 375, 37);
button("multi", 933, 451, 29);
for (const [index, name] of ["Low", "Mid", "High"].entries()) {
  button("fx" + name, 837 + index * 43, 724, 28);
}
add("effect", 880, 783, 34, "selector", 13);
add("time", 880, 848, 34);
add("depth", 880, 921, 38);
button("fx", 880, 991, 39);
function effectTime(type: number, v: number) {
  if (type === 12) {
    return (v >= 100 ? "+" : "") + Math.round(v - 100) + " %";
  }
  return Math.round(v) + (type === 5 || type === 6 ? " %" : " ms");
}
export function describe(id: string, value: number, effect = 0) {
  const spec = controls[id];
  if (spec.options) {
    return spec.options[Math.round(value)];
  }
  if (spec.db) {
    return value <= -90 ? "−∞ dB" : value.toFixed(1) + " dB";
  }
  if (id === "time") {
    return value ? effectTime(effect, value) : "Sync";
  }
  if (id === "bpm") {
    return value ? value.toFixed(1) + " BPM" : "Auto";
  }
  return (value * 100).toFixed(0) + " %";
}
function normalized(id: string, v: number, effect = 0) {
  if (id === "time") {
    return clamp(v / parameterLimit(effect));
  }
  const spec = controls[id];
  if (spec.db) {
    if (v >= 0) {
      return 0.5 + (0.5 * v) / spec.max;
    }
    return spec.min === -90 ? gain(v) * 0.5 : 0.5 - (0.5 * v) / spec.min;
  }
  return (v - spec.min) / (spec.max - spec.min);
}
function scaled(id: string, p: number, effect = 0) {
  if (id === "time") {
    return clamp(p) * parameterLimit(effect);
  }
  const spec = controls[id];
  const x = clamp(p);
  if (spec.db) {
    if (x >= 0.5) {
      return spec.max * (x - 0.5) * 2;
    }
    if (spec.min === -90) {
      return Math.max(-90, 20 * Math.log10(x * 2));
    }
    return spec.min * (1 - x * 2);
  }
  const v = spec.min + x * (spec.max - spec.min);
  return spec.options ? Math.round(v) : v;
}
const surfaces = new WeakMap<HTMLElement, Array<HTMLElement>>();
export function paintMixer(root: HTMLElement, player: Player, s: State) {
  let elements = surfaces.get(root);
  if (!elements) {
    elements = Array.from(root.querySelectorAll<HTMLElement>("[data-part]"));
    surfaces.set(root, elements);
  }
  hardware.forEach((part, i) => {
    const { key, kind, offset, choice, name } = part;
    const el = elements[i],
      v = s[key];
    el.classList.toggle("held", Object.hasOwn(player.overrides, key));
    if (key !== "time" && el.dataset.value === String(v)) {
      return;
    }
    el.dataset.value = String(v);
    el.title = name + " · " + describe(key, v, s.effect);
    el.setAttribute("aria-label", el.title);
    const fraction = normalized(key, v, s.effect);
    if (kind === "knob" || kind === "selector") {
      let degrees = fraction * 296 - 148;
      if (key === "effect") {
        degrees = -137 + v * 21;
      }
      if (key.endsWith(".input")) {
        degrees = (v - 3) * 30;
      }
      if (key === "multiTarget") {
        degrees = (v - 3.5) * 30;
      }
      if (key === "master") {
        degrees = v <= 0 ? -148 + 207 * gain(v) : 59 + (89 * v) / 5;
      }
      el.style.setProperty("--angle", degrees + offset + "deg");
    } else if (kind === "button" || kind === "led") {
      const on = choice === undefined ? !!v : v === choice;
      el.classList.toggle("lit", on);
      el.setAttribute("aria-pressed", String(on));
    } else {
      const width = kind === "cross" ? 96 : kind === "mic" ? 24 : 21;
      el.style.setProperty(
        "--shift",
        kind === "fader"
          ? "translateY(" + (0.5 - fraction) * 95 + "px)"
          : "translateX(" + (fraction - 0.5) * width + "px)",
      );
    }
  });
  const peaks = player.meter();
  root
    .querySelector(".clipLight")
    ?.classList.toggle("lit", peaks[6] >= 1 || peaks[7] >= 1);
  root.querySelectorAll<HTMLElement>("[data-meter]").forEach((el, i) => {
    const db = 20 * Math.log10(peaks[i] || 1e-8) + 12;
    const lights = clamp(Math.floor((db + 33) / 3) + 1, 0, 15);
    el.style.setProperty("--dark", 100 * (1 - lights / 15) + "%");
  });
  const bpm = activeBpm(player.session, player.now, s);
  player.midi.tick(s, bpm);
  const display: Record<string, string> = {
    mode: s.bpm ? "TAP" : "AUTO",
    fx: effects[s.effect],
    bpm: bpm.toFixed(1),
    beat: beatNames[s.beat],
    time: effectTime(s.effect, parameter(s, bpm)),
    quantize: s.quantize ? "QUANTIZE" : "FREE",
    curve: describe("curve", s.curve),
    crossCurve: describe("crossCurve", s.crossCurve),
    balance: describe("balance", s.balance),
    multiMode: describe("multiMode", s.multiMode),
  };
  for (const el of root.querySelectorAll<HTMLElement>("[data-read]")) {
    const key = el.dataset.read ?? "";
    const text = display[key] ?? describe(key, s[key]);
    if (el.textContent !== text) {
      el.textContent = text;
    }
  }
}
function requireMix(p: Player) {
  if (p.manual) {
    return true;
  }
  p.notify("Activa Mezclar para tomar el control de la mesa");
  return false;
}
function change(p: Player, id: string, value: number) {
  if (!requireMix(p)) {
    return;
  }
  const spec = controls[id];
  const v = clamp(value, spec.min, spec.max);
  if (id === "effect") {
    p.update("time", 0);
  }
  if (id === "fx") {
    p.quantizedGate(v);
  } else {
    p.update(id, v);
  }
  p.notify(spec.label + " · " + describe(id, v, p.state.effect));
}
export const MixerPanel = memo(function MixerPanel({
  p,
  photo,
}: {
  p: Player;
  photo: string;
}) {
  const [settings, setSettings] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const stage = panel.current?.parentElement;
    if (stage) {
      paintMixer(stage, p, p.state);
    }
  }, [p, settings]);
  const pages = [
    [
      ["curve", "CH"],
      ["crossCurve", "CF"],
      ["balance", "BAL"],
    ],
    [
      ["masterMono", "MONO"],
      ["masterAtt", "ATT"],
      ["limiter", "LIMIT"],
    ],
    [
      ["boothMono", "MONO"],
      ["boothAtt", "ATT"],
      ["micBooth", "MIC"],
    ],
    [["micCut", "LOW CUT"]],
  ];
  const pageNames = ["Curvas", "Master", "Booth", "Mic"];
  const [ports, setPorts] = useState<Array<MIDIOutput>>([]);
  const [port, setPort] = useState("");
  const [running, setRunning] = useState(false);
  async function enableMidi() {
    if (p.midi.port) {
      p.midi.connect();
      setPort("");
      setRunning(false);
      return;
    }
    if (!navigator.requestMIDIAccess) {
      p.notify("Web MIDI requiere un navegador compatible");
      return;
    }
    try {
      const midi = await navigator.requestMIDIAccess();
      const options = Array.from(midi.outputs.values());
      setPorts(options);
      if (!options.length) {
        p.notify("No hay salidas MIDI conectadas");
      }
    } catch (error) {
      p.notify(String(error));
    }
  }
  const taps = useRef<Array<number>>([]);
  const drag = useRef<
    { part: Hardware; x: number; y: number; start: number } | undefined
  >(undefined);
  function press(event: PointerEvent<HTMLButtonElement>, part: Hardware) {
    if (!requireMix(p)) {
      return;
    }
    const { key, kind } = part;
    if (kind === "button" || kind === "led") {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      part,
      x: event.clientX,
      y: event.clientY,
      start: normalized(key, p.state[key], p.state.effect),
    };
    p.notify(part.name + " · " + describe(key, p.state[key], p.state.effect));
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const info = drag.current;
    if (!info || !event.currentTarget.hasPointerCapture(event.pointerId)) {
      return;
    }
    const {
      x,
      y,
      start,
      part: { key, kind },
    } = info;
    const rect = event.currentTarget.getBoundingClientRect();
    const delta =
      kind === "cross"
        ? (event.clientX - x) / (rect.width * 0.82)
        : kind === "assign" || kind === "mic"
          ? (event.clientX - x) / (rect.width * 0.6)
          : (y - event.clientY) / (kind === "fader" ? rect.height * 0.8 : 135);
    change(
      p,
      key,
      scaled(key, start + delta * (event.shiftKey ? 0.2 : 1), p.state.effect),
    );
  }
  function click(part: Hardware, keyboard: boolean) {
    if (!requireMix(p)) {
      return;
    }
    const { key, kind, choice } = part;
    const value = p.state[key];
    if (
      kind === "led" ||
      kind === "button" ||
      kind === "assign" ||
      kind === "mic" ||
      kind === "selector"
    ) {
      if (
        !keyboard &&
        drag.current &&
        normalized(key, value) !== drag.current.start
      ) {
        return;
      }
      const next =
        choice === undefined
          ? (value + 1) % (controls[key].max + 1)
          : value === choice && key !== "target"
            ? 0
            : choice;
      change(p, key, next);
    } else if (keyboard) {
      change(p, key, controls[key].initial);
    }
  }
  function tap() {
    const now = performance.now();
    taps.current = taps.current.filter((t) => now - t < 3000).slice(-6);
    taps.current.push(now);
    if (taps.current.length > 1) {
      change(
        p,
        "bpm",
        (60_000 * (taps.current.length - 1)) / (now - taps.current[0]),
      );
    } else {
      change(p, "bpm", 0);
    }
  }
  function step(delta: number) {
    if (!requireMix(p)) {
      return;
    }
    p.update("time", 0);
    change(p, "beat", p.state.beat + delta);
  }
  return (
    <div ref={panel} className="unit mixer" style={skin(photo)}>
      <Button
        title="MIDI On"
        aria-label="MIDI On"
        aria-pressed={!!port}
        className="touch midi"
        style={box(95, 214, 21)}
        onClick={() => void enableMidi()}
      />
      <Button
        title="MIDI Start / Stop"
        aria-label="MIDI Start / Stop"
        aria-pressed={running}
        className="touch midi"
        style={box(157, 214, 21)}
        onClick={() => {
          if (!p.midi.port) {
            p.notify("Selecciona una salida en MIDI On");
            return;
          }
          p.midi.startStop();
          setRunning(p.midi.running);
        }}
      />
      {ports.length > 0 && (
        <div className="devices">
          {ports.map((out) => (
            <Button
              key={out.id}
              onClick={() => {
                p.midi.connect(out);
                setPort(out.id);
                setPorts([]);
              }}
            >
              {out.name}
            </Button>
          ))}
          <Button onClick={() => setPorts([])}>Cancelar</Button>
        </div>
      )}
      {hardware.map((part) => {
        const { x, y, size, key, kind, choice } = part;
        const h =
          kind === "fader"
            ? 120
            : kind === "cross"
              ? 48
              : kind === "assign" || kind === "mic"
                ? 22
                : size;
        const w = size;
        const color =
          /cueA|masterA|link|split|pre|return|multi|ext/.test(key) ||
          key === "send"
            ? "#ffb32f"
            : key === "filter"
              ? "#78d2ff"
              : "#ff473b";
        const style = {
          ...box(x, y, w, h),
          "--color": color,
          "--pos": w / 2 - x + "px " + (h / 2 - y) + "px",
        };
        return (
          <Button
            key={key + ":" + choice}
            data-part={key}
            aria-label={part.name}
            style={style}
            className={"part " + kind}
            onPointerDown={(e) => press(e, part)}
            onPointerMove={move}
            onPointerCancel={() => {
              drag.current = undefined;
            }}
            onClick={(e) => {
              click(part, e.detail === 0);
              drag.current = undefined;
            }}
            onDoubleClick={() => {
              if (p.manual) {
                p.release(key);
                p.notify(part.name + " · Automatización");
              }
            }}
            onKeyDown={(e) => {
              if (e.key.startsWith("Arrow")) {
                e.preventDefault();
                const sign =
                  e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : -1;
                change(
                  p,
                  key,
                  scaled(
                    key,
                    normalized(key, p.state[key], p.state.effect) +
                      sign / (controls[key].options ? controls[key].max : 50),
                    p.state.effect,
                  ),
                );
              }
            }}
          >
            <i />
          </Button>
        );
      })}
      {[205.5, 291.5, 377, 463, 548, 634, 740, 772].map((x, i) => (
        <div
          key={x}
          className="meter"
          data-meter={i}
          style={box(x, 367, 10, 209)}
        >
          <i />
        </div>
      ))}
      <span className="clipLight" style={box(756, 238, 28, 12)}>
        CLIP
      </span>
      <div className="lcd" key={settings}>
        {settings ? (
          <>
            <div>
              <Button
                onClick={() => setSettings((settings % pages.length) + 1)}
              >
                {pageNames[settings - 1]} ›
              </Button>
              <Button onClick={() => setSettings(0)}>Volver</Button>
            </div>
            {pages[settings - 1].map(([id, label]) => (
              <Button
                key={id}
                onClick={() =>
                  change(
                    p,
                    id,
                    id === "balance"
                      ? p.state.balance >= 0.99
                        ? -1
                        : Math.round(p.state.balance * 10 + 1) / 10
                      : (p.state[id] + 1) % (controls[id].max + 1),
                  )
                }
              >
                {label} <b data-read={id} />
              </Button>
            ))}
          </>
        ) : (
          <>
            <div>
              <Button data-read="mode" onClick={() => change(p, "bpm", 0)} />
              <Button
                data-read="quantize"
                onClick={() => change(p, "quantize", 1 - p.state.quantize)}
              />
              <Button
                aria-label="Ajustes de fader y balance"
                onClick={() => setSettings(1)}
              >
                ⚙
              </Button>
            </div>
            <strong data-read="fx" />
            <div>
              <b data-read="beat" />
              <b data-read="time" />
              <b data-read="bpm" />
            </div>
            <Button
              className="pad"
              aria-label="X-Pad"
              onPointerDown={(e) => {
                if (!requireMix(p)) {
                  return;
                }
                e.currentTarget.setPointerCapture(e.pointerId);
                const rect = e.currentTarget.getBoundingClientRect();
                p.update("time", 0);
                change(
                  p,
                  "beat",
                  Math.floor((14 * (e.clientX - rect.x)) / rect.width),
                );
                change(p, "fx", 1);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  p.update("time", 0);
                  change(
                    p,
                    "beat",
                    Math.floor((14 * (e.clientX - rect.x)) / rect.width),
                  );
                }
              }}
              onLostPointerCapture={() => change(p, "fx", 0)}
              onClick={(e) => {
                if (!e.detail) {
                  change(p, "fx", 1 - p.state.fx);
                }
              }}
            >
              X-PAD
            </Button>
          </>
        )}
      </div>
      <span data-read="multiMode" className="route" />
      <Button
        className="touch"
        style={box(837, 671, 28)}
        aria-label="Menos pulsos"
        onClick={() => step(-1)}
      />
      <Button
        className="touch"
        style={box(880, 671, 28)}
        aria-label="Tap BPM"
        onClick={tap}
      />
      <Button
        className="touch"
        style={box(923, 671, 28)}
        aria-label="Más pulsos"
        onClick={() => step(1)}
      />
    </div>
  );
});
