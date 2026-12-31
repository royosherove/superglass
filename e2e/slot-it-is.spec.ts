import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { ADD, ADD_A_NEED, ANOTHER_NEED, FOR_EACH, HOW_MANY, IT_IS, KEY_NAME, LESS, MORE, NAME_IN_THE_FILE, REMOVE_IT_IS, VALUE_NAME } from '../src/ui/definition/words.ts'
import { PART } from '../src/ui/inspector/partNames.ts'
import { openApp, shapeOnPage, ui } from './helpers.ts'

/*
 * A SLOT SAYS WHAT IT IS IN THE PART "What it needs", AND ITS RARER ROWS STAND BEHIND ONE WORD. The small example
 * is made a pottery: one of its shapes becomes the card of a definition, one the plain Slot, one stays a plain shape.
 * By a real pointer and real keys, in AI factory and in Basic: the plain Slot has the row first, a name is picked
 * by keys alone and a need is added; the word opens the rarer rows, a name in the file and two axes are said, and
 * the saved definition says them. A plain shape has nothing new, with the card and without. The room of the rows
 * is counted in px in the right bar as it comes, at the sizes 100 and 150 of the interface text.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const CARD = 'n_a'
const WHEEL = 'n_b'
const KILN = 'n_c'
const TEXT_SIZE = 'superglass.textSize'
/** A name of the list that is typed by its first letters. */
const STORE = 'Durable store'
const AXES = ['Environment', 'Kind of change']

/** Opens the small example as a pottery at a kept size of the interface text, with the card of a definition or without. */
async function openPottery(page: Page, query: string, card = true, size = '100'): Promise<void> {
  if (size !== '100') {
    await page.addInitScript(([key, kept]) => {
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, JSON.stringify({ step: kept }))
    }, [TEXT_SIZE, size] as const)
  }
  const errors = await openApp(page, `${query}&sample=tiny&mode=2d`)
  await page.evaluate(
    ([cardId, wheel, kiln, withCard]) => {
      const { updateNode } = window.__app.useDoc.getState()
      updateNode(wheel as string, { concept: 'abstract-slot', label: 'Throwing wheel' })
      updateNode(kiln as string, { label: 'Kiln' })
      if (withCard) updateNode(cardId as string, { concept: 'abstract-definition', label: 'Pottery', factory: { facts: { 'scopes.environment.dev': '{}', 'scopes.lane.main': '{}' } } })
    },
    [CARD, WHEEL, KILN, card] as const,
  )
  expect(errors).toEqual([])
}

async function pressOn(page: Page, id: string): Promise<void> {
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)
  await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds).toEqual([id])
}

const part = (view: Locator): Locator => view.locator(`[data-part="${PART.needs}"]`)
const labels = (view: Locator): Locator => part(view).locator('.k-field__label')
const row = (view: Locator, label: string): Locator => part(view).locator('.k-field').filter({ has: view.page().locator('.k-field__label', { hasText: new RegExp(`^${label}$`) }) })
const word = (view: Locator): Locator => part(view).locator('button[aria-expanded]:not(.k-select):not([aria-haspopup])')
const undoSteps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length)
const factsOf = (page: Page, id: string): Promise<Record<string, string> | undefined> => page.evaluate((shape) => window.__app.useDoc.getState().doc.nodes[shape].factory?.facts, id)

/** Opens the list of commands by its key, types the words and presses Enter on the first row; answers the text of the file that this saves. */
async function savedDefinition(page: Page): Promise<string> {
  await page.keyboard.press('Control+k')
  await page.keyboard.type('save definition')
  await expect(page.getByRole('option').first()).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  return readFileSync(await download.path(), 'utf8')
}

/** Picks the name with the most letters of the list of the row "It is", by the pointer, and answers it. */
async function pickTheLongest(page: Page, bar: Locator): Promise<string> {
  await row(bar, IT_IS).locator('.k-select').click()
  const options = page.getByRole('listbox').getByRole('option')
  await expect(options.first()).toBeVisible()
  const names = (await options.allInnerTexts()).map((name) => name.trim())
  const longest = names.reduce((most, name) => (name.length > most.length ? name : most))
  await options.nth(names.indexOf(longest)).click()
  return longest
}

for (const { name, query } of [
  { name: 'AI factory', query: 'app=factory' },
  { name: 'Basic', query: 'app=basic' },
]) {
  test(`${name}: the plain Slot beside the card says what it is by keys alone and gets a need; "${MORE}" opens its name in the file and for each of which, and the saved definition says them`, async ({ page }) => {
    await openPottery(page, query)
    await pressOn(page, WHEEL)
    const bar = page.getByTestId('inspector')
    await expect(labels(bar)).toHaveText([IT_IS, HOW_MANY])

    // By keys alone: Enter opens the list, the first letters of the name move the mark, Enter picks.
    const steps = await undoSteps(page)
    await row(bar, IT_IS).locator('.k-select').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('listbox')).toBeVisible()
    await page.keyboard.type('dur')
    await page.keyboard.press('Enter')
    await expect.poll(() => factsOf(page, WHEEL)).toEqual({ is: 'durable-store' })
    expect(await undoSteps(page)).toBe(steps + 1)
    await expect(row(bar, IT_IS).locator('.k-select')).toHaveText(STORE)
    await expect(row(bar, IT_IS).locator('.k-select')).toBeFocused()
    await expect(labels(bar)).toHaveText([IT_IS, HOW_MANY])

    // A need is added: its name and its value are typed.
    await part(bar).getByRole('button', { name: ADD_A_NEED }).click()
    await page.getByRole('menuitem', { name: ANOTHER_NEED }).click()
    await part(bar).getByLabel(KEY_NAME, { exact: true }).fill('glaze')
    await part(bar).getByLabel(VALUE_NAME, { exact: true }).fill('ash')
    await page.keyboard.press('Enter')
    await expect.poll(() => factsOf(page, WHEEL)).toEqual({ is: 'durable-store', 'needs.glaze': 'ash' })

    // The word is reached by Tab from the row over it and pressed by a key.
    await expect(word(bar)).toHaveText(MORE)
    await row(bar, HOW_MANY).locator('.k-select').focus()
    await page.keyboard.press('Tab')
    await expect(word(bar)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(word(bar)).toHaveText(LESS)
    await expect(word(bar)).toHaveAttribute('aria-expanded', 'true')
    await expect(labels(bar).filter({ hasText: new RegExp(`^(${NAME_IN_THE_FILE}|${FOR_EACH})$`) })).toHaveText([NAME_IN_THE_FILE, FOR_EACH])
    const named = row(bar, NAME_IN_THE_FILE).locator('input')
    await expect(named).toHaveAttribute('placeholder', 'throwing-wheel')
    await named.fill('Bisque Wheel')
    await named.press('Enter')
    for (const axis of AXES) {
      await row(bar, FOR_EACH).getByRole('button', { name: ADD }).click()
      await page.getByRole('menuitem', { name: axis, exact: true }).click()
    }
    await expect(row(bar, FOR_EACH).locator('.bf-chip > span')).toHaveText(AXES)
    await expect.poll(() => factsOf(page, WHEEL)).toEqual({ is: 'durable-store', 'needs.glaze': 'ash', key: 'bisque-wheel', per: '[environment, lane]' })

    const text = await savedDefinition(page)
    expect(text).toContain('bisque-wheel:')
    expect(text).toContain('is: durable-store')
    expect(text).toContain('per: [environment, lane]')
  })

  for (const card of [true, false]) {
    test(`${name}: a plain shape has nothing new on a drawing ${card ? 'with the card' : 'with no card'}`, async ({ page }) => {
      await openPottery(page, query, card)
      await pressOn(page, KILN)
      const bar = page.getByTestId('inspector')
      await expect(bar).toBeVisible()
      await expect(part(bar)).toHaveCount(0)
      await expect(bar.getByText(IT_IS, { exact: true })).toHaveCount(0)
    })
  }
}

for (const size of ['100', '150'] as const) {
  test(`text at ${size} percent, the right bar as it comes: the rows stand inside the part with one of the longest names picked, the word and the cross are pressed at their centre, and the open list stands inside the window`, async ({ page }) => {
    await openPottery(page, 'app=factory', true, size)
    await page.evaluate(([kiln]) => window.__app.useDoc.getState().updateNode(kiln, { factory: { facts: { is: 'auth-identity', per: '[environment, lane]' } } }), [KILN] as const)
    await pressOn(page, KILN)
    const bar = page.getByTestId('inspector')
    await expect(word(bar)).toHaveText(LESS)
    const longest = await pickTheLongest(page, bar)
    await expect(row(bar, IT_IS).locator('.k-select')).toHaveText(longest)
    const px = await part(bar).evaluate((el) => {
      const fields = [...el.querySelectorAll<HTMLElement>('.k-field')]
      const boxes = fields.flatMap((field) => [field, ...field.querySelectorAll('*')])
      const round: Element[] = []
      for (let up: Element | null = el; up && up !== document.body; up = up.parentElement) round.push(up)
      const frame = round.find((box) => box.getBoundingClientRect().width > 0)
      const inside = (): number[] => round.map((box) => box.scrollWidth)
      const scrolling = (): number => round.filter((box) => box.scrollWidth > box.clientWidth + 1).length
      const [withRows, sideways] = [inside(), scrolling()]
      const shown = fields.map((field) => field.style.display)
      fields.forEach((field) => (field.style.display = 'none'))
      const [without, sidewaysWithout] = [inside(), scrolling()]
      fields.forEach((field, at) => (field.style.display = shown[at]))
      const value = el.querySelector<HTMLElement>('[title] .k-select__value')
      const bar = document.querySelector('[data-testid="inspector"]')
      return {
        // A text field scrolls its own line of text and a closed list ends a long word with its three dots; every other box of a row holds what stands in it.
        wider: boxes
          .filter((box) => box.scrollWidth > box.clientWidth + 1 && getComputedStyle(box).display !== 'inline' && !(box instanceof HTMLInputElement) && !box.classList.contains('k-select__value'))
          .map((box) => `${box.tagName} ${box.className}`),
        gains: withRows.filter((width, at) => width > without[at]).length,
        sideways: sideways - sidewaysWithout,
        overhang: Math.max(...boxes.map((box) => box.getBoundingClientRect().right - (frame?.getBoundingClientRect().right ?? 0))),
        bar: Math.round(bar?.getBoundingClientRect().width ?? 0),
        row: Math.round(fields[0].getBoundingClientRect().width),
        closed: Math.round(value?.clientWidth ?? 0),
        name: value?.scrollWidth ?? 0,
        whole: value?.closest('[title]')?.getAttribute('title'),
      }
    })
    console.log(`PX ${size} ${JSON.stringify(px)}`)
    expect({ wider: px.wider, gains: px.gains, sideways: px.sideways, whole: px.whole }).toEqual({ wider: [], gains: 0, sideways: 0, whole: longest })
    expect(px.overhang).toBeLessThanOrEqual(0)
    for (const button of [word(bar), part(bar).getByRole('button', { name: REMOVE_IT_IS })]) {
      await button.scrollIntoViewIfNeeded()
      expect(
        await button.evaluate((el) => {
          const box = el.getBoundingClientRect()
          const at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
          return at !== null && el.contains(at)
        }),
      ).toBe(true)
    }
    await row(bar, IT_IS).locator('.k-select').click()
    const open = page.getByRole('listbox')
    await expect(open).toBeVisible()
    const list = await open.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const names = [...el.querySelectorAll('[role="option"]')]
      return {
        inside: box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight,
        cut: names.filter((option) => [option, ...option.querySelectorAll('*')].some((box) => box.scrollWidth > box.clientWidth + 1)).length,
        width: Math.round(box.width),
        names: names.length,
      }
    })
    console.log(`LIST ${size} ${JSON.stringify(list)}`)
    expect({ inside: list.inside, cut: list.cut }).toEqual({ inside: true, cut: 0 })
    await page.keyboard.press('Escape')
  })
}
