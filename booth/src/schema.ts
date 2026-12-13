import { z } from "zod";
import { controls, rate, aux } from "./model";
import type { Session } from "./model";

const number = z.number();
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const point = z.tuple([
  number,
  number,
  z.enum(["linear", "gain", "step", "smooth"]).optional(),
]);
const automation = z.record(
  z.string(),
  z.union([
    number,
    z.array(z.union([point, z.tuple([number, number])])).nonempty(),
  ]),
);
const clip = z.strictObject({
  sha256: digest,
  file: z.string().regex(/^input-\d+\.s16$/),
  name: z.string().trim().min(1),
  channel: z.int().min(1).max(6),
  input: z.int().min(0).max(4),
  scale: number.positive(),
  duration: number.min(64 / rate),
  at: number.nonnegative(),
  repeat: z.int().positive(),
  speed: number.positive(),
  controls: automation,
  wave: z.string().default(""),
  stem: z.string().optional(),
  port: z.enum(aux).optional(),
  reversed: z.boolean().optional(),
  key: z.string().optional(),
  bpm: number.positive().max(400).optional(),
});
export const schema = z.strictObject({
  masterSha256: digest.optional(),
  version: z.literal(1),
  title: z.string().trim().min(1),
  duration: number.positive(),
  clips: z.array(clip).nonempty(),
  controls: automation,
  transitions: z.array(
    z.object({
      at: number.nonnegative(),
      bars: number.nonnegative().optional(),
      technique: z.string().trim().min(1),
    }),
  ),
  meters: z.string().default(""),
  overview: z.string().default(""),
});
export const payload = z.object({
  session: schema,
  master: z.string().optional(),
  inputs: z.array(z.string()).optional(),
  deck: z.string(),
  mixer: z.string(),
});
function lane(id: string, points: Session["controls"][string], limit: number) {
  const spec = controls[id];
  if (!Object.hasOwn(controls, id)) {
    throw Error("Control desconocido: " + id);
  }
  let previous = -1;
  for (const [t, v, shape] of typeof points === "number"
    ? [[0, points]]
    : points) {
    if (
      t < 0 ||
      t <= previous ||
      t > limit ||
      v < spec.min ||
      v > spec.max ||
      (spec.options && !Number.isInteger(v)) ||
      (shape === "gain" && !spec.db)
    ) {
      throw Error("Curva fuera de rango: " + id + " @ " + t + " = " + v);
    }
    previous = t;
  }
}
export function validate(s: Session) {
  s.clips.sort((a, b) => a.at - b.at);
  for (const [key, points] of Object.entries(s.controls)) {
    lane(key, points, s.duration);
  }
  if (
    s.transitions.some(
      (item, i) =>
        item.at >= s.duration || (i > 0 && item.at <= s.transitions[i - 1].at),
    )
  ) {
    throw Error("Orden de transiciones incorrecto");
  }
  const files = new Set<string>();
  const ends = new Map<string, number>();
  for (const c of s.clips) {
    if (files.has(c.file)) {
      throw Error("Archivo duplicado: " + c.file);
    }
    files.add(c.file);
    const end = c.at + c.duration * c.repeat;
    if (
      end > s.duration + 1 / rate ||
      (!c.port && c.input === 4 && [2, 5].includes(c.channel))
    ) {
      throw Error("Pista inválida: " + c.name);
    }
    const bus = c.port || "ch" + c.channel;
    const path = bus + "." + c.input;
    const local = Object.keys(c.controls).length > 0;
    if (
      [path, bus, local ? bus + "Any" : ""].some(
        (k) => (ends.get(k) ?? 0) > c.at + 1 / rate,
      )
    ) {
      throw Error(
        "Solape en " +
          bus +
          " · usa otro canal o automatización global por entrada",
      );
    }
    ends.set(path, end);
    if (local || c.port) {
      ends.set(bus, end);
    }
    ends.set(bus + "Any", Math.max(ends.get(bus + "Any") ?? 0, end));
    for (const [key, points] of Object.entries(c.controls)) {
      const id = "ch" + c.channel + "." + key;
      if (c.port || id in s.controls) {
        throw Error("Automatización duplicada: " + id);
      }
      lane(id, points, c.duration);
    }
  }
}
