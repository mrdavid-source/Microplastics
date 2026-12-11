import './v3.css'
import { gsap } from 'gsap'
import assets from '../content/prototype/panel-001-v3-assets.json'
import { v3, type Cue, type Frame } from '../content/prototype/story-v3'
import { dioramaShots } from '../content/prototype/story-v3-chapter'
import type { Beat } from '../content/schema'
import { renderDialogue, renderTail } from '../reader/dialogue'
import type { createCompositor } from './compositor'

const limitTo = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const assetUrl = (name: string) => new URL(
  'illustrations/v3-panel-001/' + name, new URL(import.meta.env.BASE_URL, document.baseURI),
).href

export function renderV3(reader: HTMLElement, beat: Beat) {
  const panel = document.createElement('section')
  panel.className = 'v3-scene v3-gesture-scene'
  panel.dataset.chapter = beat.chapter
  panel.dataset.scene = beat.id
  const stage = document.createElement('div')
  stage.className = 'v3-stage'
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  const poster = new Image(assets.width, assets.height)
  poster.className = 'v3-poster'
  poster.alt = beat.illustration.alt
  poster.src = new URL(beat.illustration.src, new URL(import.meta.env.BASE_URL, document.baseURI)).href
  stage.append(canvas, poster)
  const overlays = beat.bubbles.map((source, index) => {
    const cue: Cue = v3.dialogue[index]
    const bubble = renderDialogue({
      ...source,
      geometry: cue.geometry ?? source.geometry,
      style: { ...source.style, ...cue.style },
    })
    const tail = source.tail ? renderTail(source.tail, source.texture) : undefined
    if (tail) stage.append(tail.outline)
    stage.append(bubble)
    return { bubble, tail, cue }
  })
  panel.append(stage)
  reader.append(panel)

  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let active: ReturnType<typeof createCompositor> | undefined
  let revision = 0
  let loaded = false
  let unavailable = false
  let width = 1
  let height = 1
  let dimensions: { width: number; height: number }[] = []
  const camera = { progress: 0 }
  const state: Frame = { ...v3.frames[0] }
  const timeline = gsap.timeline({ paused: true })
  for (const [index, frame] of v3.frames.entries()) {
    if (index === 0) continue
    const { at, ease, ...channels } = frame
    const since = v3.frames[index - 1].at
    timeline.to(state, { ...channels, duration: at - since, ease: ease ?? 'none' }, since)
  }

  function draw() {
    timeline.progress(camera.progress, true)
    const wide = width >= v3.wideBreakpointPx
    const view = wide ? v3.wide : v3.mobile
    if (active && loaded) {
      const projection = active.draw(state, view)
      panel.dataset.artworkBounds = projection.bounds.map(pixel => pixel.toFixed(2)).join(',')
    }
    panel.dataset.progress = camera.progress.toFixed(4)
    panel.dataset.lightX = state.lightX.toFixed(4)
    const fit = Math.min(width / assets.width, height / assets.height)
    for (const [index, { bubble, tail, cue }] of overlays.entries()) {
      const anchor = active && loaded ? active.project(cue.anchor) : {
        x: width / 2 + (cue.anchor.x - .5) * assets.width * fit,
        y: height / 2 + (cue.anchor.y - .5) * assets.height * fit,
      }
      const layout = wide ? cue.wide : cue.mobile
      const margin = v3.safeMarginPx
      const { width: boxWidth, height: boxHeight } = dimensions[index]
      const x = limitTo(anchor.x + layout.x * width - boxWidth / 2, margin, width - boxWidth - margin)
      const y = limitTo(anchor.y + layout.y * height - boxHeight / 2, margin, height - boxHeight - margin)
      bubble.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'
      if (!tail) continue
      const baseX = limitTo(anchor.x - x, boxWidth * 0.16, boxWidth * 0.84) + x
      const baseY = y + (cue.edge === 'top' ? 5 : boxHeight - 5)
      const dx = anchor.x - baseX
      const dy = anchor.y - baseY
      const length = Math.min(1, cue.tailLength * height / Math.max(1, Math.hypot(dx, dy)))
      const tipX = baseX + dx * length
      const tipY = baseY + dy * length
      const midX = (tipX + baseX) / 2
      const midY = (tipY + baseY) / 2
      const halfWidth = cue.tailWidthPx / 2
      tail.path.setAttribute('d', ['M', baseX - halfWidth, baseY, 'Q', midX - cue.tailCurvePx, midY,
        tipX, tipY, 'Q', midX + cue.tailCurvePx * 0.8, midY, baseX + halfWidth, baseY, 'Z'].join(' '))
    }
  }

  function measure() {
    width = stage.clientWidth
    height = stage.clientHeight
    if (!width || !height) return
    const wide = width >= v3.wideBreakpointPx
    for (const { bubble, cue } of overlays) {
      const basis = (wide ? cue.wide : cue.mobile).width
      bubble.style.width = Math.min(width - 2 * v3.safeMarginPx, basis * width) + 'px'
    }
    dimensions = overlays.map(({ bubble }) => ({ width: bubble.offsetWidth, height: bubble.offsetHeight }))
    active?.resize(width, height, wide ? v3.maxDpr : v3.mobileDpr)
    draw()
  }

  function fallback(reason: string) {
    ++revision
    active?.dispose()
    active = undefined
    loaded = false
    reader.dataset.mode = 'static'
    reader.dataset.fallback = reason
    measure()
  }

  async function start() {
    if (reduced.matches) { fallback('reduced-motion'); return }
    if (unavailable || active) return
    const attempt = ++revision
    reader.dataset.mode = 'pending'
    delete reader.dataset.fallback
    try {
      const { createCompositor } = await import('./compositor')
      if (attempt !== revision) return
      active = createCompositor(canvas, assets, { ...v3, ...dioramaShots['beat-1']! })
      measure()
      const dpr = Math.min(devicePixelRatio || 1, width < v3.wideBreakpointPx ? v3.mobileDpr : v3.maxDpr)
      const variant = width * dpr > v3.mobileTextureMaxDisplayPx ? 'full' : 'mobile'
      await active.load(variant, assetUrl)
      if (attempt !== revision || !active) return
      loaded = true
      reader.dataset.mode = 'webgl'
      measure()
    } catch {
      if (attempt !== revision) return
      unavailable = true
      fallback('graphics-unavailable')
    }
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    unavailable = true
    fallback('context-lost')
  })
  const observer = new ResizeObserver(measure)
  observer.observe(stage)
  for (const { bubble } of overlays) observer.observe(bubble)
  reduced.addEventListener('change', () => { void start() })
  measure()
  void start()
  return { panel, overlays, camera, draw, poster, lighting: () => ({
    x: state.lightX, y: state.lightY, radius: state.lightRadius, shadow: state.shadow,
    gain: state.lightGain, aspect: v3.lightAspect, softness: v3.lightSoftness,
  }), artworkBounds() {
    const rect = stage.getBoundingClientRect()
    if (loaded && panel.dataset.artworkBounds) {
      const [x, y, width, height] = panel.dataset.artworkBounds.split(',').map(Number)
      return new DOMRect(rect.left + x, rect.top + y, width, height)
    }
    const scale = Math.min(rect.width / assets.width, rect.height / assets.height)
    const width = assets.width * scale
    const height = assets.height * scale
    return new DOMRect(rect.left + (rect.width - width) / 2, rect.top + (rect.height - height) / 2, width, height)
  } }
}
