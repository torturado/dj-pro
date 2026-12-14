import { build } from "esbuild";
import { writeFile, readFile } from "node:fs/promises";
const bundle = {
  bundle: true,
  minify: true,
  target: "es2022",
  logLevel: "info",
};
await build({
  ...bundle,
  entryPoints: ["src/render.ts", "src/video.ts"],
  platform: "node",
  outdir: "dist",
  outExtension: { ".js": ".cjs" },
});
const model = await build({
  ...bundle,
  entryPoints: ["src/model.ts"],
  format: "esm",
  write: false,
});
const { controls } = await import(
  "data:text/javascript;base64," +
    Buffer.from(model.outputFiles[0].contents).toString("base64")
);
await writeFile("dist/controls.json", JSON.stringify(controls, null, 2));
const worklet = await build({
  ...bundle,
  entryPoints: ["src/worklet.ts"],
  write: false,
});
const app = await build({
  ...bundle,
  entryPoints: ["src/app.tsx"],
  write: false,
  define: { WORKLET: JSON.stringify(worklet.outputFiles[0].text) },
});
const css = await readFile("src/style.css", "utf8");
const html = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DJ Pro · DJM-V10</title><style>${css}</style><body><main id="root"></main><script id="session" type="application/json">__SESSION__</script><script>${app.outputFiles[0].text.replaceAll("</script", "<\\/script")}</script></body></html>`;
await writeFile("dist/template.html", html);
