import { gsap } from 'gsap'
import { bubbleShapes, chapterShots, dioramaShots, gestureShots, inkCuts, type ShotLook } from '../content/prototype/story-v3-chapter'
import type { Beat } from '../content/schema'
import { connectDialogueLayout } from '../reader/dialogue-layout'
import { renderBeat } from '../reader/renderer'
import { loadIllustration } from '../reader/images'
import { connectProgression } from './progression'
import { renderV3 } from './renderer'
import type { createInkCompositor } from './ink-compositor'

function stageFollowup(beat: Beat) {
  const shot = chapterShots[beat.id]
  if (!shot) throw new Error('Missing Chapter 1 V3 choreography for ' + beat.id)
  const bubbles = beat.bubbles.map((bubble, index) => {
    const shape = shot.bubble
    const geometry = shape && bubble.geometry
      ? { ...bubble.geometry, path: bubbleShapes[shape.shape] } : bubble.geometry
    const inheritedTail = bubble.continuePrevious ? beat.bubbles.find((source, sourceIndex) =>
      sourceIndex <= index && source.speaker === bubble.speaker && !source.continuePrevious)?.tail : bubble.tail
    const tip = shot.dialogueAbove
    const tail = tip && inheritedTail ? {
      ...inheritedTail, tip, wideTip: tip,
      base: inheritedTail.base.map(point => ({ x: point.x, y: 92 })) as typeof inheritedTail.base,
    } : inheritedTail
    return {
      ...bubble, geometry, tail, continuePrevious: false, y: tip ? -3 : 100,
      wide: { ...bubble.wide, y: tip ? -3 : 100 },
      x: shape?.x ?? bubble.x, width: shape?.width ?? bubble.width,
    }
  })
  const scene = renderBeat({
    ...beat, illustration: { ...beat.illustration, ...shot.mobile, wide: shot.wide }, bubbles,
  }, false, true)
  const frame = document.createElement('div')
  frame.className = 'v3-shot-frame'
  frame.style.setProperty('--shot-spread', shot.focus.spread + '%')
  frame.style.setProperty('--shot-shade', String(shot.shade))
  if (shot.portrait) {
    frame.style.setProperty('--portrait-height', shot.portrait.height + 'dvh')
    frame.style.setProperty('--portrait-anchor', shot.portrait.anchor + '%')
  }
  scene.image.replaceWith(frame)
  frame.append(scene.image)
  scene.panel.classList.add('v3-followup', 'v3-gesture-scene')
  scene.panel.dataset.scene = beat.id
  scene.panel.toggleAttribute('data-dialogue-above', Boolean(shot.dialogueAbove))
  const ratio = beat.illustration.intrinsicWidth / beat.illustration.intrinsicHeight
  scene.artwork.style.setProperty('--plate-ratio', String(ratio))
  scene.artwork.style.setProperty('--plate-mobile-center', (shot.mobile.x + shot.mobile.width / 2) + '%')
  scene.artwork.style.setProperty('--plate-wide-center', (shot.wide.x + shot.wide.width / 2) + '%')
  const base: ShotLook = {
    zoom: 1, x: 0, y: 0, depth: 0, focusX: shot.focus.x, focusY: shot.focus.y, light: 1,
  }
  const look = { ...base }
  const sampled = { ...base }
  const track = gsap.timeline({ paused: true })
  let previous = 0
  for (const { at, ease, ...key } of shot.camera) {
    track.to(sampled, { ...key, duration: at - previous, ease: ease ?? 'none' }, previous)
    previous = at
  }

  function draw() {
    frame.style.setProperty('--shot-zoom', String(look.zoom))
    frame.style.setProperty('--shot-drift-x', look.x + '%')
    frame.style.setProperty('--shot-drift-y', look.y + '%')
    frame.style.setProperty('--shot-focus-x', look.focusX + '%')
    frame.style.setProperty('--shot-focus-y', look.focusY + '%')
  }
  draw()
  return { ...scene, frame, look, shot, draw,
    sample(at: number) {
      track.progress(at, true)
      return { ...sampled }
    },
  }
}

export function renderV3Chapter(reader: HTMLElement, beats: Beat[]) {
  const [first, ...later] = beats
  if (first?.id !== 'beat-1') throw new Error('Panel 001 is missing.')
  reader.classList.add('v3-reader')
  reader.tabIndex = 0
  reader.setAttribute('aria-label', 'MICROPLASTICS. Swipe up or press Down to advance. Swipe down or press Up to go back.')
  const opening = renderV3(reader, first)
  const continuation = document.createElement('div')
  continuation.className = 'v3-continuation'
  continuation.dataset.chapter = first.chapter
  const scenes = later.map(stageFollowup)
  continuation.append(...scenes.map(({ panel }) => panel))
  reader.append(continuation)
  const dialoguePanels = new Map<Element, ReturnType<typeof stageFollowup>>(
    scenes.flatMap(scene => scene.overlays.map(({ bubble }) => [bubble, scene] as const)),
  )
  const dialogueResize = new ResizeObserver(entries => {
    const panels = new Set(entries.map(entry => dialoguePanels.get(entry.target)))
    for (const scene of panels) {
      if (!scene) continue
      const height = Math.max(...scene.overlays.map(({ bubble }) => bubble.offsetHeight)) + 'px'
      if (scene.panel.style.getPropertyValue('--speech-height') !== height) {
        scene.panel.style.setProperty('--speech-height', height)
      }
    }
  })
  for (const bubble of dialoguePanels.keys()) dialogueResize.observe(bubble)
  connectDialogueLayout(scenes)
  const panels = [opening, ...scenes]
  const announcement = document.createElement('div')
  announcement.className = 'v3-announcement'
  announcement.setAttribute('role', 'status')
  announcement.setAttribute('aria-atomic', 'true')
  reader.append(announcement)

  const steps = beats.flatMap((beat, panelIndex) => {
    const cues = gestureShots[beat.id]
    if (!cues || cues.length !== Math.max(1, beat.bubbles.length)) {
      throw new Error('Gesture cues do not match ' + beat.id)
    }
    return cues.map((cue, index) => ({
      index, cue, panelIndex, speech: beat.bubbles[index],
      duration: cue.duration,
    }))
  })
  reader.dataset.step = '1'
  reader.dataset.stepCount = String(steps.length)
  let compositor: { queue: () => void; dispose: () => void; preload: (index: number) => void } | undefined
  let loading = false
  let graphicsUnavailable = false
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const inkEnabled = new URLSearchParams(location.search).get('ink') !== 'off'
  let ink: ReturnType<typeof createInkCompositor> | undefined
  let inkLoading = false
  let inkUnavailable = false
  let currentPanel = 0
  const wipePlates = new Map<number, HTMLImageElement>()

  function prepareInk() {
    if (!inkEnabled || reduced.matches || ink || inkLoading || inkUnavailable) return
    inkLoading = true
    void import('./ink-compositor').then(({ createInkCompositor }) => {
      if (reduced.matches) return
      ink = createInkCompositor(reader, () => {
        inkUnavailable = true
        ink?.dispose()
        ink = undefined
      })
    }).catch(() => { inkUnavailable = true }).finally(() => { inkLoading = false })
  }
  function prepareGraphics() {
    if (reduced.matches || compositor || loading || graphicsUnavailable) return
    loading = true
    void import('./flow-compositor').then(({ connectFlowCompositor }) => {
      if (!reduced.matches) {
        compositor = connectFlowCompositor(continuation, scenes)
        compositor.preload(currentPanel)
      }
    }).catch(() => {
      graphicsUnavailable = true
    }).finally(() => { loading = false })
  }
  reduced.addEventListener('change', () => {
    if (reduced.matches) {
      compositor?.dispose()
      compositor = undefined
      ink?.dispose()
      ink = undefined
    } else {
      if (currentPanel > 0) prepareGraphics()
      prepareInk()
    }
  })

  function expose(step: typeof steps[number], announce: boolean) {
    currentPanel = step.panelIndex
    if (currentPanel > 0 || step.index > 0) {
      prepareInk()
      prepareGraphics()
    }
    compositor?.preload(currentPanel)
    for (const [panelIndex, scene] of panels.entries()) {
      const active = panelIndex === step.panelIndex
      scene.panel.inert = !active
      scene.panel.toggleAttribute('data-active', active)
      for (const [index, { bubble, tail }] of scene.overlays.entries()) {
        const speaking = active && step.index === index
        bubble.toggleAttribute('data-speaking', speaking)
        bubble.setAttribute('aria-hidden', String(!speaking))
        tail?.outline.toggleAttribute('data-speaking', speaking)
      }
    }
    if (announce) announcement.textContent = step.speech
      ? step.speech.speaker + ': ' + step.speech.text
      : beats[step.panelIndex].illustration.alt
  }

  function preload(panelIndex: number) {
    const nearby = [panelIndex - 1, panelIndex, panelIndex + 1, panelIndex + 2]
    for (const index of wipePlates.keys()) {
      if (nearby.includes(index)) continue
      wipePlates.delete(index)
      delete panels[index].panel.dataset.wipePlate
    }
    for (const index of nearby) {
      if (index >= 0 && index < beats.length && reader.clientWidth < 768 && inkEnabled && !reduced.matches && !wipePlates.has(index)) {
        const image = new Image()
        image.decoding = 'async'
        const panel = String(index + 1).padStart(3, '0')
        image.src = new URL('illustrations/v3-panel-' + panel + '/wipe-mobile.webp', new URL(import.meta.env.BASE_URL, document.baseURI)).href
        void image.decode().then(() => {
          if (wipePlates.get(index) === image) panels[index].panel.dataset.wipePlate = 'ready'
        }).catch(() => undefined)
        wipePlates.set(index, image)
      }
      const scene = index <= panelIndex + 1 ? scenes[index - 1] : undefined
      if (!scene || scene.image.hasAttribute('src')) continue
      scene.image.loading = 'eager'
      loadIllustration(scene.image, beats[index].illustration)
    }
    compositor?.preload(panelIndex)
  }
  function position(step: typeof steps[number], timeline?: gsap.core.Timeline, duration = 0) {
    const scene = scenes[step.panelIndex - 1]
    if (!scene) {
      if (timeline) timeline.to(opening.camera, { progress: step.cue.at, duration, ease: 'sine.inOut',
        onUpdate: opening.draw }, 0)
      else {
        opening.camera.progress = step.cue.at
        opening.draw()
      }
      return
    }
    const target = { ...scene.sample(step.cue.at), ...step.cue.look }
    if (timeline) timeline.to(scene.look, { ...target, duration, ease: 'sine.inOut',
      onUpdate: () => { scene.draw(); compositor?.queue() } }, 0)
    else {
      Object.assign(scene.look, target)
      scene.draw()
    }
  }

  function inkSource(panelIndex: number) {
    const scene = scenes[panelIndex - 1]
    const small = wipePlates.get(panelIndex)
    const original = scene?.image ?? opening.poster
    const image = small?.complete && small.naturalWidth ? small : original
    return scene ? { image, bounds: () => scene.frame.getBoundingClientRect(), view: {
      ...scene.look, anchor: reader.clientWidth < 768 ? (scene.shot.portrait?.anchor ?? 50) / 100 : .5,
    }, light: {
      x: scene.look.focusX / 100, y: scene.look.focusY / 100, radius: scene.shot.focus.spread / 100,
      shadow: (1 - scene.shot.shade) ** 2, gain: scene.look.light, aspect: 1.4, softness: .82,
    } } : { image, bounds: opening.artworkBounds, light: opening.lighting() }
  }

  expose(steps[0], false)
  position(steps[0])
  preload(0)
  connectProgression(reader, steps, (from, to, timeline, commit) => {
    const outgoing = panels[from.panelIndex].panel
    const incoming = panels[to.panelIndex].panel
    const changingPanel = outgoing !== incoming
    const duration = changingPanel ? Math.max(.42, to.duration) : to.duration
    if (changingPanel) {
      const direction = Math.sign(to.panelIndex - from.panelIndex)
      outgoing.dataset.moving = ''
      incoming.dataset.moving = ''
      gsap.set(incoming, { yPercent: direction * 100 })
      position(to)
      timeline.to(outgoing, { yPercent: -direction * 100, duration, ease: 'power2.inOut' }, 0)
      timeline.to(incoming, { yPercent: 0, duration, ease: 'power2.inOut',
        onUpdate: () => compositor?.queue() }, 0)
    } else position(to, timeline, duration)

    timeline.call(() => {
      expose(to, true)
      commit()
    }, [], duration * (changingPanel ? .44 : .5))
    timeline.call(() => {
      delete outgoing.dataset.moving
      delete incoming.dataset.moving
      gsap.set(outgoing, { clearProps: 'transform' })
      gsap.set(incoming, { clearProps: 'transform' })
      compositor?.queue()
    }, [], duration)
  }, async step => {
    preload(step.panelIndex)
    const scene = scenes[step.panelIndex - 1]
    if (!scene) return
    prepareGraphics()
    await scene.image.decode().catch(() => undefined)
  }, {
    start(from, to) {
      if (from.panelIndex === to.panelIndex) {
        const options = dioramaShots[beats[from.panelIndex].id]
        if (!options) return
        const scene = scenes[from.panelIndex - 1]
        if (scene ? !scene.frame.hasAttribute('data-diorama') : reader.dataset.mode !== 'webgl') return
        const update = scene ? (() => {
          const source = { ...scene.sample(from.cue.at), ...from.cue.look }
          const target = { ...scene.sample(to.cue.at), ...to.cue.look }
          const interpolate = gsap.utils.interpolate(source, target)
          return (progress: number) => {
            Object.assign(scene.look, interpolate(progress))
            scene.draw()
            compositor?.queue()
          }
        })() : (progress: number) => {
          opening.camera.progress = gsap.utils.interpolate(from.cue.at, to.cue.at, progress)
          opening.draw()
        }
        return { update, travelPx: options.travelPx, settleSeconds: .23,
          end: (committed: boolean) => {
            position(committed ? to : from)
            compositor?.queue()
          },
        }
      }
      if (!ink) return
      const direction = Math.sign(to.panelIndex - from.panelIndex)
      const low = Math.min(from.panelIndex, to.panelIndex)
      const cut = inkCuts[beats[low].id + ':' + beats[low + 1].id]
      if (!cut) return
      position(to)
      const session = ink.begin(inkSource(from.panelIndex), inkSource(to.panelIndex), cut, direction)
      if (!session) return
      const outgoing = scenes[from.panelIndex - 1]
      const base = outgoing && { ...outgoing.look }
      const lead = direction > 0 ? cut.timing.start : 1 - cut.timing.end
      let moved = false
      return {
        update(progress: number) {
          if (outgoing && base && (progress < lead || moved)) {
            const impulse = progress < lead ? Math.sin(Math.PI * progress / lead) : 0
            Object.assign(outgoing.look, base, {
              zoom: base.zoom + impulse * .012,
              depth: base.depth + direction * impulse * 1.1,
              focusY: base.focusY - impulse * 1.6,
            })
            moved = progress < lead
            outgoing.draw()
            compositor?.queue()
          }
          session.render(progress, progress >= lead)
        },
        end() {
          if (outgoing && base) {
            Object.assign(outgoing.look, base)
            outgoing.draw()
          }
          session.end()
          compositor?.queue()
        },
        travelPx: cut.travelPx, settleSeconds: cut.timing.settleSeconds,
      }
    },
    commit(step) {
      expose(step, true)
      preload(step.panelIndex)
      prepareGraphics()
      compositor?.queue()
    },
  })
}
