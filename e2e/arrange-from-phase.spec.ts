import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, drawnAt, handle, onPage, openApp, viewAtRest } from './helpers.ts'

/**
 * "Arrange the shapes" and "Arrange this layer" with a later phase shown: the shapes that are seen are arranged,
 * each in the zone that it is seen in, from that phase on, and the first phase draws all of it as it did. On the
 * example "Ticket to pull request in three phases", south of whose line this file lays a dock (a zone) on a layer
 * of its own with a keg and a tub in it, joined by a connector, and a vat beside it. Under "Pilot" the dock is
 * pulled wider by its corner until it holds the vat, and the three are arranged. With a real pointer and real
 * keys; what the stage draws is read from the scene.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=ticket-in-three-phases&view=phases&mode=2d'
const [DOCK, KEG, TUB, VAT] = ['dock', 'keg', 'tub', 'vat']
const SHAPES = [KEG, TUB, VAT]
const HOME = { [DOCK]: { x: 0, z: 520 }, [KEG]: { x: -110, z: 470 }, [TUB]: { x: 70, z: 580 }, [VAT]: { x: 350, z: 530 } }
const [WIDTH, DEPTH] = [420, 320]
const CORNER = 'resize:se'

type Place = { x: number; z: number }
type Entry = { from: string; position?: Place; size?: { width?: number; depth?: number } }
const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
const stepsOfUndo = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)
const laterOf = (page: Page, id: string) => page.evaluate((shape) => (window.__app.useDoc.getState().doc.nodes[shape] as unknown as { later?: Entry[] }).later ?? [], id)
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
/** The connector from the keg to the tub as the file has it, as text. */
const lineInFile = (page: Page) => page.evaluate(([from, to]) => JSON.stringify(Object.values(window.__app.useDoc.getState().doc.edges as unknown as Record<string, { source: { nodeId: string }; target: { nodeId: string } }>).find((edge) => edge.source.nodeId === from && edge.target.nodeId === to)), [KEG, TUB])
const selected = (page: Page) => page.evaluate(() => [...window.__app.useUI.getState().selection.nodeIds].sort())
const drawn = async (page: Page): Promise<Record<string, Place | null>> => Object.fromEntries(await Promise.all([DOCK, ...SHAPES].map(async (id) => [id, await drawnAt(page, id)])))

async function show(page: Page, name: string): Promise<void> {
  await phase(page, name).click()
  await expect(phase(page, name)).toBeChecked()
  await viewAtRest(page)
}

/** Lays the dock, its three shapes and the connector on a new layer, south of the line, with the first phase shown; that layer is then the one in hand. The roadmap under the stage is put away, so that the stage has room. */
async function layTheDock(page: Page): Promise<void> {
  await show(page, 'Today')
  await page.getByTestId('phases-dock-hide').click()
  await page.evaluate(
    ([home, dock, width, depth, from, to]) => {
      const store = window.__app.useDoc.getState() as unknown as { addLayer(opts: { name: string }): string; addNode(shape: object): void; addEdge(line: object): void }
      const layerId = store.addLayer({ name: 'Dock' })
      for (const [id, at] of Object.entries(home)) store.addNode({ id, layerId, kind: id === dock ? 'zone' : 'box', ...at, label: id, ...(id === dock ? { size: { width, depth } } : {}) })
      store.addEdge({ source: from, target: to })
      ;(window.__app.useUI.getState() as unknown as { setActiveLayer(id: string): void }).setActiveLayer(layerId)
      void window.__app.runCommand('view.fit')
    },
    [HOME, DOCK, WIDTH, DEPTH, KEG, TUB] as const,
  )
  await viewAtRest(page)
  await page.keyboard.press('Escape')
}

/** The dock as the stage draws it under the phase shown: the west and the east side of its frame. */
async function dockSides(page: Page): Promise<{ west: number; east: number }> {
  const [at, [entry]] = [(await drawnAt(page, DOCK))!, await laterOf(page, DOCK)]
  const width = entry?.size?.width ?? WIDTH
  return { west: at.x - width / 2, east: at.x + width / 2 }
}

/** Opens the list of commands with its key, types the title and runs the row that leads. */
async function runFromTheList(page: Page, title: string, command: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(title)
  await expect(page.getByRole('listbox', { name: 'Commands' }).getByRole('option').first()).toHaveAttribute('data-command', command)
  await page.keyboard.press('Enter')
}

test('Arrange the shapes and Arrange this layer under a later phase arrange what is seen, each shape in the zone it is seen in, from that phase on; the first phase keeps all of it', async ({ page }, testInfo) => {
  test.slow()
  const errors = await openApp(page, EXAMPLE)
  await layTheDock(page)
  await show(page, 'Pilot')

  // The dock is picked by its border and pulled wider by its south-east corner until it holds the vat.
  const border = await onPage(page, { x: HOME[DOCK].x - WIDTH / 2, z: HOME[DOCK].z })
  await page.mouse.click(border.x, border.y)
  await expect.poll(() => selected(page)).toEqual([DOCK])
  await expect.poll(() => handle(page, CORNER)).not.toBeNull()
  const corner = (await handle(page, CORNER))!
  const reach = (await onPage(page, { x: HOME[VAT].x + 160, z: HOME[DOCK].z + DEPTH / 2 })).x
  await drag(page, corner, { x: reach, y: corner.y })
  await expect.poll(async () => (await dockSides(page)).east).toBeGreaterThan(HOME[VAT].x + 80)
  await expect.poll(() => drawn(page)).toMatchObject({ [KEG]: HOME[KEG], [TUB]: HOME[TUB], [VAT]: HOME[VAT] })
  await page.keyboard.press('Escape')

  // The three shapes that "Pilot" draws in the dock, picked with the pointer.
  for (const [at, id] of SHAPES.entries()) {
    const spot = await onPage(page, HOME[id])
    if (at > 0) await page.keyboard.down('Shift')
    await page.mouse.click(spot.x, spot.y)
    if (at > 0) await page.keyboard.up('Shift')
  }
  await expect.poll(() => selected(page)).toEqual([...SHAPES].sort())

  /** After a press: every shape has moved and stands in the dock as "Pilot" draws it, in one step of Undo. Answers where they stand. */
  const arrangedInTheDock = async (steps: number, from: Record<string, Place | null>): Promise<Record<string, Place | null>> => {
    await expect.poll(() => stepsOfUndo(page)).toBe(steps + 1)
    await viewAtRest(page)
    const [now, sides] = [await drawn(page), await dockSides(page)]
    for (const id of SHAPES) {
      expect(now[id], id).not.toEqual(from[id])
      expect(now[id]!.x, id).toBeGreaterThan(sides.west)
      expect(now[id]!.x, id).toBeLessThan(sides.east)
      expect(Math.abs(now[id]!.z - now[DOCK]!.z), id).toBeLessThan(DEPTH / 2)
    }
    expect(now[DOCK]).toEqual(from[DOCK])
    return now
  }
  const firstPhaseIsAsItWas = async (): Promise<void> => {
    await show(page, 'Today')
    await expect.poll(() => drawn(page)).toEqual(HOME)
  }

  // Arrange the shapes, from the list of commands by the keys.
  const [steps, before, line] = [await stepsOfUndo(page), await drawn(page), await lineInFile(page)]
  await runFromTheList(page, 'Arrange the shapes left to right', 'arrange.shapes.right')
  const arranged = await arrangedInTheDock(steps, before)
  await expect(statusLine(page)).toContainText('moved from “Pilot” on')
  // The connector is of the first phase too: the file keeps it to the letter, and the stage works its route out.
  expect(await lineInFile(page)).toBe(line)
  // The pictures show the drawing with nothing selected and the message gone.
  await page.keyboard.press('Escape')
  await expect(page.getByText('Arranged 3 shapes', { exact: false })).toHaveCount(0, { timeout: 20_000 })
  await page.screenshot({ path: testInfo.outputPath('arranged-later-phase.png') })
  await firstPhaseIsAsItWas()
  await page.screenshot({ path: testInfo.outputPath('arranged-first-phase.png') })
  await show(page, 'Pilot')
  await expect.poll(() => drawn(page)).toEqual(arranged)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => drawn(page)).toEqual(before)
  expect(await stepsOfUndo(page)).toBe(steps)

  // Arrange this layer, the other way: the dock's layer is the one in hand, and nothing is selected.
  await runFromTheList(page, 'Arrange this layer top to bottom', 'arrange.layer.down')
  const again = await arrangedInTheDock(steps, before)
  expect(again).not.toEqual(arranged)
  expect(await lineInFile(page)).toBe(line)
  await firstPhaseIsAsItWas()
  await show(page, 'Pilot')
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => drawn(page)).toEqual(before)
  expect(errors).toEqual([])
})
