import type { Bubble } from '../content/dialogue'

let textureCount = 0

export function applyTexture(
  svg: SVGSVGElement, surface: SVGElement, texture: NonNullable<Bubble['texture']>,
) {
  function create(tag: string, attributes: Record<string, string>) {
    const element = document.createElementNS(svg.namespaceURI, tag)
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
    return element
  }

  const id = `dialogue-texture-${++textureCount}`
  const filter = create('filter', { id, 'color-interpolation-filters': 'sRGB' })
  filter.append(
    create('feTurbulence', {
      type: 'fractalNoise', baseFrequency: String(texture.frequency), numOctaves: '3', seed: '9',
    }),
    create('feColorMatrix', {
      type: 'matrix', values: '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.4 0 0 0 -0.25', result: 'grain',
    }),
    create('feFlood', { 'flood-color': texture.color, 'flood-opacity': texture.opacity }),
    create('feComposite', { in2: 'grain', operator: 'in' }),
    create('feComposite', { in2: 'SourceAlpha', operator: 'in', result: 'paper-grain' }),
  )
  const merge = create('feMerge', {})
  merge.append(create('feMergeNode', { in: 'SourceGraphic' }), create('feMergeNode', { in: 'paper-grain' }))
  filter.append(merge)

  const definitions = create('defs', {})
  definitions.append(filter)
  svg.prepend(definitions)
  surface.setAttribute('filter', `url(#${id})`)
}
