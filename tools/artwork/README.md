# MICROPLASTICS artwork pipeline

Phase 1 operates on one explicitly supplied source and writes to a separate folder outside the public reader assets. The first-panel output is a review candidate. Camera movement, V3 integration, and any additional artwork require separate approval.

## Install and run locally

Use Python 3.12 x64 and Node.js. The processing run is offline. Setup downloads dependency packages and four checksum-pinned ONNX files. The scripts never upload illustrations. Use an installed Python or the workspace's portable runtime at tools/artwork/.runtime/embedded/python.exe.

From the project root, with standard Python installed:

~~~powershell
python -m venv tools/artwork/.runtime/venv
tools/artwork/.runtime/venv/Scripts/python.exe -m pip install -r tools/artwork/requirements.txt
npm.cmd ci --prefix tools/artwork
powershell -File tools/artwork/fetch-models.ps1
tools/artwork/.runtime/venv/Scripts/python.exe tools/artwork/pipeline.py --source chapter-01-panel-001.png --config tools/artwork/panel-001.json --out artwork-output/chapter-01-panel-001-refined --texture-edges --parallax-limit 5
~~~

The model stages run sequentially on the CPU with two threads by default. This keeps CPU usage and memory lower than loading all models into one long-lived session. Models and Python runtimes are excluded from version control. The checked-in configuration uses normalized boxes and positive and negative prompts for the two people and separate tableware items, with a coarse polygon for the visually fragmented tabletop. For each future approved illustration, supply a configuration with its own layer IDs and back-to-front layer order.

## V3 diorama assets for Chapter 1

Run the existing pipeline and Sharp export for each panel from the project root.

~~~powershell
foreach ($i in 2..14) {
  $panel = '{0:000}' -f $i
  $out = "artwork-output/chapter-01-panel-$panel-diorama"
  $edgePass = if ($i -le 6) { @('--edge-pass') } else { @() }
  tools/artwork/.runtime/embedded/python.exe tools/artwork/pipeline.py --source "chapter-01-panel-$panel.png" --config "tools/artwork/panel-$panel.json" --out $out --texture-edges @edgePass --parallax-limit 0
  if ($LASTEXITCODE -ne 0) { break }
  tools/artwork/.runtime/embedded/python.exe tools/artwork/review-chapter-depth.py $i --apply
  if ($LASTEXITCODE -ne 0) { break }
  node tools/artwork/export-v3.mjs $panel
  if ($LASTEXITCODE -ne 0) { break }
}
~~~

The editable files include four aligned masks, a relative inverse-depth map and a reconstructed café plate per panel. The characters and tabletop have independent depth planes. The patrons and café architecture share the rear plate. Runtime assets use cropped, lossless WebP textures in mobile and larger variants. The original PNGs remain the sources for the reader fallback and the wipe shader.

Horizontal limits are set per panel. Review both directions and the rest frame in each output directory’s `chapter-parallax-review.png` before increasing its limit. The row-aligned correction applies only to a narrow band of generated pixels. The isolated rear plates still show inferred window grids and softer ink texture behind the silhouettes. Vertical travel and wider camera angles would expose unreviewed fill.

## Correct a mask

Copy the generated subject and foreground masks to a separate edit directory. Paint them at the original canvas size using white for included pixels and black for exclusions. The background mask is derived from the revised layer coverage. The layer priority is foreground, M's, then Obiora. For a single isolated discrepancy, adjust that layer's prompt coordinates and supply the other layers as masks.

~~~powershell
tools/artwork/.runtime/embedded/python.exe tools/artwork/pipeline.py --source chapter-01-panel-001.png --config tools/artwork/panel-001.json --out artwork-output/chapter-01-panel-001-refined --masks path/to/edited-masks --texture-edges
~~~

This skips MobileSAM for each supplied layer. A rerun reuses the same output directory's depth map when the source checksum and depth recipe match. It reconstructs only the resulting occluded region and regenerates all exports. Recalibrate the preview after changing a mask. Keep the editable masks in a separate directory if you want to compare revisions.

## Review

Open parallax-preview.html directly in a browser. The slider quantizes horizontal movement to source pixels and defaults to the visually reviewed limit. The larger-offset toggle enables the stress range up to 54 source pixels. The background-only toggle reveals the generated fill. Compare the masks and exposed background in inspection.png. Use comparison.png for the aligned source and composite.

Use parallax_review.py to render offsets with the same integer displacement rules as the preview. Supply the output directory, an offset list, and a review PNG path. Use repeatable --region label,x,y,width,height arguments for source-resolution crops. After visual inspection, pass --preview-limit to apply a selected limit without rerunning the models.

The rest composite is checked for exact RGB equality. That test confirms layer alignment and pixel retention. It cannot verify edge ownership or what the model invented behind characters. Use --texture-edges to carry nearby original high-frequency detail into the shallow band first exposed by parallax. The separate --edge-pass option runs overlapping LaMa tiles for comparison. The aligned 16-bit depth map is relative inverse depth, with brighter values generally nearer. The manifest's constant Z values are provisional and independent of that depth estimate. It records processing times, layer coverage, and the fraction of synthetic background.

Panel 001 uses local MobileSAM crops for the character boundaries and held cup. A small source-pixel inclusion in the prompt configuration retains the original inked rim. The held cup shares M's layer and transform. The current horizontal preview cap is ±5 foreground source pixels at fitted reader scale. It does not establish a clean full-resolution or vertical-motion limit.

For the background study, keep that refined layer set fixed and run:

~~~powershell
tools/artwork/.runtime/embedded/python.exe tools/artwork/reconstruction_study.py --source chapter-01-panel-001.png --layers artwork-output/chapter-01-panel-001-refined --out artwork-output/chapter-01-panel-001-reconstruction-study
~~~

Open compare.html to compare identical signed offsets across the supplied fill, global LaMa, tiled LaMa, and LaMa with row-aligned source texture. All variants preserve the known background pixels and use the same transparent foreground and character layers. The reveal map colours the exact source-space regions exposed at ±100 px. The union mask and per-layer masks are aligned to the original canvas and can be used to guide a separately approved background regeneration.

## Licence sources

| Component | Licence and source |
|---|---|
| SAM 2.1 Tiny, evaluated | Apache-2.0 for the code and checkpoints. [Meta repository](https://github.com/facebookresearch/sam2#license) |
| MobileSAM, used | Apache-2.0 for the source model. The Acly ONNX export scripts carry MIT terms. [MobileSAM](https://github.com/ChaoningZhang/MobileSAM) · [Export and checksums](https://huggingface.co/t9749/mobilesam-onnx) |
| Depth Anything V2 Small INT8 | Apache-2.0 for the Small checkpoint. The larger models have different terms. [Official checkpoint](https://huggingface.co/depth-anything/Depth-Anything-V2-Small) · [ONNX export](https://huggingface.co/onnx-community/depth-anything-v2-small) |
| LaMa 512 INT8 | Apache-2.0 as listed by the exporter and upstream. [Samsung licence](https://github.com/advimman/lama/blob/main/LICENSE) · [ONNX model card](https://huggingface.co/g-ronimo/lama) |
| OpenCV and Python wrapper | Apache-2.0 for OpenCV and MIT for the Python packaging scripts. [OpenCV](https://opencv.org/license/) · [Wheel project](https://github.com/opencv/opencv-python) |
| Pillow, NumPy, ONNX Runtime | MIT-CMU and HPND for Pillow, BSD-3-Clause for NumPy, and MIT for ONNX Runtime. [Pillow](https://github.com/python-pillow/Pillow/blob/main/LICENSE) · [NumPy](https://github.com/numpy/numpy/blob/main/LICENSE.txt) · [ONNX Runtime](https://github.com/microsoft/onnxruntime/blob/main/LICENSE) |
| Sharp and libvips | Apache-2.0 for Sharp and LGPL-2.1-or-later for libvips. [Sharp](https://github.com/lovell/sharp/blob/main/LICENSE) · [libvips](https://www.libvips.org/) |

These licences allow prospective commercial use subject to their terms. If distributing the tools or models, retain the corresponding licences and notices and check bundled native dependency and LGPL redistribution obligations. The pipeline exports images separately from the executable dependencies and weights.
