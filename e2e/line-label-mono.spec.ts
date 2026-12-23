import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MONO_ADVANCE } from '../src/look/mono.ts'
import { openApp, settled, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * The label of a connector in the monospace font: a file says it, and the stage draws it in the flat view and in
 * 3D on a plate as wide as its words. A copy and a paste keep the font, and the field in which the label is typed
 * stands in it.
 */

const WORDS = 'feeds 42 mm'

/** A drawing written by hand: two pairs of shapes, a connector between each pair with the same words, one in the monospace font. */
const MILL = JSON.stringify({
  format: 'superglass',
  version: 1,
  id: 'd_mill',
  name: 'Mill',
  layers: [{ id: 'l_floor', name: 'Floor', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_floor',
  nodes: {
    saw: { layerId: 'l_floor', kind: 'roundedBox', label: 'Saw', position: { x: 0, z: 0 } },
    kiln: { layerId: 'l_floor', kind: 'roundedBox', label: 'Kiln', position: { x: 460, z: 0 } },
    lathe: { layerId: 'l_floor', kind: 'roundedBox', label: 'Lathe', position: { x: 0, z: 260 } },
    press: { layerId: 'l_floor', kind: 'roundedBox', label: 'Press', position: { x: 460, z: 260 } },
  },
  edges: {
    typed: { source: { nodeId: 'saw' }, target: { nodeId: 'kiln' }, label: WORDS, style: { font: 'mono' } },
    plain: { source: { nodeId: 'lathe' }, target: { nodeId: 'press' }, label: WORDS },
  },
  views: [],
})

/** Opens a drawing's file as a person does: File, Open diagram, and the file in the chooser. */
async function openFile(page: Page, file: string): Promise<void> {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: /^Open diagram(?! in a new tab)/ }).click()
  await (await chooser).setFiles({ name: 'mill.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file) })
}

interface LabelDrawn {
  /** The font file that the text renderer drew it with. */
  font: string
  size: number
  /** How wide the text renderer laid the words, and how wide the plate under them is, in the units of the drawing. */
  words: number
  plate: number
  /** The middle of the label on the page. */
  onPage: { x: number; y: number }
}

/** Every label with the words of this case as the stage draws it now: its text, and the plate that stands under it. */
const labelsDrawn = (page: Page): Promise<LabelDrawn[]> =>
  page.evaluate((words) => {
    type Point = { x: number; y: number; project(camera: unknown): Point }
    type Drawn = {
      text?: string
      font?: string
      fontSize?: number
      textRenderInfo?: { blockBounds: number[] } | null
      geometry?: { type: string; boundingBox: { min: { x: number }; max: { x: number } } | null; computeBoundingBox(): void }
      parent: Drawn | null
      children: Drawn[]
      getWorldPosition(into: unknown): Point
      traverse(visit: (one: Drawn) => void): void
    }
    const { bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const found: LabelDrawn[] = []
    ;(bridge.root!.scene as unknown as Drawn).traverse((one) => {
      if (one.text !== words || !one.textRenderInfo) return
      const plateOf = (holder: Drawn | null): Drawn | undefined => holder?.children.find((child) => child.geometry?.type === 'ShapeGeometry') ?? (holder ? plateOf(holder.parent) : undefined)
      const plate = plateOf(one.parent)?.geometry
      if (!plate) return
      plate.computeBoundingBox()
      const [left, , right] = one.textRenderInfo.blockBounds
      const seen = one.getWorldPosition(camera.position.clone()).project(camera)
      found.push({
        font: one.font ?? '',
        size: one.fontSize ?? 0,
        words: right - left,
        plate: plate.boundingBox!.max.x - plate.boundingBox!.min.x,
        onPage: { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height },
      })
    })
    return found
  }, WORDS)

const isMono = (label: LabelDrawn): boolean => /mono/i.test(label.font)

/** The room that a plate leaves round its words, on both sides together. */
const room = (label: LabelDrawn): number => label.plate - label.words

/**
 * The two labels of the drawing once both are drawn and each plate has taken the width of its words: the two
 * plates then leave the same room round words of different widths.
 */
async function bothLabels(page: Page): Promise<{ typed: LabelDrawn; plain: LabelDrawn }> {
  const drawn = async () => {
    const labels = await labelsDrawn(page)
    return { count: labels.length, typed: labels.find(isMono), plain: labels.find((label) => !isMono(label)) }
  }
  await expect
    .poll(async () => {
      const { count, typed, plain } = await drawn()
      return count === 2 && !!typed && !!plain && room(typed) > 0 && Math.abs(room(typed) - room(plain)) < 0.2
    })
    .toBe(true)
  const { typed, plain } = await drawn()
  return { typed: typed!, plain: plain! }
}

/** The font that each connector of the open drawing says, in the order of the drawing; null where it says none. */
const fontsSaid = (page: Page) =>
  page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.edges) as { style: { font?: string } }[]).map((line) => line.style.font ?? null))

for (const mode of ['2d', '3d'] as const) {
  test(`a connector whose file says the monospace font shows its label in that font on a plate as wide as its words, in ${mode}`, async ({ page }) => {
    await openApp(page, `sample=tiny&mode=${mode}`)
    await openFile(page, MILL)
    await expect.poll(() => fontsSaid(page)).toEqual(['mono', null])
    await viewAtRest(page)
    const { typed, plain } = await bothLabels(page)
    // Every letter of the one label is one advance of the font wide; the other is narrower, in the usual font.
    expect(typed.words).toBeCloseTo(WORDS.length * typed.size * MONO_ADVANCE, 0)
    expect(plain.size).toBe(typed.size)
    expect(plain.words).toBeLessThan(typed.words - 5)
    // Each plate holds its words, with the same room round them.
    expect(room(typed)).toBeGreaterThan(0)
    expect(room(plain)).toBeCloseTo(room(typed), 0)
    expect(typed.plate).toBeGreaterThan(plain.plate + 5)
  })
}

test('a copy and a paste keep the monospace font of a label, and the field in which it is typed stands in that font', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await openApp(page)
  await openFile(page, MILL)
  await expect.poll(() => fontsSaid(page)).toEqual(['mono', null])
  await viewAtRest(page)
  const { typed, plain } = await bothLabels(page)

  /** The font family of the field after a press on a label and the key of Rename. */
  const familyOfField = async (label: LabelDrawn, line: string): Promise<string> => {
    await page.mouse.click(label.onPage.x, label.onPage.y)
    await expect.poll(() => ui<{ edgeIds: string[] }>(page, 'selection').then((pressed) => pressed.edgeIds)).toEqual([line])
    await page.keyboard.press('Shift+Enter')
    await expect(page.getByTestId('label-editor').locator('textarea')).toBeFocused()
    await settled(page)
    const family = await page.evaluate(() => getComputedStyle(document.querySelector<HTMLElement>('[data-testid="label-editor"] textarea')!).fontFamily)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('label-editor')).toBeHidden()
    return family
  }
  expect(await familyOfField(typed, 'typed')).toContain('DejaVu Sans Mono')
  expect(await familyOfField(plain, 'plain')).not.toContain('Mono')

  // The two shapes of the connector in the monospace font, copied and pasted: the new connector says the font too.
  const [saw, kiln] = [await shapeOnPage(page, 'saw'), await shapeOnPage(page, 'kiln')]
  await page.mouse.click(saw.x, saw.y)
  await page.keyboard.down('Shift')
  await page.mouse.click(kiln.x, kiln.y)
  await page.keyboard.up('Shift')
  expect((await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds.sort()).toEqual(['kiln', 'saw'])
  await page.keyboard.press('ControlOrMeta+c')
  await page.keyboard.press('ControlOrMeta+v')
  await expect.poll(() => fontsSaid(page).then((fonts) => fonts.sort())).toEqual(['mono', 'mono', null])
})
