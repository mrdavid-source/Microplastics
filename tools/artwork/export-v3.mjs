import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import sharp from 'sharp'

const root = resolve(import.meta.dirname, '../..')
const geometryOnly = process.argv.includes('--geometry-only')
const panel = process.argv.find(value => /^0(?:0[1-9]|1[0-4])$/.test(value)) ?? '001'
const refined = join(root, `artwork-output/chapter-01-panel-${panel}-${panel === '001' ? 'refined' : 'diorama'}`)
const target = join(root, `public/illustrations/v3-panel-${panel}`)
await mkdir(target, { recursive: true })
sharp.concurrency(1)
if (!geometryOnly) {
  await sharp(join(root, `chapter-01-panel-${panel}.png`)).resize({ width: 900, kernel: 'lanczos3' })
    .keepIccProfile().webp({ lossless: true, effort: 4 }).toFile(join(target, 'wipe-mobile.webp'))
}
if (process.argv.includes('--wipe-only')) process.exit(0)
const source = JSON.parse(await readFile(join(refined, 'layer-manifest.json'), 'utf8'))
assert.equal(source.source, `chapter-01-panel-${panel}.png`)
assert.equal(source.restCompositePixelIdentical, true)

async function layerBounds(input, metadata, id) {
  if (id === 'background') return [0, 0, metadata.width, metadata.height]
  const alpha = await sharp(input).ensureAlpha().extractChannel('alpha').raw().toBuffer()
  let left = metadata.width
  let right = 0
  let top = metadata.height
  let bottom = 0
  for (let y = 0; y < metadata.height; y++) {
    for (let x = 0; x < metadata.width; x++) {
      if (!alpha[y * metadata.width + x]) continue
      left = Math.min(left, x)
      right = Math.max(right, x + 1)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y + 1)
    }
  }
  assert.ok(left < right && top < bottom, id + ' must contain visible artwork')
  // Leave enough transparent border for bilinear sampling at either texture resolution.
  return [Math.max(0, left - 4), Math.max(0, top - 4),
    Math.min(metadata.width, right + 4), Math.min(metadata.height, bottom + 4)]
}

const variants = [
  { suffix: 'mobile', width: Number(panel) > 3 ? 900 : 1086 },
  { suffix: 'full', width: panel === '001' ? source.width : 1440 },
]
const layers = []
for (const layer of source.layers) {
  const input = join(refined, layer.asset)
  const metadata = await sharp(input).metadata()
  assert.equal(metadata.width, source.width)
  assert.equal(metadata.height, source.height)
  assert.equal(layer.x, 0)
  assert.equal(layer.y, 0)
  const bounds = await layerBounds(input, metadata, layer.id)
  const assets = {}
  for (const { suffix, width } of variants) {
    const name = layer.id + '-' + suffix + '.webp'
    if (!geometryOnly) {
      const [left, top, right, bottom] = bounds
      const texture = sharp(input)
      if (panel !== '001') texture.extract({ left, top, width: right - left, height: bottom - top })
      await texture.resize({ width: Math.max(1, Math.round(width * (panel === '001' ? 1 : (right - left) / source.width))), kernel: 'nearest' })
        .keepIccProfile().webp({ lossless: true, effort: 5 }).toFile(join(target, name))
    }
    assets[suffix] = name
  }
  layers.push({ id: layer.id, z: layer.z, bounds, assets })
}
if (!geometryOnly && panel === '001') {
  await sharp(join(refined, source.composite)).resize({ width: 724, kernel: 'lanczos3' })
    .keepIccProfile().webp({ quality: 85, effort: 5 }).toFile(join(target, 'poster.webp'))
}

await writeFile(join(root, `src/content/prototype/panel-${panel}-v3-assets.json`), JSON.stringify({
  sourceSha256: source.sourceSha256, width: source.width, height: source.height,
  safeTravelPx: source.parallax.previewLimitForegroundPixels, layers,
}, null, 2) + '\n')
