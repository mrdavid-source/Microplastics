import type { Beat, Layer } from '../content/schema'
import { renderDialogue, renderTail } from './dialogue'
import { connectDialogueLayout } from './dialogue-layout'
import { createIllustration } from './images'

function position(element: HTMLElement, layer: Layer) {
  for (const axis of ['x', 'width'] as const) {
    element.style.setProperty(`--layer-${axis}`, `${layer[axis]}%`)
    if (layer.wide) element.style.setProperty(`--wide-${axis}`, `${layer.wide[axis]}%`)
  }
}

export function renderBeat(beat: Beat, first: boolean, deferImage = false) {
  const panel = document.createElement('section')
  panel.className = 'beat'
  panel.dataset.chapter = beat.chapter
  if (beat.spacingAfter !== undefined) panel.style.setProperty('--beat-panel-gap', beat.spacingAfter)

  const artwork = document.createElement('div')
  artwork.className = 'artwork layer'
  position(artwork, beat.illustration)
  const image = createIllustration(beat.illustration, first, deferImage)
  image.className = 'illustration'
  const overlays = beat.bubbles.map(config => ({
    bubble: renderDialogue(config),
    continuePrevious: config.continuePrevious,
    tail: config.tail ? renderTail(config.tail, config.texture) : undefined,
  }))
  artwork.append(image)
  for (const { bubble, tail } of overlays) {
    if (tail) artwork.append(tail.outline)
    artwork.append(bubble)
  }
  panel.append(artwork)
  return { panel, artwork, image, overlays }
}

export function renderReader(reader: HTMLElement, beats: Beat[]) {
  const stream = document.createDocumentFragment()
  const panels = beats.map((beat, index) => renderBeat(beat, index === 0))
  for (const { panel } of panels) stream.append(panel)
  reader.append(stream)
  connectDialogueLayout(panels)
}
