import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useReducer,
} from "react";
import { createRoot } from "react-dom/client";
import { Button, Input } from "./components/ui";
import { Deck, drawWave, paintDeck } from "./deck";
import { MixerPanel, describe, paintMixer } from "./mixer";
import { clock, Player, unpack } from "./player";
import type { Bundle } from "./player";
import { channels, controls, local } from "./model";
import type { State } from "./model";
import type { Monitor } from "./engine";

import { payload } from "./schema";
const bundle: Bundle = payload.parse(
  JSON.parse(document.getElementById("session")?.textContent ?? ""),
);
const p = new Player(bundle);
function imageURL(uri: string) {
  return URL.createObjectURL(
    new Blob([unpack(uri.split(",")[1])], { type: "image/webp" }),
  );
}
bundle.deck = imageURL(bundle.deck);
bundle.mixer = imageURL(bundle.mixer);
const views = ["Cabina", "CDJ A", "DJM-V10", "CDJ B"];
const outputs: Array<Monitor> = ["Master", "A", "B", "Booth", "Send", "Multi"];
const icons = {
  play: "M7 4L20 12 7 20Z",
  pause: "M6 4H10V20H6ZM14 4H18V20H14Z",
  previous: "M5 5H8V19H5ZM19 5V19L8 12Z",
  next: "M16 5H19V19H16ZM5 5L16 12 5 19Z",
  folder: "M2 5H10L12 7H22V19H2ZM3 10H22",
  expand: "M3 9V3H9M15 3H21V9M3 15V21H9M15 21H21V15",
  reset: "M5 7A9 9 0 1 1 3 14M5 2V8H11",
};
function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="21"
      height="21"
      fill={
        ["play", "pause", "next", "previous"].includes(name)
          ? "currentColor"
          : "none"
      }
      stroke="currentColor"
      strokeLinejoin="round"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}
function initialChannels() {
  const ordered = p.session.clips
    .filter((c) => !c.port)
    .sort((a, b) => Number(!!a.stem) - Number(!!b.stem) || a.at - b.at);
  const used = [...new Set(ordered.map((c) => c.channel))];
  return [used[0] ?? 3, used[1] ?? (used[0] === 4 ? 3 : 4)];
}
function App() {
  const [, refresh] = useReducer((x) => x + 1, 0);
  const [view, setView] = useState(innerWidth < 680 ? 2 : 0);
  const [revision, setRevision] = useState(0);
  const [decks, setDecks] = useState(initialChannels);
  const [pick, setPick] = useState(-1);
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const seek = useRef<HTMLInputElement>(null);
  const elapsed = useRef<HTMLSpanElement>(null);
  const progress = useRef<HTMLCanvasElement>(null);
  const action = useRef<HTMLElement>(null);
  const message = useRef<HTMLSpanElement>(null);
  const session = p.session;
  const manual = p.manual;
  const choose = (index: number) => setPick(pick === index ? -1 : index);
  const go = (forward: boolean) => {
    const points = [
      0,
      ...session.transitions.map((x) => x.at),
      session.duration,
    ];
    p.seek(
      forward
        ? (points.find((t) => t > p.now + 0.25) ?? session.duration)
        : (points.findLast((t) => t < p.now - 0.8) ?? 0),
    );
  };
  useLayoutEffect(() => {
    p.onChange = refresh;
    const root = holder.current;
    if (!root) {
      return;
    }
    const stage = root.querySelector<HTMLElement>(".stage");
    if (!stage) {
      return;
    }
    const scale = () => {
      const w = view === 0 ? 2410 : view === 2 ? 960 : 748;
      const available =
        window.innerHeight - root.getBoundingClientRect().top - 152;
      const k = Math.min(root.clientWidth / w, Math.max(300, available) / 1020);
      stage.style.transform = "translateX(-50%) scale(" + k + ")";
      root.style.height = 1020 * k + "px";
    };
    const observer = new ResizeObserver(scale);
    observer.observe(root);
    window.addEventListener("resize", scale);
    scale();
    let previous: State = {};
    let lastAction = "",
      lastUpdate = 0,
      hintSince = 0,
      hint = "";
    let frame = 0,
      painted = -1,
      wasPlaying = false;
    const paint = (ms: number) => {
      const t = p.now;
      if (
        p.playing ||
        p.manual ||
        wasPlaying !== p.playing ||
        t !== painted ||
        p.midi.running
      ) {
        wasPlaying = p.playing;
        const s = p.state;
        paintMixer(stage, p, s);
        stage
          .querySelectorAll<HTMLElement>(".deck")
          .forEach((el, i) => paintDeck(el, p, decks[i]));
        if (seek.current) {
          seek.current.value = String(t);
        }
        if (progress.current) {
          drawWave(progress.current, p.data.overview, t, session.duration);
        }
        if (elapsed.current) {
          elapsed.current.textContent =
            clock(t) + "." + String(Math.floor(100 * (t % 1))).padStart(2, "0");
        }
        if (p.playing && painted >= 0 && Math.abs(t - painted) < 0.25) {
          const key = Object.keys(s).find((k) => s[k] !== previous[k]);
          if (key) {
            lastAction =
              controls[key].label + " · " + describe(key, s[key], s.effect);
            lastUpdate = ms;
          }
        }
        previous = s;
        painted = t;
      }
      if (hint !== p.hint) {
        hint = p.hint;
        hintSince = ms;
      }
      const current = session.transitions.findLast((x) => x.at <= t + 0.001);
      if (action.current) {
        action.current.textContent =
          current?.technique ||
          session.clips.find((c) => local(c, t) >= 0)?.name ||
          session.title;
      }
      if (message.current) {
        message.current.textContent =
          hint && ms - hintSince < 2800
            ? hint
            : ms - lastUpdate < 1250 && lastAction
              ? lastAction
              : p.manual
                ? "Doble clic para devolver un control a la sesión"
                : "";
      }
      frame = requestAnimationFrame(paint);
    };

    frame = requestAnimationFrame(paint);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", scale);
      cancelAnimationFrame(frame);
    };
  }, [view, decks, session, manual]);
  useEffect(() => {
    document.title = session.title + " · DJ Pro";
    const keyboard = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPick(-1);
        setOpen(false);
      }
      if (document.activeElement?.matches("input,button")) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        void p.play();
      }
      if (e.key === "ArrowRight") {
        p.seek(p.now + 5);
      }
      if (e.key === "ArrowLeft") {
        p.seek(p.now - 5);
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [session]);
  return (
    <div className="shell">
      <header>
        <div className="logo">
          <i />
          {"DJ PRO"}
        </div>
        <div className="title" title={session.title}>
          {session.title}
        </div>
        <nav className="actions">
          <Button
            disabled={p.loading || p.opening}
            aria-label="Abrir sesión"
            title="Seleccionar performance.json, session.mp3 y pistas .s16"
            onClick={() => filePicker.current?.click()}
          >
            <Icon name="folder" />
            <span>Abrir</span>
          </Button>
          <Input
            ref={filePicker}
            type="file"
            multiple
            hidden
            aria-label="Archivos de la sesión"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (!files.length) {
                return;
              }
              void p
                .open(files)
                .then(() => {
                  setRevision((x) => x + 1);
                  setDecks(initialChannels());
                  setPick(-1);
                })
                .catch((error: unknown) => {
                  p.error = String(error);
                  refresh();
                });
            }}
          />
          <Button
            className={"mode " + (p.manual ? "active" : "")}
            disabled={p.loading || p.opening}
            onClick={() => void p.mode()}
          >
            {p.loading
              ? "Cargando…"
              : p.manual
                ? "Volver al replay"
                : "Mezclar"}
          </Button>
          <Button
            aria-label="Pantalla completa"
            onClick={() => {
              const task = document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen();
              void task.catch(() => {
                p.error = "Pantalla completa no disponible";
                refresh();
              });
            }}
          >
            <Icon name="expand" />
          </Button>
        </nav>
      </header>
      <div className="tools">
        <div className="panels">
          {views.map((v, i) => (
            <Button
              key={v}
              aria-pressed={i === view}
              onClick={() => setView(i)}
            >
              {v}
            </Button>
          ))}
        </div>
        <div className="decks">
          {decks.map((ch, i) => (
            <Button key={i ? "B" : "A"} onClick={() => choose(i)}>
              {i ? "B" : "A"} · CH {ch} ⌄
            </Button>
          ))}
          {p.manual && (
            <>
              <Button
                title="Cambiar salida"
                onClick={() => {
                  p.monitor =
                    outputs[(outputs.indexOf(p.monitor) + 1) % outputs.length];
                  p.update();
                  refresh();
                }}
              >
                {["A", "B"].includes(p.monitor) ? "Cue " : ""}
                {p.monitor} ↻
              </Button>
              <Button
                aria-label="Restaurar automatizaciones"
                onClick={() => {
                  p.overrides = {};
                  p.update();
                  p.seek(p.now);
                }}
              >
                <Icon name="reset" />
              </Button>
            </>
          )}
        </div>
        {pick >= 0 && (
          <div className="popup">
            {channels.map((n) => (
              <Button
                key={n}
                onClick={() => {
                  const next = [...decks];
                  if (next[1 - pick] === n) {
                    next[1 - pick] = next[pick];
                  }
                  next[pick] = n;
                  setDecks(next);
                  setPick(-1);
                }}
              >
                CH {n} ·{" "}
                {session.clips.find((c) => c.channel === n && !c.port)?.name ||
                  "Sin pista"}
              </Button>
            ))}
          </div>
        )}
      </div>
      {p.error && (
        <div className="error" role="alert">
          {p.error}
          <Button
            onClick={() => {
              p.error = "";
              refresh();
            }}
          >
            Cerrar
          </Button>
        </div>
      )}
      <div className="holder" ref={holder}>
        <div key={revision} className={"stage view" + view}>
          <Deck
            channel={decks[0]}
            photo={bundle.deck}
            p={p}
            changeChannel={() => choose(0)}
          />
          <MixerPanel photo={bundle.mixer} p={p} />
          <Deck
            channel={decks[1]}
            photo={bundle.deck}
            p={p}
            changeChannel={() => choose(1)}
          />
        </div>
      </div>
      <footer>
        <div className="caption">
          <strong ref={action} />
          <span ref={message} />
        </div>
        <div className="transport">
          <Button aria-label="Transición anterior" onClick={() => go(false)}>
            <Icon name="previous" />
          </Button>
          <Button
            className="start"
            disabled={p.loading}
            aria-label={p.playing ? "Pausar" : "Reproducir"}
            onClick={() => void p.play()}
          >
            <Icon name={p.playing ? "pause" : "play"} />
          </Button>
          <Button aria-label="Transición siguiente" onClick={() => go(true)}>
            <Icon name="next" />
          </Button>
          <span ref={elapsed} className="clock" />
          <div className="timeline">
            <canvas ref={progress} width="1900" height="96" />
            {session.transitions.map((x, i) => (
              <i
                key={x.at + "-" + x.technique}
                style={{ left: (x.at / session.duration) * 100 + "%" }}
                title={String(i + 1)}
              />
            ))}
            <Input
              ref={seek}
              aria-label="Posición"
              type="range"
              min={0}
              step={0.001}
              max={session.duration}
              defaultValue={0}
              onInput={(e) => p.seek(Number(e.currentTarget.value))}
            />
          </div>
          <span className="duration">{clock(session.duration)}</span>
          <Button
            aria-label="Lista de transiciones"
            className="list"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            ☷
          </Button>
        </div>
        {open && (
          <div className="popup listbox">
            <Button
              onClick={() => {
                p.seek(0);
                setOpen(false);
              }}
            >
              00:00　Inicio
            </Button>
            {session.transitions.map((x) => (
              <Button
                key={x.at + "-" + x.technique}
                onClick={() => {
                  p.seek(x.at);
                  setOpen(false);
                }}
              >
                {clock(x.at)}　{x.technique}
              </Button>
            ))}
          </div>
        )}
      </footer>
    </div>
  );
}
const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<App />);
}
