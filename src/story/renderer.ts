import './story.css'
import type { Beat } from '../content/schema'
import { renderDialogue, renderTail } from '../reader/dialogue'
import { createIllustration } from '../reader/images'
import type { StoryScene } from './config'
import { connectStory } from './scroll'

function place(element: HTMLElement, placement: StoryScene['image']) {
  for (const key of ['x', 'y', 'width'] as const) {
    element.style.setProperty(`--story-mobile-${key}`, `${placement[key]}%`)
    if (placement.wide?.[key] !== undefined) {
      element.style.setProperty(`--story-wide-${key}`, `${placement.wide[key]}%`)
    }
  }
}

function renderScene(config: StoryScene, beat: Beat, first: boolean) {
  const scene = document.createElement('section')
  scene.className = 'story-scene'
  scene.dataset.chapter = beat.chapter
  scene.dataset.scene = beat.id
  scene.toggleAttribute('data-sticky', config.sticky)
  scene.style.setProperty('--scroll-screens', String(config.scrollScreens))

  const stage = document.createElement('div')
  stage.className = 'story-stage'
  const imageFrame = document.createElement('div')
  imageFrame.className = 'story-image-frame'
  place(imageFrame, config.image)
  const depth = document.createElement('div')
  depth.className = 'story-depth'
  depth.setAttribute('aria-hidden', 'true')
  const camera = document.createElement('div')
  camera.className = 'story-camera'
  const image = createIllustration(beat.illustration, first)
  image.className = 'illustration'
  camera.append(image)
  imageFrame.append(depth, camera)
  stage.append(imageFrame)

  const dialogue = beat.bubbles.map((source, index) => {
    const cue = config.dialogue[index]
    const bubble = renderDialogue({ ...source, geometry: cue.geometry ?? source.geometry,
      style: { ...source.style, ...cue.style } })
    place(bubble, cue.place)
    const tail = source.tail ? renderTail(source.tail, source.texture) : undefined
    if (tail) stage.append(tail.outline)
    stage.append(bubble)
    return { bubble, cue, tail }
  })
  scene.append(stage)
  return { scene, stage, imageFrame, depth, camera, dialogue, config }
}

export type RenderedScene = ReturnType<typeof renderScene>

export function renderStory(reader: HTMLElement, beats: Beat[], scenes: StoryScene[]) {
  const byId = new Map(beats.map(beat => [beat.id, beat]))
  const rendered = scenes.map((scene, index) => {
    const beat = byId.get(scene.beatId)
    if (!beat || beat.bubbles.length !== scene.dialogue.length) {
      throw new Error(`V2 dialogue cues do not match ${scene.beatId}`)
    }
    return renderScene(scene, beat, index === 0)
  })
  reader.classList.add('story')
  reader.append(...rendered.map(({ scene }) => scene))
  connectStory(reader, rendered)
}
