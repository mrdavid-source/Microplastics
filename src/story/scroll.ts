import type { RenderedScene } from './renderer'
import { clamp, cueOpacity, sampleCamera } from './timeline'

type Box = { x: number; y: number; width: number; height: number }

function localBox(element: HTMLElement): Box {
  return { x: element.offsetLeft, y: element.offsetTop, width: element.offsetWidth, height: element.offsetHeight }
}

function tailPath(box: Box, image: Box, target: {x: number; y: number}, edge: 'top' | 'bottom', length: number) {
  const targetX = image.x + image.width * target.x / 100
  const targetY = image.y + image.height * target.y / 100
  const baseY = edge === 'top' ? box.y + 5 : box.y + box.height - 5
  const baseX = Math.max(box.x + box.width * 0.16, Math.min(box.x + box.width * 0.84, targetX))
  const ratio = Math.min(1, length / Math.max(1, Math.hypot(targetX - baseX, targetY - baseY)))
  const x = baseX + (targetX - baseX) * ratio
  const y = baseY + (targetY - baseY) * ratio
  const midY = (baseY + y) / 2
  return `M ${baseX - 8},${baseY} Q ${(baseX + x) / 2 - 6},${midY} ${x},${y} Q ${(baseX + x) / 2 + 4},${midY} ${baseX + 8},${baseY} Z`
}

export function connectStory(reader: HTMLElement, scenes: RenderedScene[]) {
  const staticReading = matchMedia('(prefers-reduced-motion: reduce), (max-height: 430px)')
  let frame = 0
  let needsMeasure = true
  let layout: { entry: RenderedScene; start: number; distance: number; image: Box; bubbles: Box[]; progress: number }[] = []

  function measure() {
    reader.toggleAttribute('data-flow', staticReading.matches)
    for (const { dialogue } of scenes) {
      for (const { bubble } of dialogue) bubble.style.setProperty('--cue-height', `${bubble.offsetHeight}px`)
    }
    layout = scenes.filter(({ config }) => config.sticky).map(entry => ({
      entry,
      start: entry.scene.getBoundingClientRect().top + scrollY,
      distance: Math.max(1, entry.scene.offsetHeight - entry.stage.offsetHeight),
      image: localBox(entry.imageFrame),
      bubbles: entry.dialogue.map(({ bubble }) => localBox(bubble)),
      progress: -1,
    }))
  }

  function draw() {
    frame = 0
    if (needsMeasure) {
      needsMeasure = false
      measure()
    }
    const y = scrollY
    for (const state of layout) {
      const { entry, start, distance, image, bubbles } = state
      const progress = staticReading.matches ? 1 : clamp((y - start) / distance)
      if (progress === state.progress) continue
      state.progress = progress
      const { config, camera, depth, dialogue } = entry
      const motion = sampleCamera(config.camera, progress)
      const scale = staticReading.matches ? 1 : motion.scale
      const x = staticReading.matches ? 0 : motion.x
      const offsetY = staticReading.matches ? 0 : motion.y
      camera.style.transform = `translate3d(${x}%, ${offsetY}%, 0) scale(${scale})`
      camera.style.clipPath = staticReading.matches || !motion.mask ? 'none' : config.maskFrom === 'left'
        ? `inset(0 0 0 ${motion.mask}%)` : `inset(0 ${motion.mask}% 0 0)`
      depth.style.transform = `translate3d(${motion.depth}px, 0, 0)`
      const imageOnStage = {
        x: image.x + image.width * (x / 100 + (1 - scale) / 2),
        y: image.y + image.height * (offsetY / 100 + (1 - scale) / 2),
        width: image.width * scale,
        height: image.height * scale,
      }
      dialogue.forEach(({ bubble, cue, tail }, index) => {
        const opacity = cueOpacity(progress, cue.enter, cue.leave, config.fade)
        bubble.style.opacity = String(opacity)
        if (!tail) return
        tail.outline.style.opacity = String(opacity)
        if (opacity > 0 && !staticReading.matches) {
          tail.path.setAttribute('d', tailPath(
            bubbles[index], imageOnStage, cue.target, cue.edge, cue.tailLength ?? config.tailLength,
          ))
        }
      })
    }
  }

  function queue() {
    if (!frame) frame = requestAnimationFrame(draw)
  }

  function resize() {
    needsMeasure = true
    queue()
  }

  const observer = new ResizeObserver(resize)
  observer.observe(reader)
  for (const { dialogue } of scenes) {
    for (const { bubble } of dialogue) observer.observe(bubble)
  }
  window.addEventListener('scroll', queue, { passive: true })
  window.addEventListener('resize', resize, { passive: true })
  staticReading.addEventListener('change', resize)
  draw()
}
