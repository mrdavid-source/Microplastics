import {
  LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene, SRGBColorSpace, Texture, WebGLRenderer,
} from 'three'
import { dioramaShots, type ChapterShot, type ShotLook } from '../content/prototype/story-v3-chapter'
import { createArtworkMaterial } from './artwork-material'
import { createDiorama, type DioramaAssets } from './diorama'

type Surface = { panel: HTMLElement; frame: HTMLElement; image: HTMLImageElement; look: ShotLook; shot: ChapterShot }
const layeredArtwork = import.meta.glob<DioramaAssets>('../content/prototype/panel-*-v3-assets.json', { eager: true, import: 'default' })

export function connectFlowCompositor(root: HTMLElement, surfaces: Surface[]) {
  const canvas = document.createElement('canvas')
  canvas.className = 'v3-flow-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' })
  renderer.setClearAlpha(0)
  renderer.autoClear = false
  root.prepend(canvas)
  root.dataset.flowRenderer = 'three'

  const scene = new Scene()
  const camera = new OrthographicCamera(-.5, .5, .5, -.5, .1, 10)
  camera.position.z = 1
  const geometry = new PlaneGeometry(1, 1)
  const { material, uniforms } = createArtworkMaterial(false, 1.4, .82)
  uniforms.focusWeight.value = 1
  const plane = new Mesh(geometry, material)
  scene.add(plane)

  const byElement = new Map<Element, Surface>(surfaces.map(surface => [surface.frame, surface]))
  const visible = new Set<Surface>()
  const textures = new Map<HTMLImageElement, Texture>()
  const dioramas = new Map<HTMLElement, ReturnType<typeof createDiorama>>()
  const failedDioramas = new WeakSet<HTMLElement>()
  let previousFrames = new Set<HTMLElement>()
  let width = 0
  let height = 0
  let scheduled = 0
  let disposed = false

  function modelFor(frame: HTMLElement, id: string) {
    if (failedDioramas.has(frame)) return
    const cached = dioramas.get(frame)
    if (cached) return cached
    const panel = id.slice(5).padStart(3, '0')
    const asset = layeredArtwork['../content/prototype/panel-' + panel + '-v3-assets.json']
    const options = dioramaShots[id]
    if (!asset || !options) return
    const model = createDiorama(asset, 'illustrations/v3-panel-' + panel, options,
      document.documentElement.clientWidth < 768 ? 'mobile' : 'full')
    dioramas.set(frame, model)
    void model.load().then(queue, () => {
      if (dioramas.get(frame) !== model) return
      failedDioramas.add(frame)
      dioramas.delete(frame)
      model.dispose()
      queue()
    })
    return model
  }

  function preload(panelIndex: number) {
    const keep = new Set<HTMLElement>()
    for (const index of [panelIndex, panelIndex + 1, panelIndex - 1]) {
      const target = surfaces[index - 1]
      if (!target || keep.size === 2) continue
      keep.add(target.frame)
      modelFor(target.frame, target.panel.dataset.scene ?? '')
    }
    for (const [frame, model] of dioramas) {
      if (keep.has(frame) || frame.closest('[data-moving], [data-active]')) continue
      model.dispose()
      dioramas.delete(frame)
    }
  }

  function textureFor(image: HTMLImageElement) {
    const cached = textures.get(image)
    if (cached) {
      textures.delete(image)
      textures.set(image, cached)
      return cached
    }
    const texture = new Texture(image)
    texture.colorSpace = SRGBColorSpace
    texture.generateMipmaps = false
    texture.minFilter = LinearFilter
    texture.magFilter = LinearFilter
    texture.needsUpdate = true
    textures.set(image, texture)
    return texture
  }

  function draw() {
    scheduled = 0
    if (root.parentElement?.hasAttribute('data-ink-active')) return
    if (!visible.size && !previousFrames.size) return
    const nextWidth = document.documentElement.clientWidth
    const nextHeight = window.innerHeight
    if (nextWidth !== width || nextHeight !== height) {
      width = nextWidth
      height = nextHeight
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, width < 768 ? 1 : 1.25))
      renderer.setSize(width, height, false)
    }
    renderer.setScissorTest(false)
    renderer.clear()
    renderer.setScissorTest(true)
    const rendered = new Set<HTMLElement>()
    const used = new Set<HTMLImageElement>()
    for (const { panel, frame, image, look, shot } of visible) {
      if (!panel.hasAttribute('data-active') && !panel.hasAttribute('data-moving')) continue
      if (!image.complete || !image.naturalWidth || !image.naturalHeight) continue
      const rect = frame.getBoundingClientRect()
      const x = Math.round(rect.left)
      const y = Math.round(height - rect.bottom)
      const w = Math.round(rect.right) - x
      const h = Math.round(height - rect.top) - y
      const left = Math.max(0, x)
      const right = Math.min(width, x + w)
      const bottom = Math.max(0, y)
      const top = Math.min(height, y + h)
      if (right <= left || top <= bottom) continue

      renderer.setViewport(x, y, w, h)
      renderer.setScissor(left, bottom, right - left, top - bottom)
      const id = panel.dataset.scene ?? ''
      const anchor = width < 768 ? (shot.portrait?.anchor ?? 50) / 100 : .5
      const diorama = modelFor(frame, id)
      if (diorama?.draw(renderer, look, shot.focus.spread, shot.shade, width < 768 ? .38 : shot.defocus, w / h, anchor)) {
        frame.dataset.diorama = ''
        rendered.add(frame)
        continue
      }
      uniforms.image.value = textureFor(image)
      uniforms.sourceTexel.value.set(1 / image.naturalWidth, 1 / image.naturalHeight)
      uniforms.center.value.set(look.focusX / 100, look.focusY / 100)
      uniforms.radius.value = shot.focus.spread / 100
      uniforms.shadow.value = (1 - shot.shade) ** 2
      uniforms.gain.value = look.light
      uniforms.defocus.value = shot.defocus
      uniforms.depthShift.value.set(look.depth, -look.depth * .28)
      const sourceRatio = image.naturalWidth / image.naturalHeight
      const frameRatio = w / h
      const coverX = Math.max(1, sourceRatio / frameRatio)
      const coverY = Math.max(1, frameRatio / sourceRatio)
      plane.position.set(look.x / 100 + (coverX - 1) * (.5 - anchor) * look.zoom, -look.y / 100, 0)
      plane.scale.set(coverX * look.zoom, coverY * look.zoom, 1)
      renderer.render(scene, camera)
      rendered.add(frame)
      used.add(image)
    }
    for (const frame of previousFrames) {
      if (!rendered.has(frame)) {
        frame.removeAttribute('data-three-frame')
        delete frame.dataset.diorama
      }
    }
    for (const frame of rendered) {
      if (!previousFrames.has(frame)) frame.setAttribute('data-three-frame', '')
    }
    previousFrames = rendered
    for (const [image, texture] of textures) {
      if (textures.size <= 5) break
      if (used.has(image)) continue
      texture.dispose()
      textures.delete(image)
    }
  }

  function queue() {
    if (!scheduled && !disposed) scheduled = requestAnimationFrame(draw)
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const surface = byElement.get(entry.target)
      if (!surface) continue
      if (entry.isIntersecting) visible.add(surface)
      else visible.delete(surface)
    }
    queue()
  }, { rootMargin: '100px 0px' })

  for (const { frame, image } of surfaces) {
    observer.observe(frame)
    image.addEventListener('load', queue)
  }
  window.addEventListener('scroll', queue, { passive: true })
  window.addEventListener('resize', queue, { passive: true })
  canvas.addEventListener('webglcontextlost', dispose, { once: true })
  queue()

  function dispose() {
    if (disposed) return
    disposed = true
    cancelAnimationFrame(scheduled)
    observer.disconnect()
    window.removeEventListener('scroll', queue)
    window.removeEventListener('resize', queue)
    for (const { image } of surfaces) image.removeEventListener('load', queue)
    for (const frame of previousFrames) {
      frame.removeAttribute('data-three-frame')
      delete frame.dataset.diorama
    }
    for (const model of dioramas.values()) model.dispose()
    for (const texture of textures.values()) texture.dispose()
    material.dispose()
    geometry.dispose()
    renderer.dispose()
    canvas.remove()
    delete root.dataset.flowRenderer
  }

  return { queue, dispose, preload }
}
