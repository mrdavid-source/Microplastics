import { gsap } from 'gsap'

type Scrub = { update: (progress: number) => void; end: (committed: boolean) => void; travelPx: number; settleSeconds: number }

export function connectGestures(reader: HTMLElement, advance: (direction: number) => void,
  scrub: (direction: number, pixels: number) => boolean, release: (direction: number) => boolean) {
  let start: { id: number; x: number; y: number } | undefined
  const fingers = new Set<number>()
  reader.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return
    fingers.add(event.pointerId)
    if (fingers.size > 1) release(0)
    start = fingers.size === 1
      ? { id: event.pointerId, x: event.clientX, y: event.clientY } : undefined
  })
  window.addEventListener('pointermove', event => {
    if (event.pointerId !== start?.id) return
    const dy = start.y - event.clientY
    const dx = event.clientX - start.x
    if (Math.abs(dy) < 4 || Math.abs(dy) < Math.abs(dx) * 1.25) {
      scrub(0, 0)
    } else scrub(Math.sign(dy), Math.abs(dy))
  })
  window.addEventListener('pointerup', event => {
    fingers.delete(event.pointerId)
    if (event.pointerId !== start?.id) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    start = undefined
    const direction = Math.abs(dy) >= 36 && Math.abs(dy) >= Math.abs(dx) * 1.25 ? -Math.sign(dy) : 0
    if (!release(direction) && direction) advance(direction)
  })
  window.addEventListener('pointercancel', event => {
    fingers.delete(event.pointerId)
    start = undefined
    release(0)
  })

  let lastWheel = -Infinity
  let wheelDistance = 0
  let wheelUsed = false
  let wheelScrub = false
  let wheelEnd = 0
  reader.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey) return
    event.preventDefault()
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || !event.deltaY) return
    const now = performance.now()
    if (now - lastWheel > 220) {
      wheelDistance = 0
      wheelUsed = false
      wheelScrub = false
    }
    lastWheel = now
    if (wheelUsed) return
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? reader.clientHeight : 1
    wheelDistance += event.deltaY * unit
    wheelScrub = scrub(Math.sign(wheelDistance), Math.abs(wheelDistance)) || wheelScrub
    if (wheelScrub) {
      clearTimeout(wheelEnd)
      wheelEnd = window.setTimeout(() => {
        const direction = Math.abs(wheelDistance) >= 28 ? Math.sign(wheelDistance) : 0
        if (!release(direction) && direction) advance(direction)
        wheelDistance = 0
        wheelScrub = false
      }, 220)
      return
    }
    if (Math.abs(wheelDistance) < 28) return
    wheelUsed = true
    advance(Math.sign(wheelDistance))
  }, { passive: false })

  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, button, a, [contenteditable]')) return
    const direction = ['ArrowDown', 'PageDown'].includes(event.key) || (event.key === ' ' && !event.shiftKey)
      ? 1 : ['ArrowUp', 'PageUp'].includes(event.key) || event.key === ' ' ? -1 : 0
    if (!direction) return
    event.preventDefault()
    if (!event.repeat) advance(direction)
  })
}

export function connectProgression<T>(
  reader: HTMLElement,
  steps: T[],
  present: (from: T, to: T, timeline: gsap.core.Timeline, commit: () => void) => void,
  prepare: (step: T) => Promise<unknown>,
  morph?: { start: (from: T, to: T) => Scrub | undefined; commit: (step: T) => void },
) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let current = 0
  let requested = 0
  let busy = false
  let transition: gsap.core.Timeline | undefined
  let preview: { to: number; effect: Scrub; position: { value: number } } | undefined
  reduced.addEventListener('change', () => {
    if (!reduced.matches) return
    if (preview) closePreview()
    transition?.progress(1, false)
  })
  function closePreview() {
    preview?.effect.end(false)
    preview = undefined
  }
  function advance() {
    if (busy || requested === current) return
    busy = true
    const next = current + Math.sign(requested - current)
    const destination = steps[next]
    void prepare(destination).then(() => {
      if (requested === current || Math.sign(requested - current) !== Math.sign(next - current)) {
        busy = false
        advance()
        return
      }
      const finish = () => {
        transition = undefined
        delete reader.dataset.transitioning
        current = next
        busy = false
        advance()
      }
      const timeline = gsap.timeline({ paused: true, onComplete: finish })
      transition = timeline
      reader.dataset.transitioning = ''
      present(steps[current], destination, timeline, () => {
        reader.dataset.step = String(next + 1)
      })
      if (reduced.matches) {
        timeline.progress(1, false)
      } else {
        timeline.play()
      }
    })
  }
  function request(direction: number) {
    if (preview) closePreview()
    requested = gsap.utils.clamp(0, steps.length - 1, requested + direction)
    advance()
  }
  connectGestures(reader, request, (direction, pixels) => {
    if (!morph || reduced.matches || busy || requested !== current) return false
    const next = current + direction
    if (preview?.to !== next) closePreview()
    if (!steps[next] || !direction) return false
    if (!preview) {
      const effect = morph.start(steps[current], steps[next])
      if (!effect) return false
      preview = { effect, to: next, position: { value: 0 } }
    }
    const { effect, position } = preview
    const value = Math.min(1, pixels / effect.travelPx)
    if (value !== position.value) {
      position.value = value
      effect.update(value)
    }
    return true
  }, direction => {
    if (!preview || busy || !morph) return false
    const { effect, position, to } = preview
    const accepted = current + direction === to
    if (!accepted && direction) { closePreview(); return false }
    preview = undefined
    busy = true
    if (accepted) requested = to
    reader.dataset.transitioning = ''
    const target = Number(accepted)
    transition = gsap.timeline({ onComplete: () => {
      if (accepted) {
        morph.commit(steps[to])
        current = to
        reader.dataset.step = String(to + 1)
      }
      effect.end(accepted)
      transition = undefined
      delete reader.dataset.transitioning
      busy = false
      advance()
    } })
    transition.to(position, { value: target,
      duration: Math.abs(target - position.value) * effect.settleSeconds,
      ease: 'power2.out', onUpdate: () => effect.update(position.value),
    })
    return true
  })
}
