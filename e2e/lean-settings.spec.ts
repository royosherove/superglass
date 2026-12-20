import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { LETTERS_START_A_NAME, lettersDoNothing, lettersOpenGoTo, lettersRunShortcuts } from '../src/factory/words/leanLines.ts'
import { BY_NAME_DIALOG } from '../src/ui/connectTo/words.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { DONE, RESET } from '../src/ui/settings/words.ts'
import { appIsUp, chordOf, openApp, settled, ui } from './helpers.ts'
import { pressChord } from './keys.ts'

/*
 * The line "Typing on the drawing" of Settings, which the simple UI alone has on the tab "General": what a letter
 * typed on the drawing does, as three choices with one sentence under them. It is the choice that the command of the typed
 * letters turns. By real keys and a real pointer, at 1280 by 720 unless a case says another size.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SIMPLE = 'shell=lean&sample=tiny&mode=2d'
const ADVANCED = 'shell=full&sample=tiny&mode=2d'

const LETTERS = 'view.shell.letters'
const SINGLE_KEYS = 'help.singleKeys'
const OPEN_SETTINGS = 'file.settings'
const TEXT_LARGER = 'settings.textLarger'
/** What the browser keeps: the choice of the letters, that the sentence about them was said once, and the switch of single-key shortcuts. */
const KEPT = { letters: 'superglass.lean.letters', said: 'superglass.lean.lettersSaid', singleKeys: 'superglass.singleKeys' }
const [ADDS_A_SHAPE, FINDS_A_SHAPE, RUNS_SHORTCUTS] = ['Adds a shape', 'Finds a shape', 'Runs shortcuts']
const SCROLLING = 'Scrolling on the diagram'
/** The stops of “General” over and under the line: the usual size of the interface text, and the heading that opens the rows of the mouse; last on the tab, the heading that opens the card's. */
const [USUAL_SIZE, MOUSE, CARD_OF_A_SHAPE] = ['Usual', 'Mouse and track pad', 'Card of a shape']
const LIST = '.lean-shapes'

const dialog = (page: Page): Locator => page.locator('.k-dialog.settings')
const line = (page: Page): Locator => dialog(page).locator('[data-settings-part="typedLetters"]')
const choice = (page: Page, name: string): Locator => line(page).getByRole('radio', { name, exact: true })
const sentence = (page: Page): Locator => line(page).locator('p')
const reset = (page: Page): Locator => dialog(page).getByRole('button', { name: RESET, exact: true })
const run = (page: Page, command: string): Promise<boolean> => page.evaluate((id) => window.__app.runCommand(id) as boolean, command)
const ticked = (page: Page, command: string): Promise<boolean> => page.evaluate((id) => window.__app.allCommands().find((one: { id: string }) => one.id === id).checked() as boolean, command)
const titleOf = (page: Page, command: string): Promise<string> => page.evaluate((id) => window.__app.allCommands().find((one: { id: string }) => one.id === id).title as string, command)
const kept = (page: Page, key: string): Promise<string | null> => page.evaluate((under) => localStorage.getItem(under), key)
const keptKeys = (page: Page): Promise<string[]> => page.evaluate(() => Object.keys(localStorage).sort())
/** The parts of the tab that shows, top to bottom. */
const partsShown = (page: Page): Promise<Array<string | null>> => dialog(page).locator('[role="tabpanel"]:not([hidden]) [data-settings-part]').evaluateAll((parts) => parts.map((part) => part.getAttribute('data-settings-part')))
/** The key of the list of commands as the foot's button “Find” prints it, its caps joined as a sentence joins them. */
const findKey = async (page: Page): Promise<string> => (await page.locator('.lean-foot__find .k-kbd__key').allTextContents()).join(process.platform === 'darwin' ? '' : '+')

/** Before `openApp`: the card of a shape appears where it does in a browser that kept nothing, so that “Reset this tab to defaults” on “General” is greyed as Settings opens. */
async function cardWhereItUsuallyAppears(page: Page): Promise<void> {
  await page.addInitScript(() => window.localStorage.setItem('superglass.cardAppears', '{"appears":"corner"}'))
}

/** Opens Settings by the key that the app names for it; the dialog has its place once it took the keyboard. */
async function openSettings(page: Page): Promise<void> {
  const mac = await page.evaluate(() => navigator.platform.startsWith('Mac'))
  await pressChord(page, await chordOf(page, OPEN_SETTINGS), mac ? 'mac' : 'windows')
  await expect(dialog(page)).toBeVisible()
  await expect.poll(() => dialog(page).evaluate((box) => box.contains(document.activeElement))).toBe(true)
  await settled(page)
}

/** How the line stands in the dialog: whether its heading and its three choices are on one line inside the dialog, which of its words are cut, and whether all of it is above the foot. */
const stands = (page: Page) =>
  line(page).evaluate((part) => {
    const box = (one: Element) => one.getBoundingClientRect()
    const inside = box(part.closest('.k-dialog')!)
    const heading = part.querySelector('h3')!
    const choices = [...part.querySelectorAll('[role="radio"]')]
    const words = [heading, ...choices, part.querySelector('p')!]
    return {
      onOneLine: choices.every((one) => box(one).top === box(choices[0]).top && box(one).top < box(heading).bottom && box(one).bottom > box(heading).top && box(one).left >= box(heading).right),
      cut: words.filter((one) => one.scrollWidth > one.clientWidth || box(one).left < inside.left || box(one).right > inside.right).map((one) => one.textContent),
      // To the whole pixel: the browser scrolls a line to the edge of its room, and a fraction of a pixel is not seen.
      aboveFoot: Math.round(box(part).bottom) <= Math.round(box(part.closest('.k-dialog')!.querySelector('.k-dialog__foot')!).top),
    }
  })
const footTop = (page: Page): Promise<number> => dialog(page).locator('.k-dialog__foot').evaluate((foot) => Math.round(foot.getBoundingClientRect().top))

test('in the simple UI Settings opens on “General” with the line “Typing on the drawing” second, under “Interface text size” and over the mouse, in sight, “Adds a shape” chosen and the sentence of the command under it; “Finds a shape” holds at once, is kept as its own word and leaves the command unticked; “Runs shortcuts” holds at once, is the one word the browser keeps, ticks the command and stays after a reload; the command turns the line back; “Reset this tab to defaults” brings “Find a shape” back and forgets nothing else', async ({ page }) => {
  await page.addInitScript((said) => window.localStorage.setItem(said, 'on'), KEPT.said)
  await cardWhereItUsuallyAppears(page)
  await openApp(page, SIMPLE)
  const find = await findKey(page)
  await openSettings(page)
  expect(await partsShown(page)).toEqual(['textSize', 'typedLetters', 'pointer', 'cardStay'])
  await expect(line(page).getByRole('heading', { name: 'Typing on the drawing', exact: true })).toBeVisible()
  // In sight as the dialog opens: the rows of the mouse stand behind their heading, so the rows of the tab are no higher than their panel, nothing scrolls, and the whole line is above the foot.
  await expect(dialog(page).getByRole('button', { name: MOUSE, exact: true })).toHaveAttribute('aria-expanded', 'false')
  expect(await dialog(page).locator('[role="tabpanel"]:not([hidden])').evaluate((panel) => panel.scrollHeight <= panel.clientHeight)).toBe(true)
  expect(await stands(page)).toEqual({ onOneLine: true, cut: [], aboveFoot: true })
  await expect(dialog(page).getByRole('button', { name: CARD_OF_A_SHAPE, exact: true })).toBeInViewport({ ratio: 1 })
  await expect(choice(page, ADDS_A_SHAPE)).toHaveAttribute('aria-checked', 'true')
  // The sentence comes with the simple UI's own files.
  await expect(sentence(page)).toHaveText(LETTERS_START_A_NAME)

  const keptAsItOpens = await keptKeys(page)
  await choice(page, FINDS_A_SHAPE).click()
  await expect(choice(page, FINDS_A_SHAPE)).toHaveAttribute('aria-checked', 'true')
  await expect(sentence(page)).toHaveText(lettersOpenGoTo(BY_NAME_DIALOG, find))
  await expect.poll(() => kept(page, KEPT.letters)).toBe('find')
  expect(await ticked(page, LETTERS)).toBe(false)
  await choice(page, RUNS_SHORTCUTS).click()
  await expect(choice(page, RUNS_SHORTCUTS)).toHaveAttribute('aria-checked', 'true')
  await expect(sentence(page)).toHaveText(lettersRunShortcuts(find))
  await expect.poll(async () => (await keptKeys(page)).filter((key) => !keptAsItOpens.includes(key))).toEqual([KEPT.letters])
  await dialog(page).getByRole('button', { name: DONE, exact: true }).click()
  await expect(dialog(page)).toHaveCount(0)
  expect(await ticked(page, LETTERS)).toBe(true)
  // A letter is a shortcut again: R puts a box in the hand and no list of shapes opens.
  await page.keyboard.press('r')
  await expect.poll(() => ui<string>(page, 'tool')).toBe('place')
  await expect(page.locator(LIST)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(() => ui<string>(page, 'tool')).toBe('select')

  await page.reload()
  await appIsUp(page)
  await openSettings(page)
  await expect(choice(page, RUNS_SHORTCUTS)).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)

  expect(await run(page, LETTERS)).toBe(true)
  await openSettings(page)
  await expect(choice(page, ADDS_A_SHAPE)).toHaveAttribute('aria-checked', 'true')
  await expect(reset(page)).toHaveAttribute('aria-disabled', 'true')

  await choice(page, RUNS_SHORTCUTS).click()
  await expect(reset(page)).not.toHaveAttribute('aria-disabled', 'true')
  await reset(page).click()
  await expect(choice(page, ADDS_A_SHAPE)).toHaveAttribute('aria-checked', 'true')
  await expect(sentence(page)).toHaveText(LETTERS_START_A_NAME)
  expect([await kept(page, KEPT.letters), await kept(page, KEPT.said)]).toEqual([null, 'on'])
})

test('with single-key shortcuts off all three choices are greyed with the one that was made still shown, a press changes nothing, Tab passes them by and the sentence says how to turn the shortcuts on; “Reset this tab to defaults” brings the mouse back and leaves single-key shortcuts off', async ({ page }) => {
  await cardWhereItUsuallyAppears(page)
  await openApp(page, SIMPLE)
  const find = await findKey(page)
  expect(await run(page, SINGLE_KEYS)).toBe(true)
  expect(await kept(page, KEPT.singleKeys)).toBe('off')
  await openSettings(page)
  for (const name of [ADDS_A_SHAPE, FINDS_A_SHAPE, RUNS_SHORTCUTS]) await expect(choice(page, name)).toBeDisabled()
  await expect(choice(page, ADDS_A_SHAPE)).toHaveAttribute('aria-checked', 'true')
  await expect(sentence(page)).toHaveText(lettersDoNothing(find, await titleOf(page, SINGLE_KEYS)))

  // A real pointer on the greyed choice.
  const other = (await choice(page, RUNS_SHORTCUTS).boundingBox())!
  await page.mouse.click(other.x + other.width / 2, other.y + other.height / 2)
  await expect(choice(page, ADDS_A_SHAPE)).toHaveAttribute('aria-checked', 'true')
  expect(await kept(page, KEPT.letters)).toBeNull()

  // Tab from the row above, the sizes of the interface text, goes on to the heading of the mouse under the line; Enter there shows its rows.
  await dialog(page).locator('[data-settings-part="textSize"]').getByRole('radio', { name: USUAL_SIZE, exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(dialog(page).getByRole('button', { name: MOUSE, exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog(page).getByRole('button', { name: MOUSE, exact: true })).toHaveAttribute('aria-expanded', 'true')

  // A choice of the mouse lights the reset: Enter opens the list of the row and a real pointer presses another choice.
  await expect(reset(page)).toHaveAttribute('aria-disabled', 'true')
  const scrolling = page.getByRole('combobox', { name: SCROLLING })
  const scrollingDid = await scrolling.innerText()
  await scrolling.press('Enter')
  await page.getByRole('option', { selected: false }).first().click()
  await expect(scrolling).not.toHaveText(scrollingDid)
  await expect(reset(page)).not.toHaveAttribute('aria-disabled', 'true')
  await reset(page).click()
  await expect(reset(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(scrolling).toHaveText(scrollingDid)
  for (const name of [ADDS_A_SHAPE, FINDS_A_SHAPE, RUNS_SHORTCUTS]) await expect(choice(page, name)).toBeDisabled()
  expect([await ticked(page, SINGLE_KEYS), await kept(page, KEPT.singleKeys)]).toEqual([false, 'off'])
})

test('in the advanced UI “General” has the interface text size, the mouse and the card of a shape, and no “Typing on the drawing”; in a browser that keeps “Runs shortcuts” its “Reset this tab to defaults” is greyed and the kept word is still kept after the dialog closes', async ({ page }) => {
  await page.addInitScript((letters) => window.localStorage.setItem(letters, 'shortcuts'), KEPT.letters)
  await cardWhereItUsuallyAppears(page)
  await openApp(page, ADVANCED)
  await openSettings(page)
  expect(await partsShown(page)).toEqual(['textSize', 'pointer', 'cardStay'])
  await expect(line(page)).toHaveCount(0)
  await expect(dialog(page).getByText('Typing on the drawing')).toHaveCount(0)
  await expect(reset(page)).toHaveAttribute('aria-disabled', 'true')
  await dialog(page).getByRole('button', { name: DONE, exact: true }).click()
  await expect(dialog(page)).toHaveCount(0)
  expect(await kept(page, KEPT.letters)).toBe('shortcuts')
})

test('at the largest text in a window of 1024 by 640 the line is reached by Tab and by a scroll, its heading and its three choices stand on one line inside the dialog, no word of them or of the sentence is cut in any of its four states, and the foot stands where it stood', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 })
  await openApp(page, SIMPLE)
  const largest = TEXT_STEPS[TEXT_STEPS.length - 1].step
  for (let step = 1; step < TEXT_STEPS.length; step++) expect(await run(page, TEXT_LARGER)).toBe(true)
  await expect(page.locator(`[data-text-size="${largest}"]`)).toHaveCount(1)
  const find = await findKey(page)
  await openSettings(page)

  // By Tab: the keyboard comes to the chosen one of the three.
  for (let tabs = 0; tabs < 40 && !(await choice(page, ADDS_A_SHAPE).evaluate((one) => one === document.activeElement)); tabs++) await page.keyboard.press('Tab')
  await expect(choice(page, ADDS_A_SHAPE)).toBeFocused()
  await expect(choice(page, ADDS_A_SHAPE)).toBeInViewport({ ratio: 0.9 })
  await expect(sentence(page)).toHaveText(LETTERS_START_A_NAME)
  // The sentence under the choices by a scroll.
  await line(page).scrollIntoViewIfNeeded()
  await settled(page)
  expect(await stands(page), ADDS_A_SHAPE).toEqual({ onOneLine: true, cut: [], aboveFoot: true })
  // Where the foot stands once the dialog has come to rest (it is still opening right after the key that opens it).
  const foot = await footTop(page)

  // The arrow key goes to the next choice and makes it: the one that finds, then the one of the shortcuts.
  await page.keyboard.press('ArrowRight')
  await expect(choice(page, FINDS_A_SHAPE)).toHaveAttribute('aria-checked', 'true')
  await expect(sentence(page)).toHaveText(lettersOpenGoTo(BY_NAME_DIALOG, find))
  await line(page).scrollIntoViewIfNeeded()
  await settled(page)
  expect(await stands(page), FINDS_A_SHAPE).toEqual({ onOneLine: true, cut: [], aboveFoot: true })
  expect(await footTop(page)).toBe(foot)
  await page.keyboard.press('ArrowRight')
  await expect(choice(page, RUNS_SHORTCUTS)).toHaveAttribute('aria-checked', 'true')
  await expect(sentence(page)).toHaveText(lettersRunShortcuts(find))
  await line(page).scrollIntoViewIfNeeded()
  await settled(page)
  expect(await stands(page), RUNS_SHORTCUTS).toEqual({ onOneLine: true, cut: [], aboveFoot: true })
  expect(await footTop(page)).toBe(foot)

  // Greyed, with the longest of the four sentences: reached by a scroll alone.
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  expect(await run(page, SINGLE_KEYS)).toBe(true)
  await openSettings(page)
  await expect(sentence(page)).toHaveText(lettersDoNothing(find, await titleOf(page, SINGLE_KEYS)))
  await line(page).scrollIntoViewIfNeeded()
  await settled(page)
  expect(await stands(page), 'greyed').toEqual({ onOneLine: true, cut: [], aboveFoot: true })
  expect(await footTop(page)).toBe(foot)
})
