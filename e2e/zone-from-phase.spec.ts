import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, drawnAt, handle, nodePosition, onPage, openApp, viewAtRest } from './helpers.ts'

/**
 * A zone with a later phase shown: a drag by its body, an arrow key and a pull on a corner of its frame count
 * from that phase on, the zone carries the shapes that the phase draws in it, and the first phase draws the zone
 * and its shapes where and as they were. On the example "Ticket to pull request in three phases", south of whose
 * line this file lays a yard (a zone) with a crate of the first phase, a pallet that comes in with "Pilot" and a
 * hut outside it. With a real pointer and real keys; what the stage draws is read from the scene.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=ticket-in-three-phases&view=phases&mode=2d'
const [YARD, CRATE, PALLET, HUT] = ['yard', 'crate', 'pallet', 'hut']
const HOME = { [YARD]: { x: 0, z: 480 }, [CRATE]: { x: -140, z: 480 }, [PALLET]: { x: 140, z: 480 }, [HUT]: { x: 520, z: 480 } }
const WIDTH = 560
const CORNER = 'resize:se'

type Place = { x: number; z: number }
type Entry = { from: string; position?: Place; size?: { width?: number; depth?: number } }
const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
const stepsOfUndo = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)
const laterOf = (page: Page, id: string) => page.evaluate((shape) => (window.__app.useDoc.getState().doc.nodes[shape] as unknown as { later?: Entry[] }).later ?? [], id)
const widthInFile = (page: Page) => page.evaluate((shape) => (window.__app.useDoc.getState().doc.nodes[shape] as unknown as { size: { width: number } }).size.width, YARD)
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)

async function show(page: Page, name: string): Promise<void> {
  await phase(page, name).click()
  await expect(phase(page, name)).toBeChecked()
  await viewAtRest(page)
}

/** Lays the yard and its shapes south of the line: the pallet is made with "Pilot" in hand, so it comes in with it. */
async function layTheYard(page: Page): Promise<void> {
  const lay = (ids: string[]) =>
    page.evaluate(
      ([made, home, yard, width]) => {
        const store = window.__app.useDoc.getState() as unknown as { doc: { nodes: Record<string, { layerId: string }> }; addNode(shape: object): void }
        const layerId = Object.values(store.doc.nodes)[0].layerId
        for (const id of made) store.addNode({ id, layerId, kind: id === yard ? 'zone' : 'box', ...home[id], label: id, ...(id === yard ? { size: { width, depth: 260 } } : {}) })
      },
      [ids, HOME, YARD, WIDTH] as const,
    )
  await show(page, 'Today')
  await lay([YARD, CRATE, HUT])
  await show(page, 'Pilot')
  await lay([PALLET])
  await page.evaluate(() => void window.__app.runCommand('view.fit'))
  await viewAtRest(page)
  await page.keyboard.press('Escape')
}

const drawn = async (page: Page): Promise<Record<string, Place | null>> => Object.fromEntries(await Promise.all([YARD, CRATE, PALLET, HUT].map(async (id) => [id, await drawnAt(page, id)])))
const moved = (by: Place, ids: string[]): Record<string, Place> => Object.fromEntries(Object.entries(HOME).map(([id, at]) => [id, ids.includes(id) ? { x: at.x + by.x, z: at.z + by.z } : at]))

test('a zone dragged, moved by an arrow key and pulled wider under a later phase counts from that phase on and carries its shapes; the first phase keeps all of it', async ({ page }, testInfo) => {
  test.slow()
  const errors = await openApp(page, EXAMPLE)
  await layTheYard(page)
  const pilot = await page.evaluate(() => window.__app.useDoc.getState().doc.phases![1].id)
  /** What each picture shows, in numbers, beside the picture: where the stage draws each shape, what the file says of later phases, and the status line. */
  const pictured: object[] = []
  const picture = async (name: string): Promise<void> => {
    await page.screenshot({ path: testInfo.outputPath(`${name}.png`) })
    pictured.push({ picture: name, drawn: await drawn(page), later: { [YARD]: await laterOf(page, YARD), [CRATE]: await laterOf(page, CRATE), [PALLET]: await laterOf(page, PALLET) }, status: await statusLine(page).textContent() })
    writeFileSync(testInfo.outputPath('pictured.json'), JSON.stringify(pictured, null, 1))
  }
  const firstPhaseIsAsItWas = async (): Promise<void> => {
    await show(page, 'Today')
    await expect.poll(() => drawn(page)).toEqual({ ...HOME, [PALLET]: null })
    expect(await widthInFile(page)).toBe(WIDTH)
    await show(page, 'Pilot')
  }

  // A zone is picked by its border; once it is the selection, its body moves it. The drag by the body: pressed
  // on an empty place of the yard, well clear of what stands in it.
  const border = await onPage(page, { x: HOME[YARD].x - WIDTH / 2, z: HOME[YARD].z })
  await page.mouse.click(border.x, border.y)
  await expect.poll(() => selected(page)).toEqual([YARD])
  const steps = await stepsOfUndo(page)
  const from = await onPage(page, { x: HOME[YARD].x, z: HOME[YARD].z + 90 })
  const to = await onPage(page, { x: HOME[YARD].x - 120, z: HOME[YARD].z + 90 + 60 })
  await drag(page, from, to)
  const went = { x: (await drawnAt(page, YARD))!.x - HOME[YARD].x, z: (await drawnAt(page, YARD))!.z - HOME[YARD].z }
  expect(went.x).toBeLessThan(-60)
  await expect.poll(() => drawn(page)).toEqual(moved(went, [YARD, CRATE, PALLET]))
  expect(await stepsOfUndo(page)).toBe(steps + 1)
  await expect(statusLine(page)).toContainText('moved from “Pilot” on')
  expect(await laterOf(page, YARD)).toEqual([{ from: pilot, position: moved(went, [YARD])[YARD] }])
  expect(await laterOf(page, CRATE)).toEqual([{ from: pilot, position: moved(went, [CRATE])[CRATE] }])
  expect(await laterOf(page, PALLET)).toEqual([])
  expect(await nodePosition(page, PALLET)).toEqual(moved(went, [PALLET])[PALLET])
  await firstPhaseIsAsItWas()

  // A second drag by the body takes the yard where the stage draws it now: pressed west of where the file has it.
  const there = (await drawn(page))[YARD]!
  expect(there.x - WIDTH / 2 + 30).toBeLessThan(HOME[YARD].x - WIDTH / 2)
  const again = await onPage(page, { x: there.x - WIDTH / 2 + 30, z: there.z + 90 })
  await drag(page, again, { x: again.x, y: again.y - 20 })
  await expect.poll(async () => (await drawnAt(page, YARD))!.z).toBeLessThan(there.z)
  expect(await selected(page)).toEqual([YARD])

  // An arrow key moves the yard, still the selection, one step further with its shapes.
  const before = await drawn(page)
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await drawnAt(page, YARD))!.x).toBeGreaterThan(before[YARD]!.x)
  const step = (await drawnAt(page, YARD))!.x - before[YARD]!.x
  await expect.poll(() => drawn(page)).toEqual({ ...before, [YARD]: { x: before[YARD]!.x + step, z: before[YARD]!.z }, [CRATE]: { x: before[CRATE]!.x + step, z: before[CRATE]!.z }, [PALLET]: { x: before[PALLET]!.x + step, z: before[PALLET]!.z } })
  await firstPhaseIsAsItWas()

  // A pull on the south-east corner of the frame: the yard is wider from "Pilot" on, and nothing in it moves.
  const inIt = await drawn(page)
  await expect.poll(() => handle(page, CORNER)).not.toBeNull()
  const corner = (await handle(page, CORNER))!
  await drag(page, corner, { x: corner.x + 80, y: corner.y })
  await expect.poll(async () => (await laterOf(page, YARD))[0]?.size?.width ?? 0).toBeGreaterThan(WIDTH)
  expect({ ...(await drawn(page)), [YARD]: null }).toEqual({ ...inIt, [YARD]: null })
  await expect(statusLine(page)).toContainText('from “Pilot” on')
  await picture('later-phase')
  await firstPhaseIsAsItWas()

  // The options of the yard say the line that the options of a shape say, with its button.
  const options = page.getByRole('dialog')
  // The pull on the south-east corner left the west side of the frame where it stood: a press on it picks the yard.
  const side = await onPage(page, { x: inIt[YARD]!.x - WIDTH / 2, z: inIt[YARD]!.z })
  await page.mouse.click(side.x, side.y)
  await expect.poll(() => selected(page)).toEqual([YARD])
  await page.keyboard.press('Enter')
  const tab = options.getByRole('tab', { name: 'About it' })
  await expect(async () => {
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 1_000 })
  }).toPass()
  await expect(options.locator('.ph-later__line p')).toHaveText(['From “Pilot” on: moved and resized.'])
  await expect(options.getByRole('button', { name: 'Take it back', exact: true })).toBeVisible()
  await picture('options')
  await page.keyboard.press('Escape')
  await expect(options).toHaveCount(0)
  await show(page, 'Today')
  await picture('first-phase')
  expect(errors).toEqual([])
})
