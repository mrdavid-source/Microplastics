import {
  LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
  SRGBColorSpace, Texture, Vector3, Vector4, WebGLRenderer,
} from 'three'
import type { inkCuts } from '../content/prototype/story-v3-chapter'

type Cut = NonNullable<(typeof inkCuts)[string]>
type Source = {
  image: HTMLImageElement; bounds: () => DOMRect
  light: { x: number; y: number; radius: number; shadow: number; gain: number; aspect: number; softness: number }
  view?: { zoom: number; x: number; y: number; anchor: number }
}

export function createInkCompositor(root: HTMLElement, lost: () => void) {
  const canvas = document.createElement('canvas')
  canvas.className = 'v3-ink-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' })
  renderer.setClearColor(0, 0)
  const scene = new Scene()
  const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 2)
  camera.position.z = 1
  const geometry = new PlaneGeometry(2, 2)
  const textures = new Map<HTMLImageElement, Texture>()
  const uniforms = {
    first: { value: null as Texture | null }, second: { value: null as Texture | null },
    firstBox: { value: new Vector4() }, secondBox: { value: new Vector4() }, wipeBox: { value: new Vector4() },
    firstLight: { value: new Vector4() }, secondLight: { value: new Vector4() },
    firstGrade: { value: new Vector3() }, secondGrade: { value: new Vector3() },
    firstView: { value: new Vector4() }, secondView: { value: new Vector4() },
    progress: { value: 0 }, edge: { value: new Vector4() }, dots: { value: 4 }, slope: { value: 0 },
  }
  const material = new ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec2 screenUV;
      void main() { screenUV = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: `
      uniform sampler2D first, second;
      uniform vec4 firstBox, secondBox, wipeBox, firstLight, secondLight, edge;
      uniform vec3 firstGrade, secondGrade;
      uniform vec4 firstView, secondView;
      uniform float progress, dots, slope;
      varying vec2 screenUV;
      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * .1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float grain(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
          mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
      }
      vec4 plate(sampler2D textureMap, vec4 box, vec4 light, vec3 grade, vec4 view) {
        vec2 uv = (screenUV - box.xy) / box.zw;
        if (any(lessThan(uv, vec2(0))) || any(greaterThan(uv, vec2(1)))) return vec4(0);
        uv = clamp((uv - .5 - view.zw) / view.xy + .5, 0.0, 1.0);
        vec2 offset = vec2(uv.x, 1.0 - uv.y) - light.xy;
        offset.x *= grade.y;
        float lit = 1.0 - smoothstep(light.z * (1.0 - grade.z), light.z, length(offset));
        vec4 color = texture2D(textureMap, uv);
        return vec4(color.rgb * mix(light.w, grade.x, lit), color.a);
      }
      void main() {
        vec2 uv = (screenUV - wipeBox.xy) / wipeBox.zw;
        if (any(lessThan(uv, vec2(0))) || any(greaterThan(uv, vec2(1)))) discard;
        float field = uv.y + (uv.x - .5) * slope + edge.x *
          ((grain(uv * vec2(7, 4)) - .5) + .27 * (grain(uv * 34.0) - .5));
        float front = mix(-.4, 1.4, smoothstep(edge.z, edge.w, progress));
        float distanceToInk = field - front;
        if (abs(distanceToInk) > edge.y) {
          if (distanceToInk > 0.0) gl_FragColor = plate(first, firstBox, firstLight, firstGrade, firstView);
          else gl_FragColor = plate(second, secondBox, secondLight, secondGrade, secondView);
        } else {
          vec2 tilted = mat2(.866,.5,-.5,.866) * gl_FragCoord.xy;
          float dotField = length(fract(tilted / dots) - .5);
          float pulp = hash(floor(gl_FragCoord.xy));
          float fibers = (dotField - .35) * edge.y + (pulp - .5) * edge.y * .36;
          float revealed = 1.0 - smoothstep(-edge.y * .32, edge.y * .32, distanceToInk + fibers);
          vec4 a = plate(first, firstBox, firstLight, firstGrade, firstView);
          vec4 b = plate(second, secondBox, secondLight, secondGrade, secondView);
          float alpha = mix(a.a, b.a, revealed);
          vec3 color = mix(a.rgb * a.a, b.rgb * b.a, revealed) / max(.001, alpha);
          float ink = (1.0 - smoothstep(.15, .48, dotField)) * (1.0 - abs(distanceToInk) / edge.y);
          gl_FragColor = vec4(color * (1.0 - ink * .64), alpha);
        }
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  scene.add(mesh)
  root.append(canvas)
  let width = 0
  let height = 0
  let pending = 0
  let drawing = false
  let disposed = false

  function texture(image: HTMLImageElement) {
    const cached = textures.get(image)
    if (cached) return cached
    const value = new Texture(image)
    value.colorSpace = SRGBColorSpace
    value.generateMipmaps = false
    value.minFilter = LinearFilter
    value.magFilter = LinearFilter
    value.needsUpdate = true
    textures.set(image, value)
    return value
  }

  function begin(first: Source, second: Source, cut: Cut, direction: number) {
    if (disposed || renderer.getContext().isContextLost()) return
    if (![first, second].every(({ image }) => image.complete && image.naturalWidth > 0)) return
    const rootBox = root.getBoundingClientRect()
    const firstBox = first.bounds()
    const secondBox = second.bounds()
    if (!firstBox.width || !secondBox.width || !rootBox.width || !rootBox.height) return
    if (width !== rootBox.width || height !== rootBox.height) {
      width = rootBox.width
      height = rootBox.height
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, width < 768 ? 1 : 1.25))
      renderer.setSize(width, height, false)
    }
    function setBox(target: Vector4, box: DOMRect) {
      target.set((box.left - rootBox.left) / width, (rootBox.bottom - box.bottom) / height,
        box.width / width, box.height / height)
    }
    const left = Math.min(firstBox.left, secondBox.left)
    const top = Math.min(firstBox.top, secondBox.top)
    const right = Math.max(firstBox.right, secondBox.right)
    const bottom = Math.max(firstBox.bottom, secondBox.bottom)
    setBox(uniforms.wipeBox.value, new DOMRect(left, top, right - left, bottom - top))
    const x = Math.max(0, Math.floor(left - rootBox.left))
    const y = Math.max(0, Math.floor(rootBox.bottom - bottom))
    renderer.setScissorTest(false)
    renderer.clear()
    renderer.setScissor(x, y, Math.min(width, Math.ceil(right - rootBox.left)) - x,
      Math.min(height, Math.ceil(rootBox.bottom - top)) - y)
    renderer.setScissorTest(true)
    setBox(uniforms.firstBox.value, direction > 0 ? firstBox : secondBox)
    setBox(uniforms.secondBox.value, direction > 0 ? secondBox : firstBox)
    const source = direction > 0 ? first : second
    const destination = direction > 0 ? second : first
    for (const [image, cached] of textures) {
      if (image === source.image || image === destination.image) continue
      cached.dispose()
      textures.delete(image)
    }
    uniforms.first.value = texture(source.image)
    uniforms.second.value = texture(destination.image)
    function grade(light: Source['light'], parameters: Vector4, color: Vector3) {
      parameters.set(light.x, light.y, light.radius, light.shadow)
      color.set(light.gain, light.aspect, light.softness)
    }
    grade(source.light, uniforms.firstLight.value, uniforms.firstGrade.value)
    grade(destination.light, uniforms.secondLight.value, uniforms.secondGrade.value)
    for (const [plate, box, uniform] of [[source, direction > 0 ? firstBox : secondBox, uniforms.firstView],
      [destination, direction > 0 ? secondBox : firstBox, uniforms.secondView]] as const) {
      const ratio = plate.image.naturalWidth * box.height / (plate.image.naturalHeight * box.width)
      const coverX = plate.view ? Math.max(1, ratio) : 1
      const coverY = plate.view ? Math.max(1, 1 / ratio) : 1
      const zoom = plate.view?.zoom ?? 1
      uniform.value.set(zoom * coverX, zoom * coverY,
        (plate.view?.x ?? 0) / 100 + (coverX - 1) * (.5 - (plate.view?.anchor ?? .5)) * zoom,
        -(plate.view?.y ?? 0) / 100)
    }
    uniforms.edge.value.set(cut.roughness, cut.edgeWidth, cut.timing.start, cut.timing.end)
    uniforms.dots.value = cut.dotPixels * renderer.getPixelRatio()
    uniforms.slope.value = cut.slope
    drawing = true
    return {
      render(progress: number, show = true) {
        if (disposed) return
        uniforms.progress.value = direction > 0 ? progress : 1 - progress
        root.dataset.inkProgress = progress.toFixed(4)
        drawing = show
        if (!show) {
          delete root.dataset.inkActive
          return
        }
        if (!pending) pending = requestAnimationFrame(() => {
          pending = 0
          if (!drawing) return
          renderer.render(scene, camera)
          if (!root.hasAttribute('data-ink-active')) root.dataset.inkActive = ''
        })
      },
      end() {
        drawing = false
        delete root.dataset.inkActive
        delete root.dataset.inkProgress
      },
    }
  }

  function dispose() {
    disposed = true
    drawing = false
    cancelAnimationFrame(pending)
    delete root.dataset.inkActive
    delete root.dataset.inkProgress
    canvas.remove()
    geometry.dispose()
    material.dispose()
    for (const item of textures.values()) item.dispose()
    renderer.dispose()
  }
  canvas.addEventListener('webglcontextlost', lost, { once: true })
  return { begin, dispose }
}
