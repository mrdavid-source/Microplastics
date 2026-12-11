"""Small ONNX adapters. Each stage owns its sessions so CPU memory can be reclaimed."""
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

DEPTH_RECIPE = 'aspect-fit-756-patch14-v1'

def session(path: Path, threads: int):
    if not path.is_file():
        raise FileNotFoundError(f"Missing model {path}. Run the model setup first.")
    options = ort.SessionOptions()
    options.intra_op_num_threads = threads
    options.inter_op_num_threads = 1
    options.enable_cpu_mem_arena = False
    options.enable_mem_pattern = False
    return ort.InferenceSession(str(path), sess_options=options, providers=["CPUExecutionProvider"])


class MobileSAM:
    def __init__(self, rgb, models, threads):
        self.height, self.width = rgb.shape[:2]
        scale = 1024 / max(self.width, self.height)
        resized = cv2.resize(rgb, (round(self.width * scale), round(self.height * scale)), interpolation=cv2.INTER_AREA)
        self.extent = np.array([resized.shape[1], resized.shape[0]], dtype=np.float32)
        encoder = session(models / "mobile_sam_image_encoder.onnx", threads)
        self.embedding = encoder.run(None, {"input_image": resized.astype(np.float32)})[0]
        del encoder
        self.decoder = session(models / "sam_mask_decoder_single.onnx", threads)

    def segment(self, prompt):
        points, labels = [], []
        if "box" in prompt:
            x1, y1, x2, y2 = prompt["box"]
            points.extend(([x1, y1], [x2, y2]))
            labels.extend((2, 3))
        for kind, label in (("positive", 1), ("negative", 0)):
            for point in prompt.get(kind, []):
                points.append(point)
                labels.append(label)
        if not points:
            raise ValueError("Provide a box or points for every MobileSAM prompt.")
        points.append([0, 0])
        labels.append(-1)
        masks, scores, *_ = self.decoder.run(None, {
            "image_embeddings": self.embedding,
            "point_coords": np.asarray([points], dtype=np.float32) * self.extent,
            "point_labels": np.asarray([labels], dtype=np.float32),
            "mask_input": np.zeros((1, 1, 256, 256), dtype=np.float32),
            "has_mask_input": np.zeros(1, dtype=np.float32),
            "orig_im_size": np.array([self.height, self.width], dtype=np.float32),
        })
        return masks[0, 0] > 0, round(float(scores.flat[0]), 4)


def depth_map(rgb, models, threads):
    engine = session(models / "depth-anything-v2-small-int8.onnx", threads)
    name = engine.get_inputs()[0].name
    height, width = rgb.shape[:2]
    scale = 756 / max(width, height)
    target = tuple(max(14, round(value * scale / 14) * 14) for value in (width, height))
    resized = cv2.resize(rgb, target, interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255
    mean = np.array([0.485, 0.456, 0.406], np.float32)
    std = np.array([0.229, 0.224, 0.225], np.float32)
    value = ((resized - mean) / std).transpose(2, 0, 1)[None]
    raw = engine.run(None, {name: value})[0].squeeze()
    if raw.ndim != 2 or not np.isfinite(raw).all():
        raise RuntimeError("Depth Anything returned invalid output.")
    result = cv2.resize(raw, (rgb.shape[1], rgb.shape[0]), interpolation=cv2.INTER_CUBIC)
    low, high = np.percentile(result, [1, 99])
    return np.round(np.clip((result - low) / max(high - low, 1e-8), 0, 1) * 65535).astype(np.uint16)


def run_lama(engine, rgb, mask):
    value = np.concatenate((rgb * (1 - mask[..., None]), mask[..., None]), axis=2).transpose(2, 0, 1)[None]
    result = engine.run(None, {engine.get_inputs()[0].name: value})[0][0].transpose(1, 2, 0)
    if result.shape != (512, 512, 3) or not np.isfinite(result).all():
        raise RuntimeError("LaMa returned invalid artwork.")
    return result


def refine_exposed_edges(engine, rgb, hole, global_fill):
    height, width = hole.shape
    scale = min(1, 512 / height, 1800 / width)
    w, h = round(width * scale), round(height * scale)
    if w <= 512:
        return global_fill
    pad = 512 - h
    original = cv2.resize(rgb, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    filled = cv2.resize(global_fill, (w, h), interpolation=cv2.INTER_AREA)
    used = cv2.resize(hole.astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST).astype(bool)
    distance = cv2.distanceTransform(used.astype(np.uint8), cv2.DIST_L2, 5)
    edge = used & (distance <= 56 * scale)
    context = np.where(used[..., None], filled, original)
    starts = list(range(0, w - 512, 384)) + [w - 512]
    total = np.zeros_like(context)
    weights = np.zeros((h, w), np.float32)
    taper = np.minimum(np.arange(1, 513), np.arange(512, 0, -1)).clip(0, 65).astype(np.float32)
    for left in starts:
        span = slice(left, left + 512)
        if not edge[:, span].any():
            continue
        art = cv2.copyMakeBorder(context[:, span], 0, pad, 0, 0, cv2.BORDER_REFLECT_101)
        mask = cv2.copyMakeBorder(edge[:, span].astype(np.float32), 0, pad, 0, 0, cv2.BORDER_REFLECT_101)
        tile = run_lama(engine, art, mask)[:h]
        total[:, span] += taper[None, :, None] * tile
        weights[:, span] += taper
    mixed = total / np.maximum(weights[..., None], 1)
    strength = edge.astype(np.float32) * np.clip((56 * scale - distance) / (18 * scale), 0, 1)
    correction = (mixed - filled) * strength[..., None]
    return global_fill + cv2.resize(correction, (width, height), interpolation=cv2.INTER_LINEAR)


def extend_source_texture(rgb, hole, fill):
    """Carry nearby source texture into the narrow strip first exposed by movement."""
    guard = cv2.dilate(hole.astype(np.uint8), np.ones((11, 11), np.uint8))
    if guard.all():
        return fill
    _, labels = cv2.distanceTransformWithLabels(guard, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    known_y, known_x = np.where(guard == 0)
    lookup = np.zeros((int(labels.max()) + 1, 2), np.int32)
    lookup[labels[known_y, known_x]] = np.column_stack((known_y, known_x))
    distance = cv2.distanceTransform(hole.astype(np.uint8), cv2.DIST_L2, 5)
    y, x = np.where(hole & (distance <= 24))
    nearest_y, nearest_x = lookup[labels[y, x]].T
    sample_y = np.clip(2 * nearest_y - y, 0, rgb.shape[0] - 1)
    sample_x = np.clip(2 * nearest_x - x, 0, rgb.shape[1] - 1)
    blocked = guard[sample_y, sample_x] != 0
    sample_y[blocked], sample_x[blocked] = nearest_y[blocked], nearest_x[blocked]
    source = rgb.astype(np.float32) / 255
    local_tone = cv2.GaussianBlur(source, (0, 0), 1.4)
    local_detail = source[sample_y, sample_x] - local_tone[sample_y, sample_x]
    proximity = np.clip((24 - distance[y, x]) / 23, 0, 1)[:, None]
    tone_weight = proximity ** 2 * 0.84
    fill[y, x] = (1 - tone_weight) * fill[y, x] + tone_weight * local_tone[sample_y, sample_x] + proximity * local_detail
    return fill


def reconstruct(rgb, hole, models, threads, edge_pass=False, texture_edges=False):
    engine = session(models / "lama-512-int8.onnx", threads)
    height, width = rgb.shape[:2]
    size = 512
    scale = size / max(width, height)
    w, h = max(1, round(width * scale)), max(1, round(height * scale))
    top, left = (size - h) // 2, (size - w) // 2
    padding = (top, size - top - h, left, size - left - w)
    # Expand before downsampling so a masked source edge cannot leak into inference.
    expanded = cv2.dilate(hole.astype(np.uint8), np.ones((13, 13), np.uint8))
    reduced_mask = cv2.resize(expanded.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA) > 0
    reduced = cv2.resize(rgb, (w, h), interpolation=cv2.INTER_AREA)
    art = cv2.copyMakeBorder(reduced, *padding, cv2.BORDER_REFLECT_101).astype(np.float32) / 255
    mask = cv2.copyMakeBorder(reduced_mask.astype(np.float32), *padding, cv2.BORDER_REFLECT_101)
    result = run_lama(engine, art, mask)
    fill = cv2.resize(result[top:top + h, left:left + w], (width, height), interpolation=cv2.INTER_CUBIC)
    if edge_pass:
        fill = refine_exposed_edges(engine, rgb, hole, fill)
    if texture_edges:
        fill = extend_source_texture(rgb, hole, fill)
    combined = rgb.copy()
    combined[hole] = np.round(np.clip(fill[hole], 0, 1) * 255).astype(np.uint8)
    return combined
