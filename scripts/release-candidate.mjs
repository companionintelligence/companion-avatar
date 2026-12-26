// Preparation only. Deliberately has no network, signing or publishing operations.
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkRelease } from "../apps/mobile/scripts/check-release.mjs";
import { verifyAssets } from "../apps/desktop/scripts/store-payload.mjs";
import { assertNoDistSecrets } from "./check-dist-secrets.mjs";
import { assertPwa } from "./check-pwa.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (file) => readFileSync(join(root, file), "utf8");
const parse = (file) => JSON.parse(read(file));
const routes = {
  web: ["web webgpu webxr", ".github/workflows/pages-deploy.yml"],
  native: ["github mac mas win linux", ".github/workflows/native-release.yml"],
  mobile: [
    "iphone ipad android android-direct",
    ".github/workflows/mobile-release.yml",
  ],
  spatial: ["vision", "apps/vision-pro/scripts/store-build.mjs"],
  windows: ["msstore", ".github/workflows/windows-store.yml"],
  snap: ["snap", ".github/workflows/snap-build.yml"],
  flatpak: ["flatpak", "apps/desktop/scripts/flatpak-stage.sh"],
  manifests: ["brew winget scoop", ".github/workflows/package-manifests.yml"],
  unity: ["quest aura pico steam frame", "Unity · separate project"],
  containers: ["ghcr", ".github/workflows/docker-publish.yml"],
  catalog: ["marketplace", "CI Marketplace · separate project"],
  unreal: ["unreal stream", "CI-MetaHuman · separate project"],
};
const overrides = {
  mas: "apps/desktop/scripts/macos-appstore.sh",
  "android-direct": ".github/workflows/native-release.yml",
};
export function matrix(candidate, channels, webVersion, proxyVersion) {
  const {
    version,
    appleVersion,
    build,
    tag,
    stage,
    releaseMode,
    publicRuntime,
    experience,
    privateOnly,
  } = candidate;
  if (
    version !== webVersion ||
    version !== proxyVersion ||
    !tag?.startsWith("v" + version + "-rc.") ||
    !/^[1-9]\d*$/.test(tag.slice(version.length + 5))
  )
    throw Error("Candidate tag, web or proxy version mismatch");
  if (
    stage !== "preparation" ||
    releaseMode !== "manual" ||
    publicRuntime !== "tour" ||
    experience !== "retrofutura" ||
    !["FlashHead", "LAM", "QA bridge", "visitor audio"].every((x) =>
      privateOnly?.includes(x),
    )
  )
    throw Error("Check the private preview and manual release boundaries");
  const pending = new Map(
    Object.entries(routes).flatMap(([track, [ids]]) =>
      ids.split(" ").map((id) => [id, track]),
    ),
  );
  const rows = channels.map((row) => {
    if (
      !Array.isArray(row) ||
      row.length !== 6 ||
      row.some(
        (cell) =>
          typeof cell !== "string" || !cell.trim() || /[|\r\n]/.test(cell),
      )
    )
      throw Error("Incomplete channel");
    const [id, name, track, delivery, target, check] = row;
    if (pending.get(id) !== track)
      throw Error("Unknown, duplicate or misrouted channel " + id);
    pending.delete(id);
    const src = overrides[id] ?? routes[track][1];
    if (src.includes("/") && !existsSync(join(root, src)))
      throw Error("Missing route " + src);
    const tool = src.includes("/")
      ? "[" + src.split("/").at(-1) + "](../" + src + ")"
      : src;
    return "| " + [name, delivery, tool, target, check].join(" | ") + " |";
  });
  if (pending.size)
    throw Error("Missing channels " + [...pending.keys()].join(", "));
  return [
    "# June " + version + " distribution matrix",
    "",
    "Generated with `pnpm release:check --write` from [channel definitions](../release/channels.json).",
    "",
    "Proposed " +
      tag +
      " · Apple " +
      appleVersion +
      " · build " +
      build +
      " · manual release. Each row is a target with an outstanding acceptance test. A pipeline link identifies an entry point. It does not establish eligibility or a completed build.",
    "",
    "Follow the [release rehearsal](RELEASE-JUNE.md) before running a publishing workflow. GHCR also needs the [proxy build](../.github/workflows/publish-proxy.yml).",
    "",
    "| Channel | First delivery | Entry point | Test surface | Required evidence |",
    "|---|---|---|---|---|",
    ...rows,
    "",
  ].join("\n");
}

// All the sound an app may carry: June's room and her tour, the sounds of the other rooms, and what the hosts are
// recorded saying, which scripts/voices/record.mjs names by a hash.
const sounds =
  /^assets\/(?:environments\/(?:bay07(?:\.wav|\/june-(?:0\d|10)\.mp3)|(?:kitchen|workshop|observatory|record-shop)\/[a-z]+(?:-[a-z]+)*\.mp3)|voices\/[a-z]+\/[\da-f]{8}\.mp3)$/;

// Walk explicitly so a symlink can never pull in a file outside the payload.
export function auditFiles(dir, prefix = "") {
  const files = [];
  if (!lstatSync(dir).isDirectory())
    throw Error("Expected a real bundle directory");
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name),
      local = prefix + name,
      stat = lstatSync(path);
    if (
      /[\r\n\\]/.test(name) ||
      /^\.|(?:flashhead|juneqa|visitor|portrait-replay|^lam(?:[_.-]|$))|\.(?:map|pem|key|p12|mov|mp4|webm|ogg|m4a|flac)$/i.test(
        name,
      )
    )
      throw Error("Review unexpected payload " + local);
    if (stat.isDirectory()) files.push(...auditFiles(path, local + "/"));
    else {
      if (!stat.isFile())
        throw Error("Unexpected link or special file " + local);
      if (/\.(?:mp3|wav)$/i.test(name) && !sounds.test(local))
        throw Error("Unexpected audio " + local);
      files.push({
        path: local,
        bytes: stat.size,
        sha256: createHash("sha256").update(readFileSync(path)).digest("hex"),
      });
    }
  }
  return files;
}
function verify(app, candidate) {
  const project = join(root, "apps", app),
    dist = join(project, "dist");
  const files = auditFiles(dist);
  const assets = verifyAssets(dist, process.env.VITE_XR_SENTRY_DSN);
  for (const name of ["react-ai-voice-avatar", "gsplat-talkinghead"]) {
    const credit = `credits/${name}.txt`;
    if (read("apps/web/public/" + credit) !== read(`apps/${app}/dist/${credit}`))
      throw Error(`Attribution differs for ${name}`);
  }
  assertNoDistSecrets({ dist, envDirs: [root, project] });
  if (app === "web") {
    assertPwa({ publicDir: join(project, "public"), dist });
    if (files.some((x) => x.bytes > 25 * 1024 * 1024))
      throw Error("Pages file size limit exceeded");
  } else if (
    parse("apps/vision-pro/dist/manifest.json").version !== candidate.version
  )
    throw Error("Incorrect visionOS bundle version");
  const out = join(root, "output/release");
  mkdirSync(out, { recursive: true });
  const total = files.reduce((n, x) => n + x.bytes, 0);
  writeFileSync(
    join(out, app + ".json"),
    JSON.stringify({ candidate, app, total, assets, files }, null, 2) + "\n",
  );
  writeFileSync(
    join(out, app + ".sha256"),
    files.map((x) => x.sha256 + "  " + x.path + "\n").join(""),
  );
  console.log(app, files.length, "files", total, "bytes", assets);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const flags = process.argv.slice(2);
  if (flags.some((x) => !["--write", "--bundles"].includes(x)))
    throw Error("Expected --write or --bundles");
  const candidate = checkRelease(root);
  const channels = parse("release/channels.json");
  const md = matrix(
    candidate,
    channels,
    parse("apps/web/package.json").version,
    parse("apps/proxy/package.json").version,
  );
  const target = "docs/RELEASE-MATRIX.md";
  if (flags.includes("--write")) writeFileSync(join(root, target), md);
  if (md !== read(target))
    throw Error("Stale channel matrix. Run pnpm release:check --write");
  console.log(
    candidate.tag,
    channels.length,
    "channels checked. Preparation only.",
  );
  if (flags.includes("--bundles"))
    for (const app of ["web", "vision-pro"]) verify(app, candidate);
}
