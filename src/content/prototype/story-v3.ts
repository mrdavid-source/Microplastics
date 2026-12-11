import type { Bubble } from '../dialogue'

export type View = { width: number; height: number; x: number; y: number }
export type Frame = {
  at: number
  zoom: number
  panX: number
  panY: number
  parallax: number
  lightX: number
  lightY: number
  lightRadius: number
  shadow: number
  lightGain: number
  defocus: number
  ease?: string
}

export type Cue = {
  anchor: { x: number; y: number; layer: string }
  mobile: { x: number; y: number; width: number }
  wide: { x: number; y: number; width: number }
  edge: 'top' | 'bottom'
  tailLength: number
  tailWidthPx: number
  tailCurvePx: number
  style?: Bubble['style']
  geometry?: Bubble['geometry']
}

export const v3 = {
  safeMarginPx: 12,
  maxDpr: 1.5,
  mobileDpr: 1.25,
  mobileTextureMaxDisplayPx: 930,
  wideBreakpointPx: 768,
  lightAspect: 2.05,
  lightSoftness: 0.85,
  focusWeights: { background: 1, foreground: 0.4, ms: 0.37, obiora: 0.37 },
  mobile: { width: 0.99, height: 0.72, x: 0.5, y: 0.50 } satisfies View,
  wide: { width: 0.98, height: 0.72, x: 0.5, y: 0.51 } satisfies View,
  frames: [
    { at: 0, zoom: 1, panX: 0, panY: 0, parallax: 0,
      lightX: 0.36, lightY: 0.39, lightRadius: 0.55, shadow: 0.65, lightGain: 0.99, defocus: 2 },
    { at: 0.16, zoom: 1.019, panX: -7, panY: 1, parallax: -1,
      lightX: 0.34, lightY: 0.41, lightRadius: 0.54, shadow: 0.67, lightGain: 1.08, defocus: 2.35, ease: 'sine.out' },
    { at: 0.43, zoom: 1.021, panX: -7, panY: 1, parallax: -1,
      lightX: 0.34, lightY: 0.41, lightRadius: 0.54, shadow: 0.67, lightGain: 1.08, defocus: 2.35 },
    // Let the light cross the table during the pause while both characters stay in frame.
    { at: 0.54, zoom: 1.025, panX: 0, panY: 0, parallax: 0,
      lightX: 0.51, lightY: 0.48, lightRadius: 0.78, shadow: 0.73, lightGain: 0.99, defocus: 1.4, ease: 'sine.in' },
    { at: 0.66, zoom: 1.029, panX: 8, panY: 1, parallax: 1,
      lightX: 0.72, lightY: 0.41, lightRadius: 0.55, shadow: 0.67, lightGain: 1.08, defocus: 2.35, ease: 'sine.out' },
    { at: 0.88, zoom: 1.03, panX: 8, panY: 1, parallax: 1,
      lightX: 0.72, lightY: 0.41, lightRadius: 0.55, shadow: 0.67, lightGain: 1.08, defocus: 2.35 },
    { at: 1, zoom: 1.016, panX: 5, panY: 0, parallax: 0,
      lightX: 0.67, lightY: 0.43, lightRadius: 0.68, shadow: 0.73, lightGain: 1.02, defocus: 1.8, ease: 'sine.inOut' },
  ] satisfies Frame[],
  dialogue: [
    {
      anchor: { x: 0.344, y: 0.23, layer: 'ms' },
      mobile: { x: 0.06, y: -0.125, width: 0.77 },
      wide: { x: -0.075, y: -0.16, width: 0.35 },
      edge: 'bottom', tailLength: 0.11, tailWidthPx: 14, tailCurvePx: 5,
    },
    {
      anchor: { x: 0.78, y: 0.75, layer: 'obiora' },
      mobile: { x: -0.09, y: 0.14, width: 0.62 },
      wide: { x: 0.03, y: 0.215, width: 0.32 },
      edge: 'top', tailLength: 0.115, tailWidthPx: 14, tailCurvePx: 4,
    },
  ] satisfies Cue[],
}
