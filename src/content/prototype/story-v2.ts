import type { StoryScene } from '../../story/config'

export const scenes: StoryScene[] = [
  {
    beatId: 'beat-1', scrollScreens: 1.85, sticky: true, fade: 0.045, tailLength: 100,
    image: { x: 0, y: 41, width: 100, wide: { y: 31 } },
    maskFrom: 'right',
    camera: [
      { at: 0, x: 0, y: 0, scale: 1.06, mask: 31, depth: 0 },
      { at: 0.45, x: 0, y: 0, scale: 1, mask: 0, depth: 12 },
      { at: 1, x: -1, y: -1, scale: 1.03, mask: 0, depth: 18 },
    ],
    dialogue: [
      { enter: 0.10, leave: 0.55, place: { x: 5, y: 12, width: 83, wide: { x: 9, y: 8, width: 39 } },
        target: { x: 32, y: 18 }, edge: 'bottom' },
      { enter: 0.57, leave: 1, place: { x: 33, y: 68, width: 62, wide: { x: 58, y: 74, width: 32 } },
        target: { x: 71, y: 68 }, edge: 'top' },
    ],
  },
  {
    beatId: 'beat-2', scrollScreens: 2.55, sticky: true, fade: 0.045, tailLength: 90,
    image: { x: -23, y: 16, width: 121, wide: { x: -8, y: 8, width: 76 } },
    maskFrom: 'left',
    camera: [
      { at: 0, x: 0, y: 0, scale: 1.12, mask: 18, depth: 12 },
      { at: 0.29, x: 3, y: 1, scale: 1.05, mask: 0, depth: 0 },
      { at: 0.78, x: 1, y: 0, scale: 1, mask: 0, depth: -12 },
      { at: 1, x: 1, y: 0, scale: 1, mask: 0, depth: -12 },
    ],
    dialogue: [
      { enter: 0.10, leave: 0.36, place: { x: 6, y: 64, width: 82, wide: { x: 64, y: 25, width: 31 } },
        target: { x: 30, y: 81 }, edge: 'top' },
      { enter: 0.37, leave: 0.65, place: { x: 12, y: 68, width: 82, wide: { x: 60, y: 40, width: 34 } },
        target: { x: 30, y: 81 }, edge: 'top' },
      { enter: 0.66, leave: 1, place: { x: 5, y: 62, width: 90, wide: { x: 55, y: 57, width: 39 } },
        target: { x: 30, y: 81 }, edge: 'top' },
    ],
  },
  {
    beatId: 'beat-3', scrollScreens: 2.2, sticky: true, fade: 0.04, tailLength: 92,
    image: { x: 13, y: 24, width: 87, wide: { x: 37, y: 14, width: 59 } },
    maskFrom: 'right',
    camera: [
      { at: 0, x: 3, y: 0, scale: 1, mask: 11, depth: -10 },
      { at: 0.23, x: 0, y: 0, scale: 1, mask: 0, depth: 0 },
      { at: 1, x: 0, y: 0, scale: 1, mask: 0, depth: 0 },
    ],
    dialogue: [
      { enter: 0.10, leave: 0.39, place: { x: 4, y: 61, width: 91, wide: { x: 6, y: 33, width: 35 } },
        target: { x: 71, y: 78 }, edge: 'top' },
      { enter: 0.40, leave: 0.67, place: { x: 14, y: 65, width: 81, wide: { x: 9, y: 47, width: 35 } },
        target: { x: 71, y: 78 }, edge: 'top' },
      { enter: 0.68, leave: 1, place: { x: 6, y: 67, width: 85, wide: { x: 13, y: 61, width: 34 } },
        target: { x: 71, y: 78 }, edge: 'top' },
    ],
  },
]
