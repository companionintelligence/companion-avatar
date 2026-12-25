import { afterEach, expect, it } from "vitest";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditFiles, matrix } from "./release-candidate.mjs";

const file = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");
const current = JSON.parse(file("release/candidate.json"));
const channels = JSON.parse(file("release/channels.json"));
const table = (changes = {}, rows = channels) =>
  matrix({ ...current, ...changes }, rows, current.version, current.version);
it("keeps the published checklist in sync with every configured target", () => {
  expect(table()).toBe(file("docs/RELEASE-MATRIX.md"));
});
it("rejects stale proxy image metadata", () => {
  expect(() => matrix(current, channels, current.version, "0.2.0")).toThrow(/proxy/);
});
it.each([
  { publicRuntime: "qa" },
  { stage: "public" },
  { releaseMode: "automatic" },
  { privateOnly: [] },
  { tag: "v9.8.7-rc.1" },
  { tag: current.tag + "-rc.2" },
])("rejects unsafe release settings %j", (patch) => {
  expect(() => table(patch)).toThrow();
});
it("rejects a missing, duplicate or misrouted store and a blank acceptance test", () => {
  const [first, ...rest] = channels;
  for (const rows of [
    rest,
    [...channels, first],
    [[first[0], first[1], "unity", ...first.slice(3)], ...rest],
    [[...first.slice(0, -1), " "], ...rest],
  ]) {
    expect(() => table({}, rows)).toThrow();
  }
});
let dir;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});
it.each([
  "0.wav",
  "voice.mp3",
  "visitor.wav",
  "debug.map",
  "lam.zip",
  ".env.local",
  "flashhead.json",
  "private.mp4",
])("blocks unexpected media or private files %s", (name) => {
  dir = mkdtempSync(join(tmpdir(), "june-"));
  writeFileSync(join(dir, name), "x");
  expect(() => auditFiles(dir)).toThrow();
});
it("hashes the actual bytes and refuses links", () => {
  dir = mkdtempSync(join(tmpdir(), "june-"));
  writeFileSync(join(dir, "index.html"), "abc");
  expect(auditFiles(dir)).toEqual([
    {
      path: "index.html",
      bytes: 3,
      sha256:
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    },
  ]);
  symlinkSync(dir, join(dir, "other"), "junction");
  expect(() => auditFiles(dir)).toThrow(/link/);
});
it("keeps the dry run separate from distribution and covers the XR and phone tests", () => {
  const workflow = file(".github/workflows/june-candidate.yml");
  expect(workflow).toContain("contents: read");
  expect(workflow).not.toMatch(
    /secrets\.|: write|gh release|wrangler|publish=true|\bdeploy\b/,
  );
  for (const step of [
    "pnpm release:verify",
    "pnpm test:tour",
    "pnpm test:portrait",
    "apps/web/dist xr",
    "apps/vision-pro/dist webgl2",
  ])
    expect(workflow).toContain(step);
});
