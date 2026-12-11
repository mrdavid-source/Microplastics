export type Frame = {
  at: number
  x: number
  y: number
  scale: number
  mask: number
  depth: number
}

export const clamp = (value: number) => Math.max(0, Math.min(1, value))

export function sampleCamera(frames: readonly Frame[], progress: number) {
  const next = frames.findIndex(frame => frame.at >= progress)
  if (next === 0) return frames[0]
  if (next === -1) return frames[frames.length - 1]
  const from = frames[next - 1]
  const to = frames[next]
  const t = clamp((progress - from.at) / (to.at - from.at))
  const mix = (start: number, end: number) => start + (end - start) * t
  return {
    x: mix(from.x, to.x), y: mix(from.y, to.y), scale: mix(from.scale, to.scale),
    mask: mix(from.mask, to.mask), depth: mix(from.depth, to.depth),
  }
}

export function cueOpacity(progress: number, enter: number, leave: number, fade: number) {
  if (progress < enter || progress > leave) return 0
  if (fade === 0) return 1
  const fadeIn = enter === 0 ? 1 : clamp((progress - enter) / fade)
  const fadeOut = leave === 1 ? 1 : clamp((leave - progress) / fade)
  return Math.min(fadeIn, fadeOut)
}
