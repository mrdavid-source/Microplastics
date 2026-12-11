import { expect, test, type Page } from '@playwright/test'
import { clamp, cueOpacity, sampleCamera } from '../src/story/timeline'
import { scenes } from '../src/content/prototype/story-v2'

test.describe.configure({ timeout: 90_000 })

async function seek(page: Page, scene: number, progress: number) {
  await page.locator('.story-scene').nth(scene).evaluate((element, progress) => {
    const stage = element.querySelector<HTMLElement>('.story-stage')!
    const start = element.getBoundingClientRect().top + scrollY
    scrollTo(0, start + progress * (element.clientHeight - stage.clientHeight))
  }, progress)
}

test('samples reversible camera and dialogue states without playback state', () => {
  const frames = scenes[0].camera
  expect(sampleCamera(frames, clamp(-1))).toEqual(frames[0])
  expect(sampleCamera(frames, clamp(2)).mask).toBe(0)
  expect(sampleCamera(frames, 0.225).mask).toBeCloseTo(15.5)
  expect(cueOpacity(0.05, 0.1, 0.6, 0.05)).toBe(0)
  expect(cueOpacity(0.15, 0.1, 0.6, 0.05)).toBeCloseTo(1)
  expect(cueOpacity(0.59, 0.1, 0.6, 0.05)).toBeCloseTo(0.2)
})

test('uses exactly the first three V1 panels and their original dialogue', async ({ page }) => {
  await page.goto('/v1/')
  await expect(page.locator('.beat')).toHaveCount(14)
  const originals = await page.locator('.beat').evaluateAll(panels => panels.slice(0, 3).map(panel => ({
    src: panel.querySelector('img')!.getAttribute('src'),
    lines: Array.from(panel.querySelectorAll('.dialogue'), bubble => bubble.textContent),
  })))
  await page.goto('/v2/')
  await expect(page.locator('.story-scene')).toHaveCount(3)
  expect(await page.locator('.story-scene').evaluateAll(panels => panels.map(panel => ({
    src: panel.querySelector('img')!.getAttribute('src'),
    lines: Array.from(panel.querySelectorAll('.dialogue'), bubble => bubble.textContent),
  })))).toEqual(originals)
  await expect(page.locator('.illustration').first()).toHaveAttribute('fetchpriority', 'high')
  await expect(page.locator('.illustration').last()).toHaveAttribute('loading', 'lazy')
  await expect(page.locator('.dialogue').first()).toHaveCSS('font-family', /Ojuju/)
})

test('reverses masks, camera, and dialogue as scroll direction changes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('/v2/')
  const scene = page.locator('.story-scene').first()
  const camera = scene.locator('.story-camera')
  const bubbles = scene.locator('.dialogue-bubble')
  await expect(camera).not.toHaveCSS('clip-path', 'none')
  await seek(page, 0, 0.25)
  await expect(bubbles.nth(0)).toHaveCSS('opacity', '1')
  await expect(bubbles.nth(1)).toHaveCSS('opacity', '0')
  const early = await camera.evaluate(element => element.style.transform)
  await seek(page, 0, 0.72)
  await expect(bubbles.nth(0)).toHaveCSS('opacity', '0')
  await expect(bubbles.nth(1)).toHaveCSS('opacity', '1')
  await expect(camera).toHaveCSS('clip-path', 'none')
  expect(await camera.evaluate(element => element.style.transform)).not.toBe(early)
  await seek(page, 0, 0.25)
  await expect(bubbles.nth(0)).toHaveCSS('opacity', '1')
  expect(await camera.evaluate(element => element.style.transform)).toBe(early)
})

test('keeps every cue readable at the five requested widths', async ({ page }) => {
  await page.goto('/v2/')
  await expect(page.locator('.story-scene')).toHaveCount(3)
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 390, 430, 768, 1024]) {
    await page.setViewportSize({ width, height: 600 })
    for (const [index, config] of scenes.entries()) {
      const scene = page.locator('.story-scene').nth(index)
      for (const [cueIndex, cue] of config.dialogue.entries()) {
        const bubble = scene.locator('.dialogue-bubble').nth(cueIndex)
        await seek(page, index, (cue.enter + cue.leave) / 2)
        await expect(bubble).toHaveCSS('opacity', '1')
        expect(await bubble.evaluate(element => {
          const stage = element.closest('.story-stage')!.getBoundingClientRect()
          const box = element.getBoundingClientRect()
          const text = element.querySelector<HTMLElement>('.dialogue')!
          return box.left >= stage.left && box.right <= stage.right
            && box.top >= stage.top && box.bottom <= stage.bottom
            && text.scrollWidth <= text.clientWidth && parseFloat(getComputedStyle(text).fontSize) >= 14
            && document.documentElement.scrollWidth === document.documentElement.clientWidth
        })).toBe(true)
      }
    }
  }
})

test('offers a complete unpinned, unmasked reading layout with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/v2/')
  await expect(page.locator('.story[data-flow]')).toHaveCount(1)
  await expect(page.locator('.story-stage').first()).toHaveCSS('position', 'relative')
  await expect(page.locator('.story-camera').first()).toHaveCSS('clip-path', 'none')
  for (const bubble of await page.locator('.dialogue-bubble').all()) {
    await expect(bubble).toHaveCSS('opacity', '1')
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 700, height: 390 })
  await expect(page.locator('.story[data-flow]')).toHaveCount(1)
  await expect(page.locator('.story-camera').last()).toHaveCSS('clip-path', 'none')
})

test('uses native mobile touch scrolling to advance the timeline', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'Uses Chromium touch input.')
  await page.goto('/v2/')
  await expect(page.locator('.story-stage').first()).toHaveCSS('position', 'sticky')
  const camera = page.locator('.story-camera').first()
  const startingTransform = await camera.evaluate(element => element.style.transform)
  const session = await page.context().newCDPSession(page)
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 130, y: 560 }] })
  for (const y of [510, 430, 360, 260]) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 130, y }] })
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50)
  await expect.poll(() => camera.evaluate(element => element.style.transform)).not.toBe(startingTransform)
})
