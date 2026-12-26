import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { CORNER_RADIUS_OF_SHAPES, cornersHeard, CUT_CORNERS, REMOVE_CORNER_RADIUS, ROUND_CORNERS } from '../src/ui/inspector/cornerRadiusWords.ts'
import { PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { TEXT_STEPS, USUAL } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * The pair of pictures in the row "Corner radius" of the Design tab: over a selected box that says a radius a press
 * of Cut cuts its corners on the stage and Undo rounds them again; the same pair stands in the simple interface;
 * and the number, the pair and "Remove" stand whole inside the right bar at the usual and at the largest text.
 */

const SIZE = { width: 180, depth: 120 }
const RADIUS = 24
const TEXT_SIZE_KEY = 'superglass.textSize'
const LARGEST = TEXT_STEPS[TEXT_STEPS.length - 1].step

/** Draws one box that says the radius beside the example, selects it and answers its id. */
const drawSelected = (page: Page): Promise<string> =>
  page.evaluate(
    ({ size, radius }) => {
      const { useDoc, useUI, bridge } = window.__app
      const layerId = useUI.getState().activeLayerId as string
      const id = useDoc.getState().addNode({ layerId, kind: 'box', x: 0, z: 420, size, label: '', style: { radius } }) as string
      useUI.getState().select({ nodeIds: [id], edgeIds: [] })
      bridge.camera.fit('all', { animate: false })
      return id
    },
    { size: SIZE, radius: RADIUS },
  )

/** What the drawing keeps for the corners of a shape (null: its style has no such word), its radius and how many steps Undo holds. */
const kept = (page: Page, id: string): Promise<[string | null, number | undefined, number]> =>
  page.evaluate((nodeId) => {
    const { doc, past } = window.__app.useDoc.getState()
    const style = doc.nodes[nodeId].style as { radius?: number; corner?: string }
    return [Object.hasOwn(style, 'corner') ? (style.corner as string) : null, style.radius, past.length as number]
  }, id)

/**
 * How far past the line of the chord the bodies that the stage holds for a shape reach in the squares of their
 * corners: nought for a cut corner, 0.29 of the radius for a round one.
 */
const pastChord = (page: Page, id: string): Promise<number[]> =>
  page.evaluate(
    ({ id, size, radius }) => {
      type Body = { isMesh?: boolean; geometry?: { getAttribute(name: string): { count: number; getX(i: number): number; getZ(i: number): number } | undefined } }
      const reaches: number[] = []
      window.__app.bridge.root!.scene.getObjectByName(`node:${id}`)?.traverse((object: Body) => {
        const at = object.isMesh ? object.geometry?.getAttribute('position') : undefined
        if (!at || at.count < 8) return
        let wide = 0
        let past = -Infinity
        for (let i = 0; i < at.count; i++) {
          const [x, z] = [Math.abs(at.getX(i)), Math.abs(at.getZ(i))]
          wide = Math.max(wide, x)
          past = Math.max(past, (x + z - (size.width / 2 + size.depth / 2 - radius)) * Math.SQRT1_2)
        }
        // A body spans the box of its shape; a name, a mark and a shadow do not.
        if (Math.abs(wide - size.width / 2) < 0.5) reaches.push(Math.round(past * 10) / 10)
      })
      return reaches
    },
    { id, size: SIZE, radius: RADIUS },
  )

/** Whether every body of the shape on the stage ends at the chord (true) or reaches the arc past it (false). */
async function cutOnStage(page: Page, id: string): Promise<boolean> {
  await viewAtRest(page)
  const reaches = await pastChord(page, id)
  expect(reaches.length).toBeGreaterThanOrEqual(2)
  const cut = reaches.every((past) => past <= 0.1)
  expect(cut || reaches.every((past) => past > RADIUS * 0.2), `the bodies reach ${JSON.stringify(reaches)} past the chord: all cut or all round`).toBe(true)
  return cut
}

/** The Design tab with the colours of the selected shape in sight: they stand under the folds "More" and "Look" of the right bar. */
async function designTab(page: Page): Promise<Locator> {
  await page.getByRole('tab', { name: 'Design' }).click()
  const bar = page.getByTestId('inspector')
  await bar.getByRole('button', { name: 'More', exact: true }).click()
  await bar.getByRole('button', { name: 'Look', exact: true }).first().click()
  await expect(bar.getByRole('button', { name: /^Fill: / })).toBeVisible()
  return bar
}

const field = (within: Locator) => within.getByRole('spinbutton', { name: CORNER_RADIUS_OF_SHAPES })
const remove = (within: Locator) => within.getByRole('button', { name: REMOVE_CORNER_RADIUS })
const pair = (within: Locator) => within.getByRole('radiogroup', { name: cornersHeard(false), exact: true })
const picture = (within: Locator, word: string) => pair(within).getByRole('radio', { name: word, exact: true })
const undo = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().undo())

test('a press of Cut in the row Corner radius cuts the corners of a selected box on the stage in one step, by the keys too, and Undo rounds them', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const box = await drawSelected(page)
  const bar = await designTab(page)
  const [, , before] = await kept(page, box)
  await expect(picture(bar, ROUND_CORNERS)).toHaveAttribute('aria-checked', 'true')
  expect(await cutOnStage(page, box)).toBe(false)

  await picture(bar, CUT_CORNERS).click()
  expect(await kept(page, box)).toEqual(['cut', RADIUS, before + 1])
  await expect(picture(bar, CUT_CORNERS)).toHaveAttribute('aria-checked', 'true')
  expect(await cutOnStage(page, box)).toBe(true)

  await undo(page)
  expect(await kept(page, box)).toEqual([null, RADIUS, before])
  await expect(picture(bar, ROUND_CORNERS)).toHaveAttribute('aria-checked', 'true')
  expect(await cutOnStage(page, box)).toBe(false)

  // By the keys: Tab from the number reaches the pair on its chosen picture, and an arrow presses the other.
  await field(bar).focus()
  await page.keyboard.press('Tab')
  await expect(picture(bar, ROUND_CORNERS)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  expect(await kept(page, box)).toEqual(['cut', RADIUS, before + 1])
  expect(await cutOnStage(page, box)).toBe(true)
  await page.keyboard.press('ArrowLeft')
  expect(await kept(page, box)).toEqual([null, RADIUS, before + 2])
  expect(await cutOnStage(page, box)).toBe(false)
  expect(errors).toEqual([])
})

test('in the simple interface the word Look of a selected box shows the same pair, and a press of Cut cuts the corners', async ({ page }) => {
  const errors = await openApp(page, 'shell=lean&sample=tiny&mode=2d')
  const box = await drawSelected(page)
  await page.locator('[data-testid="lean-tools"] [data-testid="lean-pressed"]').getByRole('button', { name: PART_TITLE.colours, exact: true }).click()
  const panel = page.locator('.lean-part')
  await expect(picture(panel, ROUND_CORNERS)).toHaveAttribute('aria-checked', 'true')
  await picture(panel, CUT_CORNERS).click()
  expect((await kept(page, box)).slice(0, 2)).toEqual(['cut', RADIUS])
  expect(await cutOnStage(page, box)).toBe(true)
  expect(errors).toEqual([])
})

/** What one control of the row takes of the panel: its edges in px, its line, and whether what it shows stands whole in it. */
interface Room {
  left: number
  right: number
  width: number
  top: number
  whole: boolean
}

const roomOf = (control: Locator): Promise<Room> =>
  control.evaluate((element) => {
    const box = element.getBoundingClientRect()
    // Nothing is wider than its box, and a box that cuts what runs over it is as high as what it holds.
    const fits = (inner: Element) => inner.scrollWidth <= inner.clientWidth && (getComputedStyle(inner).overflowY === 'visible' || inner.scrollHeight <= inner.clientHeight)
    const round = (px: number) => Math.round(px * 10) / 10
    return { left: round(box.left), right: round(box.right), width: round(box.width), top: round(box.top), whole: fits(element) && [...element.querySelectorAll('*')].every(fits) }
  })

const ROOMS = [
  { text: USUAL.step, told: 'the usual text' },
  { text: LARGEST, told: 'the largest text' },
]

for (const { text, told } of ROOMS) {
  test(`the room of the row Corner radius at ${told}: the number, the pair and Remove stand whole inside the right bar, on one line, and the panel grows no wider`, async ({ page }, info) => {
    if (text !== USUAL.step) {
      await page.addInitScript(([key, step]) => window.localStorage.setItem(key, JSON.stringify({ step })), [TEXT_SIZE_KEY, text] as const)
    }
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')).toBe(text)
    const box = await drawSelected(page)
    const bar = await designTab(page)
    await picture(bar, CUT_CORNERS).click()
    // The widest number that the field may hold.
    await field(bar).fill('50000')
    await field(bar).press('Enter')
    expect((await kept(page, box)).slice(0, 2)).toEqual(['cut', 50000])
    await remove(bar).scrollIntoViewIfNeeded()

    const edges = await bar.evaluate((panel) => {
      const box = panel.getBoundingClientRect()
      return { left: box.left, right: box.right, reach: panel.scrollWidth, wide: panel.clientWidth }
    })
    const rooms = { number: await roomOf(field(bar)), pair: await roomOf(pair(bar)), remove: await roomOf(remove(bar)) }
    info.annotations.push({ type: 'room', description: JSON.stringify({ text, edges, rooms }) })

    for (const [what, room] of Object.entries(rooms)) {
      expect([room.whole, room.left >= edges.left, room.right <= edges.right], `${what}: ${JSON.stringify(room)}`).toEqual([true, true, true])
    }
    // One line: the three overlap in height, in their order from the left, and none lies over its neighbour.
    expect(rooms.number.right).toBeLessThanOrEqual(rooms.pair.left)
    expect(rooms.pair.right).toBeLessThanOrEqual(rooms.remove.left)
    expect(Math.abs(rooms.pair.top - rooms.number.top)).toBeLessThan(rooms.pair.width)
    // Five digits stand whole in the number.
    expect(await field(bar).evaluate((input: HTMLInputElement) => [input.value, input.scrollWidth <= input.clientWidth])).toEqual(['50000', true])
    expect(edges.reach).toBeLessThanOrEqual(edges.wide)
    expect(errors).toEqual([])
  })
}
