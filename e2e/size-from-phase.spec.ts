import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, handle, onDrawing, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'

/**
 * A size made by hand while a later phase is shown counts from that phase on: a pull on a corner of the frame,
 * Make taller and a number typed into Width. On the example "Ticket to pull request in three phases", in the
 * view "Phases", in both interfaces, with a real pointer and real keys. What the stage draws is read from where
 * the corner of the frame stands, on the page and from there on the drawing (the view may be framed anew when a
 * shape grows), and from the field "Width" of the options, which shows the size that the phase shown draws.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=ticket-in-three-phases&view=phases&mode=2d'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
/** A shape that "Today", the first phase, draws. */
const REVIEW = 'n_review'
const CORNER = 'resize:se'
/** How far the corner is pulled, on the page. */
const PULL = { x: 40, y: 30 }

interface Sized {
  width: number
  depth: number
  height: number
}

const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
const text = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const stepsOfUndo = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)
/** The size that the file says the shape starts with, and the size that it says of the one later phase that it names: none where it names none. */
const inFile = (page: Page) =>
  page.evaluate((id) => {
    const { size, later } = window.__app.useDoc.getState().doc.nodes[id] as unknown as { size: Sized; later?: Array<{ size?: Partial<Sized> }> }
    return { starts: { ...size }, later: { ...later?.[0]?.size } }
  }, REVIEW)

/** A press on a phase, and the stage at rest after it. */
async function show(page: Page, name: string): Promise<void> {
  await phase(page, name).click()
  await expect(phase(page, name)).toBeChecked()
  await viewAtRest(page)
}

/** A press on the shape where it is not selected yet, so that its frame stands; answers where the corner of the frame is on the page, and where on the drawing that is. */
async function cornerOfFrame(page: Page): Promise<{ x: number; y: number; east: number; south: number }> {
  if (!(await selected(page)).includes(REVIEW)) {
    const at = await shapeOnPage(page, REVIEW)
    await page.mouse.click(at.x, at.y)
  }
  await expect.poll(() => selected(page)).toEqual([REVIEW])
  await expect.poll(() => handle(page, CORNER)).not.toBeNull()
  await viewAtRest(page)
  const { x, y } = (await handle(page, CORNER))!
  const there = await onDrawing(page, { x, y })
  return { x, y, east: Math.round(there.x), south: Math.round(there.z) }
}

/** The number that the field "Width" of the options shows for the shape, read with its options open on the tab "Place". */
async function widthShown(page: Page): Promise<number> {
  const options = page.getByRole('dialog')
  await page.keyboard.press('Enter')
  await options.getByRole('tab', { name: 'Place' }).click()
  const shown = Number(await options.getByLabel('Width', { exact: true }).inputValue())
  await page.keyboard.press('Escape')
  await expect(options).toHaveCount(0)
  return shown
}

for (const [ui, shell] of INTERFACES) {
  test(`in ${ui} with a later phase shown a pull on a corner of the frame, Make taller and a number typed into Width size the shape from that phase on: the first phase keeps it as it was, and one Undo takes each back`, async ({ page }) => {
    const errors = await openApp(page, `${EXAMPLE}${shell}`)
    await expect(page.getByTestId('phase-bar')).toBeVisible()
    const before = await text(page)
    const { starts } = await inFile(page)

    // "Today": where the corner of the frame stands while the shape is as the file has it.
    await show(page, 'Today')
    const today = await cornerOfFrame(page)

    // "Pilot": a pull on the corner makes the shape larger from "Pilot" on, in one step of Undo. The file keeps the size that the shape starts with.
    await show(page, 'Pilot')
    const corner = await cornerOfFrame(page)
    await drag(page, corner, { x: corner.x + PULL.x, y: corner.y + PULL.y })
    await expect.poll(async () => (await inFile(page)).later.width ?? 0).toBeGreaterThan(starts.width)
    expect((await inFile(page)).starts).toEqual(starts)
    expect(await stepsOfUndo(page)).toBe(1)
    const pulled = await cornerOfFrame(page)
    expect(pulled.east, 'the corner stands further east').toBeGreaterThan(corner.east)
    expect(pulled.south, 'and further south').toBeGreaterThan(corner.south)

    // Make taller, by its key or its command: taller from "Pilot" on, one more step.
    await pressOrRun(page, 'arrange.taller')
    await expect.poll(async () => (await inFile(page)).later.height ?? 0).toBeGreaterThan(starts.height)
    expect((await inFile(page)).starts).toEqual(starts)
    expect(await stepsOfUndo(page)).toBe(2)

    // The field "Width" shows the width that "Pilot" draws, and a number typed there is the width from "Pilot" on.
    const options = page.getByRole('dialog')
    const width = options.getByLabel('Width', { exact: true })
    const wide = (await inFile(page)).later.width! + 60
    await page.keyboard.press('Enter')
    await options.getByRole('tab', { name: 'Place' }).click()
    await expect(width).toHaveValue(String((await inFile(page)).later.width))
    await width.fill(String(wide))
    await width.press('Tab')
    await expect.poll(async () => (await inFile(page)).later.width).toBe(wide)
    await expect(width).toHaveValue(String(wide))
    await page.keyboard.press('Escape')
    await expect(options).toHaveCount(0)
    expect((await inFile(page)).starts).toEqual(starts)
    expect(await stepsOfUndo(page)).toBe(3)

    // "Today" draws the shape as it was: the corner of its frame stands where it stood, and Width shows the width that the shape starts with.
    await show(page, 'Today')
    const back = await cornerOfFrame(page)
    expect([back.east, back.south]).toEqual([today.east, today.south])
    expect(await widthShown(page)).toBe(starts.width)

    // "Pilot" again draws it wide, and three steps of Undo give back the file of before.
    await show(page, 'Pilot')
    expect((await cornerOfFrame(page)).east).toBeGreaterThan(pulled.east)
    expect(await widthShown(page)).toBe(wide)
    for (const left of [2, 1, 0]) {
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => stepsOfUndo(page)).toBe(left)
    }
    expect(await text(page)).toBe(before)
    expect(errors).toEqual([])
  })
}
