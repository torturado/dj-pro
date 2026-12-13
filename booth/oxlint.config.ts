import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";
import { readFileSync } from "node:fs";
const ui = JSON.parse(
  readFileSync(new URL("./ui-rules.json", import.meta.url), "utf8"),
);
export default defineConfig({
  extends: [cloudflare, ui],
  env: cloudflare.env,
  ignorePatterns: ["dist", "node_modules"],
});
