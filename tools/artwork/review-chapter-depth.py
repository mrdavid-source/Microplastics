"""Review the Chapter 1 depth candidates and align their shallow architectural seams."""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

from parallax_review import compose
from pipeline import output_preview

ROOT = Path(__file__).resolve().parents[2]
# Independently restrained limits. Frames with interlocking hands or thin silhouette
# details get less travel than simpler two-shots.
LIMITS = [5, 3, 2, 2, 2, 3, 2, 2, 3, 2, 1, 2, 2, 3]


def align_reveal_strip(source, hole, background):
    """Continue visible rows in the shallow strip without replacing the LaMa interior."""
    height, width = hole.shape
    x = np.arange(width, dtype=np.int32)[None, :]
    known = cv2.dilate(hole.astype(np.uint8), np.ones((5, 5), np.uint8)) == 0
    left = np.maximum.accumulate(np.where(known, x, -2 * width), axis=1)
    right = np.minimum.accumulate(np.where(known, x, 3 * width)[:, ::-1], axis=1)[:, ::-1]
    edge = np.where(x - left <= right - x, left, right)
    distance = abs(edge - x)
    rows, cols = np.where(hole & (distance <= 9) & (np.arange(height)[:, None] < height * .68))
    edge = edge[rows, cols]
    reflected = np.clip(2 * edge - cols, 0, width - 1)
    reflected = np.where(known[rows, reflected], reflected, edge)
    weight = np.clip((10 - distance[rows, cols]) / 7, 0, 1)[:, None] * .82
    corrected = background.copy()
    corrected[rows, cols] = np.rint(
        background[rows, cols] * (1 - weight) + source[rows, reflected] * weight
    ).astype(np.uint8)
    return corrected, len(rows)


def review(index, apply):
    name = f"chapter-01-panel-{index:03d}"
    suffix = "refined" if index == 1 else "diorama"
    folder = ROOT / "artwork-output" / (name + "-" + suffix)
    path = folder / "layer-manifest.json"
    manifest = json.loads(path.read_text(encoding="utf-8"))
    layers = [(Image.open(folder / item["asset"]).convert("RGBA"), item["z"]) for item in manifest["layers"]]
    original = Image.open(ROOT / (name + ".png")).convert("RGB")
    rgb = np.asarray(original)
    cap = LIMITS[index - 1]
    if index != 1:
        original_background = folder / "background-lama.png"
        if not original_background.exists() or "revealStripCorrection" not in manifest:
            # Keep the model output reproducible across repeated review runs.
            original_background.write_bytes((folder / "background.png").read_bytes())
        guide = Image.open(original_background)
        known = np.asarray(Image.open(folder / "masks" / "background.png").convert("L")) > 0
        background, pixels = align_reveal_strip(rgb, ~known, np.asarray(guide.convert("RGB")))
        assert np.array_equal(background[known], rgb[known])
        candidate = Image.fromarray(background)
        layers[0] = (candidate.convert("RGBA"), 0)
        if apply:
            profile = guide.info.get("icc_profile")
            candidate.save(folder / "background.png", **({"icc_profile": profile} if profile else {}))
            manifest["revealStripCorrection"] = {"method": "source-aligned horizontal reflection in the shallow strip",
                                                 "candidatePixels": pixels}
    contact = Image.new("RGB", (1050, 216), "#242424")
    draw = ImageDraw.Draw(contact)
    data = []
    for position, offset in enumerate((-cap, 0, cap)):
        image, exposed = compose(layers, offset)
        if offset == 0:
            assert np.array_equal(np.asarray(image), rgb)
        data.append({"foregroundOffsetPixels": offset, "exposedSyntheticPixels": exposed})
        draw.text((position * 350 + 6, 6), f"Panel {index:03d} | {offset:+d} source px", fill="white")
        contact.paste(image.resize((350, 197), Image.Resampling.LANCZOS), (position * 350, 19))
    contact.save(folder / "chapter-parallax-review.png")
    if apply and index != 1:
        manifest["parallax"].update(previewLimitForegroundPixels=cap, reviewOffsetsForegroundPixels=[-cap, 0, cap])
        output_preview(folder, original.size, manifest["layers"], cap)
        path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return {"panel": index, "cap": cap, "samples": data}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("panels", nargs="+", type=int, choices=range(1, 15))
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    print(json.dumps([review(index, args.apply) for index in args.panels], indent=2))
