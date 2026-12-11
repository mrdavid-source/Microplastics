import { styleProperties, type Bubble, type BubbleTail } from '../content/dialogue'
import { applyTexture } from './dialogue-texture'

const svgNamespace = 'http://www.w3.org/2000/svg'

function renderOutline(geometry: NonNullable<Bubble['geometry']>, texture: Bubble['texture']) {
  const outline = document.createElementNS(svgNamespace, 'svg')
  outline.classList.add('dialogue-outline')
  outline.setAttribute('viewBox', '0 0 100 100')
  outline.setAttribute('preserveAspectRatio', 'none')
  outline.setAttribute('aria-hidden', 'true')
  outline.setAttribute('fill', geometry.fill ?? 'none')
  outline.setAttribute('stroke', geometry.stroke ?? 'none')
  if (geometry.strokeWidth !== undefined) {
    outline.setAttribute('stroke-width', String(geometry.strokeWidth))
  }

  const surface = document.createElementNS(svgNamespace, 'g')
  for (const data of [geometry.tailPath, geometry.path]) {
    if (!data) continue
    const path = document.createElementNS(svgNamespace, 'path')
    path.setAttribute('d', data)
    surface.append(path)
  }
  outline.append(surface)
  if (texture) applyTexture(outline, surface, texture)
  return outline
}

export function renderDialogue(bubble: Bubble) {
  const element = document.createElement('div')
  element.className = 'dialogue-bubble'

  for (const key of ['x', 'y', 'width', 'height'] as const) {
    if (bubble[key] !== undefined) element.style.setProperty(`--bubble-${key}`, `${bubble[key]}%`)
    if (bubble.wide?.[key] !== undefined) {
      element.style.setProperty(`--bubble-wide-${key}`, `${bubble.wide[key]}%`)
    }
  }
  for (const [key, value] of Object.entries(bubble.style ?? {})) {
    element.style.setProperty(styleProperties[key as keyof typeof styleProperties], value)
  }
  if (bubble.geometry) element.append(renderOutline(bubble.geometry, bubble.texture))

  const text = document.createElement('p')
  text.className = 'dialogue'
  text.textContent = bubble.text
  element.append(text)
  return element
}

export function renderTail(tail: BubbleTail, texture: Bubble['texture']) {
  const outline = document.createElementNS(svgNamespace, 'svg')
  outline.classList.add('dialogue-tail')
  outline.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svgNamespace, 'path')
  path.setAttribute('fill', tail.fill ?? 'none')
  path.setAttribute('stroke', tail.stroke ?? 'none')
  path.setAttribute('stroke-width', String(tail.strokeWidth ?? 0))
  path.setAttribute('stroke-linejoin', 'round')
  if (tail.opacity !== undefined) path.setAttribute('opacity', tail.opacity)
  outline.append(path)
  if (texture) applyTexture(outline, path, texture)
  return { outline, path, config: tail }
}
