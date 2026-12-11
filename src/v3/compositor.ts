import {
  LinearFilter, Mesh, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace,
  TextureLoader, Vector3, WebGLRenderer,
} from 'three'
import { createArtworkMaterial } from './artwork-material'
import type { Frame, View } from '../content/prototype/story-v3'
import type assets from '../content/prototype/panel-001-v3-assets.json'

type Assets = typeof assets

export const boundTravel = (value: number, limit: number) =>
  Math.sign(value) * Math.round(Math.min(Math.abs(value), limit))

export function createCompositor(
  canvas: HTMLCanvasElement, art: Assets,
  options: { maxDpr: number; lightAspect: number; lightSoftness: number; focusWeights: Record<string, number>;
    depthSpread: number; cameraGain: number; lightingGain: number },
) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' })
  renderer.setClearAlpha(0)
  const scene = new Scene()
  const distance = 2000
  const camera = new PerspectiveCamera(45, 1, 1, distance * 2)
  camera.position.z = distance
  const vector = new Vector3()
  let disposed = false
  let size = { width: 1, height: 1 }
  let panX = 0
  let panY = 0
  const layers = art.layers.map((layer, index) => {
    const [left, top, right, bottom] = layer.bounds
    const geometry = new PlaneGeometry(right - left, bottom - top)
    const uv = geometry.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (left + uv.getX(i) * (right - left)) / art.width,
        1 - (bottom - uv.getY(i) * (bottom - top)) / art.height)
    }
    const { material, uniforms } = createArtworkMaterial(index !== 0, options.lightAspect, options.lightSoftness)
    uniforms.focusWeight.value = options.focusWeights[layer.id] ?? 0
    uniforms.sourceTexel.value.set(1 / art.width, 1 / art.height)
    const mesh = new Mesh(geometry, material)
    const centreX = (left + right - art.width) / 2
    const centreY = (art.height - top - bottom) / 2
    const perspective = 1 - layer.z * options.depthSpread
    mesh.position.z = distance * (1 - perspective)
    mesh.scale.set(perspective, perspective, 1)
    mesh.renderOrder = index
    scene.add(mesh)
    return { ...layer, mesh, material, uniforms, centreX, centreY, perspective, shift: 0 }
  })

  async function load(variant: 'mobile' | 'full', assetUrl: (name: string) => string) {
    const loader = new TextureLoader()
    const requests = layers.map(async layer => {
      const texture = await loader.loadAsync(assetUrl(layer.assets[variant]))
      if (disposed) { texture.dispose(); return }
      texture.colorSpace = SRGBColorSpace
      texture.generateMipmaps = false
      texture.minFilter = LinearFilter
      texture.magFilter = LinearFilter
      layer.uniforms.image.value = texture
    })
    const results = await Promise.allSettled(requests)
    if (results.some(result => result.status === 'rejected')) throw new Error('Could not load the V3 layer textures.')
  }

  function resize(width: number, height: number, maxDpr = options.maxDpr) {
    size = { width, height }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr))
    renderer.setSize(width, height, false)
  }

  function draw(frame: Frame, view: View) {
    const s = Math.min(size.width * view.width / art.width, size.height * view.height / art.height)
    const width = size.width / s
    const height = size.height / s
    camera.aspect = width / height
    camera.fov = 2 * Math.atan(height / (2 * distance)) * 180 / Math.PI
    camera.zoom = frame.zoom
    panX = frame.panX + (0.5 - view.x) * width / camera.zoom
    panY = frame.panY + (view.y - 0.5) * height / camera.zoom
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const travel = boundTravel(frame.parallax * options.cameraGain, art.safeTravelPx)
    for (const layer of layers) {
      layer.shift = boundTravel(travel * layer.z, art.safeTravelPx)
      layer.mesh.position.x = (layer.centreX + layer.shift - panX) * layer.perspective
      layer.mesh.position.y = (layer.centreY - panY) * layer.perspective
      layer.uniforms.center.value.set(frame.lightX, frame.lightY)
      layer.uniforms.radius.value = frame.lightRadius
      layer.uniforms.shadow.value = frame.shadow
      layer.uniforms.gain.value = frame.lightGain * options.lightingGain
      layer.uniforms.defocus.value = frame.defocus
    }
    renderer.render(scene, camera)
    const scale = s * camera.zoom
    const x = (size.width - art.width * scale) / 2 - panX * scale
    const y = (size.height - art.height * scale) / 2 + panY * scale
    const visibleWidth = Math.max(0, Math.min(size.width, x + art.width * scale) - Math.max(0, x))
    const visibleHeight = Math.max(0, Math.min(size.height, y + art.height * scale) - Math.max(0, y))
    return {
      travel, zoom: camera.zoom, pan: panX,
      coverage: visibleWidth * visibleHeight / (size.width * size.height),
      bounds: [x, y, art.width * scale, art.height * scale],
    }
  }

  function project(anchor: { x: number; y: number; layer: string }) {
    const layer = layers.find(item => item.id === anchor.layer)
    vector.set((anchor.x - 0.5) * art.width + (layer?.shift ?? 0) - panX, (0.5 - anchor.y) * art.height - panY, 0)
    vector.project(camera)
    return { x: (vector.x + 1) * size.width / 2, y: (1 - vector.y) * size.height / 2 }
  }

  function dispose() {
    disposed = true
    for (const layer of layers) {
      layer.uniforms.image.value?.dispose()
      layer.material.dispose()
      layer.mesh.geometry.dispose()
    }
    renderer.dispose()
  }

  return { load, resize, draw, project, dispose }
}
