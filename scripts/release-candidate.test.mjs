import { afterEach, expect, it } from "vitest";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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
const audit = (path) => {
  dir = mkdtempSync(join(tmpdir(), "june-"));
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), "x");
  return auditFiles(dir).map((entry) => entry.path);
};
it.each([
  "assets/environments/bay07.wav",
  "assets/environments/bay07/june-10.mp3",
  "assets/environments/kitchen/burner.mp3",
  "assets/environments/record-shop/side-two.mp3",
  "assets/voices/june/0772e427.mp3",
  "assets/voices/felix/deadbeef.mp3",
])("lets the sound of the rooms and the hosts through: %s", (path) => {
  expect(audit(path)).toEqual([path]);
});
it("lets every sound in assets/ through, so a new room is added to the list", () => {
  const assets = new URL("../assets/", import.meta.url);
  const sounds = readdirSync(assets, { recursive: true })
    .filter((name) => /\.(?:mp3|wav)$/.test(name))
    .map((name) => "assets/" + name.replaceAll("\\", "/"));
  expect(sounds).toContain("assets/environments/bay07.wav");
  dir = mkdtempSync(join(tmpdir(), "june-"));
  for (const name of sounds) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), "x");
  }
  expect(auditFiles(dir)).toHaveLength(sounds.length);
});
it.each([
  "assets/environments/bay07/june-11.mp3",
  "assets/environments/bay07/hum.mp3",
  "assets/environments/kitchen.mp3",
  "assets/environments/kitchen/Burner.mp3",
  "assets/environments/kitchen/burner-2.mp3",
  "assets/environments/kitchen/burner.wav",
  "assets/environments/kitchen/-burner.mp3",
  "assets/environments/kitchen/visitor.mp3",
  "assets/environments/kitchen/take/burner.mp3",
  "assets/environments/garden/birds.mp3",
  "assets/voices/0772e427.mp3",
  "assets/voices/june/hello.mp3",
  "assets/voices/june/0772E427.mp3",
  "assets/voices/june/0772e427.wav",
  "assets/voices/june/0772e4270.mp3",
  "assets/voices/june/raw/0772e427.mp3",
  "other/assets/voices/june/0772e427.mp3",
  "voices/june/0772e427.mp3",
])("blocks any other sound: %s", (path) => {
  expect(() => audit(path)).toThrow(/Unexpected audio|unexpected payload/);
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
