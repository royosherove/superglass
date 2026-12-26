import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { AS_WRITTEN, conditionSays } from '../src/ui/definition/conditionWords.ts'
import { ADD_A_CONDITION, REMOVE_CONDITION } from '../src/ui/definition/words.ts'
import { PART, PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { openApp, shapeOnPage, ui } from './helpers.ts'

/*
 * THE CONDITIONS OF A GATE, A ROW EACH, IN THE ROOM THAT THEY HAVE. A shape of the small example is made the
 * deploy gate of a made-up paper mill with five conditions: the longest wording that a row says, a second long
 * one, a level that is picked, a list of two names, and another reason of 120 letters; a sixth that the form does
 * not read at a deploy gate stands as it is written, under the words that name such a row, in the tone and the
 * size of the words of the others; beside it a gate that says none. In
 * the right bar as it comes, in the dialog of the options and in the simple UI, at each size of the interface
 * text: no row is wider than its frame, nothing round the part gains width with the rows, every cross and
 * "Add a condition" is pressed at its centre, the note of what the file leaves out stands under the last row,
 * and the list of "Add a condition" stands inside the window with every name whole. Counted in px.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const GATE = 'n_b'
const EMPTY = 'n_c'
const TEXT_SIZE = 'superglass.textSize'
const SIZES = ['100', '115', '130', '150'] as const
const REASON = 'The felt of the second machine was changed on a night shift and the first reels after it must be weighed by hand, twice'
const RULE = 'needs.exception-rule'
const FIVE = ['{ when: first-exposure }', '{ when: health-failing }', '{ when: change-risk, at-least: medium }', '{ when: touches, areas: [pulper, dryer] }', `{ when: other, about: "${REASON}" }`]
/** A condition that the form does not read at a deploy gate: its row is its text. */
const UNREAD = '{ when: attempts, above: 3 }'
const SAID = [...FIVE, UNREAD]
const WORDS = [...['first-exposure', 'health-failing', 'change-risk', 'touches', 'other'].map(conditionSays), AS_WRITTEN]

/** Opens the small example at a kept size of the interface text; one shape is a gate with its six conditions and a need that no file takes, one a gate that says no condition. */
async function openMill(page: Page, size: string, query = ''): Promise<void> {
  if (size !== '100') {
    await page.addInitScript(([key, kept]) => {
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, JSON.stringify({ step: kept }))
    }, [TEXT_SIZE, size] as const)
  }
  const errors = await openApp(page, `${query}app=factory&sample=tiny&mode=2d`)
  await page.evaluate(
    ([gate, empty, rule, five]) => {
      const { updateNode } = window.__app.useDoc.getState()
      const facts: Record<string, string> = { is: 'gate-deploy', 'needs.mode': 'human-on-exception', 'needs.tint': 'pale' }
      ;(five as string[]).forEach((text, at) => (facts[`${rule}.${at + 1}`] = text))
      updateNode(gate as string, { label: 'Reel gate', factory: { facts } })
      updateNode(empty as string, { label: 'Vat gate', factory: { facts: { is: 'gate-deploy', 'needs.mode': 'human-on-exception', 'needs.approver': 'the shift lead' } } })
    },
    [GATE, EMPTY, RULE, SAID] as const,
  )
  expect(errors).toEqual([])
}

async function pressOn(page: Page, id: string): Promise<void> {
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)
  await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds).toEqual([id])
}

const part = (view: Locator): Locator => view.locator(`[data-part="${PART.needs}"]`)
const rows = (view: Locator): Locator => part(view).locator('[data-condition]')
const adds = (view: Locator): Locator => part(view).getByRole('button', { name: ADD_A_CONDITION })

/** The six rows stand in this view inside their frame, each under its words; the cross of each and "Add a condition" are pressed at their centre; the note stands under the last row; the list stands inside the window with every name whole. */
async function standsInside(view: Locator): Promise<void> {
  const page = view.page()
  await expect(rows(view).locator('[data-condition-says]')).toHaveText(WORDS)
  // The list of names is said word by word, a chip each.
  await expect(rows(view).nth(3).locator('.bf-chip > span')).toHaveText(['pulper', 'dryer'])
  const sizes = await part(view).evaluate((el) => {
    const conditions = [...el.querySelectorAll<HTMLElement>('[data-condition]')]
    const boxes = conditions.flatMap((row) => [row, ...row.querySelectorAll('*')])
    const round: Element[] = []
    for (let up: Element | null = el; up && up !== document.body; up = up.parentElement) round.push(up)
    const frame = round.find((box) => box.getBoundingClientRect().width > 0)
    const inside = (): number[] => round.map((box) => box.scrollWidth)
    /** The elements round the part whose content is wider than they are. */
    const scrolling = (): number => round.filter((box) => box.scrollWidth > box.clientWidth + 1).length
    const [withRows, sideways] = [inside(), scrolling()]
    const shown = conditions.map((row) => row.style.display)
    conditions.forEach((row) => (row.style.display = 'none'))
    const [without, sidewaysWithout] = [inside(), scrolling()]
    conditions.forEach((row, at) => (row.style.display = shown[at]))
    const note = el.querySelector('[data-left-out]')
    const says = conditions.map((row) => row.querySelector('[data-condition-says]'))
    return {
      // A text field scrolls its own line of text; every other box of a row holds what stands in it.
      wider: boxes.filter((box) => box.scrollWidth > box.clientWidth + 1 && getComputedStyle(box).display !== 'inline' && !(box instanceof HTMLInputElement)).map((box) => `${box.tagName} ${box.className}`),
      gains: withRows.filter((width, at) => width > without[at]).length,
      sideways: sideways - sidewaysWithout,
      overhang: Math.max(...boxes.map((box) => box.getBoundingClientRect().right - (frame?.getBoundingClientRect().right ?? 0))),
      cut: says.filter((words) => words !== null && getComputedStyle(words).textOverflow === 'ellipsis').length,
      // The words of every row, of the row as written too, are drawn alike.
      tones: new Set(says.map((words) => words && `${getComputedStyle(words).color} ${getComputedStyle(words).fontSize} ${getComputedStyle(words).fontWeight}`)).size,
      // The words stand over what the row takes: its field or its list.
      over: says.every((words, at) => {
        const field = conditions[at].querySelector('input, .k-select')
        return words !== null && (field === null || words.getBoundingClientRect().bottom <= field.getBoundingClientRect().top + 1)
      }),
      noteUnder: note !== null && conditions.every((row) => row.getBoundingClientRect().bottom <= note.getBoundingClientRect().top),
    }
  })
  expect(sizes).toEqual({ wider: [], gains: 0, sideways: 0, overhang: expect.any(Number), cut: 0, tones: 1, over: true, noteUnder: true })
  expect(sizes.overhang).toBeLessThanOrEqual(0)
  // Each cross and the button answer a press on their centre: what stands there is the button itself.
  const buttons = [...(await part(view).getByRole('button', { name: REMOVE_CONDITION }).all()), adds(view)]
  expect(buttons).toHaveLength(SAID.length + 1)
  for (const button of buttons) {
    await button.scrollIntoViewIfNeeded()
    expect(
      await button.evaluate((el) => {
        const box = el.getBoundingClientRect()
        const at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return at !== null && el.contains(at)
      }),
    ).toBe(true)
  }
  await adds(view).click()
  const menu = page.locator(`.k-menu`).last()
  await expect(menu.getByRole('menuitem')).toHaveCount(5)
  const list = await menu.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const names = [...el.querySelectorAll('.k-menu__label')]
    return {
      inside: box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight,
      cut: names.filter((name) => name.scrollHeight > name.clientHeight + 1 || name.scrollWidth > name.clientWidth + 1).length,
      notes: el.querySelectorAll('.k-menu__note').length,
    }
  })
  expect(list).toEqual({ inside: true, cut: 0, notes: 0 })
  await page.keyboard.press('Escape')
}

for (const size of SIZES) {
  test(`text at ${size} percent, the right bar as it comes: the conditions stand inside the part "${PART_TITLE.needs}"; a gate that says none has "${ADD_A_CONDITION}" in a row no higher than a row with a text field`, async ({ page }) => {
    await openMill(page, size)
    await pressOn(page, GATE)
    await standsInside(page.getByTestId('inspector'))
    await pressOn(page, EMPTY)
    const bar = page.getByTestId('inspector')
    await expect(adds(bar)).toBeVisible()
    const heights = await part(bar).evaluate((el) => [...el.querySelectorAll('.k-field')].slice(1, 3).map((row) => Math.round(row.getBoundingClientRect().height * 10) / 10))
    expect(heights).toHaveLength(2)
    expect(heights[0]).toBeLessThanOrEqual(heights[1])
    test.info().annotations.push({ type: 'heights', description: `${size}: the row with the button ${heights[0]} px, a row with a text field ${heights[1]} px` })
  })

  test(`text at ${size} percent, the dialog of the options: the conditions stand inside its tab "${PART_TITLE.needs}"`, async ({ page }) => {
    await openMill(page, size)
    await pressOn(page, GATE)
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('tab', { selected: true })).toHaveText(PART_TITLE.needs)
    await standsInside(dialog)
  })

  test(`text at ${size} percent, the simple UI: the conditions stand inside the part "${PART_TITLE.needs}" above the tool line`, async ({ page }) => {
    await openMill(page, size, 'shell=lean&')
    await pressOn(page, GATE)
    await page.locator('[data-testid="lean-tools"] [data-testid="lean-pressed"] button').filter({ hasText: PART_TITLE.needs }).click()
    await standsInside(page.locator('.lean-part'))
  })
}

test(`"${ADD_A_CONDITION}" lists what the form reads at the gate: a deploy gate reads seven conditions`, async ({ page }) => {
  await openMill(page, '100')
  await pressOn(page, EMPTY)
  await adds(page.getByTestId('inspector')).click()
  await expect(page.locator('.k-menu').last().getByRole('menuitem')).toHaveText(['change-risk', 'touches', 'service-tier', 'health-failing', 'first-exposure', 'open-incident', 'other'].map(conditionSays))
})
