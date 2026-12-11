export type BubblePlacement = { x: number; y: number; width: number; height?: number }
type Point = { x: number; y: number }

export type BubbleTail = {
  base: [Point, Point]
  tip: Point
  wideTip?: Point
  curve?: [Point, Point]
  fill?: string
  stroke?: string
  strokeWidth?: number
  opacity?: string
}

export const styleProperties = {
  padding: 'padding',
  fontFamily: 'font-family',
  fontSize: 'font-size',
  fontWeight: 'font-weight',
  fontStyle: 'font-style',
  lineHeight: 'line-height',
  letterSpacing: 'letter-spacing',
  textAlign: 'text-align',
  color: 'color',
  backgroundColor: 'background-color',
  border: 'border',
  borderRadius: 'border-radius',
  opacity: 'opacity',
} as const

export type Bubble = BubblePlacement & {
  text: string
  speaker?: string
  continuePrevious?: boolean
  wide?: Partial<BubblePlacement>
  style?: Partial<Record<keyof typeof styleProperties, string>>
  tail?: BubbleTail
  texture?: { color: string; opacity: string; frequency: number }
  geometry?: {
    path: string
    tailPath?: string
    fill?: string
    stroke?: string
    strokeWidth?: number
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validPlacement(value: Record<string, unknown>) {
  return Object.entries(value).every(([key, coordinate]) =>
    ['x', 'y', 'width', 'height'].includes(key) && typeof coordinate === 'number'
    && Number.isFinite(coordinate) && ((key !== 'width' && key !== 'height') || coordinate > 0),
  )
}

function validGeometry(geometry: unknown) {
  return isRecord(geometry) && typeof geometry.path === 'string' && geometry.path.trim().length > 0
    && ['tailPath', 'fill', 'stroke'].every(key => geometry[key] === undefined || typeof geometry[key] === 'string')
    && (geometry.strokeWidth === undefined || (typeof geometry.strokeWidth === 'number'
      && Number.isFinite(geometry.strokeWidth) && geometry.strokeWidth >= 0))
}

function validPoint(value: unknown) {
  return isRecord(value) && Number.isFinite(value.x) && Number.isFinite(value.y)
}

function validTail(value: unknown) {
  return isRecord(value) && Array.isArray(value.base) && value.base.length === 2
    && value.base.every(validPoint) && validPoint(value.tip)
    && (value.wideTip === undefined || validPoint(value.wideTip))
    && (value.curve === undefined || (Array.isArray(value.curve) && value.curve.length === 2
      && value.curve.every(validPoint)))
    && ['fill', 'stroke', 'opacity'].every(key => value[key] === undefined || typeof value[key] === 'string')
    && (value.strokeWidth === undefined || (typeof value.strokeWidth === 'number'
      && Number.isFinite(value.strokeWidth) && value.strokeWidth >= 0))
}

function validTexture(value: unknown) {
  return isRecord(value) && typeof value.color === 'string' && typeof value.opacity === 'string'
    && typeof value.frequency === 'number' && Number.isFinite(value.frequency) && value.frequency > 0
}

function validBubble(value: unknown): value is Bubble {
  if (!isRecord(value)) return false
  const { x, y, width, height, text, wide, style, geometry, tail, texture, speaker, continuePrevious } = value
  return typeof text === 'string' && validPlacement({ x, y, width, ...(height === undefined ? {} : { height }) })
    && (speaker === undefined || typeof speaker === 'string')
    && (continuePrevious === undefined || typeof continuePrevious === 'boolean')
    && (wide === undefined || (isRecord(wide) && validPlacement(wide)))
    && (style === undefined || (isRecord(style) && Object.entries(style).every(([key, setting]) =>
      Object.hasOwn(styleProperties, key) && typeof setting === 'string',
    )))
    && (geometry === undefined || validGeometry(geometry))
    && (tail === undefined || validTail(tail))
    && (texture === undefined || validTexture(texture))
}

export function loadDialogue(source: unknown, chapter: string) {
  const dialogue = new Map<string, Bubble[]>()
  if (source === undefined) return dialogue
  if (!isRecord(source)) throw new Error(`Invalid dialogue file for chapter: ${chapter}`)

  for (const [id, bubbles] of Object.entries(source)) {
    if (!Array.isArray(bubbles) || !bubbles.every(validBubble) || bubbles[0]?.continuePrevious) {
      throw new Error(`Invalid dialogue for beat: ${chapter}/${id}`)
    }
    dialogue.set(id, bubbles)
  }
  return dialogue
}
