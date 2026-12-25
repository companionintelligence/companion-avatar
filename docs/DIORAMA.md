# The Machine Room

The companion stands in a mainframe hall of the 1970s: tape drives along the back wall, processors and disk drives down the
sides, a desk with a terminal, and tape reels on the shelves. It is the scene the web app opens on. The idea comes from the
Metahermit GDD (`ci-metahermit/Docs/GDD.md`, §2 "The Set"): the room of a mind that grew up among these machines.

## Using it

- It is the default: `sceneConfig` in `packages/core/src/components/scene/sceneTypes.ts` has `environment: 'datacenter-1970s'`.
  The phone, desktop and Vision Pro apps open with June in Bay 07 instead, until somebody has chosen another character
  (`inBay07` in `packages/core/src/services/llm/config/bay07.ts`).
- `?env=none` opens the web app on the plain studio, and `?env=retrofutura` on Bay 07.
- In code, pass a `sceneConfig` with the `environment` you want to `Viewport3D` or `Scene3D`. `<DatacenterDiorama />` alone
  draws the room in any React Three Fiber scene. `MachineRoomLight` lights a figure in it.
- In AR the room is left out, because the companion stands in the person's own.

## How it is drawn

The light of the room never changes, so it is calculated once, in Blender, and painted into one picture.
`DatacenterDiorama.tsx` shows that picture on one mesh, without a single lamp. That is why a phone shows the same room as a
desktop.

| | Desktop | Phone and tablet |
|---|---|---|
| File | `machine-room-02.glb`, 1.1 MB | `machine-room-02.small.glb`, 0.6 MB |
| Picture | 4096 px | 2048 px |
| Triangles | 41,000 | 41,000 |

What moves is drawn on top: the twelve tape reels turn, and 260 indicator lamps blink. With reduced motion, and while
the product film is captured, they stand still.

The companion does not wait for the room. The room fades in when its file has arrived, and if it never does the companion
stands before the page's own background.

`MachineRoomLight.tsx` lights the companion alone: a warm key light from the front right with a soft shadow, a fill, and a rim
in the room's teal. The room's lamps are also drawn into a small reflection map, for skin, eyes and leather. Cartoon avatars
(VRMs with toon materials) get one plain white lamp, which shows them in the colours they were painted in. The room has a tone
curve of its own (`rendering/toneCurve.ts`) and no post-processing.

## Changing it

```bash
blender --background --python-exit-code 1 --python scripts/machine-room.py -- <folder> final   # 4 minutes on a large GPU
node scripts/machine-room-pack.mjs <folder> assets/environments 02
```

`look` in place of `final` renders the app's opening views, and `draft` paints a small picture quickly. Give a changed room a
new number, and use it in `DatacenterDiorama.tsx`: `/assets/` is cached for a year. `scripts/pack-assets.mjs` copies
`assets/environments/` into the apps and fails when a file that the code names is not there.

### Rules for the set

- "Diegetic warm, chrome cool": amber (`#e8a24a`) on the hardware, Companion's teal and aqua (`#00a9a7`, `#72ddd4`) on walls and
  doors, and mint only for a lamp that means "live".
- No invented logos, labels or model numbers on the machines. The only sign on the wall is Companion's own mark.
- Nothing stands between the opening camera and the companion, who stands at the origin and is 1.5 to 1.9 m tall.
- The machines have every side that can be seen from over the floor, and none besides. `FLOOR` in the script is that floor. It
  is the same as `bounds` in `machineRoom.ts`, and `indoors` there keeps a visitor's view over it. Change them together.

## The machines

`assets/props/` holds twelve models of real machines. Seven of them stand in the room. The apps do not carry these files,
only the finished room.

| Model | Year | Largest side | In the room | Source name |
|---|---|---|---|---|
| IBM RAMAC 305 | 1956 | 1.70 m | yes | `ibm-ramac-305-first-hard-drive-1956` (FBX) |
| IBM 1401 Mainframe | 1959 | 1.70 m | | `ibm-1401-mainframe-date-1959` (FBX) |
| IBM 1401 CPU | 1959 | 1.70 m | yes | `ibm-1401-central-processing-unit` (.blend) |
| Engelbart Mouse | 1963 | 0.15 m | | `first-mouse-douglas-engelbart-date1963` (FBX) |
| Plugboard | — | 0.90 m | yes | `plugboard-ancient-coding` (FBX) |
| KENBAK-1 | 1971 | 0.48 m | | `kenbak-1-first-personal-computer` (FBX) |
| Xerox Alto | 1973 | 1.20 m | yes | `xerox-alto-son-of-douglas-engelbart-1973` (FBX) |
| IBM 3350 Disk | 1975 | 1.50 m | yes | `ibm-3350-madrid` (.blend) |
| Commodore PET | 1977 | 0.50 m | | `commodore-pet` (FBX) |
| IBM 3178 Terminal | 1979 | 0.50 m | | `ibm-3178` (.blend) |
| IBM 2401 Tape | — | 1.83 m | yes | `ibm-2401` (.blend) |
| Prológica CP-500 | 1982 | 0.55 m | yes | `cp-500-prologica-trs-80-model-iii-clone` (FBX) |

They were exported with a headless Blender script (`fbx2glb.py`, kept with the source archive at `llm-metahuman/scene/`),
scaled to the real machine's size and set on the floor. `node scripts/prop-glb.mjs` measures them. Known faults:

- **Four have no pictures.** The export looked for loose picture files, and a `.blend` keeps its pictures inside. So the 1401
  CPU, 2401, 3178 and 3350 came out as white boxes. `scripts/machine-room.py` paints the three it uses: a pale frame, charcoal
  wells and teal doors. To get the originals back, open the `.blend`, run
  `bpy.ops.file.unpack_all(method='USE_LOCAL')`, and make the export fail when a picture is missing. The models are at
  `sketchfab.com/hegemonbill`, collection `metahuman`; downloading them needs an account.
- **`kenbak-1.glb` and `ibm-3178-terminal.glb` have parts at different scales.** They need the source archive.
- **`ibm-1401-mainframe.glb` is 5.9 MB for 0.4 MB of geometry.** `scripts/prop-glb.mjs --repair` took a stray backdrop out of the
  scene, but its data is still in the file.

## Licensing

The machines are Sketchfab models of real, trademarked hardware; keep the depiction nominative and historical. The seven in
the room are CC BY 4.0, by museudocomputador and maxdragon (for the Prológica CP-500 the author is probable, not certain). That licence asks for credit and for a note of what was changed.
`NOTICE.md` and the apps' `THIRD-PARTY-NOTICES.txt` give both. The author of the Commodore PET is unknown, and it is not in the room.
Record the author and licence in `NOTICE.md` and `scripts/third-party/assets.mjs` when a machine is added or replaced.
