import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

const [, , out, ...layers] = process.argv
if (!out || layers.length === 0) throw new Error('Pass the artwork output directory and layer IDs.')

const delivery = join(out, 'delivery')
await mkdir(delivery, { recursive: true })
sharp.concurrency(1)
for (const layer of layers) {
  if (!/^[a-z][a-z0-9-]*$/.test(layer)) throw new Error('Invalid layer ID.')
  const input = join(out, layer + '.png')
  await sharp(input).keepIccProfile().webp({ lossless: true, effort: 4 }).toFile(join(delivery, layer + '.webp'))
}
