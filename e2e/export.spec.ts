import { expect, test } from '@playwright/test'
import { openApp } from './helpers.ts'

/** First bytes every file of a format starts with (as text, with `.` for any byte). */
const SIGNATURES: Record<string, RegExp> = {
  png: /^\x89PNG/,
  jpeg: /^\xff\xd8\xff/,
  svg: /^<svg|^<\?xml/,
  pdf: /^%PDF/,
  pptx: /^PK/,
  glb: /^glTF/,
  gif: /^GIF8/,
  mp4: /^.{4}ftyp/s,
  json: /^\{/,
}

const CASES: Array<[string, Record<string, unknown>]> = [
  ['png', { width: 800, height: 500, scale: 1 }],
  ['jpeg', { width: 800, height: 500, scale: 1 }],
  ['svg', {}],
  ['json', {}],
  ['pptx', {}],
  ['pdf', {}],
  ['glb', {}],
  ['gif', { duration: 1, width: 480, height: 270 }],
  ['mp4', { duration: 1, width: 640, height: 360 }],
]

test.describe('exports', () => {
  for (const [format, options] of CASES) {
    test(`exports ${format}`, async ({ page }) => {
      const errors = await openApp(page, 'sample=kitchen&mode=3d')
      const file = await page.evaluate(
        async ([fmt, opts]) => {
          const result = await window.__app.exportApi.exportDiagram(fmt, opts)
          const bytes = new Uint8Array(await result.blob.arrayBuffer())
          let head = ''
          for (const b of bytes.slice(0, 16)) head += String.fromCharCode(b)
          return { size: bytes.length, head, filename: result.filename as string }
        },
        [format, options] as const,
      )
      expect(file.size).toBeGreaterThan(200)
      expect(file.head).toMatch(SIGNATURES[format])
      expect(file.filename).toMatch(/\.\w+$/)
      // the app is back to normal afterwards
      expect(await page.evaluate(() => window.__app.useUI.getState().exporting)).toBe(false)
      expect(errors).toEqual([])
    })
  }
})

test('a connector between two shapes that stand one over the other on two layers is drawn in the SVG: a short line at the upper shape with the name of the other layer', async ({ page }, testInfo) => {
  const errors = await openApp(page, 'sample=kitchen&mode=3d')
  const svg = await page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg', {})).blob.text())
  await testInfo.attach('kitchen.svg', { body: svg, contentType: 'image/svg+xml' })

  // "riser" joins the rounded box to "Directly above", the shape of the upper layer that stands over it.
  const drawn = await page.evaluate((text) => {
    const file = new DOMParser().parseFromString(text, 'image/svg+xml')
    const line = file.querySelector('g[data-id="e_x1"]')
    const numbers = [...(line?.querySelectorAll('path') ?? [])].flatMap((path) => (path.getAttribute('d') ?? '').match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
    const upper = window.__app.useDoc.getState().doc.nodes.n_up1
    return {
      name: line?.getAttribute('data-name'),
      lines: line?.querySelectorAll('path[fill="none"]').length,
      points: numbers.flatMap((x, at) => (at % 2 === 0 ? [{ x: x - upper.position.x, y: numbers[at + 1] - upper.position.z }] : [])),
      half: { width: upper.size.width / 2, depth: upper.size.depth / 2 },
      label: [...file.querySelectorAll('g[data-label-for="e_x1"] tspan')].map((line) => line.textContent),
    }
  }, svg)
  expect(drawn.name).toBe('Rounded box to Directly above')
  expect(drawn.lines).toBe(1)
  expect(drawn.label).toEqual(['riser', 'Shapes'])
  // One end stands on the outline of "Directly above", at the middle of one of its sides.
  const onOutline = drawn.points.filter(
    ({ x, y }) => (Math.abs(Math.abs(x) - drawn.half.width) < 0.5 && Math.abs(y) < 0.5) || (Math.abs(Math.abs(y) - drawn.half.depth) < 0.5 && Math.abs(x) < 0.5),
  )
  expect(onOutline.length).toBeGreaterThan(0)

  // The app is back to normal afterwards.
  expect(await page.evaluate(() => window.__app.useUI.getState().exporting)).toBe(false)
  expect(errors).toEqual([])
})
