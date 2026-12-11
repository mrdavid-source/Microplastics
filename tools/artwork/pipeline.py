"""Offline decomposition of one explicitly selected illustration."""
import argparse
import gc
import hashlib
import json
import re
import subprocess
from pathlib import Path
from time import perf_counter

import cv2
import numpy as np
from PIL import Image, ImageDraw

from models_cpu import DEPTH_RECIPE, MobileSAM, depth_map, reconstruct

HERE = Path(__file__).resolve().parent
def refined(mask):
    closed = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    _, labels, stats, _ = cv2.connectedComponentsWithStats(closed, connectivity=8)
    keep = stats[:, cv2.CC_STAT_AREA] >= 36
    keep[0] = False
    return keep[labels]


def segment_crop(rgb, crop, prompt, args):
    height, width = rgb.shape[:2]
    left, top, right, bottom = np.round(np.array(crop) * [width, height, width, height]).astype(int)
    if not (0 <= left < right <= width and 0 <= top < bottom <= height):
        raise ValueError("A segmentation crop falls outside the image.")
    region = np.s_[top:bottom, left:right]
    origin = np.array([left, top])
    extent = np.array([right - left, bottom - top])

    def local(points):
        return np.clip((np.array(points) * [width, height] - origin) / extent, 0, 1).tolist()

    local_prompt = {kind: local(prompt[kind]) for kind in ("positive", "negative") if prompt.get(kind)}
    if "box" in prompt:
        local_prompt["box"] = sum(local(np.array(prompt["box"]).reshape(2, 2)), [])
    candidate, score = MobileSAM(rgb[region], args.models, args.threads).segment(local_prompt)
    return region, candidate, score


def refine_local_edges(rgb, mask, config, args):
    """Resegment at higher sampling density and revise only a narrow silhouette band."""
    reports = []
    for edit in config.get("edgeRefinements", []):
        prompt = config["prompts"][edit["promptIndex"]]
        region, candidate, score = segment_crop(rgb, edit["crop"], prompt, args)
        before = mask[region].astype(np.uint8)
        radius = edit["boundaryPixels"]
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * radius + 1, 2 * radius + 1))
        band = (cv2.dilate(before, kernel) != cv2.erode(before, kernel))
        # Avoid seams along the crop border. Leave resolved pixels outside the band alone.
        band[:radius] = band[-radius:] = False
        band[:, :radius] = band[:, -radius:] = False
        changed = band & (before != candidate)
        mask[region][changed] = candidate[changed]
        reports.append({"modelScore": score, "changedPixels": int(changed.sum())})
    return reports


def masks_for(rgb, size, settings, order, args):
    model = None
    candidates = {}
    provenance = {}
    for name in order:
        edit = args.masks / f"{name}.png" if args.masks else None
        if edit and edit.is_file():
            with Image.open(edit) as image:
                if image.size != size:
                    raise ValueError(f"{edit} must have original canvas size {size}.")
                candidates[name] = np.asarray(image.convert("L")) >= 128
            provenance[name] = {"source": "edited mask"}
            continue
        config = settings[name]
        if model is None:
            model = MobileSAM(rgb, args.models, args.threads)
        mask = np.zeros(rgb.shape[:2], dtype=np.uint8)
        scores = []
        for prompt in config.get("prompts", []):
            if "crop" in prompt:
                region, predicted, score = segment_crop(rgb, prompt["crop"], prompt, args)
                radius = prompt.get("edgePixels", 0)
                if radius:
                    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * radius + 1, 2 * radius + 1))
                    predicted = cv2.dilate(predicted.astype(np.uint8), kernel)
                mask[region] |= predicted
                scores.append(score)
                continue
            predicted, score = model.segment(prompt)
            if "box" in prompt:
                # Bound collateral model inclusions while retaining the model-selected edges.
                x1, y1, x2, y2 = np.round(np.array(prompt["box"]) * np.tile(size, 2)).astype(int)
                bounded = np.zeros_like(mask)
                bounded[y1:y2, x1:x2] = predicted[y1:y2, x1:x2]
                mask |= bounded
            else:
                mask |= predicted
            scores.append(score)
        for polygon in config.get("polygons", []):
            cv2.fillPoly(mask, [np.round(np.array(polygon) * size).astype(np.int32)], 1)
        candidates[name] = refined(mask)
        details = refine_local_edges(rgb, candidates[name], config, args)
        for polygon in config.get("sourcePixelPolygons", []):
            # Optional small hand-verified inclusions keep thin inked edges with the right layer.
            pixels = candidates[name].astype(np.uint8)
            cv2.fillPoly(pixels, [np.array(polygon, dtype=np.int32)], 1)
            candidates[name] = pixels.astype(bool)
        provenance[name] = {"source": "MobileSAM + OpenCV", "modelScores": scores,
                            "polygonHints": len(config.get("polygons", [])), "edgeRefinements": details,
                            "sourcePixelInclusions": len(config.get("sourcePixelPolygons", []))}
    return candidates, provenance


def write_review(out, source, composite, background, masks):
    width = min(1200, source.width)
    height = round(source.height * width / source.width)
    size = (width, height)
    overlay = np.array(source).astype(np.float32)
    swatches = [("blue", [45, 170, 240]), ("pink", [235, 80, 130]), ("green", [95, 230, 95]),
                ("yellow", [245, 220, 55])]
    legend = []
    for index, name in enumerate(key for key in reversed(masks) if key != "background"):
        label, color = swatches[index % len(swatches)]
        mask = masks[name]
        overlay[mask] = overlay[mask] * 0.55 + np.array(color) * 0.45
        legend.append(f"{name}: {label}")
    for file, rows in {
        "comparison.png": [("Original illustration", source), ("Reconstructed composite at rest", composite)],
        "inspection.png": [
            ("Masks | " + " | ".join(legend), Image.fromarray(overlay.astype(np.uint8))),
            ("Background alone | synthetic fill requires review", background),
        ],
    }.items():
        review = Image.new("RGB", (width, 2 * (height + 26)), "#242424")
        draw = ImageDraw.Draw(review)
        for index, (label, image) in enumerate(rows):
            top = index * (height + 26)
            draw.text((8, top + 6), label, fill="white")
            review.paste(image.resize(size, Image.Resampling.LANCZOS), (0, top + 26))
        review.save(out / file)


def output_preview(out, size, layers, parallax_limit):
    template = (HERE / "preview.html").read_text(encoding="utf-8")
    artwork = "\n".join(
        f'<img alt="{layer["id"]}" src="{layer["asset"]}" data-depth="{layer["z"]}">'
        for layer in layers
    )
    html = template.replace("__WIDTH__", str(size[0])).replace("__HEIGHT__", str(size[1]))
    html = html.replace("__LIMIT__", str(parallax_limit))
    (out / "parallax-preview.html").write_text(html.replace("__LAYERS__", artwork), encoding="utf-8")


def process(args):
    started = perf_counter()
    source = args.source.resolve()
    out = args.out.resolve()
    if out == source or out in source.parents:
        raise ValueError("Choose a separate output directory outside the source illustration.")
    cv2.setNumThreads(args.threads)
    mask_dir = out / "masks"
    mask_dir.mkdir(parents=True, exist_ok=True)
    configuration = json.loads(args.config.read_text(encoding="utf-8"))
    settings = configuration["layers"]
    order = configuration["layerOrder"]
    if (not isinstance(order, list) or not order or len(order) != len(settings)
            or any(not isinstance(name, str) or name == "background" or not re.fullmatch(r"[a-z][a-z0-9-]*", name)
                   for name in order) or set(order) != set(settings)):
        raise ValueError("layerOrder must contain each configured layer once, from back to front.")
    with Image.open(source) as opened:
        profile = opened.info.get("icc_profile")
        original = opened.convert("RGB")
    size = original.size
    rgb = np.asarray(original)
    source_hash = hashlib.sha256(source.read_bytes()).hexdigest()
    metadata = {"icc_profile": profile} if profile else {}
    timings = {}

    stage = perf_counter()
    candidates, provenance = masks_for(rgb, size, settings, order, args)
    raw_overlap = int(np.count_nonzero(sum(mask.astype(np.uint8) for mask in candidates.values()) > 1))
    masks = {}
    occupied = np.zeros(rgb.shape[:2], dtype=bool)
    for name in reversed(order):
        masks[name] = candidates[name] & ~occupied
        if not masks[name].any():
            raise ValueError(f"{name} has no visible mask. Review its prompts or supply a corrected mask.")
        occupied |= masks[name]
    masks["background"] = ~occupied
    for name, mask in masks.items():
        Image.fromarray(mask.astype(np.uint8) * 255).save(mask_dir / f"{name}.png")
    timings["segmentationAndRefinement"] = round(perf_counter() - stage, 2)
    del candidates
    gc.collect()
    print(f"Masks ready in {timings['segmentationAndRefinement']}s", flush=True)

    stage = perf_counter()
    depth_asset = out / "depth-map.png"
    manifest_path = out / "layer-manifest.json"
    prior = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    reuse_depth = (depth_asset.exists() and prior.get("sourceSha256") == source_hash
                   and prior.get("depth", {}).get("recipe") == DEPTH_RECIPE)
    if not reuse_depth:
        Image.fromarray(depth_map(rgb, args.models, args.threads)).save(depth_asset)
    timings["depth"] = round(perf_counter() - stage, 2)
    gc.collect()
    print(f"Depth ready in {timings['depth']}s", flush=True)

    stage = perf_counter()
    background = Image.fromarray(reconstruct(
        rgb, occupied, args.models, args.threads, args.edge_pass, args.texture_edges,
    ))
    background.save(out / "background.png", **metadata)
    timings["reconstruction"] = round(perf_counter() - stage, 2)
    gc.collect()
    print(f"Reconstruction ready in {timings['reconstruction']}s", flush=True)

    stage = perf_counter()
    composite = background.convert("RGBA")
    layers = []
    for name in ["background", *order]:
        mask = masks[name]
        if name != "background":
            rgba = np.zeros((*mask.shape, 4), np.uint8)
            rgba[mask, :3] = rgb[mask]
            rgba[..., 3] = mask.astype(np.uint8) * 255
            layer = Image.fromarray(rgba)
            layer.save(out / f"{name}.png", **metadata)
            composite.alpha_composite(layer)
        layers.append({
            "id": name, "asset": f"{name}.png", "delivery": f"delivery/{name}.webp",
            "mask": f"masks/{name}.png", "x": 0, "y": 0, "width": size[0], "height": size[1],
            "z": 0 if name == "background" else settings[name]["z"],
            "visibleSourceCoverage": round(float(mask.mean()), 5),
        })
    composite = composite.convert("RGB")
    exact = np.array_equal(np.asarray(composite), rgb)
    if not exact or not np.array_equal(np.asarray(background)[~occupied], rgb[~occupied]):
        raise RuntimeError("Source-pixel preservation check failed.")
    composite.save(out / "composite.png", **metadata)
    write_review(out, original, composite, background, masks)
    output_preview(out, size, layers, args.parallax_limit)
    subprocess.run(["node", str(HERE / "delivery.mjs"), str(out), "background", *order], check=True)
    timings["export"] = round(perf_counter() - stage, 2)
    timings["total"] = round(perf_counter() - started, 2)
    manifest = {
        "source": source.name, "sourceSha256": source_hash, "width": size[0], "height": size[1],
        "layers": layers, "depth": {"asset": "depth-map.png", "encoding": "16-bit relative inverse depth",
                                    "normalizedBy": "1st–99th percentile", "reused": reuse_depth,
                                    "recipe": DEPTH_RECIPE},
        "composite": "composite.png", "comparison": "comparison.png",
        "inspection": "inspection.png", "preview": "parallax-preview.html",
        "provenance": provenance, "rawMaskOverlapPixels": raw_overlap,
        "reconstructionMethod": "LaMa 512 INT8" + (" with tiled edge refinement" if args.edge_pass else "")
                                + (" with source-texture boundary extension" if args.texture_edges else ""),
        "parallax": {"axis": "horizontal", "previewLimitForegroundPixels": args.parallax_limit,
                     "inspectionLimitForegroundPixels": 54, "status": "provisional visual review"},
        "restCompositePixelIdentical": exact, "syntheticBackgroundFraction": round(float(occupied.mean()), 5),
        "status": "creative_review_required",
        "review": "Mask seams and newly exposed background require visual approval. The original contains no concealed pixels.",
        "cpuThreads": args.threads, "timingsSeconds": timings,
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"status": manifest["status"], "timingsSeconds": timings, "output": str(out)}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("source", "config", "out"):
        parser.add_argument(f"--{name}", required=True, type=Path)
    parser.add_argument("--models", type=Path, default=HERE / "models")
    parser.add_argument("--masks", type=Path, help="Corrected monochrome PNGs. Missing masks are inferred.")
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--edge-pass", action="store_true", help="Refine exposed mask edges with tiled LaMa inference.")
    parser.add_argument("--texture-edges", action="store_true", help="Extend nearby source texture into the inpainted boundary.")
    parser.add_argument("--parallax-limit", type=int, default=0, help="Tested foreground travel from centre in source pixels.")
    arguments = parser.parse_args()
    if arguments.threads < 1:
        parser.error("--threads must be at least 1")
    if not 0 <= arguments.parallax_limit <= 54:
        parser.error("--parallax-limit must be between 0 and 54 source pixels")
    process(arguments)
