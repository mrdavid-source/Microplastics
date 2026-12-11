"""Render exact integer-pixel parallax samples for visual inspection."""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from pipeline import output_preview

def displacement(offset, z):
    return int(np.sign(offset)) * int(abs(offset) * z + 0.5)


def compose(layers, offset):
    canvas = layers[0][0].copy()
    size = canvas.size
    coverage = Image.new("L", size)
    intermediate = Image.new("L", size)
    for layer, z in layers[1:]:
        dx = displacement(offset, z)
        canvas.alpha_composite(layer, dest=(dx, 0))
        intermediate.paste(255, (dx, 0, dx + size[0], size[1]), layer.getchannel("A"))
        coverage.paste(255, (0, 0, size[0], size[1]), layer.getchannel("A"))
    exposed = (np.asarray(coverage) > 0) & (np.asarray(intermediate) == 0)
    return canvas.convert("RGB"), int(exposed.sum())


def region(value):
    fields = value.split(",")
    if len(fields) != 5:
        raise argparse.ArgumentTypeError("Use label,x,y,width,height.")
    label, x, y, width, height = fields
    return label, int(x), int(y), int(width), int(height)


def render(directory, offsets, regions, output):
    manifest = json.loads((directory / "layer-manifest.json").read_text(encoding="utf-8"))
    layers = [(Image.open(directory / item["asset"]).convert("RGBA"), item["z"]) for item in manifest["layers"]]
    if not regions:
        regions = [("Full panel", 0, 0, manifest["width"], manifest["height"])]
    scale = min(1, 1200 / sum(width for _, _, _, width, _ in regions))
    widths = [round(width * scale) for _, _, _, width, _ in regions]
    row_height = max(round(height * scale) for _, _, _, _, height in regions) + 28
    sheet = Image.new("RGB", (sum(widths), row_height * len(offsets)), "#242424")
    draw = ImageDraw.Draw(sheet)
    records = []
    for row, offset in enumerate(offsets):
        image, exposed = compose(layers, offset)
        records.append({"foregroundOffsetPixels": offset, "exposedSyntheticPixels": exposed})
        top, left = row * row_height, 0
        for (label, x, y, width, height), display_width in zip(regions, widths):
            draw.text((left + 5, top + 7), f"{offset:+d} px | {label}", fill="white")
            crop = image.crop((x, y, x + width, y + height))
            if scale < 1:
                crop = crop.resize((display_width, round(height * scale)), Image.Resampling.LANCZOS)
            sheet.paste(crop, (left, top + 28))
            left += display_width
    sheet.save(output)
    output.with_suffix(".json").write_text(json.dumps(records, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--offsets", nargs="+", required=True, type=int)
    parser.add_argument("--region", action="append", type=region)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--preview-limit", type=int, help="Publish a visually reviewed horizontal limit in source pixels.")
    args = parser.parse_args()
    if args.preview_limit is not None and not 0 <= args.preview_limit <= 54:
        parser.error("--preview-limit must be between 0 and 54 source pixels")
    render(args.directory, args.offsets, args.region, args.out)
    if args.preview_limit is not None:
        path = args.directory / "layer-manifest.json"
        manifest = json.loads(path.read_text(encoding="utf-8"))
        manifest["parallax"]["previewLimitForegroundPixels"] = args.preview_limit
        manifest["parallax"]["reviewOffsetsForegroundPixels"] = args.offsets
        output_preview(args.directory, (manifest["width"], manifest["height"]), manifest["layers"], args.preview_limit)
        path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
