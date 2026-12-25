# `assets/` — shared avatar/environment media (single source of truth)

Heavy binary media served under `/assets/*` lives **here, once**, and is packed into
each app's `public/` at build time. This is the only committed copy.

```
assets/
├── avatars/       # .glb (RPM/CI, rocketbox/, the Companion), .vrm (HumGen, vrm/), drawn/*.bin (the Hologram's points)
│                  # and portraits-02/ with a picture of each
├── animations/    # shared body-animation clips (.glb / .vrma)
├── environments/  # the rooms (.glb), a folder for each with its sounds and its picture for the
│                  # gallery, and the studio's HDRI (.hdr), the image most scenes are lit by
├── voices/        # what the hosts of the scenes are recorded saying, a folder for each host
└── props/         # models of old machines, from which the machine room is built. No app carries them
```

## How it gets into a build

Each app runs [`scripts/pack-assets.mjs`](../scripts/pack-assets.mjs) on `predev`,
`prebuild`, and `prepreview` (wired in each `apps/*/package.json`). The script:

1. **Gates the build** — every file referenced by
   [`AvatarOptions.ts`](../packages/core/src/components/scene/avatar/AvatarOptions.ts),
   a [scene](../packages/core/src/components/scene/environment),
   [`StudioEnvironment.tsx`](../packages/core/src/components/scene/environment/StudioEnvironment.tsx) or a table of
   [recorded lines](../packages/core/src/services/tts/recorded) must resolve to a file here, or the build fails before Vite runs. The marketplace
   image can never ship a catalog that 404s.
2. Copies `assets/{avatars,animations,environments,voices}` →
   `apps/<app>/public/assets/{avatars,animations,environments,voices}`.
3. Warns about orphans (files here not referenced by a catalog).

The per-app `public/assets/{avatars,animations,environments,voices}` dirs are **gitignored** —
regenerated, never committed, so there is zero duplication or drift across `web` /
`vision-pro`, and `pnpm --filter @ci-avatar/web build` (the marketplace container build)
always packages the full, current set.

## Adding a file

[`docs/ASSET-PIPELINE.md`](../docs/ASSET-PIPELINE.md#how-a-file-gets-into-the-app) says how a room, a
sound, a recording, a picture or an avatar gets in, and what else each needs: a name in the app's
source and a credit. For an avatar, follow [`docs/avatar.md`](../docs/avatar.md#adding-an-avatar).

Browsers keep everything under `/assets/` for a year, so a file that changes after a release needs a
new name.

A file that has shipped is never replaced under its own name, because browsers keep `/assets/` for a year. Give the new one
a new name, and the old name an entry in `REPLACED_MODELS`
([`avatarState.ts`](../packages/core/src/components/scene/avatar/avatarState.ts)). [`docs/avatar.md`](../docs/avatar.md) says
which scripts rebuilt the avatars that are here.

## Changing the machine room

`environments/machine-room-01.glb` and its small version for phones are built from the models in `props/`, in Blender.
[`docs/DIORAMA.md`](../docs/DIORAMA.md) has the commands, the rules for the set and the list of machines.

## The studio lighting

`environments/studio_small_03_1k.hdr` is the image the plain studio is lit by: "Studio Small 03" by
Greg Zaal, from Poly Haven, CC0 (credited in
[`scripts/third-party/assets.mjs`](../scripts/third-party/assets.mjs) and [`NOTICE.md`](../NOTICE.md)).
[`StudioEnvironment.tsx`](../packages/core/src/components/scene/environment/StudioEnvironment.tsx)
names it (`STUDIO_HDRI_URL`), which is how `pack-assets` knows to gate it.

It ships with every app so the scene needs no network to light itself. It used to be fetched
from raw.githack.com, and when that host failed on 2026-11-24 the page went blank. If the file
ever fails to load anyway, the same component lights the scene with generated lighting instead
of throwing.

To change it: add the new file under a new name, then update `STUDIO_HDRI_URL`, the credit, and
`StudioEnvironment.dom.test.tsx` (which pins the file's bytes), and look at an avatar again: the
generated fallback was tuned against this image's brightness.
