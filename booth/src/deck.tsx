import { memo, useRef, useState } from "react";

import { clamp, local, meterRate, rate } from "./model";
import type { Clip } from "./model";
import { clock } from "./player";
import type { Player } from "./player";
import type { DeckAction } from "./engine";
import { Button } from "./components/ui";
import { box, skin } from "./mixer";

export function loaded(p: Player, channel: number) {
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
function position(p: Player, clip: Clip) {
  const source = p.sources[clip.channel - 1];
  if (p.manual && source?.index === p.session.clips.indexOf(clip)) {
    return clamp(source.position / rate, 0, clip.duration);
  }
  const pos = local(clip, p.now);
  return pos < 0 ? (p.now >= clip.at ? clip.duration : 0) : pos;
}
export function drawWave(
  canvas: HTMLCanvasElement,
  wave: Uint8Array,
  pos: number,
  seconds: number,
  zoom = false,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }
  const w = canvas.width,
    h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const range = zoom ? 8 : seconds;
  const start = zoom ? pos - range * 0.32 : 0;
  const cursor = ((pos - start) / range) * w;
  ctx.fillStyle = "#0c131d";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < w; i += 3) {
    const first = Math.floor((start + (i * range) / w) * meterRate);
    const end = Math.max(
      first + 1,
      Math.floor((start + ((i + 3) * range) / w) * meterRate),
    );
    let v = 0;
    for (let j = first; j < end; j++) {
      v = Math.max(v, wave[j] || 0);
    }
    const amp = Math.sqrt(v / 255) * h * 0.47;
    ctx.fillStyle = i < cursor ? "#ff9b43" : "#2277ff";
    ctx.fillRect(i, h / 2 - amp, 2.7, amp * 2);
    ctx.fillStyle = i < cursor ? "#ffefd1" : "#87d9ff";
    ctx.fillRect(i, h / 2 - amp * 0.4, 2.7, amp * 0.8);
  }
  ctx.fillStyle = "#fff";
  ctx.fillRect(cursor - 1, 0, 3, h);
}
export function paintDeck(root: HTMLElement, p: Player, channel: number) {
  const clip = loaded(p, channel);
  const canvas = root.querySelector("canvas");
  if (!canvas) {
    return;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }
  const source = p.sources[channel - 1];
  const pos = clip ? position(p, clip) : 0;
  const running =
    clip && local(clip, p.now) >= 0 && !source?.paused && p.playing;
  root.classList.toggle("running", !!running);
  root.classList.toggle(
    "loop",
    !!source?.loop || (!!clip && clip.repeat > 1 && !!running),
  );
  root
    .querySelector<HTMLElement>(".center")
    ?.style.setProperty("--rotation", pos * 200 + "deg");
  ctx.fillStyle = "#080b10";
  ctx.fillRect(0, 0, 880, 500);
  const text = (
    str: string,
    x: number,
    y: number,
    size: number,
    color = "#f4f6fb",
    width = 850,
  ) => {
    ctx.fillStyle = color;
    ctx.font = "600 " + size + "px Arial,sans-serif";
    ctx.fillText(str, x, y, width);
  };
  text("CH " + channel, 14, 39, 28, "#ffb041");
  if (!clip) {
    text("Sin pista", 20, 240, 40);
    return;
  }
  const index = p.session.clips.indexOf(clip);
  const wave = p.data.waves[index];
  const speed = source?.speed ?? 1;
  text(clip.name, 119, 40, 32, "#fff", 740);
  text(
    clip.stem ||
      (source?.reverse || clip.reversed
        ? "REV"
        : clip.repeat > 1
          ? "LOOP × " + clip.repeat
          : "TRACK " + String(index + 1).padStart(2, "0")),
    14,
    84,
    24,
    "#7bc6ff",
    300,
  );
  text(clip.key ?? " ", 349, 84, 24);
  text(clock(clip.duration), 488, 84, 26);
  text(
    running
      ? "PLAY"
      : pos === 0
        ? "CUE"
        : source?.paused || !p.playing
          ? "PAUSE"
          : "END",
    750,
    84,
    27,
    running ? "#99fbbc" : "#ffb041",
  );
  const zoom = root.querySelector<HTMLCanvasElement>(".zoomWave");
  const overview = root.querySelector<HTMLCanvasElement>(".overview");
  if (!overview || !zoom) {
    return;
  }
  drawWave(zoom, wave, pos, clip.duration, true);
  drawWave(overview, wave, pos, clip.duration);
  ctx.drawImage(zoom, 0, 100);
  ctx.drawImage(overview, 0, 438);
  if (clip.bpm) {
    const interval = 60 / clip.bpm;
    for (
      let i = Math.ceil((pos - 2.56) / interval);
      i * interval <= pos + 5.44;
      i++
    ) {
      const x = (i * interval - pos + 2.56) * 110;
      ctx.fillStyle = i % 4 ? "#aab2c0" : "#ff5649";
      ctx.fillRect(x, 100, 3, i % 4 ? 9 : 20);
    }
  }
  text("TIME", 10, 360, 20, "#b4bbc8");
  text(clock(pos), 10, 419, 60);
  text(
    "." + String(Math.floor(pos * 1000) % 1000).padStart(3, "0"),
    169,
    418,
    34,
  );
  text("TEMPO", 350, 360, 20, "#b4bbc8");
  const tempo = 100 * (speed * clip.speed - 1);
  text((tempo >= 0 ? "+" : "") + tempo.toFixed(2) + "%", 350, 416, 46);
  text("BPM", 662, 360, 20, "#ffaf4f");
  text(clip.bpm ? (clip.bpm * speed).toFixed(2) : "—", 660, 419, 54, "#ffaf4f");
  root.style.setProperty("--pitch", clamp(tempo / 16, -1, 1) * 107 + "px");
  const title = root.querySelector<HTMLButtonElement>(".display");
  if (title) {
    title.title =
      clip.name + " · " + (clip.key ?? "") + " · " + (clip.bpm ?? "—") + " BPM";
  }
  const center = root.querySelector<HTMLElement>(".center span");
  if (center) {
    center.textContent = clock(pos);
  }
}
function hit(
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  action: () => void,
  cls = "",
) {
  return (
    <Button
      key={name}
      title={name}
      aria-label={name}
      style={box(x, y, w, h)}
      className={"touch " + cls}
      onClick={action}
    />
  );
}

export const Deck = memo(function Deck({
  channel,
  photo,
  p,
  changeChannel,
}: {
  channel: number;
  photo: string;
  p: Player;
  changeChannel: () => void;
}) {
  const [markers, setMarkers] = useState(new Map<string, number>());
  const [loopIn, setLoopIn] = useState(0);
  const jog = useRef(0);
  const move = (action: DeckAction["action"], value = 0) => {
    const clip = loaded(p, channel);
    if (!clip) {
      return;
    }
    if (p.manual && p.now >= clip.at && local(clip, p.now) >= 0) {
      p.deck({ channel, action, value });
    } else if (action === "seek" || action === "cue") {
      p.seek(clip.at + value);
      if (action === "cue") {
        void p.play(false);
      }
    } else if (action === "play") {
      if (local(clip, p.now) < 0) {
        p.seek(clip.at);
      }
      void p.play();
    } else {
      p.notify("Activa Mezclar con el canal en reproducción");
    }
  };
  function jump(beats: number) {
    const clip = loaded(p, channel);
    if (clip) {
      move(
        "seek",
        clamp(
          position(p, clip) + (beats * 60) / (clip.bpm || 120),
          0,
          clip.duration,
        ),
      );
    }
  }
  function loop(beats: number) {
    const c = loaded(p, channel);
    if (c) {
      move(
        "loop",
        p.sources[channel - 1]?.loop ? 0 : (beats * 60) / (c.bpm || 120),
      );
    }
  }
  function hot(i: number) {
    const c = loaded(p, channel);
    if (!c) {
      return;
    }
    const key = c.file + "-" + i;
    const saved = markers.get(key);
    if (saved !== undefined) {
      move("seek", saved);
    } else {
      setMarkers(new Map(markers).set(key, position(p, c)));
      p.notify(
        "Hot cue " +
          String.fromCharCode(65 + i) +
          " · " +
          clock(position(p, c)),
      );
    }
  }
  return (
    <div className="unit deck" style={skin(photo)}>
      <Button
        className="display"
        aria-label="Buscar en pista"
        onClick={(e) => {
          const c = loaded(p, channel);
          if (c) {
            move(
              "seek",
              clamp(
                (e.clientX - e.currentTarget.getBoundingClientRect().x) /
                  e.currentTarget.getBoundingClientRect().width,
              ) * c.duration,
            );
          }
        }}
      >
        <canvas width="880" height="500" />
        <canvas hidden className="zoomWave" width="880" height="233" />
        <canvas hidden className="overview" width="880" height="62" />
      </Button>
      <div className="center">
        <b>CH {channel}</b>
        <span />
      </div>
      <Button
        className="jog touch"
        aria-label="Jog · desplazar"
        style={box(413, 735, 486)}
        onPointerDown={(e) => {
          jog.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            const delta = e.clientX - jog.current;
            jog.current = e.clientX;
            jump(delta * 0.025);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") {
            jump(1);
          }
          if (e.key === "ArrowLeft") {
            jump(-1);
          }
        }}
      />
      {hit("Cambiar canal", 247, 98, 165, 36, changeChannel)}
      {hit("Seleccionar canal", 702, 241, 99, 99, changeChannel)}
      {hit("Play / Pause", 110, 988, 78, 78, () => move("play"), "playKey")}
      {hit("Cue", 110, 887, 78, 78, () => move("cue"), "cueKey")}
      {hit("Loop 4", 87, 535, 32, 31, () => loop(4), "loopKey")}
      {hit("Loop 8", 144, 535, 32, 31, () => loop(8), "loopKey")}
      {hit("In", 87, 476, 39, 39, () => {
        const c = loaded(p, channel);
        if (c) {
          setLoopIn(position(p, c));
        }
      })}
      {hit("Out", 144, 476, 39, 39, () => {
        const c = loaded(p, channel);
        if (c) {
          const length = position(p, c) - loopIn;
          if (length > 0.05) {
            move("seek", loopIn);
            move("loop", length);
          }
        }
      })}
      {hit("Exit", 211, 476, 38, 38, () => move("loop", 0))}
      {hit("Slip", 82, 353, 34, 20, () => move("slip"))}
      {hit("Reverse", 92, 661, 40, 47, () => move("reverse"))}
      {hit("Beat Jump −", 87, 587, 33, 29, () => jump(-4))}
      {hit("Beat Jump +", 144, 587, 33, 29, () => jump(4))}
      {hit("Buscar −", 88, 803, 36, 36, () => jump(-1))}
      {hit("Buscar +", 132, 803, 36, 36, () => jump(1))}
      {hit("Tempo reset", 648, 871, 30, 30, () => move("rate", 1))}
      {Array.from("ABCDEFGH", (letter, i) =>
        hit("Hot cue " + letter, 182 + i * 66, 422, 51, 32, () => hot(i)),
      )}
      <Button
        className="pitch touch"
        aria-label="Tempo ±16 %"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            const rect = e.currentTarget.getBoundingClientRect();
            move(
              "rate",
              0.84 + 0.32 * clamp((e.clientY - rect.y) / rect.height),
            );
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            move(
              "rate",
              clamp(
                (p.sources[channel - 1]?.speed ?? 1) +
                  (e.key === "ArrowDown" ? 0.001 : -0.001),
                0.84,
                1.16,
              ),
            );
          }
        }}
      >
        <i />
      </Button>
    </div>
  );
});
