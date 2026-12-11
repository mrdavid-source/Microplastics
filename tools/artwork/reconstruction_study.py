"""Compare background reconstructions without changing the registered source layers."""
import argparse
import hashlib
import json
from html import escape
from pathlib import Path
from time import perf_counter

import cv2
import numpy as np
from PIL import Image, ImageDraw

from models_cpu import reconstruct
from parallax_review import compose, displacement

HERE = Path(__file__).resolve().parent
METHODS = (
    ("current", "Refined baseline"),
    ("lama-global", "Global LaMa"),
    ("lama-tiled", "Tiled LaMa"),
    ("scanline-texture", "LaMa + scanline texture"),
)
OFFSETS = (0, -5, 5, -25, 25, -50, 50, -100, 100)


def scanline_texture(rgb, hole, guide):
    """Continue texture along rows across disocclusions while retaining the AI interior."""
    width = rgb.shape[1]
    safe = cv2.dilate(hole.astype(np.uint8), np.ones((11, 11), np.uint8)) == 0
    xx = np.arange(width, dtype=np.int32)[None, :]
    left = np.maximum.accumulate(np.where(safe, xx, -2 * width), axis=1)
    right = np.minimum.accumulate(np.where(safe, xx, 3 * width)[:, ::-1], axis=1)[:, ::-1]
    edge = np.where(xx - left <= right - xx, left, right)
    distance = abs(edge - xx)
    y, x = np.where(hole & (distance <= 116))
    nearest = edge[y, x]
    # Reflect along x without crossing a second hole or the canvas edge.
    reflected = np.clip(2 * nearest - x, 0, width - 1)
    unavailable = ~safe[y, reflected]
    reflected[unavailable] = nearest[unavailable]
    color = rgb.astype(np.float32)
    tone = cv2.GaussianBlur(color, (0, 0), 2)
    structure = tone[y, reflected]
    grain = color[y, reflected] - structure
    proximity = np.clip((116 - distance[y, x]) / 110, 0, 1)[:, None]
    weight = proximity ** 1.5 * 0.92
    result = guide.copy()
    mixed = guide[y, x] * (1 - weight) + structure * weight + grain * (proximity ** 0.65)
    result[y, x] = np.rint(np.clip(mixed, 0, 255)).astype(np.uint8)
    return result


def revealed_region(layers, hole, offset):
    occupied = np.zeros_like(hole)
    for layer, z in layers:
        dx = displacement(offset, z)
        alpha = np.asarray(layer.getchannel("A")) > 0
        if dx > 0:
            occupied[:, dx:] |= alpha[:, :-dx]
        elif dx < 0:
            occupied[:, :dx] |= alpha[:, -dx:]
        else:
            occupied |= alpha
    return hole & ~occupied


def regeneration_regions(out, reveal, descriptor, layers_dir):
    regions = {}
    for layer in descriptor["layers"]:
        name = layer["id"]
        if name == "background":
            continue
        coverage = np.asarray(Image.open(layers_dir / layer["mask"]).convert("L")) > 0
        mask = Image.fromarray((reveal & coverage).astype(np.uint8) * 255)
        filename = f"reveal-{name}-100.png"
        mask.save(out / filename)
        regions[name] = {"mask": filename, "boundsXYXY": mask.getbbox(),
                         "pixels": int((reveal & coverage).sum())}
    (out / "regeneration-regions.json").write_text(json.dumps(regions, indent=2) + "\n", encoding="utf-8")


def proof_sheet(folder, offset, canvas, width=960):
    size = (width, round(width * canvas[1] / canvas[0]))
    sheet = Image.new("RGB", (width, (size[1] + 25) * len(METHODS)), "#242424")
    draw = ImageDraw.Draw(sheet)
    for row, (method, label) in enumerate(METHODS):
        top = row * (size[1] + 25)
        draw.text((8, top + 6), f"{offset:+d} source px | {label}", fill="white")
        with Image.open(folder / method / f"{offset:+d}.png") as frame:
            sheet.paste(frame.resize(size, Image.Resampling.LANCZOS), (0, top + 25))
    sheet.save(folder / f"compare-{offset:+d}.png")


def comparison_html(out, manifest):
    template = (HERE / "reconstruction_preview.html").read_text(encoding="utf-8")
    for key, value in {
        "__WIDTH__": str(manifest["width"]),
        "__HEIGHT__": str(manifest["height"]),
        "__METHODS__": "\n".join(
            f'<figure><figcaption>{escape(label)}</figcaption>'
            f'<img alt="{escape(label)}" data-method="{method}" src="{method}/+0.png"></figure>'
            for method, label in METHODS
        ),
        "__OPTIONS__": "\n".join(
            f'<option value="{offset:+d}"{" selected" if offset == 0 else ""}>{offset:+d} source px</option>'
            for offset in OFFSETS
        ),
    }.items():
        template = template.replace(key, value)
    (out / "compare.html").write_text(template, encoding="utf-8")


def study(args):
    src = args.source.resolve()
    layers_dir = args.layers.resolve()
    out = args.out.resolve()
    if out in src.parents or out == layers_dir or layers_dir in out.parents:
        raise ValueError("Use a separate experiment output directory.")
    descriptor = json.loads((layers_dir / "layer-manifest.json").read_text(encoding="utf-8"))
    if hashlib.sha256(src.read_bytes()).hexdigest() != descriptor["sourceSha256"]:
        raise ValueError("The supplied layer set was produced from a different source.")
    rgb = np.asarray(Image.open(src).convert("RGB"))
    hole = np.asarray(Image.open(layers_dir / "masks/background.png").convert("L")) == 0
    moving = [
        (Image.open(layers_dir / layer["asset"]).convert("RGBA"), layer["z"])
        for layer in descriptor["layers"] if layer["id"] != "background"
    ]
    if not all(layer.size == (rgb.shape[1], rgb.shape[0]) for layer, _ in moving) or hole.shape != rgb.shape[:2]:
        raise ValueError("Layers and masks must match the original canvas.")
    cv2.setNumThreads(args.threads)
    out.mkdir(parents=True, exist_ok=True)
    timings = {}
    global_fill = None
    exposure = {offset: revealed_region(moving, hole, offset) for offset in OFFSETS}
    for key, _ in METHODS:
        location = out / key
        location.mkdir(exist_ok=True)
        start = perf_counter()
        if key == "current":
            background = np.asarray(Image.open(layers_dir / "background.png").convert("RGB"))
        elif key == "lama-global":
            global_fill = reconstruct(rgb, hole, args.models, args.threads)
            background = global_fill
        elif key == "lama-tiled":
            background = reconstruct(rgb, hole, args.models, args.threads, edge_pass=True)
        else:
            background = scanline_texture(rgb, hole, global_fill)
        timings[key] = round(perf_counter() - start, 2)
        assert np.array_equal(background[~hole], rgb[~hole]), key
        asset = Image.fromarray(background)
        asset.save(location / "background.png")
        stack = [(asset.convert("RGBA"), 0), *moving]
        for offset in OFFSETS:
            image, exposed = compose(stack, offset)
            if offset == 0:
                assert np.array_equal(np.asarray(image), rgb), key
            assert exposed == int(exposure[offset].sum()), (key, offset)
            image.save(location / f"{offset:+d}.png")
        print(f"{key} reconstruction: {timings[key]} s", flush=True)
    for offset in OFFSETS[1:]:
        proof_sheet(out, offset, (descriptor["width"], descriptor["height"]))

    left, right = exposure[-100], exposure[100]
    Image.fromarray((left | right).astype(np.uint8) * 255).save(out / "reveal-mask-100.png")
    regeneration_regions(out, left | right, descriptor, layers_dir)
    highlighted = rgb.copy()
    for mask, color in [(left, [70, 207, 233]), (right, [244, 85, 124]), (left & right, [241, 207, 70])]:
        highlighted[mask] = np.rint(rgb[mask] * 0.25 + np.array(color) * 0.75)
    Image.fromarray(highlighted).save(out / "reveal-map-100.png")
    comparison_html(out, descriptor)
    report = {
        "sourceSha256": descriptor["sourceSha256"], "methodSeconds": timings,
        "canvas": [descriptor["width"], descriptor["height"]],
        "foregroundOffsets": {str(offset): int(mask.sum()) for offset, mask in exposure.items()},
        "unionAt100Pixels": int((left | right).sum()),
        "restCompositesExact": True, "visibleBackgroundUnchanged": True,
        "axis": "horizontal", "motion": "fixed original layer Z, integer source-pixel displacement",
    }
    (out / "measurements.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("source", "layers", "out"):
        parser.add_argument(f"--{name}", required=True, type=Path)
    parser.add_argument("--models", type=Path, default=HERE / "models")
    parser.add_argument("--threads", type=int, default=2)
    study(parser.parse_args())
