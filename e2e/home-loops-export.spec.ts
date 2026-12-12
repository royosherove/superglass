import { expect, test } from '@playwright/test'
import { homeLoopCount, openApp, viewAtRest } from './helpers.ts'

/**
 * A drawing that holds loops, saved as SVG from the flat view: the testing example of one home and three ends
 * with a loop from the home to each. The file holds each loop that the stage draws: a group with the two
 * stretches of its line and its two arrowheads, in the colour that the stage draws it in on this canvas
 * (home-loops-drawn.spec.ts holds those colours by the pixels of the stage).
 */
const LOOPS = [
  { id: 'h_east', color: '#41e0ff' },
  { id: 'h_north', color: '#3ddc97' },
  { id: 'h_southwest', color: '#c4a7ff' },
]

test('the saved SVG holds the three loops that the 2D view draws, each with its line and its arrowheads in its own colour', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=loops')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(3)

  const svg = await page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg', {})).blob.text())
  await testInfo.attach('loops.svg', { body: svg, contentType: 'image/svg+xml' })
  expect(svg).not.toMatch(/NaN|undefined/)

  // Read as a browser reads the file: a path with no fill is a stretch of a line, a filled one an arrowhead.
  const loops = await page.evaluate((text) => {
    const file = new DOMParser().parseFromString(text, 'image/svg+xml')
    return [...file.querySelectorAll('g[id^="home-loop-"]')].map((group) => ({
      id: group.getAttribute('data-id'),
      lines: [...group.querySelectorAll('path[fill="none"]')].map((path) => path.getAttribute('stroke')),
      heads: [...group.querySelectorAll('path:not([fill="none"])')].map((path) => path.getAttribute('fill')),
    }))
  }, svg)
  expect(loops).toEqual(LOOPS.map(({ id, color }) => ({ id, lines: [color, color], heads: [color, color] })))

  // The app is back to normal afterwards.
  expect(await page.evaluate(() => window.__app.useUI.getState().exporting)).toBe(false)
  expect(await homeLoopCount(page)).toBe(3)
  expect(errors).toEqual([])
})
