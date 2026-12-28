# Riduce le texture dentro un file .glb (per la versione "telefono" dei modelli).
# (Copiato senza modifiche dal Palio de Bastioli.)
# Uso: python tools/glb_resize_textures.py IN.glb OUT.glb LATO_MASSIMO
#  - le immagini più grandi di LATO_MASSIMO vengono rimpicciolite
#  - quelle senza trasparenza diventano JPEG (molto più leggere), le altre restano PNG
import io
import json
import struct
import sys

from PIL import Image


def main(src: str, dst: str, side: int) -> None:
    data = open(src, "rb").read()
    magic, version, _ = struct.unpack("<4sII", data[:12])
    assert magic == b"glTF" and version == 2
    jlen, jtype = struct.unpack("<I4s", data[12:20])
    gltf = json.loads(data[20:20 + jlen])
    off = 20 + jlen
    blen, btype = struct.unpack("<I4s", data[off:off + 8])
    binbuf = data[off + 8:off + 8 + blen]

    views = gltf["bufferViews"]
    replace = {}
    for img in gltf.get("images", []):
        if "bufferView" not in img:
            continue
        v = views[img["bufferView"]]
        raw = binbuf[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]
        im = Image.open(io.BytesIO(raw))
        alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
        if alpha:
            a = im.convert("RGBA").getchannel("A")
            alpha = a.getextrema()[0] < 250
        w, h = im.size
        if max(w, h) > side:
            k = side / max(w, h)
            im = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
        out = io.BytesIO()
        if alpha:
            im.convert("RGBA").save(out, "PNG", optimize=True)
            img["mimeType"] = "image/png"
        else:
            im.convert("RGB").save(out, "JPEG", quality=85)
            img["mimeType"] = "image/jpeg"
        replace[img["bufferView"]] = out.getvalue()
        print(f"  {img.get('name', '?')}: {w}x{h} -> {im.size[0]}x{im.size[1]} {'PNG' if alpha else 'JPEG'} {len(raw)//1024} -> {len(out.getvalue())//1024} KB")

    # ricostruisce il buffer binario con le nuove immagini (allineamento a 4 byte)
    newbin = bytearray()
    for i, v in enumerate(views):
        chunk = replace.get(i)
        if chunk is None:
            o = v.get("byteOffset", 0)
            chunk = binbuf[o:o + v["byteLength"]]
        while len(newbin) % 4:
            newbin.append(0)
        v["byteOffset"] = len(newbin)
        v["byteLength"] = len(chunk)
        newbin += chunk
    while len(newbin) % 4:
        newbin.append(0)
    gltf["buffers"][0]["byteLength"] = len(newbin)

    js = json.dumps(gltf, separators=(",", ":")).encode()
    while len(js) % 4:
        js += b" "
    total = 12 + 8 + len(js) + 8 + len(newbin)
    with open(dst, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(js), b"JSON"))
        f.write(js)
        f.write(struct.pack("<I4s", len(newbin), b"BIN\x00"))
        f.write(newbin)
    print(f"{src} {len(data)//1024} KB -> {dst} {total//1024} KB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]))
