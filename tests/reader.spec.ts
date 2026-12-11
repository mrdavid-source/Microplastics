import { expect, test } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { loadDialogue, type Bubble } from '../src/content/dialogue'

const chapterDialogue: Record<string, Bubble[]> = JSON.parse(
  readFileSync(new URL('../src/content/prototype/dialogue.json', import.meta.url), 'utf8'),
)

test('accepts multiple independently configured bubbles for one artwork ID', () => {
  const bubbles = [
    {
      text: 'First test bubble', x: 5, y: 10, width: 40, height: 24, wide: { x: 15 },
      style: { padding: '0.4em', fontSize: '1rem', color: '#000', border: '1px solid' },
      geometry: { path: 'M 0 0 H 100 V 100 H 0 Z', tailPath: 'M 15 90 L 0 130 L 35 90 Z', strokeWidth: 1 },
    },
    { text: 'Second test bubble', x: 60, y: 30, width: 25 },
  ]
  expect(loadDialogue({ 'beat-1': bubbles }, 'test').get('beat-1')).toEqual(bubbles)
})

test('lays out all 14 Chapter 1 panels in narrative order with only approved dialogue', async ({ page }) => {
  await page.goto('/v1/')
  const panels = page.locator('.beat')
  const images = panels.locator('.illustration')
  await expect(panels).toHaveCount(14)
  await expect(page.locator('.beat[data-chapter="prototype"]')).toHaveCount(14)
  const approved = Object.values(chapterDialogue).map((bubbles, panel) => {
    if (panel === 0) return bubbles.map(({ speaker, text }) => [speaker, text])
    if (bubbles.length === 0) return []
    expect(bubbles.every(bubble => bubble.speaker === bubbles[0].speaker)).toBe(true)
    return [[bubbles[0].speaker, bubbles.map(({ text }) => text).join(' ')]]
  })
  expect(createHash('sha256').update(JSON.stringify(approved)).digest('hex'))
    .toBe('ad453ebb5396fd091d9d267395221769d388fd0e362ad66a8de6a78e3e999412')
  const layout = await panels.evaluateAll(elements => elements.map(panel => {
    const bounds = panel.getBoundingClientRect()
    const image = panel.querySelector('img')!.getBoundingClientRect()
    const dialogue = panel.querySelector('p')?.getBoundingClientRect()
    return { top: bounds.top, bottom: bounds.bottom, imageBottom: image.bottom, dialogueTop: dialogue?.top }
  }))
  for (const [index, panel] of layout.entries()) {
    const image = images.nth(index)
    const configured = Object.values(chapterDialogue)[index]
    expect(await panels.nth(index).locator('.dialogue').allTextContents()).toEqual(configured.map(({ text }) => text))
    const number = String(index + 1).padStart(3, '0')
    await expect(image).toHaveAttribute('src', new RegExp(`/chapter-01-panel-${number}\\.png$`))
    await expect(image).toHaveAttribute('loading', index === 0 ? 'eager' : 'lazy')
    await image.scrollIntoViewIfNeeded()
    await expect.poll(() => image.evaluate(element => {
      const image = element as HTMLImageElement
      return image.naturalWidth > 0 && image.naturalWidth === Number(image.getAttribute('width'))
        && image.naturalHeight === Number(image.getAttribute('height'))
    })).toBe(true)

    if (configured.length > 0) {
      expect(panel.dialogueTop).toBeGreaterThanOrEqual(panel.top)
    } else {
      expect(panel.dialogueTop).toBeUndefined()
      expect(panel.bottom).toBeCloseTo(panel.imageBottom)
    }
    if (index > 0) expect(panel.top).toBeCloseTo(layout[index - 1].bottom)
  }
})

test('allows scrolling to stop between panel starts', async ({ page, browserName, isMobile }) => {
  await page.setViewportSize({ width: 1024, height: 600 })
  await page.goto('/v1/')
  await expect(page.locator('.beat')).toHaveCount(14)
  const supportsWheel = browserName !== 'webkit' || !isMobile
  if (supportsWheel) await page.mouse.move(170, 170)
  let previousY = 0
  for (const y of [110, 70]) {
    if (supportsWheel) await page.mouse.wheel(0, y - previousY)
    else await page.evaluate(target => scrollTo(0, target), y)
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, -1)
    previousY = y
  }
  expect(await page.locator('.beat').first().evaluate(panel => panel.getAnimations().length)).toBe(0)
})

test('preserves the source image ratio at narrow and wide widths', async ({ page }) => {
  await page.goto('/v1/')
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 390, 430, 768, 1024]) {
    await page.setViewportSize({ width, height: 600 })
    const image = page.locator('.illustration').first()
    await expect(image).toHaveAttribute('src', /\/chapter-01-panel-001\.png$/)
    await expect.poll(() => image.evaluate(element => {
      const { naturalWidth, naturalHeight } = element as HTMLImageElement
      return [naturalWidth, naturalHeight]
    })).toEqual([2172, 724])
    const bounds = (await image.boundingBox())!
    expect(bounds.width / bounds.height).toBeCloseTo(3)
    expect(bounds.width).toBeCloseTo(width * (width < 768 ? 0.8 : 0.46), 0)
    const aspectRatios = await page.locator<HTMLImageElement>('.illustration').evaluateAll(images =>
      images.map(image => {
        const bounds = image.getBoundingClientRect()
        return {
          rendered: bounds.width / bounds.height,
          intrinsic: Number(image.getAttribute('width')) / Number(image.getAttribute('height')),
        }
      }),
    )
    expect(aspectRatios).toHaveLength(14)
    for (const { rendered, intrinsic } of aspectRatios) expect(rendered).toBeCloseTo(intrinsic)
    const panel = page.locator('.beat').first()
    const bubbles = panel.locator('.dialogue-bubble')
    await expect(bubbles).toHaveCount(2)
    await expect.poll(() => panel.evaluate(element => {
      const panel = element.getBoundingClientRect()
      const artwork = element.querySelector('img')!.getBoundingClientRect()
      const [first, second] = Array.from(element.querySelectorAll('.dialogue-bubble'), bubble => bubble.getBoundingClientRect())
      const tips = Array.from(element.querySelectorAll('.dialogue-tail path'), tail => {
        const [, , , curve, , , x, y] = (tail.getAttribute('d') ?? '').split(/[ ,]+/)
        return [curve, Math.round(Number(x) / artwork.width * 100), Math.round(Number(y) / artwork.height * 100)]
      })
      return {
        above: first.bottom <= artwork.top && first.top >= panel.top,
        crossesBottom: second.top < artwork.bottom && second.bottom > artwork.bottom,
        reserved: second.bottom <= element.nextElementSibling!.getBoundingClientRect().top,
        fitsViewport: document.documentElement.scrollWidth === document.documentElement.clientWidth
          && [first, second].every(bubble => bubble.left >= panel.left && bubble.right <= panel.right),
        legible: Array.from(element.querySelectorAll<HTMLElement>('.dialogue')).every(dialogue => {
          const style = getComputedStyle(dialogue)
          return parseFloat(style.fontSize) >= 14 && dialogue.scrollWidth <= dialogue.clientWidth
            && style.textTransform === 'none' && style.color === 'rgb(41, 36, 31)'
        }),
        tips,
      }
    })).toEqual({
      above: true, crossesBottom: true, reserved: true, fitsViewport: true, legible: true,
      tips: [['Q', 33, 16], ['Q', 72, 68]],
    })
    await expect.poll(() => page.locator('.beat').evaluateAll(panels => panels.slice(1, 13).flatMap((panel, index) => {
      const artwork = panel.querySelector('img')!.getBoundingClientRect()
      const bounds = panel.getBoundingClientRect()
      const bubbles = Array.from(panel.querySelectorAll<HTMLElement>('.dialogue-bubble'))
      const tails = Array.from(panel.querySelectorAll<SVGPathElement>('.dialogue-tail path'))
      let previous = artwork
      return bubbles.flatMap((bubble, i) => {
        const box = bubble.getBoundingClientRect()
        const text = bubble.querySelector<HTMLElement>('.dialogue')!
        const [, , , curve, , , x, y] = (tails[i].getAttribute('d') ?? '').split(/[ ,]+/)
        const tip = { x: artwork.left + Number(x), y: artwork.top + Number(y) }
        const fits = box.top >= previous.bottom - (i === 0 ? artwork.height * 0.02 : 0)
          && box.bottom <= bounds.bottom && box.left >= bounds.left && box.right <= bounds.right
          && text.scrollWidth <= text.clientWidth && text.getBoundingClientRect().bottom <= box.bottom
          && getComputedStyle(text).fontWeight === '500'
        const connected = curve === 'Q' && tip.x >= previous.left && tip.x <= previous.right
          && tip.y >= previous.top && tip.y <= previous.bottom
        previous = box
        return fits && connected ? [] : [`Panel ${index + 2}, bubble ${i + 1}`]
      })
    }))).toEqual([])
  }
})

test('loads local variable Ojuju and scopes the paper treatment to Chapter 1', async ({ page }) => {
  const font = page.waitForResponse(response => /\/Ojuju-variable[^/]*\.ttf$/.test(response.url()))
  await page.goto('/v1/')
  const response = await font
  expect(response.ok()).toBe(true)
  expect(new URL(response.url()).origin).toBe(new URL(page.url()).origin)
  const weights = await page.evaluate(async () => {
    const low = await document.fonts.load('200 16px Ojuju', 'Obiora')
    const high = await document.fonts.load('800 16px Ojuju', 'Obiora')
    return [low[0]?.weight, high[0]?.weight, low[0]?.status]
  })
  expect(weights).toEqual(['200 800', '200 800', 'loaded'])
  const firstPanel = page.locator('.beat').first()
  await expect(firstPanel).toHaveCSS('background-color', 'rgb(36, 36, 36)')
  await expect(firstPanel.locator('.dialogue').first()).toHaveCSS('font-family', /Ojuju/)
  await expect(firstPanel.locator('.dialogue-bubble').first()).toHaveCSS('border-top-width', '0px')
  await expect(firstPanel.locator('.dialogue-outline path').first()).toHaveCSS('fill', 'rgb(228, 211, 179)')
  await expect(firstPanel.locator('feFlood').first()).toHaveCSS('flood-color', 'rgb(185, 167, 139)')
  await expect(firstPanel.locator('feTurbulence')).toHaveCount(4)
  await expect(page.locator('.beat').last()).toHaveCSS('background-color', 'rgb(36, 36, 36)')
})

test('keeps oversized dialogue below its artwork in the vertical stream', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 })
  await page.goto('/v1/')
  const bubble = page.locator('.beat').first().locator('.dialogue-bubble').last()
  await bubble.evaluate(element => {
    element.style.setProperty('--bubble-x', '180%')
    element.style.setProperty('--bubble-y', '135%')
    element.style.setProperty('--bubble-width', '190%')
    element.style.setProperty('--bubble-height', '3%')
    element.querySelector('p')!.textContent = 'LongDialogueWithoutSpaces'.repeat(30)
  })
  await expect.poll(() => bubble.evaluate(element => {
    const panel = element.closest('.beat')!
    const box = element.getBoundingClientRect()
    const text = element.querySelector('p')!
    return box.top > panel.querySelector('img')!.getBoundingClientRect().bottom
      && box.bottom <= panel.nextElementSibling!.getBoundingClientRect().top
      && text.getBoundingClientRect().bottom <= box.bottom
      && text.scrollWidth <= text.clientWidth
      && document.documentElement.scrollWidth === document.documentElement.clientWidth
  })).toBe(true)
})

test('prioritises the first image and reserves space for a delayed lazy image', async ({ page }) => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/chapter-01-panel-002.png', async route => {
    await gate
    await route.continue()
  })

  try {
    await page.goto('/v1/', { waitUntil: 'domcontentloaded' })
    const images = page.locator('.illustration')
    await expect(images.first()).toHaveAttribute('loading', 'eager')
    await expect(images.first()).toHaveAttribute('fetchpriority', 'high')
    const delayed = images.nth(1)
    await expect(delayed).toHaveAttribute('loading', 'lazy')
    await expect(images.last()).toHaveAttribute('loading', 'lazy')
    await delayed.scrollIntoViewIfNeeded()

    const heightBefore = (await delayed.boundingBox())!.height
    expect(heightBefore).toBeGreaterThan(0)
    const followingPanel = page.locator('.beat').nth(2)
    const topBefore = (await followingPanel.boundingBox())!.y
    release()
    await expect.poll(() => delayed.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBe(1672)
    expect((await delayed.boundingBox())!.height).toBeCloseTo(heightBefore)
    expect((await followingPanel.boundingBox())!.y).toBeCloseTo(topBefore)
  } finally {
    release()
  }
})

test('scrolls the document on a mobile touch gesture', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'Uses Chromium touch input.')
  await page.goto('/v1/')
  const session = await page.context().newCDPSession(page)
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 140, y: 550 }] })
  for (const y of [510, 470, 430]) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 140, y }] })
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
})
