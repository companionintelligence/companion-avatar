"""Name/bind mapping tables for the CI avatar pipeline.

Three consumers rely on these tables:

  * ``skeleton.py``     — reparents/renames the HumGen mesh onto the RPM skeleton
                          (``RPM_TO_VRM_HUMANBONES`` doubles as the canonical
                          RPM bone inventory + the VRM humanoid bind list).
  * ``facemorphs.py``   — renames HumGen shape keys to the app's morph names
                          (``HUMGEN_TO_OCULUS_VISEME`` + ``HUMGEN_TO_ARKIT``).
  * ``vrm_export.py``   — binds VRM expressions to the renamed morphs
                          (``VRM_EXPRESSION_BINDS``).

VERIFIED vs. UNVERIFIED
-----------------------
* ``RPM_TO_VRM_HUMANBONES``, ``RPM_BONES``, ``RPM_CONTRACT_BONES`` — **VERIFIED**
  by parsing the RPM T-pose GLBs on disk
  (``/Users/liam/devel/3d/animation-library-master/{masculine,feminine}/glb/*_TPose.glb``)
  and cross-checked against ``pipeline/rpm-mixamo-t-posed.glb``.
* ``OCULUS_VISEMES`` (15) and ``ARKIT_MORPHS`` (the app's ARKit-52 target set) —
  **VERIFIED** against ``25-1-3_CI_model_male_Greg.glb`` (the
  reference RPM export the rig contract is drawn from) and the TypeScript
  service types (``visemeTypes.ts`` / ``emoteTypes.ts``).
* ``HUMGEN_TO_OCULUS_VISEME`` and ``HUMGEN_TO_ARKIT`` — **NOT VERIFIED**. HumGen3D
  advertises FACS/ARKit shape keys, but the exact source key names must be read
  off the *installed* HumGen mesh. Entries below are best-guesses; every one is
  flagged. Author the real table via BlenderMCP against the installed addon
  (see ASSET-PIPELINE.md §6.2).
"""

# ---------------------------------------------------------------------------
# Skeleton — RPM/Mixamo bone naming  (VERIFIED)
# ---------------------------------------------------------------------------

# RPM bone name  ->  VRM 1.0 humanoid bone name.
# Source of truth: joints[] of Masculine_TPose.glb / Feminine_TPose.glb.
# Feminine rig adds Thumb4/Pinky4 leaf bones the masculine rig omits; both are
# listed and simply resolve to no VRM humanoid slot (value None) when absent.
RPM_TO_VRM_HUMANBONES = {
    # --- spine / head (the rig contract core) ---
    'Hips': 'hips',
    'Spine': 'spine',
    'Spine1': 'chest',
    'Spine2': 'upperChest',
    'Neck': 'neck',
    'Head': 'head',
    'LeftEye': 'leftEye',
    'RightEye': 'rightEye',

    # --- left arm ---
    'LeftShoulder': 'leftShoulder',
    'LeftArm': 'leftUpperArm',
    'LeftForeArm': 'leftLowerArm',
    'LeftHand': 'leftHand',

    # --- left hand fingers ---
    'LeftHandThumb1': 'leftThumbMetacarpal',
    'LeftHandThumb2': 'leftThumbProximal',
    'LeftHandThumb3': 'leftThumbDistal',
    'LeftHandThumb4': None,   # leaf (feminine rig only) — no VRM slot
    'LeftHandIndex1': 'leftIndexProximal',
    'LeftHandIndex2': 'leftIndexIntermediate',
    'LeftHandIndex3': 'leftIndexDistal',
    'LeftHandIndex4': None,   # leaf (masculine rig) — no VRM slot
    'LeftHandMiddle1': 'leftMiddleProximal',
    'LeftHandMiddle2': 'leftMiddleIntermediate',
    'LeftHandMiddle3': 'leftMiddleDistal',
    'LeftHandRing1': 'leftRingProximal',
    'LeftHandRing2': 'leftRingIntermediate',
    'LeftHandRing3': 'leftRingDistal',
    'LeftHandPinky1': 'leftLittleProximal',
    'LeftHandPinky2': 'leftLittleIntermediate',
    'LeftHandPinky3': 'leftLittleDistal',
    'LeftHandPinky4': None,   # leaf (feminine rig only) — no VRM slot

    # --- right arm ---
    'RightShoulder': 'rightShoulder',
    'RightArm': 'rightUpperArm',
    'RightForeArm': 'rightLowerArm',
    'RightHand': 'rightHand',

    # --- right hand fingers ---
    'RightHandThumb1': 'rightThumbMetacarpal',
    'RightHandThumb2': 'rightThumbProximal',
    'RightHandThumb3': 'rightThumbDistal',
    'RightHandThumb4': None,
    'RightHandIndex1': 'rightIndexProximal',
    'RightHandIndex2': 'rightIndexIntermediate',
    'RightHandIndex3': 'rightIndexDistal',
    'RightHandIndex4': None,
    'RightHandMiddle1': 'rightMiddleProximal',
    'RightHandMiddle2': 'rightMiddleIntermediate',
    'RightHandMiddle3': 'rightMiddleDistal',
    'RightHandRing1': 'rightRingProximal',
    'RightHandRing2': 'rightRingIntermediate',
    'RightHandRing3': 'rightRingDistal',
    'RightHandPinky1': 'rightLittleProximal',
    'RightHandPinky2': 'rightLittleIntermediate',
    'RightHandPinky3': 'rightLittleDistal',
    'RightHandPinky4': None,

    # --- left leg ---
    'LeftUpLeg': 'leftUpperLeg',
    'LeftLeg': 'leftLowerLeg',
    'LeftFoot': 'leftFoot',
    'LeftToeBase': 'leftToes',
    'LeftToe_End': None,      # leaf — no VRM slot

    # --- right leg ---
    'RightUpLeg': 'rightUpperLeg',
    'RightLeg': 'rightLowerLeg',
    'RightFoot': 'rightFoot',
    'RightToeBase': 'rightToes',
    'RightToe_End': None,     # leaf — no VRM slot
}

# Full RPM bone inventory (superset of both rigs), in hierarchy order.
RPM_BONES = list(RPM_TO_VRM_HUMANBONES.keys())


# ---------------------------------------------------------------------------
# HumGen (Rigify) deform bone  ->  VRM 1.0 humanoid slot  (VERIFIED)
# ---------------------------------------------------------------------------
#
# For the *native VRM export* path (docs/FACIAL-ANIMATION-PLAN.md §"VRM-first
# HumGen") we DO NOT re-skin onto the RPM rig. The HumGen character stays on its
# own Rigify-derived rig (head/eyes/teeth/hair/clothing all bound to it), and we
# map that rig's deform bones onto the VRM humanoid slots so @pixiv/three-vrm can
# retarget the shared VRMA clips by humanoid bone. This keeps the head coherent
# (teeth inside the mouth, eyes in the sockets) because nothing is re-seated.
#
# VERIFIED by dumping the armature of a `Human.from_preset(...)` in HumGen 4.0.28
# headlessly (102 bones). The VRM slot attr names are snake_case as exposed by the
# io_scene_vrm addon's `humanoid.human_bones.<slot>.node.bone_name`.
#
# NB: HumGen has NO dedicated `hips`/`pelvis` bone — its spine root is `spine`.
# VRM *requires* `hips`, so `spine` maps to VRM `hips` (the root of the humanoid
# chain), and the remaining spine bones shift up one: spine.001->spine,
# spine.002->chest, spine.003->upperChest. VRMA retargeting is by humanoid role,
# so this preserves upright posture and shared-clip compatibility.
HUMGEN_TO_VRM_HUMANBONES = {
    # --- spine / head (required core) ---
    'spine':      'hips',        # HumGen has no separate hips bone; spine is the root
    'spine.001':  'spine',
    'spine.002':  'chest',
    'spine.003':  'upper_chest',
    'neck':       'neck',
    'head':       'head',
    # NB: the eyes and lower/upper teeth are SEPARATE meshes skinned to
    # ``eyeball.L/R`` and ``jaw``/``jaw_upper``. HumGen's Rigify authors those bones
    # with a ~90° rest rotation. @pixiv/three-vrm NORMALIZES every mapped humanoid
    # bone to the VRM canonical rest — which breaks the inverse-bind of a mesh
    # skinned to a 90°-rotated eye/jaw bone and FLINGS the eyes+teeth down to the
    # chest (the 'floating teeth/eyes' break, VERIFIED by render). So we DELIBERATELY
    # leave ``eyeball.L/R`` and ``jaw`` UNMAPPED: three-vrm then leaves those bones
    # un-normalized and the eyes/teeth ride the head coherently. VRM eye + jaw bones
    # are optional; gaze is driven by the app's head/lookAt path, mouth-open by the
    # ``aa`` viseme morph on the body — neither needs the eye/jaw humanoid bones.
    # 'eyeball.L': 'left_eye',   # intentionally unmapped (see note above)
    # 'eyeball.R': 'right_eye',  # intentionally unmapped
    # 'jaw':       'jaw',        # intentionally unmapped

    # --- left arm ---
    'shoulder.L': 'left_shoulder',
    'upper_arm.L':'left_upper_arm',
    'forearm.L':  'left_lower_arm',
    'hand.L':     'left_hand',

    # --- right arm ---
    'shoulder.R': 'right_shoulder',
    'upper_arm.R':'right_upper_arm',
    'forearm.R':  'right_lower_arm',
    'hand.R':     'right_hand',

    # --- left leg ---
    'thigh.L':    'left_upper_leg',
    'shin.L':     'left_lower_leg',
    'foot.L':     'left_foot',
    'toe.L':      'left_toes',

    # --- right leg ---
    'thigh.R':    'right_upper_leg',
    'shin.R':     'right_lower_leg',
    'foot.R':     'right_foot',
    'toe.R':      'right_toes',

    # --- left hand fingers (Rigify: thumb.0N.L, f_<name>.0N.L) ---
    'thumb.01.L':   'left_thumb_metacarpal',
    'thumb.02.L':   'left_thumb_proximal',
    'thumb.03.L':   'left_thumb_distal',
    'f_index.01.L': 'left_index_proximal',
    'f_index.02.L': 'left_index_intermediate',
    'f_index.03.L': 'left_index_distal',
    'f_middle.01.L':'left_middle_proximal',
    'f_middle.02.L':'left_middle_intermediate',
    'f_middle.03.L':'left_middle_distal',
    'f_ring.01.L':  'left_ring_proximal',
    'f_ring.02.L':  'left_ring_intermediate',
    'f_ring.03.L':  'left_ring_distal',
    'f_pinky.01.L': 'left_little_proximal',
    'f_pinky.02.L': 'left_little_intermediate',
    'f_pinky.03.L': 'left_little_distal',

    # --- right hand fingers ---
    'thumb.01.R':   'right_thumb_metacarpal',
    'thumb.02.R':   'right_thumb_proximal',
    'thumb.03.R':   'right_thumb_distal',
    'f_index.01.R': 'right_index_proximal',
    'f_index.02.R': 'right_index_intermediate',
    'f_index.03.R': 'right_index_distal',
    'f_middle.01.R':'right_middle_proximal',
    'f_middle.02.R':'right_middle_intermediate',
    'f_middle.03.R':'right_middle_distal',
    'f_ring.01.R':  'right_ring_proximal',
    'f_ring.02.R':  'right_ring_intermediate',
    'f_ring.03.R':  'right_ring_distal',
    'f_pinky.01.R': 'right_little_proximal',
    'f_pinky.02.R': 'right_little_intermediate',
    'f_pinky.03.R': 'right_little_distal',
}

# The VRM humanoid slots that are REQUIRED by the spec (export fails without
# them). Used by vrm_export.py as a preflight assertion.
VRM_REQUIRED_HUMANBONES = [
    'hips', 'spine', 'head', 'neck',
    'left_upper_arm', 'left_lower_arm', 'left_hand',
    'right_upper_arm', 'right_lower_arm', 'right_hand',
    'left_upper_leg', 'left_lower_leg', 'left_foot',
    'right_upper_leg', 'right_lower_leg', 'right_foot',
]

# The subset the app's GLB gaze/emote/head-finder services look up BY NAME.
# validate_avatar.mjs asserts every one of these is present in an export.
# (AvatarModel.tsx head-finder: first bone whose name includes 'head';
#  gazeService.ts: bones.neck / bones.head / eyes — matched case-insensitively.)
RPM_CONTRACT_BONES = [
    'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftEye', 'RightEye',
]

# HumGen's own rig root name — Strategy D deletes this armature after weight
# transfer. NEEDS VERIFICATION against installed HumGen (v4 names its rig
# object like 'HG_<name>' with an armature data block); skeleton.py locates it
# by "armature that is NOT the imported RPM armature" rather than by name.
HUMGEN_RIG_HINT = 'HG_'


# ---------------------------------------------------------------------------
# Visemes — Oculus 15 set  (VERIFIED against Greg.glb + visemeTypes.ts)
# ---------------------------------------------------------------------------

# NB: visemeTypes.ts VisemeTarget defines 14 (no viseme_sil), but the loader in
# AvatarModel.tsx collects EVERY morph whose name startsWith('viseme_'), and the
# shipping Greg.glb ships all 15 including viseme_sil (silence/rest). We emit all
# 15 to match the RPM export profile exactly.
OCULUS_VISEMES = [
    'viseme_sil', 'viseme_PP', 'viseme_FF', 'viseme_TH', 'viseme_DD',
    'viseme_kk', 'viseme_CH', 'viseme_SS', 'viseme_nn', 'viseme_RR',
    'viseme_aa', 'viseme_E', 'viseme_I', 'viseme_O', 'viseme_U',
]

# ---------------------------------------------------------------------------
# Viseme derivation — build each Oculus viseme from ARKit mouth/jaw morphs
# ---------------------------------------------------------------------------
#
# VERIFIED source of ARKit names: HumGen v4.0.29 ships a FACS shape-key set in
# `models/face_rig.json` (loaded via `human.expression.load_facial_rig()`), and
# `bpy.ops.hg3d.prepare_for_arkit(suffix='long')` renames the `_L`/`_R` halves to
# `Left`/`Right`, yielding the standard ARKit blendshape names on HG_Body:
#   jawOpen, jawForward, mouthClose, mouthFunnel, mouthPucker,
#   mouthStretchLeft/Right, mouthSmileLeft/Right, mouthUpperUpLeft/Right,
#   mouthLowerDownLeft/Right, mouthShrugUpper/Lower, mouthRollUpper/Lower,
#   mouthLeft/Right, cheekSquintLeft/Right, ...
#
# The 15 Oculus visemes are NOT part of the ARKit set — they are *derived* as new
# shape keys, each a weighted blend of the ARKit shapes above. This is the
# standard ARKit→Oculus-viseme correspondence (Meta/Oculus LipSync viseme set,
# the same one Ready Player Me bakes into its exports). facemorphs.derive_visemes
# reads this table, drives the listed ARKit source keys to their weights, and
# bakes each blend as its own `viseme_*` shape key (`shape_key_add(from_mix=True)`)
# so it survives glTF export as a morph target.
#
# `viseme_sil` (silence/rest) is the neutral face → an empty blend (Basis copy).
VISEME_FROM_ARKIT = {
    # rest / silence — neutral mouth (no source shapes)
    'viseme_sil': {},
    # PP — bilabial plosive (p/b/m): lips pressed shut
    'viseme_PP': {'mouthClose': 0.9, 'mouthPucker': 0.2, 'mouthRollLower': 0.2,
                  'mouthRollUpper': 0.2},
    # FF — labiodental fricative (f/v): lower lip to upper teeth
    'viseme_FF': {'mouthLowerDownLeft': 0.5, 'mouthLowerDownRight': 0.5,
                  'mouthUpperUpLeft': 0.25, 'mouthUpperUpRight': 0.25,
                  'jawOpen': 0.1},
    # TH — dental fricative (th): jaw slightly open, tongue between teeth
    'viseme_TH': {'jawOpen': 0.25, 'mouthLowerDownLeft': 0.2,
                  'mouthLowerDownRight': 0.2},
    # DD — alveolar (d/t/n): jaw a touch open, mouth neutral-open
    'viseme_DD': {'jawOpen': 0.3, 'mouthShrugUpper': 0.15},
    # kk — velar (k/g): mid jaw open
    'viseme_kk': {'jawOpen': 0.35, 'mouthShrugUpper': 0.1},
    # CH — palato-alveolar (ch/j/sh): rounded, slightly protruded
    'viseme_CH': {'mouthFunnel': 0.5, 'mouthPucker': 0.4, 'jawOpen': 0.15},
    # SS — alveolar fricative (s/z): teeth close, lips spread
    'viseme_SS': {'mouthStretchLeft': 0.4, 'mouthStretchRight': 0.4,
                  'mouthClose': 0.3},
    # nn — nasal / lateral (n/l): jaw slightly open, tongue up
    'viseme_nn': {'jawOpen': 0.25, 'mouthShrugUpper': 0.2},
    # RR — approximant (r): light rounding + protrusion
    'viseme_RR': {'mouthFunnel': 0.35, 'mouthPucker': 0.3, 'jawOpen': 0.15},
    # aa — open vowel (ah): jaw wide open
    'viseme_aa': {'jawOpen': 0.85},
    # E — mid-front vowel (eh): jaw part-open + slight spread
    'viseme_E': {'jawOpen': 0.4, 'mouthStretchLeft': 0.3, 'mouthStretchRight': 0.3},
    # I — close-front vowel (ih/ee): lips spread wide, jaw barely open
    'viseme_I': {'mouthStretchLeft': 0.5, 'mouthStretchRight': 0.5,
                 'mouthSmileLeft': 0.2, 'mouthSmileRight': 0.2, 'jawOpen': 0.15},
    # O — mid-back rounded vowel (oh): funnel + moderate jaw open
    'viseme_O': {'mouthFunnel': 0.6, 'mouthPucker': 0.3, 'jawOpen': 0.35},
    # U — close-back rounded vowel (oo): tight pucker
    'viseme_U': {'mouthPucker': 0.7, 'mouthFunnel': 0.3, 'jawOpen': 0.1},
}

# Legacy alias retained for any external importer; the real path is
# VISEME_FROM_ARKIT above (visemes are synthesised, not 1:1 renamed).
HUMGEN_TO_OCULUS_VISEME = {v: None for v in OCULUS_VISEMES}

# ARKit contract morphs that HumGen's FACS set only provides as split L/R halves
# (or not at all) — synthesised as combined shape keys so the whole contract is
# real deformation, not zero placeholders. Maps target morph -> {source: weight}.
ARKIT_SYNTHESISED = {
    # combined eyes-closed = both blink halves
    'eyesClosed': {'eyeBlinkLeft': 1.0, 'eyeBlinkRight': 1.0},
    # combined smile = both smile halves
    'mouthSmile': {'mouthSmileLeft': 1.0, 'mouthSmileRight': 1.0},
}


# ---------------------------------------------------------------------------
# Facial morphs — ARKit set  (target names VERIFIED against Greg.glb)
# ---------------------------------------------------------------------------

# The morph names the app's GLB emote collector keeps (it keeps any morph whose
# name includes eye/brow/mouth/nose/cheek/jaw). This is the exact set present in
# the shipping Greg.glb (RPM's ARKit-52 + a few RPM extras). emoteTypes.ts
# FacialTarget is the consumer; names here are ARKit blendshape spellings.
ARKIT_MORPHS = [
    # eyes
    'eyeBlinkLeft', 'eyeBlinkRight', 'eyeSquintLeft', 'eyeSquintRight',
    'eyeWideLeft', 'eyeWideRight',
    'eyeLookDownLeft', 'eyeLookDownRight', 'eyeLookUpLeft', 'eyeLookUpRight',
    'eyeLookInLeft', 'eyeLookInRight', 'eyeLookOutLeft', 'eyeLookOutRight',
    'eyesClosed', 'eyesLookUp', 'eyesLookDown',
    # brows
    'browDownLeft', 'browDownRight', 'browInnerUp',
    'browOuterUpLeft', 'browOuterUpRight',
    # jaw
    'jawForward', 'jawLeft', 'jawRight', 'jawOpen',
    # mouth
    'mouthClose', 'mouthFunnel', 'mouthPucker', 'mouthLeft', 'mouthRight',
    'mouthSmileLeft', 'mouthSmileRight', 'mouthFrownLeft', 'mouthFrownRight',
    'mouthDimpleLeft', 'mouthDimpleRight',
    'mouthStretchLeft', 'mouthStretchRight',
    'mouthRollLower', 'mouthRollUpper', 'mouthShrugLower', 'mouthShrugUpper',
    'mouthPressLeft', 'mouthPressRight',
    'mouthLowerDownLeft', 'mouthLowerDownRight',
    'mouthUpperUpLeft', 'mouthUpperUpRight',
    'mouthOpen', 'mouthSmile',
    # cheeks
    'cheekPuff', 'cheekSquintLeft', 'cheekSquintRight',
    # nose
    'noseSneerLeft', 'noseSneerRight',
    # tongue
    'tongueOut',
]

# The stricter ARKit-52 subset that emoteTypes.ts FacialTarget references
# directly (validate_avatar.mjs asserts THIS is present; the fuller ARKIT_MORPHS
# above is what we aim to emit). Kept in sync with FacialTarget field names that
# correspond to real blendshapes (rotation-only fields like headRotateX are not
# morphs and are excluded).
ARKIT_CONTRACT_MORPHS = [
    'eyeBlinkLeft', 'eyeBlinkRight', 'eyeSquintLeft', 'eyeSquintRight',
    'eyeWideLeft', 'eyeWideRight', 'eyesClosed',
    'browDownLeft', 'browDownRight', 'browInnerUp',
    'browOuterUpLeft', 'browOuterUpRight',
    'jawForward',
    'mouthSmile', 'mouthFrownLeft', 'mouthFrownRight',
    'mouthDimpleLeft', 'mouthDimpleRight', 'mouthLeft',
    'mouthPressLeft', 'mouthStretchLeft', 'mouthStretchRight',
    'mouthShrugLower', 'mouthShrugUpper', 'mouthRollLower', 'mouthRollUpper',
    'mouthPucker', 'mouthFunnel', 'mouthClose',
    'mouthUpperUpLeft', 'mouthUpperUpRight',
    'noseSneerLeft', 'noseSneerRight',
    'cheekSquintLeft', 'cheekSquintRight',
]

# HumGen shape-key name  ->  ARKit morph name.
# NEEDS VERIFICATION against installed HumGen mesh shape keys. HumGen v4 exposes
# a FACS action-unit set (e.g. 'BrowDownLeft', 'JawOpen', 'MouthSmileLeft'...);
# the exact casing/spelling differs from ARKit and must be read off the installed
# mesh. Best-guess left-side sample below — extend to the full set once the real
# key list is dumped. Any ARKit name in ARKIT_MORPHS with no entry here will be
# emitted as an empty (zeroed) morph so the contract still validates.
HUMGEN_TO_ARKIT = {
    # eyes                                   # NEEDS VERIFICATION (whole block)
    'EyeBlinkLeft': 'eyeBlinkLeft',
    'EyeBlinkRight': 'eyeBlinkRight',
    'EyeSquintLeft': 'eyeSquintLeft',
    'EyeSquintRight': 'eyeSquintRight',
    'EyeWideLeft': 'eyeWideLeft',
    'EyeWideRight': 'eyeWideRight',
    # brows
    'BrowDownLeft': 'browDownLeft',
    'BrowDownRight': 'browDownRight',
    'BrowInnerUp': 'browInnerUp',
    'BrowOuterUpLeft': 'browOuterUpLeft',
    'BrowOuterUpRight': 'browOuterUpRight',
    # jaw
    'JawForward': 'jawForward',
    'JawOpen': 'jawOpen',
    'JawLeft': 'jawLeft',
    'JawRight': 'jawRight',
    # mouth
    'MouthClose': 'mouthClose',
    'MouthFunnel': 'mouthFunnel',
    'MouthPucker': 'mouthPucker',
    'MouthSmileLeft': 'mouthSmileLeft',
    'MouthSmileRight': 'mouthSmileRight',
    'MouthFrownLeft': 'mouthFrownLeft',
    'MouthFrownRight': 'mouthFrownRight',
    'MouthDimpleLeft': 'mouthDimpleLeft',
    'MouthDimpleRight': 'mouthDimpleRight',
    'MouthStretchLeft': 'mouthStretchLeft',
    'MouthStretchRight': 'mouthStretchRight',
    'MouthRollLower': 'mouthRollLower',
    'MouthRollUpper': 'mouthRollUpper',
    'MouthShrugLower': 'mouthShrugLower',
    'MouthShrugUpper': 'mouthShrugUpper',
    'MouthPressLeft': 'mouthPressLeft',
    'MouthPressRight': 'mouthPressRight',
    'MouthUpperUpLeft': 'mouthUpperUpLeft',
    'MouthUpperUpRight': 'mouthUpperUpRight',
    'MouthLowerDownLeft': 'mouthLowerDownLeft',
    'MouthLowerDownRight': 'mouthLowerDownRight',
    # cheeks
    'CheekPuff': 'cheekPuff',
    'CheekSquintLeft': 'cheekSquintLeft',
    'CheekSquintRight': 'cheekSquintRight',
    # nose
    'NoseSneerLeft': 'noseSneerLeft',
    'NoseSneerRight': 'noseSneerRight',
}


# ---------------------------------------------------------------------------
# VRM expression binds  (preset names VERIFIED against emoteTypes.ts)
# ---------------------------------------------------------------------------

# VRM 1.0 mouth expression presets (5) — the app auto-detects these on VRM
# avatars; visemesService.ts collapses the 15 Oculus visemes to these via
# OCULUS_TO_VRM_MAPPING. We bind each VRM preset to the morph(s) it should drive.
# VERIFIED collapse (mirrors visemesService.OCULUS_TO_VRM_MAPPING):
VRM_VISEME_PRESETS = {
    'aa': ['viseme_aa', 'viseme_TH', 'viseme_DD', 'viseme_RR'],
    'ee': ['viseme_E', 'viseme_I', 'viseme_FF', 'viseme_CH', 'viseme_SS'],
    'ih': ['viseme_kk', 'viseme_nn'],
    'oh': ['viseme_O'],
    'ou': ['viseme_U', 'viseme_PP'],
}

# VRM 1.0 emotion/blink expression presets — emoteTypes.ts VRM_EXPRESSIONS.
# Each maps to the ARKit morphs that best approximate the expression, used to
# author the VRM expression preset's morphTargetBinds. Weights are indicative;
# tune against the mesh.
VRM_EXPRESSION_BINDS = {
    'happy': {'mouthSmileLeft': 1.0, 'mouthSmileRight': 1.0, 'cheekSquintLeft': 0.6, 'cheekSquintRight': 0.6},
    'angry': {'browDownLeft': 1.0, 'browDownRight': 1.0, 'noseSneerLeft': 0.5, 'noseSneerRight': 0.5, 'mouthFrownLeft': 0.4, 'mouthFrownRight': 0.4},
    'sad': {'browInnerUp': 1.0, 'mouthFrownLeft': 0.8, 'mouthFrownRight': 0.8},
    'relaxed': {'mouthSmileLeft': 0.3, 'mouthSmileRight': 0.3},
    'surprised': {'browInnerUp': 0.8, 'browOuterUpLeft': 0.8, 'browOuterUpRight': 0.8, 'eyeWideLeft': 1.0, 'eyeWideRight': 1.0, 'jawOpen': 0.6},
    'blink': {'eyeBlinkLeft': 1.0, 'eyeBlinkRight': 1.0},
    'blinkLeft': {'eyeBlinkLeft': 1.0},
    'blinkRight': {'eyeBlinkRight': 1.0},
    'neutral': {},
}


def missing_arkit(present_names):
    """Return the ARKit contract morphs absent from ``present_names``.

    Used by generate_avatar.py to decide which zero-filled placeholder morphs
    to add so the export still satisfies the rig contract.
    """
    present = set(present_names)
    return [m for m in ARKIT_CONTRACT_MORPHS if m not in present]


def missing_visemes(present_names):
    """Return the Oculus visemes absent from ``present_names``."""
    present = set(present_names)
    return [v for v in OCULUS_VISEMES if v not in present]
