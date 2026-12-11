import './reader/reader.css'
import order from './content/index.json'
import { loadBeats } from './content/schema'
import { renderReader } from './reader/renderer'

const chapterFiles = import.meta.glob('./content/*/chapter.json', { eager: true, import: 'default' })
const dialogueFiles = import.meta.glob('./content/*/dialogue.json', { eager: true, import: 'default' })

function byChapter(files: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(files).map(([path, content]) => [path.split('/')[2], content]))
}
import.meta.glob('./content/*/chapter.css', { eager: true })

const reader = document.querySelector<HTMLElement>('#reader')
if (!reader) throw new Error('Reader container is missing.')
const beats = loadBeats(order, byChapter(chapterFiles), byChapter(dialogueFiles))
const base = new URL(import.meta.env.BASE_URL, location.href)
const path = location.pathname.replace(/\/$/, '')
const isRoute = (route: string) => path === new URL(route, base).pathname.replace(/\/$/, '')
if (isRoute('') || isRoute('v3/')) {
  const { renderV3Chapter } = await import('./v3/chapter')
  renderV3Chapter(reader, beats.filter(beat => beat.chapter === 'prototype'))
} else if (isRoute('v2/')) {
  const [{ renderStory }, { scenes }] = await Promise.all([
    import('./story/renderer'),
    import('./content/prototype/story-v2'),
  ])
  renderStory(reader, beats.filter(beat => beat.chapter === 'prototype'), scenes)
} else {
  renderReader(reader, beats)
}
