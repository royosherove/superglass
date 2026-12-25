import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MONO_ADVANCE } from '../src/look/mono.ts'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * A drawing with a connector that says the monospace font for its label, saved by the page itself as an SVG, a
 * PDF and a deck. The SVG holds that label in the font, on a rect as wide as the plate that the stage draws.
 */

const WORDS = 'pours 9 kegs'

/** Two connectors with the same words, each between two shapes of its own: the second says the monospace font. */
const LINES = [
  { id: 'line_usual', from: 'Press', to: 'Vat', style: {} },
  { id: 'line_typed', from: 'Mill', to: 'Cask', style: { font: 'mono' } },
]

/** A light page and a dark page. */
const PAGES = { light: '#ffffff', dark: '#10141c' }

/** How far the rect of the saved label may stand from the plate of the stage in its width, in units of the drawing. */
const AS_WIDE_WITHIN = 0.1

interface LabelOnStage {
  /** The font file that the text renderer drew it with. */
  font: string
  size: number
  /** How wide the text renderer laid the words, and how wide the plate under them is, in the units of the drawing. */
  words: number
  plate: number
}

/** Every label with the words of this case as the stage draws it now: its text, and the plate that stands under it. */
const labelsOnStage = (page: Page): Promise<LabelOnStage[]> =>
  page.evaluate((words) => {
    type Drawn = {
      text?: string
      font?: string
      fontSize?: number
      textRenderInfo?: { blockBounds: number[] } | null
      geometry?: { type: string; boundingBox: { min: { x: number }; max: { x: number } } | null; computeBoundingBox(): void }
      parent: Drawn | null
      children: Drawn[]
      traverse(visit: (one: Drawn) => void): void
    }
    const found: LabelOnStage[] = []
    ;(window.__app.bridge.root!.scene as unknown as Drawn).traverse((one) => {
      if (one.text !== words || !one.textRenderInfo) return
      const plateOf = (holder: Drawn | null): Drawn | undefined => holder?.children.find((child) => child.geometry?.type === 'ShapeGeometry') ?? (holder ? plateOf(holder.parent) : undefined)
      const plate = plateOf(one.parent)?.geometry
      if (!plate) return
      plate.computeBoundingBox()
      const [left, , right] = one.textRenderInfo.blockBounds
      found.push({ font: one.font ?? '', size: one.fontSize ?? 0, words: right - left, plate: plate.boundingBox!.max.x - plate.boundingBox!.min.x })
    })
    return found
  }, WORDS)

const isMono = (label: LabelOnStage): boolean => /mono/i.test(label.font)
/** The room that a plate leaves round its words, on both sides together. */
const room = (label: LabelOnStage): number => label.plate - label.words

/** The two labels once both are drawn and each plate has taken the width of its words: the plates then leave the same room. */
async function bothOnStage(page: Page): Promise<{ typed: LabelOnStage; usual: LabelOnStage }> {
  const drawn = async () => {
    const labels = await labelsOnStage(page)
    return { count: labels.length, typed: labels.find(isMono), usual: labels.find((label) => !isMono(label)) }
  }
  await expect
    .poll(async () => {
      const { count, typed, usual } = await drawn()
      return count === 2 && !!typed && !!usual && room(typed) > 0 && Math.abs(room(typed) - room(usual)) < 0.2
    })
    .toBe(true)
  const { typed, usual } = await drawn()
  return { typed: typed!, usual: usual! }
}

test('a drawing with a connector label in the monospace font is saved with that label in the font: in the SVG on a rect as wide as the plate of the stage, and the PDF and the deck are written', async ({ page }, testInfo) => {
  const errors = await openApp(page)
  await page.evaluate(
    ({ lines, words }) => {
      const store = window.__app.useDoc.getState()
      const layerId = store.doc.layers[0].id
      lines.forEach((line, row) => {
        const z = 1400 + row * 220
        store.addNode({ id: `${line.id}_from`, layerId, x: 0, z, label: line.from })
        store.addNode({ id: `${line.id}_to`, layerId, x: 420, z, label: line.to })
        store.addEdge({ id: line.id, source: `${line.id}_from`, target: `${line.id}_to`, label: words, style: line.style })
      })
    },
    { lines: LINES, words: WORDS },
  )
  await viewAtRest(page)
  const stage = await bothOnStage(page)
  // On the stage every letter of the one label is one advance of the font wide; the other is narrower, in the usual font.
  expect(stage.typed.words).toBeCloseTo(WORDS.length * stage.typed.size * MONO_ADVANCE, 0)
  expect(stage.usual.plate).toBeLessThan(stage.typed.plate - 5)
  await testInfo.attach('stage.json', { body: JSON.stringify(stage), contentType: 'application/json' })

  for (const [name, background] of Object.entries(PAGES)) {
    const svg = await page.evaluate(async (colour) => (await window.__app.exportApi.exportDiagram('svg', { background: colour })).blob.text(), background)
    const path = testInfo.outputPath(`saved-${name}.svg`)
    await writeFile(path, svg)
    await testInfo.attach(`saved-${name}.svg`, { path, contentType: 'image/svg+xml' })
    const [usual, typed] = await page.evaluate(
      ({ text, ids }) => {
        const file = new DOMParser().parseFromString(text, 'image/svg+xml')
        return ids.map((id) => {
          const group = file.querySelector(`g[data-label-for="${id}"]`)
          const texts = [...(group?.querySelectorAll('text') ?? [])]
          return {
            rects: [...(group?.querySelectorAll('rect') ?? [])].map((rect) => Number(rect.getAttribute('width'))),
            words: group?.textContent?.trim(),
            families: texts.map((one) => one.getAttribute('font-family')),
            widths: texts.map((one) => Number(one.getAttribute('textLength'))),
            anchors: texts.map((one) => one.getAttribute('text-anchor')),
          }
        })
      },
      { text: svg, ids: LINES.map(({ id }) => id) },
    )
    // The label that says the font: one line in a monospace family at the width of its letters, on a rect as wide as the plate of the stage.
    expect(typed.words).toBe(WORDS)
    expect(typed.families).toEqual([expect.stringMatching(/monospace$/)])
    expect(typed.widths[0]).toBeCloseTo(WORDS.length * stage.typed.size * MONO_ADVANCE, 1)
    expect(typed.rects).toHaveLength(1)
    expect(Math.abs(typed.rects[0] - stage.typed.plate)).toBeLessThan(AS_WIDE_WITHIN)
    // The other label: its words centred in the usual font, with no width said, on a narrower rect.
    expect({ words: usual.words, families: usual.families, anchors: usual.anchors, rects: usual.rects.length }).toEqual({ words: WORDS, families: [null], anchors: ['middle'], rects: 1 })
    expect(usual.widths).toEqual([0])
    expect(usual.rects[0]).toBeLessThan(typed.rects[0] - 5)
  }

  for (const [format, signature] of [
    ['pdf', '%PDF'],
    ['pptx', 'PK'],
  ]) {
    const file = await page.evaluate(async (asked) => {
      const { blob } = await window.__app.exportApi.exportDiagram(asked, {})
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      return { size: blob.size, head: binary.slice(0, 4), whole: btoa(binary) }
    }, format)
    expect(file.size).toBeGreaterThan(200)
    expect(file.head.startsWith(signature)).toBe(true)
    const path = testInfo.outputPath(`saved.${format}`)
    await writeFile(path, Buffer.from(file.whole, 'base64'))
    await testInfo.attach(`saved.${format}`, { path, contentType: 'application/octet-stream' })
  }
  expect(errors).toEqual([])
})
