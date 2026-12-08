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
          const result = await window.__arch3d.exportApi.exportDiagram(fmt, opts)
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
      expect(await page.evaluate(() => window.__arch3d.useUI.getState().exporting)).toBe(false)
      expect(errors).toEqual([])
    })
  }
})
