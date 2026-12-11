import type { renderDialogue, renderTail } from './dialogue'

type Overlay = {
  bubble: ReturnType<typeof renderDialogue>
  tail?: ReturnType<typeof renderTail>
  continuePrevious?: boolean
}

export function connectDialogueLayout(
  panels: { panel: HTMLElement; artwork: HTMLElement; overlays: Overlay[] }[],
) {
  const owners = new WeakMap<Element, () => void>()
  const wide = matchMedia('(min-width: 48rem)')
  const observer = new ResizeObserver(entries => {
    const updates = new Set(entries.map(entry => owners.get(entry.target)))
    updates.forEach(update => update?.())
  })
  const updates: (() => void)[] = []
  for (const { panel, artwork, overlays } of panels) {
    if (!overlays.length) continue
    function update() {
      const panelBounds = panel.getBoundingClientRect()
      const art = artwork.getBoundingClientRect()
      const left = panelBounds.left - art.left
      const right = panelBounds.right - art.left
      panel.style.setProperty('--panel-width', `${panelBounds.width}px`)
      panel.style.setProperty('--panel-left', `${left}px`)
      panel.style.setProperty('--panel-right', `${right}px`)

      let top = art.top
      let bottom = art.bottom
      let previous: DOMRect | undefined
      for (const { bubble, tail, continuePrevious } of overlays) {
        // Continuations are positioned after the preceding bubble's measured text height.
        const anchor = continuePrevious ? previous : undefined
        if (anchor) bubble.style.setProperty('--bubble-previous-bottom', `${anchor.bottom - art.top}px`)
        const bounds = bubble.getBoundingClientRect()
        previous = bounds
        top = Math.min(top, bounds.top)
        bottom = Math.max(bottom, bounds.bottom)
        for (const path of bubble.querySelectorAll<SVGPathElement>('svg path')) {
          const outline = path.ownerSVGElement!
          const viewport = outline.getBoundingClientRect()
          const box = path.getBBox()
          const scale = viewport.height / 100
          const style = getComputedStyle(path)
          const stroke = style.stroke === 'none' ? 0 : parseFloat(style.strokeWidth) || 0
          const strokeExtent = stroke * (parseFloat(style.strokeMiterlimit) || 1) * scale / 2
          top = Math.min(top, viewport.top + box.y * scale - strokeExtent)
          bottom = Math.max(bottom, viewport.top + (box.y + box.height) * scale + strokeExtent)
        }
        if (tail) {
          const { config, path } = tail
          const tip = wide.matches ? config.wideTip ?? config.tip : config.tip
          const [start, end] = config.base.map(point => ({
            x: bounds.left - art.left + bounds.width * point.x / 100,
            y: bounds.top - art.top + bounds.height * point.y / 100,
          }))
          const targetBox = anchor ?? art
          const target = {
            x: targetBox.left - art.left + targetBox.width * tip.x / 100,
            y: targetBox.top - art.top + targetBox.height * tip.y / 100,
          }
          const stroke = config.stroke === undefined || config.stroke === 'none' ? 0 : (config.strokeWidth ?? 0) / 2
          const position = ({ x, y }: typeof start) =>
            `${Math.min(right - stroke, Math.max(left + stroke, x))},${y}`
          if (config.curve) {
            const [outgoing, incoming] = [start, end].map((anchor, index) => ({
              x: (anchor.x + target.x) / 2 + art.width * config.curve![index].x / 100,
              y: (anchor.y + target.y) / 2 + art.height * config.curve![index].y / 100,
            }))
            path.setAttribute('d', `M ${position(start)} Q ${position(outgoing)} ${position(target)} Q ${position(incoming)} ${position(end)} Z`)
          } else {
            path.setAttribute('d', `M ${position(start)} L ${position(target)} L ${position(end)} Z`)
          }
          const box = path.getBBox()
          top = Math.min(top, art.top + box.y - stroke)
          bottom = Math.max(bottom, art.top + box.y + box.height + stroke)
        }
      }
      panel.style.setProperty('--dialogue-above', `${Math.ceil(art.top - top)}px`)
      panel.style.setProperty('--dialogue-below', `${Math.ceil(bottom - art.bottom)}px`)
    }

    update()
    updates.push(update)
    for (const element of [artwork, ...overlays.map(({ bubble }) => bubble)]) {
      owners.set(element, update)
      observer.observe(element)
    }
  }
  wide.addEventListener('change', () => updates.forEach(update => update()))
}
