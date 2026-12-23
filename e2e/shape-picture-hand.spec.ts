import { deflateSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * A person fills shapes with a picture: by a right click on selected plain shapes (More, Fill with a picture…) and
 * by the command of the same words in the list of commands. The file chooser takes one made PNG; the tops of the
 * selected plain shapes show it, the drawing holds one entry for it, and one Undo takes it off them all. An icon
 * shape draws no picture on its top: its menu has no such row. The page of these cases has no Superglass server.
 */

/** The sum that closes a part of a PNG. */
function sumOf(bytes: Buffer): number {
  let sum = 0xffffffff
  for (const byte of bytes) {
    sum ^= byte
    for (let bit = 0; bit < 8; bit++) sum = sum & 1 ? (sum >>> 1) ^ 0xedb88320 : sum >>> 1
  }
  return (sum ^ 0xffffffff) >>> 0
}

/** One part of a PNG: its length, its name, what it holds and its sum. */
function part(name: string, holds: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(holds.length)
  const named = Buffer.concat([Buffer.from(name, 'latin1'), holds])
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(sumOf(named))
  return Buffer.concat([length, named, sum])
}

/** An opaque PNG of 24 by 24: bricks of one clay colour with pale joints. */
function madeBricks(): Buffer {
  const side = 24
  const rows: Buffer[] = []
  for (let y = 0; y < side; y++) {
    const row = Buffer.alloc(1 + side * 4)
    const shifted = Math.floor(y / 12) % 2 === 0 ? 0 : 12
    for (let x = 0; x < side; x++) row.set(y % 12 < 2 || (x + shifted) % 24 < 2 ? [236, 226, 208, 255] : [176, 84, 52, 255], 1 + x * 4)
    rows.push(row)
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(side, 0)
  head.writeUInt32BE(side, 4)
  head.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), part('IHDR', head), part('IDAT', deflateSync(Buffer.concat(rows))), part('IEND', Buffer.alloc(0))])
}

/** The shapes of the drawing: two plain ones, which draw a picture on their top, and an icon shape, which draws none. */
const LAID = [
  { id: 'kiln-wall', kind: 'box' },
  { id: 'kiln-door', kind: 'ellipse' },
  { id: 'kiln-sign', kind: 'art', art: 'tiles/planning' },
] as const
const PLAIN = ['kiln-wall', 'kiln-door']

/** The open drawing holds the shapes of `LAID` alone, in a row, none of them with a picture, and the view has come to rest on them. */
async function layShapes(page: Page): Promise<void> {
  await page.evaluate((laid) => {
    type Shape = Record<string, unknown> & { position: { x: number; y: number; z: number } }
    const { useDoc, runCommand } = window.__app as unknown as { useDoc: { setState: (change: (state: { doc: { nodes: Record<string, Shape> } }) => object) => void }; runCommand: (id: string) => void }
    useDoc.setState((state) => {
      const [like] = Object.values(state.doc.nodes)
      const nodes: Record<string, Shape> = {}
      laid.forEach((shape, at) => {
        nodes[shape.id] = { ...like, ...shape, label: '', rotation: 0, size: { width: 170, depth: 120, height: 24 }, position: { ...like.position, x: at * 260, z: 0 } }
      })
      return { doc: { ...state.doc, nodes, edges: {} } }
    })
    runCommand('view.fit')
  }, LAID)
  await viewAtRest(page)
}

/** What the open drawing says of the pictures of its shapes: the two words of each shape, the entries of its table, and its steps of history. */
interface Kept {
  words: Record<string, [string | null, number | null]>
  entries: string[]
  steps: number
}

const kept = (page: Page): Promise<Kept> =>
  page.evaluate(() => {
    type Shape = { style: { picture?: string; pictureTile?: number } }
    const state = window.__app.useDoc.getState() as unknown as { doc: { nodes: Record<string, Shape>; files?: Record<string, unknown> }; past: unknown[] }
    return {
      words: Object.fromEntries(Object.entries(state.doc.nodes).map(([id, shape]) => [id, [shape.style.picture ?? null, shape.style.pictureTile ?? null]])),
      entries: Object.keys(state.doc.files ?? {}),
      steps: state.past.length,
    }
  })

/** The shapes that show a picture on their top on the stage, by their ids. */
const faces = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    type Thing = { name: string; visible: boolean; traverse: (visit: (thing: Thing) => void) => void }
    const { scene } = window.__app.bridge.root as unknown as { scene: Thing }
    const shown: string[] = []
    scene.traverse((thing) => {
      if (!thing.name.startsWith('node:')) return
      thing.traverse((piece) => {
        if (piece.name === 'shape-face' && piece.visible) shown.push(thing.name.slice('node:'.length))
      })
    })
    return shown.sort()
  })

const menuRow = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })
const FILL = 'Fill with a picture…'
/** What a listener hears of the two controls of the row Picture of the Design tab. */
const TILE_OF_SHAPES = 'Tile size of the picture on the selected shapes'
const REMOVE_FROM_SHAPES = 'Remove the picture from the selected shapes'

/** Selects these shapes by clicks on them, the second and every later one with Shift held. */
async function selectByClicks(page: Page, ids: readonly string[]): Promise<void> {
  for (const [at, id] of ids.entries()) {
    const { x, y } = await shapeOnPage(page, id)
    if (at > 0) await page.keyboard.down('Shift')
    await page.mouse.click(x, y)
    if (at > 0) await page.keyboard.up('Shift')
  }
  await expect.poll(() => page.evaluate(() => [...window.__app.useUI.getState().selection.nodeIds].sort())).toEqual([...ids].sort())
}

/** Right-clicks a shape and opens "More" of its menu: the row "Move to layer" of every shape shows there. */
async function moreOf(page: Page, id: string): Promise<void> {
  const { x, y } = await shapeOnPage(page, id)
  await page.mouse.click(x, y, { button: 'right' })
  await menuRow(page, 'More').click()
  await expect(menuRow(page, 'Move to layer')).toBeVisible()
}

test('a right click on two selected plain shapes, More, Fill with a picture…: the chosen PNG shows on both tops as one entry, and one Undo takes it off both', async ({ page }) => {
  await openApp(page)
  await layShapes(page)
  await selectByClicks(page, PLAIN)
  const before = await kept(page)
  expect(await faces(page)).toEqual([])

  await moreOf(page, 'kiln-wall')
  const chooser = page.waitForEvent('filechooser')
  await menuRow(page, FILL).click()
  const opened = await chooser
  expect(opened.isMultiple()).toBe(false)
  await opened.setFiles({ name: 'clay-bricks.png', mimeType: 'image/png', buffer: madeBricks() })

  await expect.poll(async () => (await kept(page)).words['kiln-wall'][0]).not.toBeNull()
  const after = await kept(page)
  expect(after.entries).toHaveLength(before.entries.length + 1)
  const [id] = after.entries.filter((entry) => !before.entries.includes(entry))
  expect(after.words).toEqual({ 'kiln-wall': [id, 40], 'kiln-door': [id, 40], 'kiln-sign': [null, null] })
  expect(after.steps).toBe(before.steps + 1)
  await expect.poll(() => faces(page)).toEqual([...PLAIN].sort())

  await page.evaluate(() => window.__app.runCommand('edit.undo'))
  await expect.poll(() => faces(page)).toEqual([])
  expect(await kept(page)).toEqual(before)
})

test('the command "Fill with a picture…" of the list of commands lays the chosen PNG on the selected plain shapes in one step, and the row Picture of the Design tab sets its tile and removes it', async ({ page }) => {
  await openApp(page)
  await layShapes(page)
  await selectByClicks(page, PLAIN)
  const before = await kept(page)

  // The wait for the chooser starts before the list is opened: once a later look at the page has answered, the
  // test tool is set to catch the chooser that Enter opens.
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.press('ControlOrMeta+K')
  await page.keyboard.type('fill with a picture')
  await expect(page.getByRole('option', { name: /Fill with a picture…/ }).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await (await chooser).setFiles({ name: 'clay-bricks.png', mimeType: 'image/png', buffer: madeBricks() })

  await expect.poll(() => faces(page)).toEqual([...PLAIN].sort())
  const after = await kept(page)
  expect(after.entries).toHaveLength(before.entries.length + 1)
  expect(after.steps).toBe(before.steps + 1)
  expect(after.words['kiln-sign']).toEqual([null, null])

  // The row Picture of the Design tab stands under Fill while the selected shapes name the picture: the name of
  // its file, the width of a tile, and Remove.
  const [id] = after.entries.filter((entry) => !before.entries.includes(entry))
  await page.getByRole('tab', { name: 'Design' }).click()
  const bar = page.getByTestId('inspector')
  // The colours of a shape that does work in a run stand under the folds "More" and "Look" of the right bar.
  await bar.getByRole('button', { name: 'More', exact: true }).click()
  await bar.getByRole('button', { name: 'Look', exact: true }).first().click()
  const width = bar.getByRole('spinbutton', { name: TILE_OF_SHAPES })
  // The name is the one of the entry: the door of a picture names the file by the kind that it keeps.
  const name = bar.getByText(/^clay-bricks\.\w+$/)
  await expect(name).toBeVisible()
  await expect(width).toHaveValue('40')

  await width.fill('60')
  await width.press('Enter')
  await expect.poll(async () => (await kept(page)).words).toEqual({ 'kiln-wall': [id, 60], 'kiln-door': [id, 60], 'kiln-sign': [null, null] })
  expect((await kept(page)).steps).toBe(after.steps + 1)

  await bar.getByRole('button', { name: REMOVE_FROM_SHAPES }).click()
  await expect.poll(() => faces(page)).toEqual([])
  expect(await kept(page)).toEqual({ ...before, entries: after.entries, steps: after.steps + 2 })
  await expect(name).toHaveCount(0)
  await expect(width).toHaveCount(0)
})

test('an icon shape alone has no row "Fill with a picture…" under More', async ({ page }) => {
  await openApp(page)
  await layShapes(page)
  await selectByClicks(page, ['kiln-sign'])
  await moreOf(page, 'kiln-sign')
  await expect(menuRow(page, FILL)).toHaveCount(0)
  await page.keyboard.press('Escape')

  await selectByClicks(page, ['kiln-wall'])
  await moreOf(page, 'kiln-wall')
  await expect(menuRow(page, FILL)).toBeVisible()
})
