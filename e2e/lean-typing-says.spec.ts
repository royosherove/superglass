import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lettersStartNames, noShapeFound, SHAPE, SHAPE_SAYS, SHAPE_SAYS_TYPED, TYPE_ADDS_A_SHAPE, typingCanFind, underFind, MENU as MENU_WORD } from '../src/factory/words/leanLines.ts'
import { SETTINGS } from '../src/ui/settings/words.ts'
import { appIsUp, nodeCount, openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'
import { ADVANCED_WITH_SHAPES, BUILD_WITH_SHAPES, CHAT, FIELD, findKey, LETTERS, LINE, LIST, plays, SENTENCE, SINGLE_KEYS, ticked, titleOf } from './leanTyping.ts'

/*
 * WHAT THE SIMPLE UI SAYS OF A TYPED LETTER: the foot of an empty drawing, the tip of the first button and the
 * list that finds no shape; the sentence that the line says once; and the key caps of the menus, of the list of
 * commands and of the sheet of keys, which show no single letter while a letter starts a name.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Build of AI factory in the simple UI as the page opens it, before the drawing is emptied. */
const BUILD = 'shell=lean&app=factory&view=build&mode=2d'
/** The tool line's first button, whose tip says how a shape is added; and the list's sentence where no shape is found. */
const SHAPE_BUTTON = `${LINE} button:has(.k-btn__label:text-is("${SHAPE}"))`
const NONE = `${LIST} .lean-shapes__none`
/** A word that finds no shape. */
const NO_SHAPE = 'zzqx'
/** The part of Settings that says what a typed letter does, by its heading. */
const TYPING_PART = 'Typing on the drawing'
const PART_HEADINGS = '.k-dialog.settings [role="tabpanel"]:not([hidden]) .settings__part-head'
/** Whether the list's sentence stands whole: its box needs no scroll in either direction, and it ends inside the window. */
const noneIsWhole = (page: Page): Promise<boolean> =>
  page.evaluate((none) => {
    const said = document.querySelector(none)!
    const box = said.parentElement!
    return box.scrollHeight <= box.clientHeight && box.scrollWidth <= box.clientWidth && said.getBoundingClientRect().bottom <= window.innerHeight
  }, NONE)
/** Under which key the browser keeps the size of the interface's text. */
const TEXT_SIZE = 'superglass.textSize'

/** Whether the foot's sentence stands whole: no box of it holds more words than it shows. */
const footIsWhole = (page: Page): Promise<boolean> => page.evaluate((sentence) => [document.querySelector(sentence)!, ...document.querySelector(sentence)!.children].every((box) => box.scrollWidth <= box.clientWidth), SENTENCE)

/** A new drawing with nothing on it. */
async function emptied(page: Page): Promise<void> {
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page)).toBe(0)
  await viewAtRest(page)
}

test('where a typed letter starts the name of a shape the foot of an empty drawing, the tip of “Shape…” and the list that finds no shape say so, and the list ends with where typing is made to find a shape: Settings with the key that opens it, and the part that the dialog then shows; after the command that gives the letters to the shortcuts each says what it said before; at 1280 by 720 at the usual text the foot’s sentence stands whole, and at the largest text in a window of 1,024 px a rest of the pointer says it whole, and in 1,024 by 640 the list’s sentence stands whole', async ({ page }) => {
  await openApp(page, BUILD)
  await emptied(page)
  const typed = `${TYPE_ADDS_A_SHAPE}, or double-click the stage and type.`
  const none = noShapeFound(NO_SHAPE, await titleOf(page, 'insert.aws'))
  const key = await findKey(page)
  expect(key, 'the foot’s button prints a key').not.toBe('')
  // The sentence of an empty drawing where a letter starts no name, around the key that the card over it prints for a new shape.
  const byKey = `Press “${SHAPE}” or ${await page.locator('[data-testid="build-start"] .build-start__hint .k-kbd').textContent()} to add a shape by its name, or double-click the stage and type.`

  await expect(page.locator(SENTENCE)).toHaveText(typed)
  await expect.poll(() => footIsWhole(page), 'the sentence stands whole in its box').toBe(true)
  await expect(page.locator(SHAPE_BUTTON)).toHaveAttribute('title', SHAPE_SAYS_TYPED)
  await page.keyboard.type(NO_SHAPE)
  await expect(page.locator(FIELD)).toHaveValue(NO_SHAPE)
  // The key of Settings is read off the sentence, and pressed below: the sentence is held by what it leads to.
  const settingsKey = /\(([^()]+)\), “[^“”]+”\.$/.exec((await page.locator(NONE).textContent()) ?? '')?.[1]
  expect(settingsKey, 'the sentence prints a key for Settings').toBeTruthy()
  const whole = `${none} ${underFind(key)} ${typingCanFind(SETTINGS, settingsKey, TYPING_PART)}`
  await expect(page.locator(NONE)).toHaveText(whole)
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+Comma')
  await expect(page.locator(PART_HEADINGS).filter({ hasText: TYPING_PART })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-dialog.settings')).toHaveCount(0)

  // The letters are the shortcuts': each says what it said before, with no reload.
  expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, LETTERS)).toBe(true)
  await expect(page.locator(SENTENCE)).toHaveText(byKey)
  await expect(page.locator(SHAPE_BUTTON)).toHaveAttribute('title', SHAPE_SAYS)
  await page.locator(SHAPE_BUTTON).click()
  await expect(page.locator(FIELD)).toBeFocused()
  await page.keyboard.type(NO_SHAPE)
  await expect(page.locator(NONE)).toHaveText(none)
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)

  // Given back to the names of shapes.
  expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, LETTERS)).toBe(true)
  await expect(page.locator(SENTENCE)).toHaveText(typed)
  await expect(page.locator(SHAPE_BUTTON)).toHaveAttribute('title', SHAPE_SAYS_TYPED)

  // The largest text in a narrow window: the foot's room may end the sentence early, and a rest of the pointer says it whole.
  await page.setViewportSize({ width: 1024, height: 720 })
  await page.evaluate((size) => window.localStorage.setItem(size, JSON.stringify({ step: '150' })), TEXT_SIZE)
  await page.reload()
  await appIsUp(page)
  await emptied(page)
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe('150')
  await expect(page.locator(SENTENCE)).toHaveText(typed)
  await page.locator(SENTENCE).hover()
  await expect(page.getByRole('tooltip')).toHaveText(typed)

  // The list's sentence at that text, in the lowest window the app is held to.
  await page.setViewportSize({ width: 1024, height: 640 })
  await page.keyboard.type(NO_SHAPE)
  await expect(page.locator(NONE)).toHaveText(whole)
  await expect.poll(() => noneIsWhole(page), 'the list’s sentence stands whole').toBe(true)
})

/** What the place line says at its right; and under which key the browser keeps that the sentence of the letters was said. */
const SAID = '[data-testid="lean-said"]'
const LETTERS_SAID = 'superglass.lean.lettersSaid'
/** Every message that the page holds at this moment. */
const messages = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message) as string[])

test('one letter typed on the drawing and Escape: the line says once how typed letters run shortcuts again; a word of two letters, or a press beside the list, says nothing; after a reload it is not said again', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  const said = lettersStartNames(await findKey(page))

  // A word of two letters, taken back.
  await page.keyboard.type('va')
  await expect(page.locator(FIELD)).toHaveValue('va')
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  expect(await messages(page)).not.toContain(said)

  // One letter, and a press beside the list.
  await page.keyboard.press('v')
  await expect(page.locator(FIELD)).toHaveValue('v')
  const list = (await page.locator(LIST).boundingBox())!
  await page.mouse.click(list.x + list.width + 60, list.y + 20)
  await expect(page.locator(LIST)).toHaveCount(0)
  expect(await messages(page)).not.toContain(said)

  // One letter and Escape: said at the right of the place line, and the keyboard is the drawing's.
  await page.keyboard.press('v')
  await expect(page.locator(FIELD)).toHaveValue('v')
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect(page.locator(SAID)).toHaveText(said)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => plays(page)).toBe(true)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => plays(page)).toBe(false)

  // Kept once the message has lived its life; after a reload it is not said again.
  await expect.poll(() => page.evaluate((key) => window.localStorage.getItem(key), LETTERS_SAID), { timeout: 60_000 }).not.toBeNull()
  await page.reload()
  await appIsUp(page)
  await viewAtRest(page)
  await page.keyboard.press('v')
  await expect(page.locator(FIELD)).toHaveValue('v')
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  expect(await messages(page)).not.toContain(said)
})

/** “Show grid”, on a letter alone; the chat, on a letter and on a chord; the sheet of keys. */
const GRID = 'view.grid'
const SHEET = 'help.shortcuts'
const EVERY_COMMAND = 'Every command, with or without a shortcut, is in the list of commands: '
const TURN_OFF = 'Turn off if you dictate or keys get pressed by accident'
const SHEET_CHORDS = '.cheatsheet .cheatsheet__keys .k-kbd'
const isLetter = (cap: string): boolean => /^\p{L}$/u.test(cap)

/** The key that the row of “Show grid” shows in the menu View, under Canvas, opened by the pointer and closed again: its caps, none where it shows no key. */
async function gridKeyInMenu(page: Page): Promise<string[]> {
  if (await page.locator('.app--lean').count()) {
    await page.getByTestId('lean-top').getByRole('button', { name: MENU_WORD, exact: true }).click()
    await page.getByRole('menuitem', { name: 'View', exact: true }).hover()
  } else await page.getByRole('menubar').getByRole('menuitem', { name: 'View', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Canvas', exact: true }).hover()
  const row = page.locator(`.k-menu [data-menu-command="${GRID}"]`)
  await expect(row).toBeVisible()
  const caps = await row.locator('.k-kbd__key').allTextContents()
  for (let n = 0; n < 3 && (await page.locator('.k-menu').count()) > 0; n++) await page.keyboard.press('Escape')
  await expect(page.locator('.k-menu')).toHaveCount(0)
  return caps
}

/** The sheet of keys, opened by its command and closed again: every key it shows, each as its caps, and the sentence beside its filter. */
async function theSheet(page: Page): Promise<{ keys: string[][]; line: string }> {
  expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, SHEET)).toBe(true)
  await expect(page.locator(SHEET_CHORDS).first()).toBeVisible()
  const keys = await page.locator(SHEET_CHORDS).evaluateAll((chords) => chords.map((chord) => [...chord.querySelectorAll('.k-kbd__key')].map((cap) => cap.textContent ?? '')))
  const line = await page.locator('.cheatsheet__note').evaluate((note) => note.firstChild?.textContent ?? '')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cheatsheet')).toHaveCount(0)
  return { keys, line }
}

/** A row of the list of commands, found by its title typed: the caps of its key and its second line, whole; the list is closed again. */
async function rowInList(page: Page, command: string): Promise<{ caps: string[]; secondLine: string | null }> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.locator('.palette input').fill(await titleOf(page, command))
  const row = page.locator(`.palette [data-command="${command}"]`)
  await expect(row).toBeVisible()
  const caps = await row.locator('.palette__keys .k-kbd__key').allTextContents()
  const secondLine = await row.locator('.palette__hint').getAttribute('title')
  await page.keyboard.press('Escape')
  await expect(page.locator('.palette')).toHaveCount(0)
  return { caps, secondLine }
}

test('where a typed letter starts a name no menu, key cap or row of the sheet of keys shows a single letter as a shortcut; after the command that gives the letters to the shortcuts they are shown again', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  // A letter starts a name here: it opens the list of shapes.
  await page.keyboard.press('g')
  await expect(page.locator(FIELD)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)

  expect(await gridKeyInMenu(page), 'the menu: “Show grid” shows no key').toEqual([])
  const chat = (await rowInList(page, CHAT)).caps
  expect(chat.length, 'the list of commands: the chat shows a chord').toBeGreaterThan(1)
  expect(chat.at(-1)).toBe('J')
  const { keys: sheet, line } = await theSheet(page)
  expect(sheet.filter((caps) => caps.length === 1 && isLetter(caps[0])), 'the sheet: no key that is a single letter').toEqual([])
  expect(sheet.some((caps) => caps.length === 1 && /^\d$/.test(caps[0])), 'the sheet: a digit stands').toBe(true)
  expect(sheet.some((caps) => caps.length === 2 && isLetter(caps[1]) && !isLetter(caps[0]) && caps[0] !== 'Ctrl' && caps[0] !== 'Alt'), 'the sheet: Shift with a letter stands').toBe(true)
  expect(line, 'the sheet says what a letter does and what turns it back').toBe(`A letter starts a shape’s name. “${await titleOf(page, LETTERS)}” turns the letters back into shortcuts. `)
  expect((await rowInList(page, SINGLE_KEYS)).secondLine, 'the switch of single keys says what a letter does').toBe(`On. A letter opens the list of shapes. ${TURN_OFF}`)

  // The letters given back to the shortcuts: each is shown again at once.
  expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, LETTERS)).toBe(true)
  expect(await ticked(page)).toBe(true)
  expect(await gridKeyInMenu(page), 'the menu, the letters given back').toEqual(['G'])
  expect((await rowInList(page, CHAT)).caps, 'the list of commands, the letters given back').toEqual(['J'])
  expect((await rowInList(page, SINGLE_KEYS)).secondLine, 'the switch of single keys, the letters given back').toBe(`On. ${TURN_OFF}`)
  const back = await theSheet(page)
  expect(back.keys.some((caps) => caps.length === 1 && isLetter(caps[0])), 'the sheet, the letters given back').toBe(true)
  expect(back.line, 'the sheet, the letters given back').toBe(EVERY_COMMAND)

  // And taken again by the same command: gone at once.
  expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, LETTERS)).toBe(true)
  expect(await ticked(page)).toBe(false)
  expect(await gridKeyInMenu(page), 'the menu, the letters with the names again').toEqual([])

  // Where letters find a shape no letter is shown either, and the two sentences name the dialog that a letter opens.
  await page.evaluate(() => window.localStorage.setItem('superglass.lean.letters', 'find'))
  await page.reload()
  await appIsUp(page)
  await viewAtRest(page)
  expect(await gridKeyInMenu(page), 'the menu, where letters find').toEqual([])
  expect((await rowInList(page, CHAT)).caps.length, 'the list of commands, where letters find: the chat shows a chord').toBeGreaterThan(1)
  expect((await theSheet(page)).line, 'the sheet, where letters find').toBe(`A letter opens “Go to”. “${await titleOf(page, LETTERS)}” turns the letters back into shortcuts. `)
  expect((await rowInList(page, SINGLE_KEYS)).secondLine, 'the switch of single keys, where letters find').toBe(`On. A letter opens “Go to”. ${TURN_OFF}`)

  // The advanced UI shows the letter, as it always did.
  await openApp(page, ADVANCED_WITH_SHAPES)
  await viewAtRest(page)
  expect(await gridKeyInMenu(page), 'the advanced UI').toEqual(['G'])
})
