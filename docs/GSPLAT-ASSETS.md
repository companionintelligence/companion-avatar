# Gaussian portraits

## Included heads

In **Settings → Avatar → Neural heads**, choose Jack, Jane, John or Sasha. Alternatively search for “neural”,
“Gaussian” or “splat”. Choose **Save**. The project owner confirmed public use of these four presets.
Each choice fetches its own 20,018-point pair from the app. The source archives, model weights, original skin
and animation GLBs stay outside the build. [Implementation and limitations](NEURAL-RENDERING.md).

## Convert an additional head

Use a local LAM bundle to make a talking head for the Avatar picker. The converter uses Python 3.9 or later and its standard library. It accepts the packed skin and Gaussian offsets in the [gsplat-talkinghead preset format](https://github.com/NavodPeiris/gsplat-talkinghead/tree/5da2574ef3fc9820c3d74cc89e00a0c3c771091a/gsplat-talkinghead/assets). A scene PLY, a photo or a bare offset map cannot supply the rig.

1. Choose local head archives you have permission to use. Keep source portraits, archives and converted files outside the checkout. The [upstream project](https://github.com/NavodPeiris/gsplat-talkinghead#avatars) describes self-hosting its four presets. It includes a [software license](https://github.com/NavodPeiris/gsplat-talkinghead/blob/5da2574ef3fc9820c3d74cc89e00a0c3c771091a/LICENSE). The upstream software license and the project owner’s confirmation have different scopes. Check source and likeness permissions separately for additional portraits.
2. From the repository root, run the command below with the path to the archive and a new output directory. Multiple ZIP paths are accepted. Keep the printed input digests with the output.
3. Open the Avatar picker in Settings and select **Add neural heads**. Select each matching pair together, such as `jane.splat` and `jane.face`. Up to four pairs can be loaded at once. Pick a name to switch heads. Choose **Replace neural heads** to load a different set. Reloading clears the set.
4. Face the avatar and start a conversation. Watch the jaw during speech and the eyelids between turns. Turn slightly to check depth. These close-up assets have limited rear coverage. They do not supply a walking body.

```sh
python3 scripts/gsplat/convert.py --out "$HOME/avatar-preview" /path/to/Jane.zip
```

The picker and its limits are defined by [NeuralHeads](../packages/core/src/components/control/NeuralHeads.tsx) and [importHeads](../packages/core/src/components/scene/splats/localHeads.ts). The paired file format carries no identifier. Keep the names and pairs together, as matching counts cannot tell two rigs apart.

## File contract

The input ZIP needs a single folder containing `skin.glb` and `offset.ply`. An optional `iris_occlusion.json` identifies the irises. Each input file and the whole archive must fit within 32 MiB. The converter only reads the relevant members into memory. It does not extract archive paths, resolve external buffers or run scripts from an archive. Choose a simple archive name up to 64 ASCII letters, digits, underscores or hyphens. Existing outputs are preserved.

| Output | Layout for N Gaussians | Why it matters |
| --- | --- | --- |
| `.splat` | N × 32 bytes. Six little-endian float32 values for position XYZ and axis scales, four RGBA bytes, four quaternion bytes in WXYZ order. | Each rest position adds the skin vertex and its matching offset in metres. The input RGB values are direct colours. Scale uses the exponential and alpha the logistic function. |
| `.face` | Three consecutive blocks, each N × 3 little-endian float32 values in XYZ order. | The blocks contain jaw opening, combined blinks and combined smiles. A blink moves the marked iris points down and behind the lids to reduce highlights through closed eyes. |

Keep the original index order for both files. Applying the archive's display sort to either file separately will detach the expression from its Gaussian. See the reference renderer’s [centre calculation](https://github.com/myned-ai/gsplat-flame-avatar-renderer/blob/949ebac1b0df10b4eaa2e7569078584cbfb5522b/src/buffers/SplatBuffer.js#L291-L334) and [colour decoding](https://github.com/myned-ai/gsplat-flame-avatar-renderer/blob/949ebac1b0df10b4eaa2e7569078584cbfb5522b/src/loaders/INRIAV1PlyParser.js). This preview keeps three expression channels. Independent gaze, neck skinning and detailed speech shapes are outside the file contract.

## Check a conversion

Run `python3 -B -m unittest discover -s scripts/gsplat -v`. [The tests](../scripts/gsplat/test_convert.py) cover rest positions, colour, quaternion order, dense and sparse morphs, iris ranges, malformed inputs and collisions. Fixtures are synthetic. No portrait data is required.

The following inputs were checked at [revision 5da2574](https://github.com/NavodPeiris/gsplat-talkinghead/tree/5da2574ef3fc9820c3d74cc89e00a0c3c771091a). Each preset produced 20,018 points, 640,576 bytes of Gaussian data and 720,648 bytes of motion. Repeating the conversion produced byte-identical pairs.

| Input | SHA-256 of the original ZIP |
| --- | --- |
| Jack | `a958828965812bfc6d3b6ee787779e47431dba07fa57f7ac35efc4a837fbe515` |
| Jane | `ceec640517ca4f8acece973af8398d0307e856d7119a62ca6f33330495311c18` |
| John | `41d384bfe1df47ba3cc6121acab861ef504399d84bad256103ea3352137240f6` |
| Sasha | `2b1060bd83d2863cad80562d58b170930910bfa2860b289ee73be29c62f3230d` |
