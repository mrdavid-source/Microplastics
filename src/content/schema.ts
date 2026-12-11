import { isRecord, loadDialogue, type Bubble } from './dialogue'

export type Placement = {
  x: number
  width: number
}

export type Layer = Placement & { wide?: Placement }
export type Illustration = {
  src: string
  srcset?: string
  sizes?: string
  alt: string
  intrinsicWidth: number
  intrinsicHeight: number
}
type ArtworkBeat = {
  id: string
  spacingAfter?: string
  illustration: Illustration & Layer
}

export type Beat = ArtworkBeat & { chapter: string; bubbles: Bubble[] }

type Chapter = { scenes: { beats: ArtworkBeat[] }[] }

function placement(value: unknown): value is Placement {
  return isRecord(value) && [value.x, value.width].every(Number.isFinite)
    && Number(value.width) > 0
}

function layer(value: unknown) {
  return isRecord(value) && (value.wide === undefined || placement(value.wide))
    && placement(value)
}

function isPixelDimension(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function validBeat(value: unknown): value is ArtworkBeat {
  if (!isRecord(value)) return false
  const { id, illustration } = value
  return typeof id === 'string' && id.length > 0 && isRecord(illustration) && layer(illustration)
    && (value.spacingAfter === undefined || typeof value.spacingAfter === 'string')
    && typeof illustration.src === 'string' && illustration.src.length > 0
    && typeof illustration.alt === 'string'
    && isPixelDimension(illustration.intrinsicWidth) && isPixelDimension(illustration.intrinsicHeight)
    && (illustration.srcset === undefined || typeof illustration.srcset === 'string')
    && (illustration.sizes === undefined || typeof illustration.sizes === 'string')
}

function validChapter(value: unknown): value is Chapter {
  return isRecord(value) && Array.isArray(value.scenes) && value.scenes.length > 0
    && value.scenes.every(scene => isRecord(scene) && Array.isArray(scene.beats)
      && scene.beats.length > 0 && scene.beats.every(validBeat))
}

export function loadBeats(
  order: unknown, chapters: Record<string, unknown>, dialogueFiles: Record<string, unknown>,
): Beat[] {
  if (!Array.isArray(order) || order.length === 0 || new Set(order).size !== order.length) {
    throw new Error('Chapter order must contain unique chapter identifiers.')
  }

  return order.flatMap(id => {
    if (typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id)) {
      throw new Error('Invalid chapter identifier.')
    }
    const chapter = chapters[id]
    if (!validChapter(chapter)) throw new Error(`Invalid or missing chapter: ${id}`)
    const dialogue = loadDialogue(Object.hasOwn(dialogueFiles, id) ? dialogueFiles[id] : undefined, id)
    const artwork = chapter.scenes.flatMap(scene => scene.beats)
    const beatIds = new Set(artwork.map(beat => beat.id))
    if (beatIds.size !== artwork.length) throw new Error(`Duplicate beat identifiers in chapter: ${id}`)
    for (const beatId of dialogue.keys()) {
      if (!beatIds.has(beatId)) throw new Error(`Dialogue references unknown beat: ${id}/${beatId}`)
    }
    return artwork.map(beat => ({ ...beat, chapter: id, bubbles: dialogue.get(beat.id) ?? [] }))
  })
}
