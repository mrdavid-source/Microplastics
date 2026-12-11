type Frame = { x: number; width: number }

export type ShotLook = {
  zoom: number
  x: number
  y: number
  depth: number
  focusX: number
  focusY: number
  light: number
}

type CameraKey = Partial<ShotLook> & { at: number; ease?: string }
type BubbleShape = 'angled' | 'level' | 'faceted'

export const bubbleShapes: Record<BubbleShape, string> = {
  angled: 'M 1 16 L 10 0 L 87 0 L 100 22 L 97 87 L 88 100 L 5 100 L 0 81 Z',
  level: 'M 0 13 L 7 2 L 85 0 L 100 14 L 99 86 L 90 99 L 3 100 Z',
  faceted: 'M 0 21 L 10 0 L 92 1 L 100 14 L 98 79 L 86 100 L 7 98 L 2 85 Z',
}

export type ChapterShot = {
  mobile: Frame
  wide: Frame
  focus: { x: number; y: number; spread: number }
  shade: number
  camera: CameraKey[]
  defocus: number
  portrait?: { height: number; anchor: number }
  dialogueAbove?: { x: number; y: number }
  bubble?: { shape: BubbleShape; x?: number; width?: number }
}

const full = { x: 0, width: 100 }
const left = { x: 0, width: 92 }
const right = { x: 8, width: 92 }

export const chapterShots: Record<string, ChapterShot> = {
  // M's challenge enters wide and finds her raised hand.
  'beat-2': { mobile: full, wide: { x: 0, width: 93 }, focus: { x: 29, y: 51, spread: 68 },
    shade: .36, defocus: 1.35, bubble: { shape: 'angled' },
    camera: [{ at: .32, zoom: 1.029, x: -.65, y: -.25, depth: -1.3, focusY: 42, ease: 'sine.out' },
      { at: .72, x: -.44, depth: -.55, focusY: 47 }, { at: 1, zoom: 1.018, x: -.38, y: 0, depth: 0 }] },
  // Settle into a more open composition for the reply.
  'beat-3': { mobile: full, wide: { x: 7, width: 93 }, focus: { x: 56, y: 54, spread: 76 },
    shade: .29, defocus: .85, bubble: { shape: 'level' },
    camera: [{ at: .52, zoom: 1.021, x: .42, depth: .75, focusX: 69, focusY: 43, ease: 'sine.inOut' },
      { at: 1, zoom: 1.024, x: .49, depth: .4, focusX: 71 }] },
  'beat-4': { mobile: left, wide: { x: 3, width: 79 }, focus: { x: 32, y: 45, spread: 71 },
    shade: .28, defocus: .9, dialogueAbove: { x: 32, y: 16 },
    bubble: { shape: 'level', width: 86 },
    camera: [{ at: .46, zoom: 1.018, x: -.22, depth: -.5, focusX: 34, focusY: 38 },
      { at: 1, zoom: 1.012, x: -.1, depth: 0, focusY: 56 }] },
  'beat-5': { mobile: full, wide: { x: 3, width: 96 }, focus: { x: 65, y: 47, spread: 60 },
    shade: .37, defocus: 1.35, portrait: { height: 46, anchor: 64 }, bubble: { shape: 'faceted' },
    camera: [{ at: .27, zoom: 1.015, x: .2, depth: .6 }, { at: 1, zoom: 1.041, x: .9, y: -.3,
      depth: 1.45, focusX: 67, focusY: 39, ease: 'sine.inOut' }] },
  'beat-6': { mobile: { x: 3, width: 94 }, wide: { x: 1, width: 87 }, focus: { x: 33, y: 42, spread: 84 },
    shade: .23, defocus: .65, bubble: { shape: 'level', width: 88 },
    camera: [{ at: .4, zoom: 1.014, light: 1.07, focusX: 36, ease: 'sine.out' },
      { at: 1, zoom: 1.007, light: 1.01, focusY: 49 }] },
  'beat-7': { mobile: full, wide: { x: 4, width: 96 }, focus: { x: 69, y: 58, spread: 70 },
    shade: .32, defocus: 1.15, bubble: { shape: 'angled' },
    camera: [{ at: .32, zoom: 1.025, x: .58, y: .22, depth: 1.15, focusX: 66, focusY: 60, ease: 'sine.out' },
      { at: .76, y: -.28, focusY: 39, depth: .35, ease: 'sine.inOut' }, { at: 1, zoom: 1.018, x: .3, y: 0 }] },
  'beat-8': { mobile: left, wide: { x: 5, width: 80 }, focus: { x: 29, y: 57, spread: 73 },
    shade: .29, defocus: .8, dialogueAbove: { x: 28, y: 13 },
    bubble: { shape: 'faceted', width: 67 },
    camera: [{ at: .43, zoom: 1.022, y: .31, focusY: 63, depth: -.36, ease: 'sine.out' },
      { at: 1, zoom: 1.022, y: .25, focusY: 59, depth: 0 }] },
  // Keep the listener's stronger portrait readable when the speaker is seen from behind.
  'beat-9': { mobile: right, wide: { x: 15, width: 81 }, focus: { x: 82, y: 53, spread: 87 },
    shade: .21, defocus: .55, portrait: { height: 46, anchor: 74 }, bubble: { shape: 'level', width: 64, x: 34 },
    camera: [{ at: .43, focusX: 76, light: 1.03 }, { at: 1, focusX: 69, focusY: 49, light: 1 }] },
  'beat-10': { mobile: left, wide: { x: 0, width: 87 }, focus: { x: 19, y: 48, spread: 84 },
    shade: .24, defocus: .66, dialogueAbove: { x: 17, y: 15 },
    bubble: { shape: 'angled', width: 75 },
    camera: [{ at: .41, zoom: 1.014, x: -.28, focusX: 24, ease: 'sine.out' },
      { at: 1, zoom: 1.019, x: -.35, focusX: 27, depth: -.4 }] },
  'beat-11': { mobile: full, wide: { x: 8, width: 87 }, focus: { x: 68, y: 42, spread: 79 },
    shade: .29, defocus: .94, bubble: { shape: 'level' },
    camera: [{ at: .47, zoom: 1.021, x: .43, depth: .78, focusX: 72, ease: 'sine.inOut' },
      { at: 1, zoom: 1.012, x: .22, depth: 0, focusX: 58, focusY: 49 }] },
  'beat-12': { mobile: { x: 3, width: 94 }, wide: { x: 3, width: 85 }, focus: { x: 30, y: 45, spread: 71 },
    shade: .32, defocus: 1.1, portrait: { height: 40, anchor: 30 }, dialogueAbove: { x: 29, y: 14 },
    bubble: { shape: 'faceted', width: 63 },
    camera: [{ at: .40, zoom: 1.027, x: -.43, y: -.24, depth: -.72, focusY: 38, ease: 'sine.out' },
      { at: 1, zoom: 1.024, x: -.33, y: -.16, depth: -.2 }] },
  // Give the long speech room without stretching the scroll around it.
  'beat-13': { mobile: full, wide: full, focus: { x: 67, y: 45, spread: 67 },
    shade: .34, defocus: 1.18, bubble: { shape: 'faceted' },
    camera: [{ at: .46, zoom: 1.034, x: .74, y: -.3, depth: 1.3, focusY: 37, ease: 'sine.inOut' },
      { at: 1, zoom: 1.041, x: .91, y: -.4, depth: .4, focusX: 64, light: 1.04 }] },
  'beat-14': { mobile: full, wide: { x: 6, width: 88 }, focus: { x: 40, y: 47, spread: 86 },
    shade: .25, defocus: .68, portrait: { height: 53, anchor: 47 },
    camera: [{ at: .42, zoom: 1.014, light: 1.02 }, { at: 1, zoom: 1, depth: 0, light: .97, focusY: 53, ease: 'sine.inOut' }] },
}

type GestureCue = { at: number; duration: number; look?: Partial<ShotLook> }

export const gestureShots: Record<string, GestureCue[]> = {
  'beat-1': [{ at: .27, duration: .38 }, { at: .75, duration: .46 }],
  'beat-2': [{ at: .20, duration: .46 }, { at: .47, duration: .32, look: { focusY: 39 } },
    { at: .78, duration: .39, look: { zoom: 1.075, x: 1.1, focusX: 31 } }],
  'beat-3': [{ at: .25, duration: .47 }, { at: .68, duration: .36, look: { focusX: 63, focusY: 48 } },
    { at: .94, duration: .44, look: { zoom: 1.06, x: -1.2, focusX: 73 } }],
  'beat-4': [{ at: .62, duration: .48, look: { focusY: 51 } }],
  'beat-5': [{ at: .30, duration: .47 }, { at: .64, duration: .36, look: { focusY: 55, zoom: 1.06 } },
    { at: .91, duration: .40, look: { zoom: 1.26, x: -7, focusX: 69, focusY: 40 } }],
  'beat-6': [{ at: .45, duration: .52, look: { zoom: 1.01 } }],
  'beat-7': [{ at: .31, duration: .44, look: { focusY: 72, zoom: 1.11, y: -3 } },
    { at: .79, duration: .46, look: { zoom: 1.065, x: -1.0, focusY: 40 } }],
  'beat-8': [{ at: .73, duration: .45 }],
  'beat-9': [{ at: .58, duration: .54, look: { focusX: 79, focusY: 49, depth: .65 } }],
  'beat-10': [{ at: .68, duration: .44 }],
  'beat-11': [{ at: .47, duration: .46 }, { at: .93, duration: .41, look: { focusX: 57, focusY: 52 } }],
  'beat-12': [{ at: .52, duration: .43, look: { zoom: 1.19, x: 5 } }],
  'beat-13': [{ at: .24, duration: .46 }, { at: .52, duration: .34, look: { focusY: 50 } },
    { at: .81, duration: .45, look: { zoom: 1.09, x: -1.7, focusX: 69, focusY: 36 } },
    { at: .97, duration: .52, look: { zoom: 1.016, x: .2, focusY: 48 } }],
  'beat-14': [{ at: .18, duration: .58, look: { focusX: 47, focusY: 58, depth: -.45 } }],
}

type InkCut = {
  roughness: number
  edgeWidth: number
  dotPixels: number
  slope: number
  travelPx: number
  timing: { start: number; end: number; settleSeconds: number }
}

export const inkCuts: Record<string, InkCut | undefined> = {
  'beat-1:beat-2': {
    roughness: .30, edgeWidth: .057, dotPixels: 4, slope: -.25, travelPx: 146,
    timing: { start: .12, end: .82, settleSeconds: .22 },
  },
  'beat-2:beat-3': {
    roughness: .38, edgeWidth: .074, dotPixels: 4.7, slope: .32, travelPx: 158,
    timing: { start: .18, end: .87, settleSeconds: .26 },
  },
  'beat-3:beat-4': { roughness: 0.24, edgeWidth: 0.052, dotPixels: 3.8, slope: -0.16, travelPx: 144,
    timing: { start: 0.16, end: 0.83, settleSeconds: 0.23 } },
  'beat-4:beat-5': { roughness: 0.42, edgeWidth: 0.067, dotPixels: 4.2, slope: 0.38, travelPx: 151,
    timing: { start: 0.15, end: 0.77, settleSeconds: 0.22 } },
  'beat-5:beat-6': { roughness: 0.21, edgeWidth: 0.046, dotPixels: 3.5, slope: -0.12, travelPx: 155,
    timing: { start: 0.19, end: 0.85, settleSeconds: 0.24 } },
  'beat-6:beat-7': { roughness: 0.35, edgeWidth: 0.061, dotPixels: 4.4, slope: 0.23, travelPx: 156,
    timing: { start: 0.14, end: 0.8, settleSeconds: 0.24 } },
  'beat-7:beat-8': { roughness: 0.28, edgeWidth: 0.056, dotPixels: 4, slope: -0.28, travelPx: 148,
    timing: { start: 0.18, end: 0.86, settleSeconds: 0.24 } },
  'beat-8:beat-9': { roughness: 0.22, edgeWidth: 0.049, dotPixels: 3.7, slope: 0.13, travelPx: 145,
    timing: { start: 0.2, end: 0.85, settleSeconds: 0.24 } },
  'beat-9:beat-10': { roughness: 0.36, edgeWidth: 0.065, dotPixels: 4.2, slope: -0.29, travelPx: 154,
    timing: { start: 0.14, end: 0.78, settleSeconds: 0.23 } },
  'beat-10:beat-11': { roughness: 0.29, edgeWidth: 0.057, dotPixels: 4.1, slope: 0.22, travelPx: 149,
    timing: { start: 0.19, end: 0.87, settleSeconds: 0.26 } },
  'beat-11:beat-12': { roughness: 0.18, edgeWidth: 0.043, dotPixels: 3.6, slope: -0.08, travelPx: 157,
    timing: { start: 0.2, end: 0.88, settleSeconds: 0.26 } },
  'beat-12:beat-13': { roughness: 0.38, edgeWidth: 0.068, dotPixels: 4.4, slope: 0.26, travelPx: 153,
    timing: { start: 0.14, end: 0.81, settleSeconds: 0.24 } },
  'beat-13:beat-14': { roughness: 0.25, edgeWidth: 0.053, dotPixels: 3.9, slope: -0.2, travelPx: 159,
    timing: { start: 0.18, end: 0.9, settleSeconds: 0.28 } },
}

export const dioramaShots: Record<string, {
  depthSpread: number; cameraGain: number; lightingGain: number; travelPx: number
} | undefined> = {
  'beat-1': { depthSpread: .10, cameraGain: 1, lightingGain: 1, travelPx: 140 },
  'beat-2': { depthSpread: .18, cameraGain: 1.75, lightingGain: 1, travelPx: 146 },
  'beat-3': { depthSpread: .15, cameraGain: 2, lightingGain: 1.01, travelPx: 158 },
  'beat-4': { depthSpread: 0.16, cameraGain: 1.45, lightingGain: 1, travelPx: 144 },
  'beat-5': { depthSpread: 0.2, cameraGain: 1.75, lightingGain: 1, travelPx: 151 },
  'beat-6': { depthSpread: 0.14, cameraGain: 1.25, lightingGain: 1, travelPx: 155 },
  'beat-7': { depthSpread: 0.18, cameraGain: 1.6, lightingGain: 1, travelPx: 156 },
  'beat-8': { depthSpread: 0.15, cameraGain: 1.45, lightingGain: 1, travelPx: 148 },
  'beat-9': { depthSpread: 0.16, cameraGain: 1.25, lightingGain: 1, travelPx: 145 },
  'beat-10': { depthSpread: 0.2, cameraGain: 1.5, lightingGain: 1, travelPx: 154 },
  'beat-11': { depthSpread: 0.1, cameraGain: 1.25, lightingGain: 1, travelPx: 149 },
  'beat-12': { depthSpread: 0.17, cameraGain: 1.5, lightingGain: 1, travelPx: 157 },
  'beat-13': { depthSpread: 0.18, cameraGain: 1.7, lightingGain: 1, travelPx: 153 },
  'beat-14': { depthSpread: 0.12, cameraGain: 1.1, lightingGain: 1, travelPx: 159 },
}
