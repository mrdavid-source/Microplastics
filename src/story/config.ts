import type { Frame } from './timeline'
import type { Bubble } from '../content/dialogue'

type Placement = { x: number; y: number; width: number; wide?: Partial<Placement> }
type DialogueCue = {
  enter: number
  leave: number
  place: Placement
  target: { x: number; y: number }
  edge: 'top' | 'bottom'
  tailLength?: number
  style?: Bubble['style']
  geometry?: Bubble['geometry']
}

export type StoryScene = {
  beatId: string
  scrollScreens: number
  sticky: boolean
  image: Placement
  maskFrom: 'left' | 'right'
  camera: Frame[]
  fade: number
  tailLength: number
  dialogue: DialogueCue[]
}
