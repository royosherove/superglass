import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, drawnAt, handle, layerCount, nodePosition, onPage, openApp, settled, viewAtRest } from './helpers.ts'

/**
 * A zone with a later phase shown: a drag by its body, an arrow key and a pull on a corner of its frame count
 * from that phase on, the zone carries the shapes that the phase draws in it, and the first phase draws the zone
 * and its shapes where and as they were. On the example "Ticket to pull request in three phases", south of whose
 * line this file lays a yard (a zone) with a crate of the first phase, a pallet that comes in with "Pilot" and a
 * hut outside it. A copy and a move to the layer above take with the yard the shapes that the phase shown draws
 * in it, and so does Shift and a drag of the yard up the screen in the 3D view. With a real pointer and real
 * keys; what the stage draws is read from the scene.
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

/** Under "Pilot", in the flat view, the hut is dragged into the yard and the crate out of it: both count from "Pilot" on. */
async function hutInCrateOut(page: Page): Promise<void> {
  await drag(page, await onPage(page, HOME[HUT]), await onPage(page, { x: HOME[YARD].x, z: HOME[YARD].z + 80 }))
  await expect.poll(async () => Math.abs((await drawnAt(page, HUT))!.x - HOME[YARD].x)).toBeLessThan(WIDTH / 2 - 60)
  await page.keyboard.press('Escape')
  await drag(page, await onPage(page, HOME[CRATE]), await onPage(page, { x: HOME[YARD].x - WIDTH / 2 - 200, z: HOME[YARD].z }))
  await expect.poll(async () => (await drawnAt(page, CRATE))!.x).toBeLessThan(HOME[YARD].x - WIDTH / 2 - 60)
  expect((await laterOf(page, HUT)).length).toBe(1)
  expect((await laterOf(page, CRATE)).length).toBe(1)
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

test('a copy and a move to the layer above take with the yard what the phase shown draws in it: under a later phase and under the first', async ({ page }, testInfo) => {
  test.slow()
  const errors = await openApp(page, EXAMPLE)
  await layTheYard(page)
  const OURS = [YARD, CRATE, PALLET, HUT]
  const known = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))
  /** The names of the shapes that came since the yard was laid, in their order by name: a copy bears the name of its original. */
  const copies = () => page.evaluate((before) => Object.values(window.__app.useDoc.getState().doc.nodes as unknown as Record<string, { id: string; label: string }>).flatMap((shape) => (before.includes(shape.id) ? [] : [shape.label])).sort(), known)
  const layers = (): Promise<Record<string, string>> => page.evaluate((ids) => Object.fromEntries(ids.map((id) => [id, (window.__app.useDoc.getState().doc.nodes[id] as unknown as { layerId: string }).layerId])), OURS)
  const pickTheYard = async (): Promise<void> => {
    await page.keyboard.press('Escape')
    const border = await onPage(page, { x: HOME[YARD].x - WIDTH / 2, z: HOME[YARD].z })
    await page.mouse.click(border.x, border.y)
    await expect.poll(() => selected(page)).toEqual([YARD])
  }
  /** Copy, then Paste on a free place south of the yard: the names of the copies. Then one Undo takes the copies away. */
  const copied = async (picture?: string): Promise<string[]> => {
    await pickTheYard()
    await page.keyboard.press('ControlOrMeta+c')
    const free = await onPage(page, { x: HOME[YARD].x, z: HOME[YARD].z + 330 })
    await page.mouse.move(free.x, free.y)
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(async () => (await copies()).length).toBeGreaterThan(0)
    const names = await copies()
    await viewAtRest(page)
    if (picture) await page.screenshot({ path: testInfo.outputPath(`${picture}.png`) })
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(copies).toEqual([])
    return names
  }
  /** The key that sends the selection one layer up: which of the four went. Then one Undo puts them back. */
  const sentUp = async (picture?: string): Promise<string[]> => {
    await pickTheYard()
    const [steps, from] = [await stepsOfUndo(page), await layers()]
    await page.keyboard.press('Shift+BracketRight')
    await expect.poll(async () => (await layers())[YARD]).not.toBe(from[YARD])
    const to = await layers()
    expect(await stepsOfUndo(page)).toBe(steps + 1)
    await viewAtRest(page)
    if (picture) await page.screenshot({ path: testInfo.outputPath(`${picture}.png`) })
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(layers).toEqual(from)
    return OURS.filter((id) => to[id] !== from[id])
  }

  await hutInCrateOut(page)

  expect(await copied('pasted')).toEqual([HUT, PALLET, YARD])
  expect(await sentUp('sent-up')).toEqual([YARD, PALLET, HUT])

  // Under "Today" the crate stands in the yard and the hut outside it, as the file has them. The pallet comes in
  // with "Pilot": the stage does not draw it, so no copy takes it, and it goes to the layer of its yard.
  await show(page, 'Today')
  expect(await copied()).toEqual([CRATE, YARD])
  expect(await sentUp()).toEqual([YARD, CRATE, PALLET])
  expect(errors).toEqual([])
})

/** How far up the page the pointer goes for one layer, in pixels (as e2e/layer-drag.spec.ts walks it). */
const ONE_LAYER_PX = 70

type Reach = { west: number; east: number; north: number; south: number }

/** The outlines that a carry in hand draws for its shapes: how far each reaches on its sheet, the widest first. */
const carryOutlines = (page: Page): Promise<Reach[]> =>
  page.evaluate(() => {
    type Drawn = { name: string; geometry: { attributes: { instanceStart: { data: { array: ArrayLike<number> } } } } }
    const found: Reach[] = []
    ;(window.__app.bridge.root!.scene as unknown as { traverse(visit: (o: Drawn) => void): void }).traverse((o) => {
      if (o.name !== 'carry-outline') return
      const ends = Array.from(o.geometry.attributes.instanceStart.data.array)
      const xs = ends.filter((_, at) => at % 3 === 0)
      const zs = ends.filter((_, at) => at % 3 === 2)
      found.push({ west: Math.min(...xs), east: Math.max(...xs), north: Math.min(...zs), south: Math.max(...zs) })
    })
    return found.sort((a, b) => b.east - b.west - (a.east - a.west))
  })

test('Shift and a drag of the yard up the screen in the 3D view takes to the layer above what the phase shown draws in it', async ({ page }, testInfo) => {
  test.slow()
  const errors = await openApp(page, EXAMPLE)
  await layTheYard(page)
  await hutInCrateOut(page)
  const OURS = [YARD, CRATE, PALLET, HUT]
  const layers = (): Promise<Record<string, string>> => page.evaluate((ids) => Object.fromEntries(ids.map((id) => [id, (window.__app.useDoc.getState().doc.nodes[id] as unknown as { layerId: string }).layerId])), OURS)
  const words = page.getByTestId('layer-carry-says')
  /** What each carry was seen to do, in numbers, beside its pictures. */
  const seen: object[] = []

  // The roadmap under the stage is put away, so that the stage has room for the layer above the line.
  await page.getByTestId('phases-dock-hide').click()
  await page.evaluate(() => void window.__app.runCommand('view.3d'))
  await page.evaluate(() => void window.__app.runCommand('view.fit'))
  await viewAtRest(page)

  /**
   * The yard alone is selected by a click on its border and pressed with Shift held on a place of its body where
   * no shape stands in either phase (on its border a press takes a handle of its frame); the pointer walks up the
   * page, one layer's way, until the words of the carry stand. The button and Shift stay down.
   */
  const carryTheYardUp = async (): Promise<void> => {
    await page.keyboard.press('Escape')
    const border = await onPage(page, { x: HOME[YARD].x - WIDTH / 2, z: HOME[YARD].z })
    await page.mouse.click(border.x, border.y)
    await expect.poll(() => selected(page)).toEqual([YARD])
    await page.waitForTimeout(300)
    const body = await onPage(page, { x: HOME[YARD].x, z: HOME[YARD].z - 60 })
    await page.keyboard.down('Shift')
    await page.mouse.move(body.x, body.y)
    await page.mouse.down()
    await page.mouse.move(body.x, body.y - ONE_LAYER_PX, { steps: 14 })
    await expect(words).toBeVisible()
  }
  /** The outlines of the carry in hand, once their count stands still. */
  const outlinesHeld = async (count: number): Promise<Reach[]> => {
    await expect.poll(async () => (await carryOutlines(page)).length).toBe(count)
    await settled(page)
    const outlines = await carryOutlines(page)
    expect(outlines).toHaveLength(count)
    return outlines
  }
  /** The button is let go: which of the four went to another layer, and whether they stand on one layer that was made for them. Then one Undo puts them back. */
  const letGo = async (phase: string, outlines: Reach[], picture?: string): Promise<string[]> => {
    const [steps, from, floors, said] = [await stepsOfUndo(page), await layers(), await layerCount(page), (await words.innerText()).split('\n')]
    await page.mouse.up()
    await page.keyboard.up('Shift')
    await expect.poll(async () => (await layers())[YARD]).not.toBe(from[YARD])
    const to = await layers()
    const went = OURS.filter((id) => to[id] !== from[id])
    expect(new Set(went.map((id) => to[id])).size).toBe(1)
    expect(await layerCount(page)).toBe(floors + 1)
    expect(await stepsOfUndo(page)).toBe(steps + 1)
    // The sentence after the landing counts what the words counted before it.
    const sentence = await page.evaluate(() => (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.at(-1)?.message ?? '')
    expect(sentence).toContain(`${went.length} shapes`)
    await viewAtRest(page)
    if (picture) await page.screenshot({ path: testInfo.outputPath(`${picture}.png`) })
    seen.push({ phase, went, outlines, said, longestLine: Math.max(...said.map((line) => line.length)), sentence })
    writeFileSync(testInfo.outputPath('carried.json'), JSON.stringify(seen, null, 1))
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(layers).toEqual(from)
    expect(await layerCount(page)).toBe(floors)
    return went
  }

  // Under "Pilot" the stage draws the pallet and the hut in the yard and the crate beside it.
  await carryTheYardUp()
  await expect(words).toContainText('3 shapes')
  const [yard, ...others] = await outlinesHeld(3)
  expect(Math.round(yard.east - yard.west)).toBe(WIDTH)
  for (const inside of others) {
    expect(inside.west).toBeGreaterThan(yard.west)
    expect(inside.east).toBeLessThan(yard.east)
    expect(inside.north).toBeGreaterThan(yard.north)
    expect(inside.south).toBeLessThan(yard.south)
  }
  await page.screenshot({ path: testInfo.outputPath('carry-held.png') })
  expect(await letGo('Pilot', [yard, ...others], 'carry-landed')).toEqual([YARD, PALLET, HUT])

  // Under "Today" the crate stands in the yard and the hut beside it, as the file has them. The stage does not
  // draw the pallet there, so it has no outline, and it goes along with the yard as it does with the keys.
  await show(page, 'Today')
  await carryTheYardUp()
  await expect(words).toContainText('3 shapes')
  expect(await letGo('Today', await outlinesHeld(2))).toEqual([YARD, CRATE, PALLET])
  expect(errors).toEqual([])
})

test('with the first phase shown the yard dragged by its body takes the pallet that comes in later; the second phase draws the pallet in the yard as far from its middle as before, and one Undo puts all back', async ({ page }, testInfo) => {
  test.slow()
  const errors = await openApp(page, EXAMPLE)
  await layTheYard(page)
  await show(page, 'Today')
  await expect.poll(() => drawn(page)).toEqual({ ...HOME, [PALLET]: null })
  const inFile = async (): Promise<Record<string, Place | null>> => Object.fromEntries(await Promise.all([YARD, CRATE, PALLET, HUT].map(async (id) => [id, await nodePosition(page, id)])))

  // The yard is picked by its border and dragged by its body, pressed well clear of what stands in it.
  const border = await onPage(page, { x: HOME[YARD].x - WIDTH / 2, z: HOME[YARD].z })
  await page.mouse.click(border.x, border.y)
  await expect.poll(() => selected(page)).toEqual([YARD])
  const steps = await stepsOfUndo(page)
  await drag(page, await onPage(page, { x: HOME[YARD].x, z: HOME[YARD].z + 90 }), await onPage(page, { x: HOME[YARD].x - 120, z: HOME[YARD].z + 90 + 60 }))
  const went = { x: (await drawnAt(page, YARD))!.x - HOME[YARD].x, z: (await drawnAt(page, YARD))!.z - HOME[YARD].z }
  expect(went.x).toBeLessThan(-60)
  expect(await inFile()).toEqual(moved(went, [YARD, CRATE, PALLET]))
  expect(await stepsOfUndo(page)).toBe(steps + 1)

  await show(page, 'Pilot')
  await expect.poll(() => drawn(page)).toEqual(moved(went, [YARD, CRATE, PALLET]))
  await page.screenshot({ path: testInfo.outputPath('second-phase-after-drag.png') })

  await show(page, 'Today')
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => inFile()).toEqual(HOME)
  expect(await stepsOfUndo(page)).toBe(steps)
  expect(errors).toEqual([])
})
