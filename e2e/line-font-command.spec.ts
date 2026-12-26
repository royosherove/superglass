import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MONO_ADVANCE } from '../src/look/mono.ts'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * "Monospace font" and "Usual font", run from the list of commands with one connector selected: its label stands
 * in the monospace font on the stage and in a saved SVG, the row is ticked, a PDF and a deck are written, and
 * "Usual font" gives the label back. Each command is one step of Undo.
 */

const WORDS = 'ships 30 crates'

/** Two connectors with the same words, each between two shapes of its own: the commands are run on the second. */
const LINES = [
  { id: 'line_left', from: 'Crane', to: 'Barge' },
  { id: 'line_picked', from: 'Hoist', to: 'Ferry' },
]
const IDS = LINES.map(({ id }) => id)
const PICKED = 'line_picked'

interface LabelDrawn {
  /** The font file that the text renderer drew it with. */
  font: string
  size: number
  /** How wide the text renderer laid the words, and how wide the plate under them is, in the units of the drawing. */
  words: number
  plate: number
}

/** Every label with the words of this case as the stage draws it now: its text, and the plate that stands under it. */
const labelsDrawn = (page: Page): Promise<LabelDrawn[]> =>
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
    const found: LabelDrawn[] = []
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

const isMono = (label: LabelDrawn): boolean => /mono/i.test(label.font)
/** The room that a plate leaves round its words, on both sides together. */
const room = (label: LabelDrawn): number => label.plate - label.words

/** The two labels once both are drawn, each plate as wide as its words ask: the one in the monospace font and the one in the usual font, or both in the usual font. */
async function bothLabels(page: Page, inFont: 0 | 1): Promise<{ typed: LabelDrawn[]; usual: LabelDrawn[] }> {
  const drawn = async () => {
    const labels = await labelsDrawn(page)
    return { labels, typed: labels.filter(isMono), usual: labels.filter((label) => !isMono(label)) }
  }
  await expect
    .poll(async () => {
      const { labels, typed } = await drawn()
      return labels.length === 2 && typed.length === inFont && room(labels[0]) > 0 && Math.abs(room(labels[0]) - room(labels[1])) < 0.2
    })
    .toBe(true)
  return drawn()
}

/** The font that each of the two connectors says, in the order of `LINES`; null where it says none. */
const fontsSaid = (page: Page) => page.evaluate((ids) => ids.map((id) => (window.__app.useDoc.getState().doc.edges[id].style.font as string | undefined) ?? null), IDS)
const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const titleOf = (page: Page, id: string) => page.evaluate((command) => window.__app.allCommands().find((one: { id: string }) => one.id === command).title as string, id)
const row = (page: Page, id: string) => page.locator(`.palette__row[data-command="${id}"]`)

/** Opens the list of commands and types the words, as a person does. */
async function listWith(page: Page, words: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(words)
}

/** Types the words into the list, goes `down` rows from the one that leads and presses Enter on the row, which is the command's. */
async function runByWords(page: Page, words: string, id: string, down = 0): Promise<void> {
  await listWith(page, words)
  for (let at = 0; at < down; at++) await page.keyboard.press('ArrowDown')
  await expect(page.locator('.palette__row[aria-selected="true"]')).toContainText(await titleOf(page, id))
  await page.keyboard.press('Enter')
}

test('"Monospace font" from the list sets the label of the selected connector in the font on the stage and in a saved SVG, the row is ticked, and "Usual font" gives the label back', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page)
  await page.evaluate(
    ({ lines, words }) => {
      const store = window.__app.useDoc.getState()
      const layerId = store.doc.layers[0].id
      lines.forEach((line, at) => {
        const z = 1400 + at * 220
        store.addNode({ id: `${line.id}_from`, layerId, x: 0, z, label: line.from })
        store.addNode({ id: `${line.id}_to`, layerId, x: 420, z, label: line.to })
        store.addEdge({ id: line.id, source: `${line.id}_from`, target: `${line.id}_to`, label: words })
      })
      window.__app.useUI.getState().select({ nodeIds: lines.flatMap((line) => [`${line.id}_from`, `${line.id}_to`]) })
      window.__app.runCommand('view.fitSelection')
    },
    { lines: LINES, words: WORDS },
  )
  await viewAtRest(page)
  await bothLabels(page, 0)

  // The second connector is selected alone, by the store; "mono" typed into the list leads with "Monospace font".
  await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [id] }), PICKED)
  const before = await steps(page)
  await runByWords(page, 'mono', 'look.font.mono')
  expect(await fontsSaid(page)).toEqual([null, 'mono'])
  expect(await steps(page)).toBe(before + 1)
  const {
    typed: [typed],
    usual: [usual],
  } = await bothLabels(page, 1)
  // Every letter of the one label is one advance of the font wide, on a wider plate; the other is as before.
  expect(typed.words).toBeCloseTo(WORDS.length * typed.size * MONO_ADVANCE, 0)
  expect(usual.words).toBeLessThan(typed.words - 5)
  expect(typed.plate).toBeGreaterThan(usual.plate + 5)
  await viewAtRest(page)
  await page.screenshot({ path: testInfo.outputPath('stage-after.png') })

  // The list again: the row that holds for the selection is ticked, the other is not.
  await listWith(page, 'mono')
  await expect(row(page, 'look.font.mono').locator('.palette__lead svg')).toHaveCount(1)
  await expect(row(page, 'look.font.usual').locator('.palette__lead svg')).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('list-ticked.png') })
  await page.keyboard.press('Escape')

  // A saved SVG holds that label in a monospace family at the width of its letters, and the other in the usual font.
  const svg = await page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg', {})).blob.text())
  const [left, picked] = await page.evaluate(
    ({ text, ids }) => {
      const file = new DOMParser().parseFromString(text, 'image/svg+xml')
      return ids.map((id) => {
        const texts = [...(file.querySelector(`g[data-label-for="${id}"]`)?.querySelectorAll('text') ?? [])]
        return { words: texts.map((one) => one.textContent?.trim()), families: texts.map((one) => one.getAttribute('font-family')), widths: texts.map((one) => Number(one.getAttribute('textLength'))) }
      })
    },
    { text: svg, ids: IDS },
  )
  expect(picked.words).toEqual([WORDS])
  expect(picked.families).toEqual([expect.stringMatching(/monospace$/)])
  expect(picked.widths[0]).toBeCloseTo(WORDS.length * typed.size * MONO_ADVANCE, 1)
  expect({ words: left.words, families: left.families }).toEqual({ words: [WORDS], families: [null] })

  // A PDF and a deck are written.
  for (const [format, signature] of [
    ['pdf', '%PDF'],
    ['pptx', 'PK'],
  ]) {
    const file = await page.evaluate(async (asked) => {
      const { blob } = await window.__app.exportApi.exportDiagram(asked, {})
      const head = new Uint8Array(await blob.slice(0, 4).arrayBuffer())
      return { size: blob.size, head: String.fromCharCode(...head) }
    }, format)
    expect(file.size).toBeGreaterThan(200)
    expect(file.head.startsWith(signature)).toBe(true)
  }

  // "Usual font" stands right under "Monospace font" and gives the label back, in one more step of Undo.
  await runByWords(page, 'mono', 'look.font.usual', 1)
  expect(await fontsSaid(page)).toEqual([null, null])
  expect(await steps(page)).toBe(before + 2)
  const back = await bothLabels(page, 0)
  expect(Math.abs(back.usual[0].words - back.usual[1].words)).toBeLessThan(0.2)
  expect(Math.abs(back.usual[0].plate - usual.plate)).toBeLessThan(0.2)
  expect(errors).toEqual([])
})
