import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { NOT_IN_THE_FILE } from '../src/ui/definition/words.ts'
import { PART, PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { openApp, shapeOnPage, ui } from './helpers.ts'

/*
 * WHAT THE DEFINITION FILE LEAVES OUT OF A SLOT, SAID UNDER ITS ROWS. Three shapes of the small example are made
 * slots of a made-up mill: a reel that leaves nothing out, a vat with three things that a file cannot take, and a
 * gate whose label is one word of 48 letters. With the vat selected its three sentences stand under the last row
 * of the part "What it needs", in the right bar as it comes, in the dialog of the options and in the simple UI:
 * each wraps inside its box, the word of 48 letters too, and nothing scrolls sideways. The reel has no note. By a
 * real pointer, at 1280 x 720, with every width counted in px.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const REEL = 'n_a'
const VAT = 'n_b'
const GATE = 'n_c'
/** A label of 48 letters with no blank in it: wider than the bar when it stands on one line. */
const ONE_WORD = 'Gatewherethefinishedreelsarecountedbeforeloading'
/** The right bar as it comes, in px: the panel inside it is as wide, less the line at its edge. */
const BAR_AS_IT_COMES = 296
const SENTENCES = [/^"Vat" needs "tint", which is no need of "Durable store"\. Its needs: /, /^"Vat": "arity" is "several"\. It takes one of: /, `"Vat" uses "${ONE_WORD}", which is not in the file.`]

/** Opens the small example in AI factory and makes its three shapes slots; the vat's connector enters the gate, at which nobody decides. */
async function openMill(page: Page, query = ''): Promise<void> {
  const errors = await openApp(page, `${query}app=factory&sample=tiny&mode=2d`)
  await page.evaluate(
    ([reel, vat, gate, word]) => {
      const { updateNode } = window.__app.useDoc.getState()
      updateNode(reel, { label: 'Reel', factory: { facts: { is: 'durable-store' } } })
      updateNode(vat, { label: 'Vat', factory: { facts: { is: 'durable-store', 'needs.tint': 'pale', arity: 'several' } } })
      updateNode(gate, { label: word, factory: { facts: { is: 'gate-merge' } } })
    },
    [REEL, VAT, GATE, ONE_WORD],
  )
  expect(errors).toEqual([])
}

/** One press on a shape, where the stage draws it. */
async function pressOn(page: Page, id: string): Promise<void> {
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)
  await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds).toEqual([id])
}

const bar = (page: Page): Locator => page.getByTestId('inspector')
const part = (view: Locator): Locator => view.locator(`[data-part="${PART.needs}"]`)
const note = (view: Locator): Locator => part(view).locator('[data-left-out]')

/** The three sentences stand in this view as the last thing of the part, nothing of the note is wider than its box, and no element round it is wider inside with the note than without it. */
async function standsInside(view: Locator): Promise<void> {
  await expect(note(view).locator('p')).toHaveText([NOT_IN_THE_FILE])
  await expect(note(view).locator('li')).toHaveText(SENTENCES)
  const sizes = await note(view).evaluate((el) => {
    const boxes = [el, ...el.querySelectorAll('p, ul, li')]
    const round: Element[] = []
    for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) round.push(up)
    const rows = [...(el.parentElement?.querySelectorAll('.k-field') ?? [])]
    // The part takes no box of its own: the note stands in the first element round it that has one.
    const frame = round.find((box) => box.getBoundingClientRect().width > 0)
    const inside = (): number[] => round.map((box) => box.scrollWidth)
    const stood = { isLast: el.parentElement?.lastElementChild === el, underTheRows: rows.every((row) => row.getBoundingClientRect().bottom <= el.getBoundingClientRect().top) }
    const withNote = inside()
    const shown = (el as HTMLElement).style.display
    ;(el as HTMLElement).style.display = 'none'
    const without = inside()
    ;(el as HTMLElement).style.display = shown
    return {
      ...stood,
      wider: boxes.filter((box) => box.scrollWidth > box.clientWidth).length,
      gains: withNote.filter((width, at) => width > without[at]).length,
      overhang: Math.max(...boxes.map((box) => box.getBoundingClientRect().right - (frame?.getBoundingClientRect().right ?? 0))),
    }
  })
  expect(sizes).toEqual({ isLast: true, underTheRows: true, wider: 0, gains: 0, overhang: expect.any(Number) })
  expect(sizes.overhang).toBeLessThanOrEqual(0)
}

test(`the right bar as it comes: a slot with three things left out has the three sentences under the last row of "${PART_TITLE.needs}", each inside its box, and the bar does not scroll sideways; a slot with nothing left out has no note`, async ({ page }) => {
  await openMill(page)
  expect(ONE_WORD).toHaveLength(48)
  await pressOn(page, VAT)
  const width = await bar(page).evaluate((panel) => panel.getBoundingClientRect().width)
  expect([width <= BAR_AS_IT_COMES, width >= BAR_AS_IT_COMES - 2]).toEqual([true, true])
  await standsInside(bar(page))
  await pressOn(page, REEL)
  await expect(part(bar(page))).toHaveCount(1)
  await expect(note(bar(page))).toHaveCount(0)
  await expect(part(bar(page))).not.toContainText(NOT_IN_THE_FILE)
})

test(`the dialog of a slot's options: the same three sentences stand under the rows of its tab "${PART_TITLE.needs}", each inside its box`, async ({ page }) => {
  await openMill(page)
  await pressOn(page, VAT)
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('tab', { selected: true })).toHaveText(PART_TITLE.needs)
  await standsInside(dialog)
})

test(`the simple UI: the same three sentences stand under the rows of the part "${PART_TITLE.needs}" above the tool line, each inside its box`, async ({ page }) => {
  await openMill(page, 'shell=lean&')
  await pressOn(page, VAT)
  await page.locator('[data-testid="lean-tools"] [data-testid="lean-pressed"] button').filter({ hasText: PART_TITLE.needs }).click()
  await standsInside(page.locator('.lean-part'))
})
