# Three.js Rendering Enhancements

## Overview

The companion-avatar project now features a comprehensive, multi-platform rendering system optimized for:
- **Desktop** - High-quality visuals with WebGPU/WebGL2
- **Mobile** - Optimized performance with reduced resource usage
- **WebXR** - VR/AR support with spatial tracking
- **WebGPU** - Experimental next-gen rendering (with WebGL fallback)

## Architecture

### 1. Renderer Configuration System

Located in `/packages/core/src/components/scene/rendering/`

#### RendererConfig.ts
Provides platform detection and quality presets:

```typescript
// Automatically detect device capabilities
const capabilities = detectCapabilities()

// Get optimized quality settings
const quality = getRenderQuality(capabilities)
```

**Capabilities Detected:**
- Device type (mobile/tablet/desktop)
- WebGL2 support
- GPU vendor information
- Maximum texture size
- Device pixel ratio

**Quality Presets:**

| Feature | Low (Mobile) | Medium (Tablet) | High (Desktop) |
|---------|-------------|-----------------|----------------|
| Shadow Map | 512px | 1024px | 1024px |
| Antialiasing | MSAA (off without a graphics card) | MSAA | MSAA + Post |
| Pixel Ratio | ≤1.5x | ≤1.5x | ≤2x |
| Shadows | Off | On | On + Soft |
| Post-FX | Off | FXAA | FXAA + Bloom |
| Max Lights | 4 | 6 | 8 |

#### AdaptivePicture.tsx
The presets say where a device starts. From there the pixel ratio and the shadows follow what it can draw:

- `pictureLevels.ts` lists the levels for a screen, from the lightest to the best. An iPhone has pixel ratio 1, 1.5
  and 2, though its screen has 3: that would cost memory and heat and hardly shows. Desktops and tablets keep their shadows
  down to the pixel ratio of their preset, and lose them before they go below it. No level has more than 3840 x 2400 pixels.
- `pictureGovernor.ts` chooses one from the time between frames. The goal is 60 a second, or the screen's own rate if that is
  lower. It goes up a level after three seconds in time, and down after more than one second late. A step up that is too much
  is taken back within a second and tried again after a minute, then after two, four and so on. If a coarser picture does not
  help, as in Low Power Mode, it goes back to the one before. If it does help, the finer one gets one more try after five
  seconds, because a second or two of other work looks the same as too much to draw. Pauses do not count, nor does the time
  in which an avatar and its clips load. `pictureGovernor.node.test.ts` and `AdaptivePicture.dom.test.tsx` have a test for
  each of these.
- The level that worked is kept in `localStorage` (`ci_avatar_picture`) for the next visit.

It leaves the picture alone in VR and AR, while it is filmed (`captureMode.ts`), without a graphics card, in a WebGPU trial
(`guideRenderer.ts`), and when the address names a preset: `?quality=low`, `medium` or `high`. Each change is logged as
`Picture: pixel ratio 2, without shadows`.

#### useRendererConfig.ts
React hook for automatic configuration:

```typescript
const { capabilities, quality, startQuality } = useRendererConfig()
```

`quality` follows the device while the app runs. `startQuality` is the preset it began with, and null where nothing changes it.

### 2. Enhanced Scene3D Component

The main `Scene3D.tsx` now includes:

#### Adaptive Lighting
- **Key light** - Main directional from front-right (1.5 intensity)
- **Fill light** - Softer from left (0.6 intensity)
- **Rim light** - Back light for depth (0.4 intensity)
- **Bottom fill** - Reduces harsh shadows (0.3 intensity)
- **Ambient** - Base illumination (0.5 intensity)

Shadow settings adapt to device:
- Desktop: PCF Soft Shadows at 1024px (2048px in the plain studio)
- Mobile: off at the start; soft shadows at 512px on Android phones that can draw them in time, none on iPhones

#### Performance Optimizations
```typescript
frameloop="demand" // Only render when needed
performance={{
  min: capabilities.isMobile ? 0.5 : 0.75,
  max: 1,
}}
```

- **Demand-based rendering** - Saves power when idle
- **Adaptive performance** - Scales quality under load
- **Raycaster optimization** - `firstHitOnly` for interaction

### 3. Post-Processing Effects

#### PostProcessing.tsx
Desktop-only visual enhancements:

**Bloom Effect:**
- Luminance threshold: 0.9 (only bright highlights)
- Intensity: 0.2 (medium) to 0.3 (high)
- Radius: 0.6-0.8
- Mipmap blur for performance

**Multisampling:**
- High quality: 4x MSAA
- Medium quality: 4x MSAA
- Automatically disabled on mobile

### 4. WebXR Support

#### XREnhancements.tsx
VR/AR features:

```typescript
<XREnhancements enabled={true} showGrid={false} />
```

**Features:**
- Spatial reference grid for VR environments
- Scale validation spheres
- Seamless integration with @react-three/xr
- Hand tracking support (Quest 2/3)
- Controller support

**Usage:**
```typescript
import { createXRStore, XRButton } from '@react-three/xr'

const xrStore = createXRStore()

<XRButton 
  mode="immersive-vr"
  store={xrStore}
>
  Enter VR
</XRButton>
```

## Platform-Specific Optimizations

### Desktop
- ✅ Soft shadows (1024px)
- ✅ Post-processing (Bloom, AA)
- ✅ Full pixel ratio (up to 2x)
- ✅ 8 light sources
- ✅ Physically-based rendering
- ✅ WebGPU support (when available)

### Mobile
- ✅ Reduced shadow resolution (512px)
- ✅ No post-processing
- ✅ Pixel ratio 1.5x at the start, then between 1x and 2x, as the phone can draw it
- ✅ 4 light sources
- ✅ Simplified rendering
- ✅ Lower memory usage

### Tablet
- ✅ Medium shadow resolution (1024px)
- ✅ Optional post-processing
- ✅ Pixel ratio from 1.5x, up to the screen's own where the tablet can draw it
- ✅ 6 light sources
- ✅ Hybrid quality settings

### WebXR (VR/AR)
- ✅ Stereoscopic rendering
- ✅ Spatial tracking
- ✅ Hand tracking (compatible devices)
- ✅ Controller support
- ✅ Optimized for 90Hz refresh
- ✅ Foveated rendering (future)

## Package Updates

Updated to latest stable versions:

```json
{
  "three": "^0.182.0",
  "@types/three": "^0.182.0",
  "@react-three/postprocessing": "^3.0.4",
  "postprocessing": "^6.38.2",
  "@ricky0123/vad-web": "^0.0.30"
}
```

## Usage Examples

### Basic Setup
```typescript
import { Scene3D } from '@ci-avatar/core'

<Scene3D
  sceneConfig={config}
  visemeService={visemes}
  emoteService={emotes}
  animationService={animations}
  setXRStore={setXRStore}
/>
```

### Quality Override
```typescript
// Force specific quality level
const quality = getRenderQuality(capabilities, 'medium')
```

### WebGPU Detection
```typescript
import { useHasWebGPU } from '@ci-avatar/core/utils'

const hasWebGPU = useHasWebGPU()
```

### Custom Post-Processing
```typescript
<PostProcessing 
  enabled={true}
  quality="high"
  isMobile={false}
/>
```

## Measuring a Device

How well a phone draws the app cannot be told from a computer. The device test is the app with a measurement around it. In
about 90 seconds it shows one avatar of each kind, sharper and sharper and with and without shadows, and says which settings
the device draws in time. It sends nothing anywhere, and the app's own build does not include it.

```bash
pnpm --filter @ci-avatar/web build:bench   # writes apps/web/bench/dist
```

Serve that folder over HTTPS, or let a native app hold it in place of the app's own web files. A page cannot see how much
memory it takes. Read that in Xcode's or Android Studio's profiler: iOS closes a page that takes about 1.5 GB, pictures on the
graphics chip included ([WebKit bug 277848](https://bugs.webkit.org/show_bug.cgi?id=277848)).

On Linux with an AMD card, WebKit stalls for more than half a second at an avatar's first words. That is Mesa's driver, which
then builds a second version of the shader for the face, and not the app: started with `radeonsi_inline_uniforms=false`, it
does not.

## Debugging

### Enable Renderer Stats
```typescript
onCreated={(state) => {
  console.log('Renderer:', state.gl)
  console.log('Capabilities:', state.gl.capabilities)
  console.log('Extensions:', state.gl.extensions)
}}
```

### Monitor Performance
```typescript
performance={{
  min: 0.5,
  max: 1,
  debounce: 200,
  onChange: ({ factor, fps }) => {
    console.log(`FPS: ${fps}, Quality: ${factor}`)
  }
}}
```

### Check WebGPU
```typescript
if ('gpu' in navigator) {
  const adapter = await navigator.gpu.requestAdapter()
  console.log('GPU:', adapter)
}
```

## Future Enhancements

### Planned Features
- [ ] WebGPU renderer (three/webgpu) when stable
- [ ] Texture compression (KTX2, Basis)
- [ ] Level-of-Detail (LOD) system
- [ ] Instanced rendering for crowds
- [ ] Occlusion culling
- [ ] SSAO (Screen-Space Ambient Occlusion)
- [ ] SSR (Screen-Space Reflections)
- [ ] Temporal anti-aliasing (TAA)
- [x] Dynamic resolution scaling
- [ ] GPU particle systems

### Experimental
- WebGPU compute shaders for animation
- Neural rendering (NeRF/Gaussian Splatting)
- Real-time GI (Global Illumination)
- Advanced physics integration

## Troubleshooting

### Issue: Low FPS on Desktop
**Solution:** Check if post-processing is enabled unnecessarily
```typescript
// Disable for testing
<PostProcessing enabled={false} />
```

### Issue: Shadows not appearing
**Solution:** Verify quality settings
```typescript
console.log('Shadows enabled:', quality.useShadows)
console.log('Shadow map size:', quality.shadowMapSize)
```

### Issue: WebGPU not detected
**Solution:** WebGPU is experimental, ensure Chrome flags enabled
```
chrome://flags/#enable-unsafe-webgpu
```

### Issue: VR mode not entering
**Solution:** Check XR device compatibility
```typescript
if ('xr' in navigator) {
  const supported = await navigator.xr.isSessionSupported('immersive-vr')
  console.log('VR supported:', supported)
}
```

## API Reference

### detectCapabilities()
Returns device capabilities at once. WebGPU is not among them, since the scene draws with WebGL. A WebGPU trial looks for its
adapter itself (`guideRenderer.ts`).

### getRenderQuality(capabilities, forceQuality?)
Returns quality settings based on capabilities.

### createWebGLContext(capabilities, quality)
Returns WebGL context attributes.

### configureRenderer(renderer, capabilities, quality)
Configures Three.js renderer with optimal settings.

### useRendererConfig()
React hook for automatic configuration.

## Contributing

When adding new rendering features:

1. Test on multiple devices (desktop, mobile, VR)
2. Measure performance impact
3. Add quality-based toggles
4. Update documentation
5. Add TypeScript types
6. Handle fallbacks gracefully

## License

This repository is public. Its code is licensed under the PolyForm Noncommercial License 1.0.0 ([LICENSE](LICENSE)); the bundled third-party avatars, animations and props keep their own terms ([NOTICE.md](NOTICE.md)).
