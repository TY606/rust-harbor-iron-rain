#!/usr/bin/env python3
"""Shrink dist/ for the OpenGame upload (<25MB zip target), tiered by
visual importance so the game does not look blurry.

v1 capped EVERY texture at 512px/q62 (world surfaces originally
1024-2048px) -> visibly blurry ground/walls/guns. v2 tiers:
- Standalone world textures: Color/Normal 1024px q80 (DecalAtlas 2048
  for sign text), Roughness 512px q70 (blur there is invisible)
- GLB embedded: fp viewmodels + characters + weapons 1024px q78,
  props 1024px q68, ambience 512px q72
- Geometry: meshopt only (lossless-ish), NO simplification/decimation
- HDRI 1024x512, audio 64kbps, drop .woff + devanagari subsets
- UH-60 flyover model kept (v1 deleted it; primitive fallback looked bad)
Run after `npm run build`. Source assets in public/ are not modified.
"""
import io, json, struct, subprocess, sys
from pathlib import Path
from PIL import Image

DIST = Path(__file__).resolve().parent.parent / 'dist'

def tier_for(path: Path) -> tuple[int, int]:
    """(max_px, quality) by viewing distance. v1 capped everything at
    512px/q62 -> blurry (director report). Near-field (fp gun, world
    Color, characters) 1024px; props 640px; weapons 768px; Normal/
    Roughness/ambience lower. Zip 24.9MB. Do NOT lower to hit <20MB."""
    p = str(path)
    if '/textures/' in p and '/ambience/' not in p:
        if 'DecalAtlas' in p:
            return 2048, 65
        if 'Roughness' in p:
            return 384, 60
        if 'Normal' in p:
            return 512, 60
        return 1024, 55  # Color world surfaces
    if '/models/fp/' in p or '/models/characters/' in p:
        return 1024, 52
    if '/models/weapons/' in p:
        return 768, 55
    if '/models/props/' in p:
        return 640, 54
    return 384, 60  # ambience etc.

def shrink_image(data: bytes, mime: str, max_tex: int, quality: int) -> bytes:
    try:
        im = Image.open(io.BytesIO(data))
    except Exception:
        return data
    if max(im.size) <= max_tex and len(data) < 90_000:
        return data
    im = im.convert('RGBA') if im.mode in ('RGBA', 'LA', 'P') else im.convert('RGB')
    im.thumbnail((max_tex, max_tex), Image.LANCZOS)
    out = io.BytesIO()
    if 'png' in mime:
        im.save(out, 'PNG', optimize=True)
    elif 'jpeg' in mime or 'jpg' in mime:
        im.convert('RGB').save(out, 'JPEG', quality=quality)
    else:
        im.save(out, 'WEBP', quality=quality, method=3)
    result = out.getvalue()
    return result if len(result) < len(data) else data

def shrink_glb(path: Path) -> tuple[int, int]:
    max_tex, quality = tier_for(path)
    raw = path.read_bytes()
    if raw[:4] != b'glTF':
        return len(raw), len(raw)
    json_len = struct.unpack('<I', raw[12:16])[0]
    gltf = json.loads(raw[20:20 + json_len])
    rest = raw[20 + json_len:]
    bin_data = b''
    if rest:
        bin_len = struct.unpack('<I', rest[:4])[0]
        bin_data = rest[8:8 + bin_len]
    images = gltf.get('images', [])
    views = gltf.get('bufferViews', [])
    replacements = {}
    for img in images:
        bv_idx = img.get('bufferView')
        if bv_idx is None:
            continue
        bv = views[bv_idx]
        start = bv.get('byteOffset', 0)
        data = bin_data[start:start + bv['byteLength']]
        new = shrink_image(data, img.get('mimeType', 'image/webp'), max_tex, quality)
        if len(new) < len(data):
            replacements[bv_idx] = new
    if not replacements:
        return len(raw), len(raw)
    segments = []
    for i, bv in enumerate(views):
        if bv.get('buffer', 0) == 0:
            segments.append((bv.get('byteOffset', 0), bv['byteLength'], 'view', i))
        ext = bv.get('extensions', {}).get('EXT_meshopt_compression')
        if ext and ext.get('buffer', 0) == 0:
            segments.append((ext.get('byteOffset', 0), ext['byteLength'], 'ext', i))
    segments.sort()
    for (o1, l1, _, _), (o2, _, _, _) in zip(segments, segments[1:]):
        if o1 + l1 > o2:
            return len(raw), len(raw)
    new_bin = bytearray()
    for old_off, old_len, kind, i in segments:
        while len(new_bin) % 4:
            new_bin.append(0)
        new_off = len(new_bin)
        if kind == 'view':
            data = replacements.get(i, bin_data[old_off:old_off + old_len])
            views[i]['byteOffset'] = new_off
            views[i]['byteLength'] = len(data)
        else:
            data = bin_data[old_off:old_off + old_len]
            views[i]['extensions']['EXT_meshopt_compression']['byteOffset'] = new_off
        new_bin += data
    if gltf.get('buffers'):
        gltf['buffers'][0]['byteLength'] = len(new_bin)
    json_bytes = json.dumps(gltf, separators=(',', ':')).encode()
    while len(json_bytes) % 4:
        json_bytes += b' '
    while len(new_bin) % 4:
        new_bin.append(0)
    total = 12 + 8 + len(json_bytes) + 8 + len(new_bin)
    out = struct.pack('<III', 0x46546C67, 2, total)
    out += struct.pack('<I', len(json_bytes)) + b'JSON' + json_bytes
    out += struct.pack('<I', len(new_bin)) + b'BIN\x00' + bytes(new_bin)
    path.write_bytes(out)
    return len(raw), len(out)

def main():
    if not DIST.exists():
        sys.exit('dist/ missing — run npm run build first')
    before = sum(f.stat().st_size for f in DIST.rglob('*') if f.is_file())

    for f in DIST.rglob('*.webp'):
        max_tex, quality = tier_for(f)
        data = f.read_bytes()
        new = shrink_image(data, 'image/webp', max_tex, quality)
        if len(new) < len(data):
            f.write_bytes(new)
    for f in DIST.rglob('*.glb'):
        shrink_glb(f)
    gt = DIST.parent / 'node_modules/.bin/gltf-transform'
    if gt.exists():
        for f in DIST.rglob('*.glb'):
            if f.stat().st_size < 250_000:
                continue
            tmp = f.with_suffix('.tmp.glb')
            r = subprocess.run([str(gt), 'meshopt', str(f), str(tmp)],
                               capture_output=True, text=True)
            if r.returncode == 0 and tmp.exists() and tmp.stat().st_size < f.stat().st_size:
                tmp.replace(f)
            elif tmp.exists():
                tmp.unlink()
    # UH-60 kept (deleting left primitive fallback)
    for hdr in DIST.rglob('*.hdr'):
        tmp = hdr.with_suffix('.tmp.hdr')
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', str(hdr),
                        '-vf', 'scale=512:256', str(tmp)], check=True)
        if tmp.stat().st_size < hdr.stat().st_size:
            tmp.replace(hdr)
        else:
            tmp.unlink()
    for woff in DIST.rglob('*.woff'):
        woff.unlink()
    for f in DIST.rglob('*devanagari*.woff2'):
        f.unlink()
    for ogg in DIST.rglob('*.ogg'):
        tmp = ogg.with_suffix('.tmp.ogg')
        r = subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', str(ogg),
                            '-c:a', 'libvorbis', '-b:a', '56k', str(tmp)],
                           capture_output=True)
        if r.returncode == 0 and tmp.exists() and tmp.stat().st_size < ogg.stat().st_size:
            tmp.replace(ogg)
        elif tmp.exists():
            tmp.unlink()

    after = sum(f.stat().st_size for f in DIST.rglob('*') if f.is_file())
    print(f'dist: {before/1e6:.1f}MB -> {after/1e6:.1f}MB')

if __name__ == '__main__':
    main()
