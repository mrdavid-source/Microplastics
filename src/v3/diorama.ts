import { LinearFilter, Mesh, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, TextureLoader, type WebGLRenderer } from 'three'
import type { ShotLook } from '../content/prototype/story-v3-chapter'
import { createArtworkMaterial } from './artwork-material'

export type DioramaAssets = {
  width: number
  height: number
  safeTravelPx: number
  layers: { id: string; z: number; bounds: number[]; assets: { mobile: string; full: string } }[]
}

export function createDiorama(assets: DioramaAssets, directory: string, options: {
  depthSpread: number; cameraGain: number; lightingGain: number
}, variant: 'mobile' | 'full') {
  const distance = 2
  const depthSpread = Math.max(0, Math.min(.75, options.depthSpread))
  const scene = new Scene()
  const camera = new PerspectiveCamera(2 * Math.atan(.25) * 180 / Math.PI, 1, .1, 5)
  const layers = assets.layers.map(({ id, z, bounds, assets: variants }, index) => {
    const [left, top, right, bottom] = bounds
    const geometry = new PlaneGeometry((right - left) / assets.width, (bottom - top) / assets.height)
    const uv = geometry.attributes.uv
    // The trimmed texture uses local UVs. Lighting uses the aligned artwork coordinates.
    const artUV = uv.clone()
    for (let vertex = 0; vertex < uv.count; vertex++) {
      artUV.setXY(vertex, (left + uv.getX(vertex) * (right - left)) / assets.width,
        1 - (bottom - uv.getY(vertex) * (bottom - top)) / assets.height)
    }
    geometry.setAttribute('artUV', artUV)
    const { material, uniforms } = createArtworkMaterial(index > 0, 1.4, .82, true)
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.renderOrder = index
    mesh.position.z = z * depthSpread
    scene.add(mesh)
    return {
      geometry, material, uniforms, mesh, file: variants[variant],
      perspective: (distance - mesh.position.z) / distance,
      x: (left + right) / (2 * assets.width) - .5,
      y: .5 - (top + bottom) / (2 * assets.height),
      background: id === 'background',
    }
  })
  let ready = false
  let disposed = false
  const loader = new TextureLoader()
  function load() {
    const base = new URL(import.meta.env.BASE_URL, document.baseURI)
    return Promise.all(layers.map(async layer => {
      const texture = await loader.loadAsync(new URL(directory + '/' + layer.file, base).href)
      if (texture.image instanceof HTMLImageElement) await texture.image.decode().catch(() => undefined)
      if (disposed) { texture.dispose(); return }
      texture.colorSpace = SRGBColorSpace
      texture.generateMipmaps = false
      texture.minFilter = LinearFilter
      texture.magFilter = LinearFilter
      layer.uniforms.image.value = texture
      layer.uniforms.sourceTexel.value.set(1 / texture.image.width, 1 / texture.image.height)
    })).then(() => { ready = !disposed })
  }

  function draw(renderer: WebGLRenderer, look: ShotLook, spread: number, shade: number, defocus: number,
    frameRatio: number, anchor: number) {
    if (!ready || disposed) return false
    const range = distance / (distance - depthSpread) - 1
    const sourceTravel = Math.max(-assets.safeTravelPx, Math.min(assets.safeTravelPx, look.depth * options.cameraGain))
    camera.position.set(range ? sourceTravel / (assets.width * range) : 0, 0, distance)
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[8] -= 2 * camera.position.x
    const ratio = assets.width / assets.height
    const coverX = Math.max(1, ratio / frameRatio)
    const coverY = Math.max(1, frameRatio / ratio)
    const cropX = (coverX - 1) * (.5 - anchor)
    for (const { mesh, x, y, perspective, background, uniforms } of layers) {
      mesh.position.x = ((x * coverX + cropX) * look.zoom + look.x / 100) * perspective
      mesh.position.y = (y * coverY * look.zoom - look.y / 100) * perspective
      mesh.scale.set(coverX * look.zoom * perspective, coverY * look.zoom * perspective, 1)
      uniforms.center.value.set(look.focusX / 100, look.focusY / 100)
      uniforms.radius.value = spread / 100
      uniforms.shadow.value = (1 - shade) ** 2
      uniforms.gain.value = look.light * options.lightingGain
      uniforms.defocus.value = defocus
      uniforms.focusWeight.value = background ? 1 : .25
    }
    renderer.render(scene, camera)
    return true
  }

  function dispose() {
    disposed = true
    for (const { geometry, material, uniforms } of layers) {
      uniforms.image.value?.dispose()
      geometry.dispose()
      material.dispose()
    }
  }
  return { load, draw, dispose }
}
