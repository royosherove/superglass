import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ALT_GR_PRESSES, altGrPress } from '../src/commands/altGrTestkit.ts'
import type { AltGrReported } from '../src/commands/altGrTestkit.ts'
import { BOX, open } from './agent/pictures.ts'
import { nodeCount, openApp, shapeOnPage, ui } from './helpers.ts'

/*
 * The keyboard off a Mac, in the three places where a person types: the chat's message box, a shape's open name
 * and the box of the list of commands. A key pressed with AltGr (it types a third character on many keyboards) is
 * the field's: no command runs and the keyboard stays. Alt with the left or right arrow, which sends a browser on
 * Windows back or forward a page, arrives cancelled. The presses with AltGr are made in the page, as a browser may
 * report them (src/commands/altGrTestkit.ts): a made press types nothing, it shows who takes the key. The arrows
 * are real keys.
 *
 * On the drawing the same press is a shortcut: Windows reports the Ctrl and Alt left of the space bar as AltGr where
 * the two type a character, so a chord with Ctrl and Alt runs by the place of its key, however the press is reported.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const NAME_FIELD = '.so-editor__input'
const LIST_FIELD = '.palette input'
const EVERY_PRESS = Object.keys(ALT_GR_PRESSES) as (keyof typeof ALT_GR_PRESSES)[]

interface Heard {
  cancelled: boolean
  keyboardStays: boolean
}
const LEFT_TO_THE_FIELD: Heard = { cancelled: false, keyboardStays: true }

/** A key press made on the field, which is given the keyboard first: whether anything cancelled it, and whether the field still has the keyboard a moment later. */
const made = (page: Page, field: string, init: KeyboardEventInit): Promise<Heard> =>
  page.evaluate(
    async ([field, init]) => {
      const holder = document.querySelector<HTMLElement>(field)!
      holder.focus()
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...(init as KeyboardEventInit) })
      holder.dispatchEvent(event)
      await new Promise((resolve) => setTimeout(resolve, 250))
      return { cancelled: event.defaultPrevented, keyboardStays: document.activeElement === holder }
    },
    [field, init] as const,
  )

/** Every press of the test kit made on the field, as a browser of that kind reports it. */
async function madeAll(page: Page, field: string, reported: AltGrReported): Promise<Record<string, Heard>> {
  const heard: Record<string, Heard> = {}
  for (const press of EVERY_PRESS) heard[press] = await made(page, field, altGrPress(press, reported))
  return heard
}
const allLeftToTheField = Object.fromEntries(EVERY_PRESS.map((press) => [press, LEFT_TO_THE_FIELD]))

/** From now on the page keeps, for each arrow key that goes down, whether it was cancelled before it reached the field. */
const watchArrows = (page: Page) =>
  page.evaluate(() => {
    const seen: string[] = []
    ;(window as unknown as { __arrows: string[] }).__arrows = seen
    window.addEventListener('keydown', (e) => e.key.startsWith('Arrow') && seen.push(`${e.key} ${e.defaultPrevented ? 'cancelled' : 'not cancelled'}`), true)
  })
const arrows = (page: Page) => page.evaluate(() => (window as unknown as { __arrows: string[] }).__arrows)

const selected = async (page: Page) => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds

/** A key press made on the drawing, with the keyboard in no field: whether anything cancelled it. */
const madeOnTheDrawing = (page: Page, init: KeyboardEventInit): Promise<boolean> =>
  page.evaluate((init) => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...(init as KeyboardEventInit) })
    document.body.dispatchEvent(event)
    return event.defaultPrevented
  }, init)

const keyboardIsOnThePage = (page: Page) => page.evaluate(() => document.activeElement === document.body)

const REPORTED: Record<AltGrReported, string> = {
  withCtrlAndAlt: 'with Ctrl, Alt and the AltGr state',
  stateAlone: 'by the AltGr state alone',
  leftKeys: 'as Ctrl and Alt with the key’s own character',
}

/** The tiny example with the name of its shape "Route" open by the key of "Rename". */
async function openNameOfRoute(page: Page): Promise<string[]> {
  const errors = await openApp(page)
  const route = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as { id: string; label: string }[]).find((node) => node.label === 'Route')!.id)
  const at = await shapeOnPage(page, route)
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => selected(page)).toEqual([route])
  await page.keyboard.press('Shift+Enter')
  await expect(page.locator(NAME_FIELD)).toBeFocused()
  return errors
}

test.describe('Windows, as far as it can be told here (the page is told it is one before it loads)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { get: () => 'Win32' }))
  })

  test('the chat’s message box: Alt+Left and Alt+Right arrive cancelled and the text and the drawing stay; a key pressed with AltGr is the box’s; Ctrl+Alt+Period with no AltGr moves the keyboard on', async ({ page }) => {
    const { errors } = await open(page)
    const [address, shapes, chosen] = [page.url(), await nodeCount(page), await selected(page)]
    await page.locator(BOX).focus()
    await page.keyboard.type('ab')
    await watchArrows(page)
    await page.keyboard.press('Alt+ArrowLeft')
    await page.keyboard.press('Alt+ArrowRight')
    await page.keyboard.type('c')
    expect(await arrows(page)).toEqual(['ArrowLeft cancelled', 'ArrowRight cancelled'])
    await expect(page.locator(BOX)).toHaveValue('abc')
    expect([page.url(), await nodeCount(page), await selected(page)]).toEqual([address, shapes, chosen])

    expect(await madeAll(page, BOX, 'withCtrlAndAlt'), 'reported with Ctrl and Alt').toEqual(allLeftToTheField)
    expect(await madeAll(page, BOX, 'stateAlone'), 'reported by the state alone').toEqual(allLeftToTheField)
    await expect(page.locator(BOX)).toHaveValue('abc')
    expect(await made(page, BOX, altGrPress('czechGreaterThan', 'leftKeys')), 'Ctrl and Alt with no AltGr state').toEqual({ cancelled: true, keyboardStays: false })
    expect(errors).toEqual([])
  })

  test('a shape’s open name: Alt+Left and Alt+Right arrive cancelled and the name goes on; a key pressed with AltGr is the name’s and the name stays open', async ({ page }) => {
    const errors = await openNameOfRoute(page)
    await page.keyboard.type('ab')
    await watchArrows(page)
    await page.keyboard.press('Alt+ArrowLeft')
    await page.keyboard.press('Alt+ArrowRight')
    await page.keyboard.type('c')
    expect(await arrows(page)).toEqual(['ArrowLeft cancelled', 'ArrowRight cancelled'])
    await expect(page.locator(NAME_FIELD)).toHaveValue('abc')

    expect(await madeAll(page, NAME_FIELD, 'withCtrlAndAlt'), 'reported with Ctrl and Alt').toEqual(allLeftToTheField)
    expect(await madeAll(page, NAME_FIELD, 'stateAlone'), 'reported by the state alone').toEqual(allLeftToTheField)
    await expect(page.locator(NAME_FIELD)).toHaveValue('abc')
    expect(errors).toEqual([])
  })

  test('the box of the list of commands: a key pressed with AltGr is the box’s and the list stays open; Ctrl+Alt+8 with no AltGr stays the app’s; Alt+Left arrives cancelled', async ({ page }) => {
    const errors = await openApp(page)
    await page.keyboard.press('ControlOrMeta+K')
    await expect(page.locator(LIST_FIELD)).toBeFocused()
    await page.keyboard.type('ab')

    expect(await madeAll(page, LIST_FIELD, 'withCtrlAndAlt'), 'reported with Ctrl and Alt').toEqual(allLeftToTheField)
    expect(await madeAll(page, LIST_FIELD, 'stateAlone'), 'reported by the state alone').toEqual(allLeftToTheField)
    expect(await made(page, LIST_FIELD, altGrPress('germanBracket', 'leftKeys')), 'Ctrl and Alt with no AltGr state').toEqual({ cancelled: true, keyboardStays: true })

    await watchArrows(page)
    await page.keyboard.press('Alt+ArrowLeft')
    expect(await arrows(page)).toEqual(['ArrowLeft cancelled'])
    await expect(page.locator(LIST_FIELD)).toHaveValue('ab')
    expect(errors).toEqual([])
  })

  for (const reported of Object.keys(REPORTED) as AltGrReported[]) {
    test(`the drawing, a press reported ${REPORTED[reported]}: Ctrl+Alt+N on a Czech keyboard, where it types }, makes a new diagram; Ctrl+Alt+Period, where it types >, moves the keyboard to the next part of the window; Ctrl+Alt+Slash on a US-International keyboard opens the tutorials`, async ({ page }) => {
      const errors = await openApp(page)
      expect(await nodeCount(page)).toBeGreaterThan(0)
      expect(await madeOnTheDrawing(page, altGrPress('czechBrace', reported))).toBe(true)
      await expect.poll(() => nodeCount(page)).toBe(0)

      expect(await keyboardIsOnThePage(page)).toBe(true)
      expect(await madeOnTheDrawing(page, altGrPress('czechGreaterThan', reported))).toBe(true)
      await expect.poll(() => keyboardIsOnThePage(page)).toBe(false)

      expect(await madeOnTheDrawing(page, altGrPress('usInternationalQuestion', reported))).toBe(true)
      await expect.poll(() => ui<string | null>(page, 'dialog')).toBe('tutorials')
      expect(errors).toEqual([])
    })
  }
})

test.describe('a Mac, as far as it can be told here (the page is told it is one before it loads)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }))
  })

  test('a shape’s open name: Option+Left and Option+Right are left to the name, and Option+Cmd+Period moves the keyboard on, also where the browser reports Option as the state AltGraph', async ({ page }) => {
    const errors = await openNameOfRoute(page)
    await watchArrows(page)
    await page.keyboard.press('Alt+ArrowLeft')
    await page.keyboard.press('Alt+ArrowRight')
    expect(await arrows(page)).toEqual(['ArrowLeft not cancelled', 'ArrowRight not cancelled'])
    await expect(page.locator(NAME_FIELD)).toBeFocused()

    const optionCmdPeriod = { key: '≥', code: 'Period', altKey: true, metaKey: true, modifierAltGraph: true }
    expect(await made(page, NAME_FIELD, optionCmdPeriod)).toEqual({ cancelled: true, keyboardStays: false })
    expect(errors).toEqual([])
  })
})
