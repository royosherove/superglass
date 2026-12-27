import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MONO_ADVANCE } from '../src/look/mono.ts'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * The name of any shape in the monospace font, by the keys of a person: Select all, the list of commands,
 * "Monospace font". Every name of the drawing then stands in the font, the readable names of a small zoom too,
 * and one Undo gives the usual font back.
 */

/** A drawing written by hand: a box, a rounded box, a zone with two shapes in it, a person, an icon tile with its name under it, a text, and two connectors with labels. */
const HARBOUR = JSON.stringify({
  format: 'superglass',
  version: 1,
  id: 'd_harbour',
  name: 'Harbour',
  layers: [{ id: 'l_quay', name: 'Quay', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_quay',
  nodes: {
    desk: { layerId: 'l_quay', kind: 'box', label: 'Harbour desk', position: { x: 0, z: 0 } },
    hut: { layerId: 'l_quay', kind: 'roundedBox', label: 'Pilot hut', position: { x: 420, z: 0 } },
    yard: { layerId: 'l_quay', kind: 'zone', label: 'Outer yard', position: { x: 210, z: 420 }, size: { width: 760, height: 0, depth: 300 } },
    crane: { layerId: 'l_quay', kind: 'box', label: 'Crane nine', position: { x: 20, z: 440 } },
    shed: { layerId: 'l_quay', kind: 'roundedBox', label: 'Shed', position: { x: 400, z: 440 } },
    pilot: { layerId: 'l_quay', kind: 'person', label: 'Pilot', position: { x: 840, z: 0 } },
    gate: { layerId: 'l_quay', kind: 'art', concept: 'abstract-station-intake', art: 'tiles/abstract-station-intake', label: 'Gate', position: { x: 1160, z: 0 } },
    sign: { layerId: 'l_quay', kind: 'text', label: 'Tide 04:10', position: { x: 1160, z: 420 } },
  },
  edges: {
    rope: { source: { nodeId: 'desk' }, target: { nodeId: 'hut' }, label: 'hands 3 slips' },
    wire: { source: { nodeId: 'hut' }, target: { nodeId: 'pilot' }, label: 'calls at 6' },
  },
  views: [],
})

/** The shapes that bear a name: every one but the text, whose words are the shape. */
const NAMED = ['desk', 'hut', 'yard', 'crane', 'shed', 'pilot', 'gate']
const SHAPES = [...NAMED, 'sign']
const LINES = ['rope', 'wire']
/** The size of the letters of a readable name, in pixels, and the pixel that its block holds on each side of them. */
const LETTERS = 11
const PAD = 1

/** Opens a drawing's file as a person does: File, Open diagram, and the file in the chooser. */
async function openFile(page: Page, file: string): Promise<void> {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: /^Open diagram(?! in a new tab)/ }).click()
  await (await chooser).setFiles({ name: 'harbour.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file) })
}

/** The font that each shape and each connector of the open drawing says, in the order asked; null where it says none. */
const fontsSaid = (page: Page, ids: readonly string[]) =>
  page.evaluate((asked) => {
    const { nodes, edges } = window.__app.useDoc.getState().doc
    return asked.map((id) => {
      // While the drawing is not open yet none of the asked is there: say so, and the poll that asks goes on.
      const found = nodes[id] ?? edges[id]
      return found === undefined ? 'not there yet' : ((found.style.font as string | undefined) ?? null)
    })
  }, ids)
const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)

/** The font file of the own name of each shape as the text renderer of the stage has it; null where the stage draws no such text. */
const ownNames = (page: Page, labels: Record<string, string>) =>
  page.evaluate((asked) => {
    const { scene } = window.__app.bridge.root!
    return Object.entries(asked).map(([id, label]) => {
      let font: string | null = null
      scene.getObjectByName(`node:${id}`)?.traverse((object: unknown) => {
        const text = object as { text?: string; font?: string }
        if (text.text === label && typeof text.font === 'string') font = text.font
      })
      return font
    })
  }, labels)

interface Readable {
  id: string
  lines: string[]
  /** The font that the plate of the name says, and how wide its block is on the stage, in pixels. */
  font: string | null
  width: number
}

/** Every readable name that is whole on the stage now. */
const readableNames = (page: Page, ids: readonly string[]): Promise<Readable[]> =>
  page.evaluate((asked) => {
    const names = window.__app.bridge.root!.scene.getObjectByName('shape-names')
    const found: Readable[] = []
    for (const id of asked) {
      const plate = names?.getObjectByName(`name:${id}`)
      if (!plate?.visible || !(plate.userData.shown >= 1)) continue
      found.push({ id, lines: [...(plate.userData.lines as string[])], font: (plate.userData.font as string | undefined) ?? null, width: (plate.userData.box as { width: number }).width })
    }
    return found
  }, ids)

/** Zooms out, a step at a time, until some names are painted readable and stand still. */
async function zoomedOutToReadable(page: Page): Promise<Readable[]> {
  for (let step = 0; step < 12; step++) {
    await page.evaluate(() => window.__app.runCommand('view.zoomOut'))
    await viewAtRest(page)
    if ((await readableNames(page, NAMED)).length >= 3) break
  }
  let last = -1
  await expect
    .poll(async () => {
      const now = (await readableNames(page, NAMED)).length
      const still = now === last && now >= 3
      last = now
      return still
    })
    .toBe(true)
  return readableNames(page, NAMED)
}

test('Select all and "Monospace font" set every name of the drawing in the font, the readable names of a small zoom too, and one Undo gives the usual font back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page)
  await openFile(page, HARBOUR)
  await expect.poll(() => fontsSaid(page, SHAPES)).toEqual(SHAPES.map(() => null))
  await viewAtRest(page)
  const labels = { desk: 'Harbour desk', hut: 'Pilot hut', crane: 'Crane nine', shed: 'Shed', pilot: 'Pilot' }
  await expect.poll(async () => (await ownNames(page, labels)).every((font) => font !== null && !/DejaVuSansMono/.test(font))).toBe(true)

  // Select all by the chord of the app, then the list of commands, "mono" typed, and the row that leads.
  const before = await steps(page)
  await page.locator('canvas').first().click({ position: { x: 20, y: 20 } })
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('mono')
  await expect(page.locator('.palette__row[aria-selected="true"]')).toContainText('Monospace font')
  await page.keyboard.press('Enter')
  await expect.poll(() => fontsSaid(page, [...SHAPES, ...LINES])).toEqual([...SHAPES, ...LINES].map(() => 'mono'))
  expect(await steps(page)).toBe(before + 1)

  // The own name of each shape is drawn by the file of the font.
  await expect.poll(async () => (await ownNames(page, labels)).every((font) => font !== null && /DejaVuSansMono/.test(font))).toBe(true)

  // Zoomed out: each readable name says the font, and its block is as wide as the letters of its longest line.
  const readable = await zoomedOutToReadable(page)
  expect(readable.length).toBeGreaterThanOrEqual(3)
  for (const name of readable) {
    expect(name.font, name.id).toBe('mono')
    const longest = Math.max(...name.lines.map((line) => [...line].length))
    expect(name.width, `${name.id}: ${name.lines.join(' / ')}`).toBe(Math.ceil(longest * MONO_ADVANCE * LETTERS + PAD * 2))
  }

  // One Undo by the chord of the app: the usual font on every shape and connector, and the readable names follow.
  await page.keyboard.press('ControlOrMeta+Z')
  await expect.poll(() => fontsSaid(page, [...SHAPES, ...LINES])).toEqual([...SHAPES, ...LINES].map(() => null))
  expect(await steps(page)).toBe(before)
  await expect.poll(async () => (await readableNames(page, NAMED)).every((name) => name.font === null)).toBe(true)
  const usual = await readableNames(page, NAMED)
  for (const name of usual) {
    const inFont = readable.find((one) => one.id === name.id)
    if (inFont && inFont.lines.join() === name.lines.join()) expect(name.width, name.id).toBeLessThan(inFont.width)
  }
  expect(errors).toEqual([])
})
