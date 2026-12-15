"""Adapt Female 07 for the Unity and Unreal face and body bindings. No rebaking of skin weights."""
import json
from pathlib import Path
import struct
import io
from PIL import Image
import sys
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]/'assets'
def read(path):
    data = path.read_bytes()
    size = struct.unpack_from('<I', data, 12)[0]
    return json.loads(data[20:20+size]), data[20+size:]

# glTF-Transform CLI 4.2.1 expands meshopt buffers and converts WebP before import.
with tempfile.TemporaryDirectory() as tmp:
    stage=Path(tmp)
    def convert(operation, src, dest):
        subprocess.run(['gltf-transform', operation, str(src), str(stage/dest)], check=True)
    convert('png', root/'avatars/rocketbox/Female_Adult_07.mid.glb','plain.glb')
    convert('dequantize',stage/'plain.glb','rig.glb')
    convert('dequantize',root/'animations/rocketbox/rocketbox-anims-female.glb','idle.glb')
    rig, binary = read(stage/'rig.glb')
    motion, data = read(stage/'idle.glb')
idle = next(a for a in motion['animations'] if a['name'] == 'idle_breathe')
bones = {n.get('name'):n for n in rig['nodes']}
for ch in idle['channels']:
    if ch['target']['path'] != 'rotation':
        continue
    name = motion['nodes'][ch['target']['node']]['name']
    if name not in bones or not any(b in name for b in ('UpperArm','Forearm','Clavicle','Hand','Finger')):
        continue
    accessor = motion['accessors'][idle['samplers'][ch['sampler']]['output']]
    assert accessor['componentType'] in (5122,5126) and accessor['type'] == 'VEC4'
    view = motion['bufferViews'][accessor['bufferView']]
    offset = 8 + view.get('byteOffset',0) + accessor.get('byteOffset',0)
    if accessor['componentType']==5122:
        assert accessor['normalized']
        bones[name]['rotation'] = [max(-1,v/32767) for v in struct.unpack_from('<4h',data,offset)]
    else:
        bones[name]['rotation'] = struct.unpack_from('<4f',data,offset)
for name, node in bones.items():
    if name and name.startswith('Bip01 '):
        node['name'] = name[6:].replace('L ','Left').replace('R ','Right').replace('UpperArm','Arm')
for mesh in rig['meshes']:
    shapes = mesh.get('extras',{}).get('targetNames',[])
    for i, name in enumerate(shapes):
        short = name.split('_')[-1]
        shapes[i] = 'viseme_'+short if name.startswith('AA_VI_') else short[0].lower()+short[1:]
    if shapes:
        assert len(shapes)==len(set(shapes))==67 and {'viseme_aa','jawOpen','eyeBlinkLeft'} <= set(shapes)
# glTF-Transform can preserve EXT_texture_webp. Repack the image views for glTFast and Blender.
images={im['bufferView']:im for im in rig['images']}
packed=bytearray()
for i, view in enumerate(rig['bufferViews']):
    assert view['buffer']==0
    start=8+view.get('byteOffset',0)
    chunk=binary[start:start+view['byteLength']]
    if i in images and images[i]['mimeType']=='image/webp':
        stream=io.BytesIO()
        Image.open(io.BytesIO(chunk)).save(stream,'PNG')
        chunk=stream.getvalue()
        images[i]['mimeType']='image/png'
    view.update(byteOffset=len(packed),byteLength=len(chunk))
    packed.extend(chunk)
    packed.extend(bytes(-len(packed)%4))
rig['buffers']=[{'byteLength':len(packed)}]
binary=struct.pack('<I4s',len(packed),b'BIN'+bytes(1))+packed
for tex in rig['textures']:
    if 'EXT_texture_webp' in tex.get('extensions',{}):
        tex['source']=tex['extensions'].pop('EXT_texture_webp')['source']
        if not tex['extensions']: del tex['extensions']
for key in ['extensionsUsed','extensionsRequired']:
    if 'EXT_texture_webp' in rig.get(key,[]):rig[key].remove('EXT_texture_webp')
    if key in rig and not rig[key]:del rig[key]
# Keep each skinned primitive in its own renderer. In glTFast the second submesh otherwise
# schedules a second normalization pass against a still-busy vertex buffer.
if '--unity' in sys.argv:
    head = rig['meshes'][0]
    assert len(head['primitives'])==2
    hair = dict(head, name='Hair', primitives=[head['primitives'].pop()])
    head['name']='HeadMesh'
    faceIndex = next(i for i,n in enumerate(rig['nodes']) if n.get('mesh')==0)
    face=rig['nodes'][faceIndex]
    face['name']='HeadMesh'
    parent=next(n for n in rig['nodes'] if faceIndex in n.get('children',[]))
    parent['children'].append(len(rig['nodes']))
    rig['nodes'].append(dict(face,name='HairMesh',mesh=len(rig['meshes'])))
    rig['meshes'].append(hair)
rig['asset']['copyright']='Microsoft Rocketbox (c) 2020 Microsoft. MIT. glTF conversion by ch-bas. See accompanying notice.'
payload=json.dumps(rig,separators=(',',':')).encode()
payload+=b' '*(-len(payload)%4)
Path(sys.argv[1]).write_bytes(struct.pack('<4sIII4s',b'glTF',2,20+len(payload)+len(binary),len(payload),b'JSON')+payload+binary)
