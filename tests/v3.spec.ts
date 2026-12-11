import { expect, test, type Page } from '@playwright/test'
import { boundTravel } from '../src/v3/compositor'

const reader = (page: Page) => page.locator('.v3-reader')
const active = (page: Page) => reader(page).locator('[data-active]')
const speaking = (page: Page) => active(page).locator('.dialogue-bubble[data-speaking]')

async function atStep(page: Page, step: number) {
  await expect(reader(page)).toHaveAttribute('data-step', String(step))
  await expect(reader(page)).not.toHaveAttribute('data-transitioning')
}

async function assertReadable(page: Page) {
  expect(await speaking(page).evaluate(bubble => {
    const label = bubble.querySelector('p')!
    const rect = bubble.getBoundingClientRect()
    const viewport = document.querySelector('.v3-reader')!.getBoundingClientRect()
    return rect.top >= viewport.top - 1 && rect.left >= viewport.left - 1
      && rect.bottom <= viewport.bottom + 1 && rect.right <= viewport.right + 1
      && label.scrollWidth <= label.clientWidth + 1 && getComputedStyle(label).fontFamily.includes('Ojuju')
      && getComputedStyle(bubble).visibility === 'visible' && getComputedStyle(bubble).opacity === '1'
  })).toBe(true)
}

test.describe.configure({ timeout: 120_000 })

test('enforces the horizontal source-pixel travel cap', () => {
  expect([-99, -3.6, 0, 2.2, 85].map(value => boundTravel(value, 5))).toEqual([-5, -4, 0, 2, 5])
})

test('keeps the approved crowd behind transparent V3 scenes at phone and desktop widths', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('/')
  await atStep(page, 1)
  const background = () => reader(page).evaluate(element => {
    const style = getComputedStyle(element, '::before')
    return { image: style.backgroundImage, size: style.backgroundSize, position: style.position, inset: style.inset }
  })
  await expect(reader(page)).toHaveCSS('background-color', 'rgb(53, 56, 57)')
  expect(await background()).toEqual({ image: expect.stringContaining('crowd-background-balanced-mobile.webp'),
    size: 'cover', position: 'fixed', inset: '0px' })
  await expect(active(page)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(page.locator('.v3-stage')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.setViewportSize({ width: 1024, height: 650 })
  expect((await background()).image).toContain('crowd-background-balanced-full.webp')
})

test('keeps exact dialogue and keyboard access through the whole chapter with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 560 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/v1/')
  const original = await page.locator('.beat').evaluateAll(panels => panels.map(panel =>
    Array.from(panel.querySelectorAll('.dialogue'), paragraph => paragraph.textContent),
  ))
  await page.goto('/v3/')
  await expect(reader(page)).toHaveAttribute('data-mode', 'static')
  await expect(page.locator('.v3-continuation')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(page.locator('[data-scene]')).toHaveCount(14)
  await expect(page.locator('[data-scene="beat-14"] img')).not.toHaveAttribute('src')
  await page.evaluate(() => document.fonts.ready)
  let step = 0
  for (const [index, bubbles] of original.entries()) {
    for (const line of bubbles.length ? bubbles : [null]) {
      if (step++) await page.keyboard.press('ArrowDown')
      await atStep(page, step)
      await expect(active(page)).toHaveAttribute('data-scene', 'beat-' + (index + 1))
      await expect(page.locator('[data-active]')).toHaveCount(1)
      if (line === null) await expect(speaking(page)).toHaveCount(0)
      else {
        await expect(speaking(page).locator('.dialogue')).toHaveText(line)
        await assertReadable(page)
        if (index === 12) {
          await page.setViewportSize({ width: 320, height: 480 })
          await page.evaluate(() => { document.documentElement.style.fontSize = '32px' })
          await expect.poll(async () => {
            const box = await speaking(page).boundingBox()
            return Boolean(box && box.y >= -1 && box.y + box.height <= 481)
          }).toBe(true)
        }
      }
    }
  }
  await expect(page.locator('.v3-flow-canvas')).toHaveCount(0)
  await page.keyboard.press('ArrowDown')
  await atStep(page, step)
  await page.keyboard.press('PageUp')
  await atStep(page, step - 1)
  await expect(speaking(page).locator('p')).toHaveText(original[12].at(-1)!)
  await expect(page.getByRole('status')).toContainText(original[12].at(-1)!)
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('keeps dialogue available when WebGL is unavailable and contains a wheel burst', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type: string, options?: unknown) {
      if (type === 'webgl2') return null
      return Reflect.apply(original, this, [type, options])
    } as typeof original
  })
  await page.goto('/v3/')
  await expect(reader(page)).toHaveAttribute('data-fallback', 'graphics-unavailable', { timeout: 30_000 })
  await assertReadable(page)
  const burst = async (y: number) => {
    await reader(page).evaluate((element, delta) => {
      for (const scale of [1, 2, .9, .6, .4, .2, .05]) {
        element.dispatchEvent(new WheelEvent('wheel', { deltaY: delta * scale, bubbles: true, cancelable: true }))
      }
    }, y)
  }
  await burst(160)
  await atStep(page, 2)
  await burst(-130)
  await atStep(page, 1)
  await page.keyboard.press('ArrowDown')
  await atStep(page, 2)
  await assertReadable(page)
})

test('uses one native upward or downward touch gesture per beat across all fourteen panels', async ({ page, browserName, isMobile }, testInfo) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'Uses native Chromium touch injection and its WebGL renderer.')
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('/v3/')
  await expect(reader(page)).toHaveAttribute('data-mode', 'webgl', { timeout: 30_000 })
  const session = await page.context().newCDPSession(page)
  const swipe = async (direction: number, distance = 350, cut?: string) => {
    if (cut) await expect(page.locator('[data-scene="' + cut + '"]')).toHaveAttribute('data-wipe-plate', 'ready')
    const y = direction > 0 ? 565 : 185
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 125, y }] })
    for (const amount of [.22, .47, .76, 1]) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 125, y: y - direction * distance * amount }] })
      if (cut && amount === .22) await expect(reader(page)).toHaveAttribute('data-ink-active', '')
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await swipe(1, 15)
  await atStep(page, 1)
  const total = Number(await reader(page).getAttribute('data-step-count'))
  const stepPanels = await page.locator('.v3-gesture-scene').evaluateAll(panels =>
    panels.flatMap(panel => Array(Math.max(1, panel.querySelectorAll('.dialogue-bubble').length)).fill((panel as HTMLElement).dataset.scene)),
  )
  const elapsed: number[] = []
  await page.evaluate(() => {
    const reader = document.querySelector<HTMLElement>('.v3-reader')!
    const intervals: number[] = []
    const observer = new MutationObserver(() => {
      let previous: number | undefined
      function sample(now: number) {
        if (!reader.hasAttribute('data-ink-active')) return
        if (previous !== undefined) intervals.push(now - previous)
        previous = now
        requestAnimationFrame(sample)
      }
      if (reader.hasAttribute('data-ink-active')) requestAnimationFrame(sample)
    })
    observer.observe(reader, { attributes: true, attributeFilter: ['data-ink-active'] })
    Object.assign(reader, { intervals })
  })
  for (let step = 2; step <= total; step++) {
    const start = performance.now()
    const cut = stepPanels[step - 1] !== stepPanels[step - 2] ? stepPanels[step - 1] : undefined
    await swipe(1, 350, cut)
    await atStep(page, step)
    elapsed.push(performance.now() - start)
    if (step !== total) await assertReadable(page)
    if (cut) await expect(active(page).locator('.v3-shot-frame')).toHaveAttribute('data-diorama', '', { timeout: 30_000 })
  }
  await swipe(1)
  await atStep(page, total)
  await swipe(-1, 350, 'beat-13')
  await atStep(page, total - 1)
  await expect(active(page)).toHaveAttribute('data-scene', 'beat-13')
  await expect(active(page).locator('.v3-shot-frame')).toHaveAttribute('data-three-frame', '')
  await expect(page.locator('.v3-flow-canvas')).toHaveCount(1)
  for (let step = total - 2; step >= 1; step--) {
    await swipe(-1, 350, stepPanels[step - 1] !== stepPanels[step] ? stepPanels[step - 1] : undefined)
    await atStep(page, step)
  }
  await swipe(-1)
  await atStep(page, 1)
  expect(await page.evaluate(() => scrollY)).toBe(0)
  const intervals = await reader(page).evaluate(element => (element as HTMLElement & { intervals: number[] }).intervals)
  const stats = (samples: number[]) => {
    const sorted = [...samples].sort((a, b) => a - b)
    return { count: sorted.length, medianMs: sorted[Math.floor(sorted.length / 2)], p95Ms: sorted[Math.ceil(sorted.length * .95) - 1] }
  }
  expect(intervals.length).toBeGreaterThan(total)
  const report = { gestureToSettle: stats(elapsed), inkFramePacing: stats(intervals) }
  console.log('V3 mobile performance', report)
  await testInfo.attach('gesture-performance', { body: JSON.stringify(report), contentType: 'application/json' })
})

test('keeps a held speech fully readable at the responsive reference widths', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Uses the Chromium software WebGL test configuration.')
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('/v3/')
  await expect(reader(page)).toHaveAttribute('data-mode', 'webgl', { timeout: 30_000 })
  const light = await active(page).getAttribute('data-light-x')
  await page.keyboard.press('ArrowDown')
  await atStep(page, 2)
  expect(await active(page).getAttribute('data-light-x')).not.toBe(light)
  for (let step = 3; step <= 6; step++) {
    await page.keyboard.press('ArrowDown')
    await atStep(page, step)
  }
  for (const width of [320, 390, 430, 768, 1024]) {
    await page.setViewportSize({ width, height: 560 })
    await assertReadable(page)
    await atStep(page, 6)
  }
  await expect(speaking(page)).toHaveCount(1)
})

test('scrubs both ink wipes while a touch is held, reverses, and commits one beat', async ({ page, browserName, isMobile }, testInfo) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'Uses native Chromium touch injection.')
  await page.setViewportSize({ width: 390, height: 700 })
  const shaderErrors: string[] = []
  page.on('console', message => { if (/shader error|validate_status/i.test(message.text())) shaderErrors.push(message.text()) })
  await page.goto('/v3/')
  await expect(reader(page)).toHaveAttribute('data-mode', 'webgl', { timeout: 30_000 })
  await page.keyboard.press('ArrowDown')
  await atStep(page, 2)
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('[data-scene="beat-2"]')).toHaveAttribute('data-wipe-plate', 'ready')
  const canvas = page.locator('.v3-ink-canvas')
  await expect(canvas).toHaveCount(1)
  const touch = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', y = 0) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 180, y }] })
  const afterPaint = () => page.evaluate(() => new Promise<void>(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  }))
  const held = await speaking(page).innerText()
  const backgroundClip = { x: 0, y: 0, width: 390, height: 48 }
  await reader(page).evaluate(async element => {
    const url = getComputedStyle(element, '::before').backgroundImage.slice(5, -2)
    const image = new Image()
    image.src = url
    await image.decode()
  })
  await afterPaint()
  const backgroundBefore = await page.screenshot({ clip: backgroundClip })
  await send('touchStart', 540)
  await send('touchMove', 476)
  await expect(reader(page)).toHaveAttribute('data-ink-active', '')
  await expect(reader(page)).toHaveAttribute('data-ink-progress', '0.4384')
  await expect(speaking(page)).toHaveText(held)
  await atStep(page, 2)
  await afterPaint()
  const strike = await page.screenshot({ path: testInfo.outputPath('held-strike.png') })
  const backgroundDuring = await page.screenshot({ clip: backgroundClip })
  const meanDifference = (firstShot: Buffer, secondShot: Buffer) => page.evaluate(async ([before, during]) => {
    const pixels = async (data: string) => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      return context.getImageData(0, 0, canvas.width, canvas.height).data
    }
    const [first, second] = await Promise.all([pixels(before), pixels(during)])
    return first.reduce((sum, value, index) => sum + Math.abs(value - second[index]), 0) / first.length
  }, [firstShot.toString('base64'), secondShot.toString('base64')])
  expect(await meanDifference(backgroundBefore, backgroundDuring)).toBeLessThan(1)
  await expect(reader(page)).toHaveAttribute('data-ink-progress', '0.4384')
  await send('touchMove', 512)
  await expect(reader(page)).toHaveAttribute('data-ink-progress', '0.1918')
  await afterPaint()
  const rewind = await page.screenshot()
  expect(await meanDifference(rewind, strike)).toBeGreaterThan(2)
  await send('touchMove', 476)
  await expect(reader(page)).toHaveAttribute('data-ink-progress', '0.4384')
  await afterPaint()
  // Software WebGL can composite edge pixels differently between captures.
  expect(await meanDifference(await page.screenshot(), strike)).toBeLessThan(1)
  await send('touchMove', 530)
  await send('touchEnd')
  await atStep(page, 2)
  await expect(reader(page)).not.toHaveAttribute('data-ink-active')
  await assertReadable(page)

  await send('touchStart', 540)
  await send('touchMove', 380)
  await expect(reader(page)).toHaveAttribute('data-ink-progress', '1.0000')
  await send('touchEnd')
  await atStep(page, 3)
  await expect(active(page)).toHaveAttribute('data-scene', 'beat-2')
  const diorama = active(page).locator('.v3-shot-frame')
  await expect(diorama).toHaveAttribute('data-diorama', '')
  const zoom = () => diorama.evaluate(element => (element as HTMLElement).style.getPropertyValue('--shot-zoom'))
  const heldZoom = await zoom()
  await send('touchStart', 540)
  await send('touchMove', 470)
  await expect.poll(zoom).not.toBe(heldZoom)
  await atStep(page, 3)
  await assertReadable(page)
  await send('touchMove', 538)
  await send('touchEnd')
  await atStep(page, 3)
  await expect.poll(zoom).toBe(heldZoom)
  for (const step of [4, 5]) {
    await page.keyboard.press('ArrowDown')
    await atStep(page, step)
  }
  await send('touchStart', 540)
  await send('touchMove', 458)
  await expect(reader(page)).toHaveAttribute('data-ink-progress', '0.5190')
  await expect(reader(page)).toHaveAttribute('data-ink-active', '')
  await send('touchEnd')
  await atStep(page, 6)
  await expect(active(page)).toHaveAttribute('data-scene', 'beat-3')
  await expect(active(page).locator('.v3-shot-frame')).toHaveAttribute('data-diorama', '')
  await send('touchStart', 160)
  await send('touchMove', 242)
  await expect(reader(page)).toHaveAttribute('data-ink-progress', '0.5190')
  await send('touchEnd')
  await atStep(page, 5)
  await expect(active(page)).toHaveAttribute('data-scene', 'beat-2')
  expect(shaderErrors).toEqual([])
})

test('uses the original gesture progression when ink wipes are disabled', async ({ page }) => {
  await page.goto('/v3/?ink=off')
  await atStep(page, 1)
  await page.keyboard.press('ArrowDown')
  await atStep(page, 2)
  await reader(page).evaluate(element => {
    element.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }))
  })
  await atStep(page, 3)
  await expect(active(page)).toHaveAttribute('data-scene', 'beat-2')
  await expect(page.locator('.v3-ink-canvas')).toHaveCount(0)
  await assertReadable(page)
})

test('wheel deltas scrub the cut and momentum commits only one beat', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || isMobile, 'Exercises desktop Chromium wheel input.')
  await page.goto('/v3/')
  await atStep(page, 1)
  await page.keyboard.press('ArrowDown')
  await atStep(page, 2)
  await expect(page.locator('.v3-ink-canvas')).toHaveCount(1)
  await expect(page.locator('[data-scene="beat-2"] img')).toHaveJSProperty('complete', true)
  const samples = await reader(page).evaluate(element => [30, 42, -28, 42, 18, 8, 4].map(deltaY => {
    element.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }))
    return [element.dataset.inkProgress, element.dataset.step]
  }))
  expect(samples.slice(0, 3)).toEqual([['0.2055', '2'], ['0.4932', '2'], ['0.3014', '2']])
  expect(samples.every(([, step]) => step === '2')).toBe(true)
  await atStep(page, 3)
  await expect(reader(page)).not.toHaveAttribute('data-ink-active')
})
