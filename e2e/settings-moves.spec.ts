import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { RESET } from '../src/ui/settings/words.ts'
import { openApp, openSettingsHeading, toSettingsTab } from './helpers.ts'

/**
 * The small picture under the three rows of "Mouse and track pad" in Settings: it plays the gesture of the row
 * that a person points at or comes to with Tab, and what scrolling does for the row "Scrolling on the diagram",
 * and stands still otherwise. Behind the heading "Card of a shape" a second picture plays where the card of a
 * shape appears and how long it stays, and on the tab "Look", behind the heading "Marker on what is selected", a
 * third shows the marker as it is set: when it appears and how it pulses. A person opens Settings with its key in a window of 1280 x 720, in the
 * classic and in the simple interface, and uses a real pointer and real keys.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' }
/** The heading that the rows of the mouse and their picture stand behind. */
const MOUSE = 'Mouse and track pad'
const CARD = { heading: 'Card of a shape', stays: 'A shape’s card stays for', appears: 'A shape’s card appears' }
const MARKER = { heading: 'Marker on what is selected', rows: ['Shape', 'Colour', 'Pulses', 'Size', 'Appears'], kept: 'superglass.marker' }
const ROWS = { pan: 'Pan the view', orbit: 'Rotate the 3D view', box: 'Select with a box', scroll: 'Scrolling on the diagram' }

const dialog = (page: Page): Locator => page.locator('.k-dialog.settings')
const picture = (page: Page): Locator => dialog(page).locator('canvas.settings__gesture')
const choice = (page: Page, row: string): Locator => page.getByRole('combobox', { name: row })
/** The stop that takes the keyboard as Settings opens: the chosen size of the interface text, the first row of the tab. */
const firstStop = (page: Page): Locator => dialog(page).locator('[data-settings-part="textSize"] [role="radio"][aria-checked="true"]')
const cardPicture = (page: Page): Locator => dialog(page).locator('canvas.settings__card-sketch')
const markerPart = (page: Page): Locator => dialog(page).locator(`section[aria-label="${MARKER.heading}"]`)
const painted = (page: Page, on = picture(page)): Promise<string> => on.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
const keptKeys = (page: Page): Promise<string[]> => page.evaluate(() => Object.keys(localStorage).sort())

/** Whether nothing is painted on a picture while a third of a second passes: playing, it changes with every frame. */
async function rests(page: Page, on = picture(page)): Promise<boolean> {
  const was = await painted(page, on)
  await page.waitForTimeout(300)
  return (await painted(page, on)) === was
}

/** What the picture says of itself: the row that it shows with its gesture, or with what a scroll does, and whether a play runs. */
async function shows(page: Page, action: keyof typeof ROWS, gesture: string, plays: 'yes' | 'no'): Promise<void> {
  await expect(picture(page)).toHaveAttribute('data-action', action)
  await expect(picture(page)).toHaveAttribute('data-gesture', gesture)
  await expect(picture(page)).toHaveAttribute('data-plays', plays, { timeout: 10_000 })
}

const pointAt = (page: Page, row: string, within = dialog(page)): Promise<void> => within.locator(':is(.settings__row, .settings__flag-row) .k-field__label').getByText(row, { exact: true }).hover()
const pointAway = (page: Page): Promise<void> => dialog(page).locator('.k-dialog__title').hover()

/** Whether the rows of the tab that shows are no higher than their panel. */
const nothingScrolls = (page: Page): Promise<boolean> => dialog(page).locator('[role="tabpanel"]:not([hidden])').evaluate((panel) => panel.scrollHeight <= panel.clientHeight)

/** Whether nothing was ever painted on a picture. */
const isBare = (on: Locator): Promise<boolean> => on.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL() === Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).toDataURL())

/** Whether a picture lies whole inside the panel of its tab. */
const wholeInPanel = (on: Locator): Promise<boolean> => on.evaluate((canvas) => {
  const [panel, box] = [canvas.closest('[role="tabpanel"]')!.getBoundingClientRect(), canvas.getBoundingClientRect()]
  return box.top >= panel.top && box.bottom <= panel.bottom
})

/** Picks the choice next to the one a list has, by keys: the list opens, an arrow moves, Enter picks. */
async function pickNext(page: Page, list: Locator, arrow: 'ArrowUp' | 'ArrowDown', offered: string): Promise<void> {
  await list.focus()
  for (const key of ['Enter', arrow, 'Enter']) await page.keyboard.press(key)
  await expect(list).toContainText(offered)
}

/** Presses Tab until something holds the keyboard. */
async function tabTo(page: Page, to: Locator): Promise<void> {
  for (let tabs = 0; tabs < 40 && !(await to.evaluate((el) => el === document.activeElement)); tabs++) await page.keyboard.press('Tab')
  await expect(to).toBeFocused()
}

/** The tags of what holds the keyboard as Tab is pressed some times. */
async function stopsOfTab(page: Page, presses: number): Promise<string[]> {
  const stops: string[] = []
  for (let stop = 0; stop < presses; stop++) {
    await page.keyboard.press('Tab')
    stops.push(await page.evaluate(() => document.activeElement?.tagName ?? ''))
  }
  return stops
}

/** Gives a row a choice of its list: the Enter key opens the list and a real pointer presses the choice. */
async function give(page: Page, row: string, offered: string): Promise<void> {
  await choice(page, row).press('Enter')
  await page.getByRole('option', { name: offered, exact: true }).click()
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`in the ${name} interface, in Settings, behind Mouse and track pad, the picture of the mouse rows rests while the heading is closed, stands still as the rows open, plays the gesture of the row that is pointed at, plays once for the row that Tab comes to and for a choice, rests while another tab shows, and stands still where less motion is asked`, async ({ page }) => {
    const errors = await openApp(page, query)
    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(firstStop(page)).toBeFocused()
    const keptAsItOpens = await keptKeys(page)

    // As Settings opens, at the usual text size the rows of the tab are no higher than their panel; the picture stands behind its heading, not seen, and rests.
    expect(await nothingScrolls(page)).toBe(true)
    await expect(picture(page)).toBeHidden()
    expect(await rests(page)).toBe(true)

    // The heading opened by keys: the picture shows the pan, whole in sight, and nothing moves.
    await openSettingsHeading(page, MOUSE)
    await shows(page, 'pan', 'drag', 'no')
    expect(await rests(page)).toBe(true)
    const still = await painted(page)
    await expect(picture(page)).toBeInViewport({ ratio: 1 })

    // The row under the pointer plays again and again; when the pointer leaves, the play ends and the picture stands.
    await pointAt(page, ROWS.orbit)
    await shows(page, 'orbit', 'rightDrag', 'yes')
    expect(await rests(page)).toBe(false)
    await pointAway(page)
    await shows(page, 'orbit', 'rightDrag', 'no')
    expect(await rests(page)).toBe(true)

    // Tab comes to a row: once.
    await choice(page, ROWS.pan).focus()
    await shows(page, 'orbit', 'rightDrag', 'no')
    await page.keyboard.press('Tab')
    await expect(choice(page, ROWS.orbit)).toBeFocused()
    await shows(page, 'orbit', 'rightDrag', 'yes')
    await shows(page, 'orbit', 'rightDrag', 'no')
    await page.keyboard.press('Shift+Tab')
    await shows(page, 'pan', 'drag', 'yes')
    await shows(page, 'pan', 'drag', 'no')
    expect(await painted(page)).toBe(still)

    // A choice: the picture shows the gesture that each row has now.
    await give(page, ROWS.box, 'Left-drag on empty space (now: Pan the view)')
    await pointAt(page, ROWS.box)
    await shows(page, 'box', 'drag', 'yes')
    await pointAt(page, ROWS.pan)
    await shows(page, 'pan', 'modDrag', 'yes')
    await give(page, ROWS.pan, 'Right-drag (now: Rotate the 3D view)')
    await pointAt(page, ROWS.pan)
    await shows(page, 'pan', 'rightDrag', 'yes')
    await pointAway(page)
    await shows(page, 'pan', 'rightDrag', 'no')

    // Another tab: it rests; back, it is painted with the row in hand.
    const stood = await painted(page)
    await toSettingsTab(page, 'Look')
    await expect(picture(page)).toBeHidden()
    expect(await rests(page)).toBe(true)
    await toSettingsTab(page, 'General')
    await expect(picture(page)).toBeVisible()
    await shows(page, 'pan', 'rightDrag', 'no')
    expect(await painted(page)).toBe(stood)

    // Tab once round the tab never stops on the picture.
    expect(await stopsOfTab(page, 24)).not.toContain('CANVAS')
    // The picture played for each row that Tab came to; the last of those plays ends.
    await pointAway(page)
    await expect(picture(page)).toHaveAttribute('data-plays', 'no', { timeout: 10_000 })

    // Where less motion is asked it shows each row at once and never plays.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const [action, gesture] of [['orbit', 'modDrag'], ['box', 'drag'], ['pan', 'rightDrag']] as const) {
      await pointAt(page, ROWS[action])
      await shows(page, action, gesture, 'no')
      expect(await rests(page)).toBe(true)
    }

    // Nothing more is kept in the browser than the table of gestures that the choices made.
    expect((await keptKeys(page)).filter((key) => !keptAsItOpens.includes(key))).toEqual(['superglass.pointer'])
    expect(errors).toEqual([])
  })
  test(`in the ${name} interface, in Settings, behind Mouse and track pad, the picture of the mouse rows shows what scrolling does when Scrolling on the diagram is pointed at or Tab comes to it, follows the choice of that row, and stands still where less motion is asked`, async ({ page }) => {
    const errors = await openApp(page, query)
    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(firstStop(page)).toBeFocused()
    const keptAsItOpens = await keptKeys(page)
    const keptSince = async (): Promise<string[]> => (await keptKeys(page)).filter((key) => !keptAsItOpens.includes(key))

    // As Settings opens, at the usual text size the rows of the tab are no higher than their panel. The heading opened by keys: the picture shows the pan and nothing moves; it is whole in sight.
    expect(await nothingScrolls(page)).toBe(true)
    await openSettingsHeading(page, MOUSE)
    await shows(page, 'pan', 'drag', 'no')
    expect(await rests(page)).toBe(true)
    await expect(picture(page)).toBeInViewport({ ratio: 1 })

    // The pointer on the row of scrolling: the same picture plays what a scroll does, again and again, until the pointer leaves.
    await expect(dialog(page).locator('canvas.settings__gesture')).toHaveCount(1)
    await pointAt(page, ROWS.scroll)
    await shows(page, 'scroll', 'zoom', 'yes')
    // A scroll has moments at which nothing moves: the wheel turns soon.
    await expect.poll(() => rests(page), { timeout: 10_000 }).toBe(false)
    await pointAway(page)
    await shows(page, 'scroll', 'zoom', 'no')
    expect(await rests(page)).toBe(true)

    // Tab comes to its list from the list of the row above: once.
    await choice(page, ROWS.box).focus()
    await page.keyboard.press('Tab')
    await expect(choice(page, ROWS.scroll)).toBeFocused()
    await shows(page, 'scroll', 'zoom', 'yes')
    await shows(page, 'scroll', 'zoom', 'no')

    // A choice: the picture shows what a scroll does now.
    await give(page, ROWS.scroll, 'Pans, as on a track pad')
    await pointAt(page, ROWS.scroll)
    await shows(page, 'scroll', 'pan', 'yes')
    // The choice is kept, and that a person who chose needs no word about the usual one any more.
    expect(await keptSince()).toEqual(['superglass.scroll', 'superglass.scrollSaid'])
    await give(page, ROWS.scroll, 'Mouse zooms, track pad pans')
    await pointAt(page, ROWS.scroll)
    await shows(page, 'scroll', 'byDevice', 'yes')

    // A row of the three above shows that row again; back on the row of scrolling, "Reset this tab to defaults" by its key shows the usual choice.
    await pointAt(page, ROWS.pan)
    await shows(page, 'pan', 'drag', 'yes')
    await pointAt(page, ROWS.scroll)
    await shows(page, 'scroll', 'byDevice', 'yes')
    await dialog(page).getByRole('button', { name: RESET }).press('Enter')
    await shows(page, 'scroll', 'zoom', 'yes')

    // Tab once round the tab never stops on the picture.
    await choice(page, ROWS.pan).focus()
    expect(await stopsOfTab(page, 24)).not.toContain('CANVAS')
    await pointAway(page)
    await expect(picture(page)).toHaveAttribute('data-plays', 'no', { timeout: 10_000 })

    // Where less motion is asked the row shows its still moment at once and never plays.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await pointAt(page, ROWS.scroll)
    await shows(page, 'scroll', 'zoom', 'no')
    expect(await rests(page)).toBe(true)

    // Nothing is kept of the choice once it is the usual one again.
    expect(await keptSince()).toEqual(['superglass.scrollSaid'])
    expect(errors).toEqual([])
  })
  test(`in the ${name} interface, in Settings, behind Card of a shape, a small picture shows where the card of a shape appears and how long it stays: it rests while the heading is closed, stands still as the rows open, plays for the row that is pointed at and once for a choice, and stands still where less motion is asked`, async ({ page }) => {
    // This person has the card in the nearest corner, as a new browser has it.
    await page.addInitScript(() => window.localStorage.setItem('superglass.cardAppears', '{"appears":"corner"}'))
    const errors = await openApp(page, query)
    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(firstStop(page)).toBeFocused()
    /** Which of the two choices of the part the browser keeps. */
    const keptOfTheCard = async (): Promise<string[]> => (await keptKeys(page)).filter((key) => ['superglass.card', 'superglass.cardAppears'].includes(key))
    const card = cardPicture(page)
    const heading = dialog(page).getByRole('button', { name: CARD.heading, exact: true })
    const list = (row: string): Locator => dialog(page).locator('.k-field', { hasText: row }).locator('.k-select')
    /** What the picture says of itself: the time, the place, and whether a play runs. */
    const says = async (stays: string, appears: string, plays: 'yes' | 'no'): Promise<void> => {
      await expect(card).toHaveAttribute('data-stays', stays)
      await expect(card).toHaveAttribute('data-appears', appears)
      await expect(card).toHaveAttribute('data-plays', plays, { timeout: 15_000 })
    }

    // While the heading is closed the picture is not seen and nothing is painted on it.
    await expect(card).toBeHidden()
    expect(await rests(page, card)).toBe(true)
    expect(await isBare(card)).toBe(true)

    // The heading opened by keys: the picture is whole in the panel, says the usual time and the corner, and stands still.
    await tabTo(page, heading)
    await page.keyboard.press('Enter')
    await expect(card).toBeVisible()
    await expect.poll(() => wholeInPanel(card)).toBe(true)
    await says('one', 'corner', 'no')
    expect(await rests(page, card)).toBe(true)
    expect(await isBare(card)).toBe(false)

    // The pointer on a row plays again and again; when it leaves, the play ends and the picture stands.
    await pointAt(page, CARD.stays)
    await says('one', 'corner', 'yes')
    await expect.poll(() => rests(page, card), { timeout: 10_000 }).toBe(false)
    await pointAway(page)
    await says('one', 'corner', 'no')
    expect(await rests(page, card)).toBe(true)

    // A choice in either row plays once: the other place, then the shortest time.
    await pickNext(page, list(CARD.appears), 'ArrowDown', 'Beside the shape')
    await says('one', 'beside', 'yes')
    await says('one', 'beside', 'no')
    await pickNext(page, list(CARD.stays), 'ArrowUp', 'Half a second')
    await says('half', 'beside', 'yes')
    await says('half', 'beside', 'no')
    expect(await keptOfTheCard()).toEqual(['superglass.card', 'superglass.cardAppears'])

    // "Reset this tab to defaults" by its key: the usual time and the corner again, and nothing of the two choices is kept.
    await dialog(page).getByRole('button', { name: RESET }).press('Enter')
    await says('one', 'corner', 'yes')
    await says('one', 'corner', 'no')
    expect(await keptOfTheCard()).toEqual([])

    // Tab once round the tab never stops on a picture.
    await firstStop(page).focus()
    expect(await stopsOfTab(page, 30)).not.toContain('CANVAS')
    await pointAway(page)
    await says('one', 'corner', 'no')

    // The heading closed: the picture is not seen and rests.
    await heading.press('Enter')
    await expect(card).toBeHidden()
    expect(await rests(page, card)).toBe(true)

    // Where less motion is asked it shows the still moment for each row and never plays.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await heading.press('Enter')
    await expect(card).toBeVisible()
    for (const row of [CARD.stays, CARD.appears]) {
      await pointAt(page, row)
      await says('one', 'corner', 'no')
      expect(await rests(page, card)).toBe(true)
    }
    expect(errors).toEqual([])
  })
  test(`in the ${name} interface, in Settings, behind Marker on what is selected, a small picture shows the marker as it is set: it rests while the heading is closed, stands still as the rows open, plays for the row that is pointed at and once for a choice, shows no marker while the switch is off, and stands still where less motion is asked`, async ({ page }) => {
    // This person has the marker as a new browser has it: shown, with every choice the usual one.
    await page.addInitScript((key) => window.localStorage.setItem(key, '{}'), MARKER.kept)
    const errors = await openApp(page, query)
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Look')
    const part = markerPart(page)
    const marker = part.locator('canvas.settings__marker-sketch')
    const heading = part.getByRole('button', { name: MARKER.heading, exact: true })
    const shown = part.getByRole('switch', { name: `${MARKER.heading}: shown` })
    const list = (row: string): Locator => part.locator('.settings__flag-row').filter({ has: page.getByText(row, { exact: true }) }).locator('.k-select')
    /** What the picture says of itself: how the marker pulses, when it appears, whether it is shown, and whether a play runs. */
    const says = async (pulses: string, appears: string, isShown: 'always' | 'never', plays: 'yes' | 'no'): Promise<void> => {
      await expect(marker).toHaveAttribute('data-pulses', pulses)
      await expect(marker).toHaveAttribute('data-appears', appears)
      await expect(marker).toHaveAttribute('data-shown', isShown)
      await expect(marker).toHaveAttribute('data-plays', plays, { timeout: 20_000 })
    }

    // While the heading is closed the picture is not seen and nothing is painted on it.
    await expect(marker).toBeHidden()
    expect(await rests(page, marker)).toBe(true)
    expect(await isBare(marker)).toBe(true)

    // The heading opened by keys: the picture is whole in the panel, says the choices of a new browser, and stands still.
    await tabTo(page, heading)
    await page.keyboard.press('Enter')
    await expect(marker).toBeVisible()
    await expect.poll(() => wholeInPanel(marker)).toBe(true)
    await says('arriving', 'selecting', 'always', 'no')
    expect(await rests(page, marker)).toBe(true)
    expect(await isBare(marker)).toBe(false)
    const still = await painted(page, marker)

    // The pointer on a row plays again and again; when it leaves, the play ends and the picture stands as it stood.
    await pointAt(page, 'Pulses', part)
    await says('arriving', 'selecting', 'always', 'yes')
    await expect.poll(() => rests(page, marker), { timeout: 10_000 }).toBe(false)
    await pointAway(page)
    await says('arriving', 'selecting', 'always', 'no')
    expect(await rests(page, marker)).toBe(true)
    expect(await painted(page, marker)).toBe(still)

    // A choice by keys plays once: the marker pulses always, then it appears after a going.
    await pickNext(page, list('Pulses'), 'ArrowDown', 'Always')
    await says('showing', 'selecting', 'always', 'yes')
    await says('showing', 'selecting', 'always', 'no')
    await pickNext(page, list('Appears'), 'ArrowDown', 'After going to an item')
    await says('showing', 'going', 'always', 'yes')
    await says('showing', 'going', 'always', 'no')
    expect(await keptKeys(page)).toContain(MARKER.kept)
    const going = await painted(page, marker)
    expect(going).not.toBe(still)

    // The switch beside the heading, turned off by its key: the picture says so and shows no marker; the pointer on a row plays nothing.
    await shown.press('Space')
    await says('showing', 'going', 'never', 'no')
    expect(await painted(page, marker)).not.toBe(going)
    await pointAt(page, 'Pulses', part)
    await says('showing', 'going', 'never', 'no')
    expect(await rests(page, marker)).toBe(true)
    await pointAway(page)
    // On again: the marker stands where it stood, and nothing plays for the turn.
    await shown.press('Space')
    await says('showing', 'going', 'always', 'no')
    expect(await rests(page, marker)).toBe(true)
    expect(await painted(page, marker)).toBe(going)

    // "Reset this tab to defaults" by its key: the choices of the beginning, and the browser keeps nothing of the marker.
    await dialog(page).getByRole('button', { name: RESET }).press('Enter')
    await says('arriving', 'selecting', 'always', 'yes')
    await says('arriving', 'selecting', 'always', 'no')
    expect(await painted(page, marker)).toBe(still)
    expect(await keptKeys(page)).not.toContain(MARKER.kept)

    // Tab once round the tab never stops on a picture.
    expect(await stopsOfTab(page, 30)).not.toContain('CANVAS')
    await pointAway(page)
    await says('arriving', 'selecting', 'always', 'no')

    // Where less motion is asked the pointer on each of the five rows plays nothing: the picture rests.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const row of MARKER.rows) {
      await pointAt(page, row, part)
      await says('arriving', 'selecting', 'always', 'no')
      expect(await rests(page, marker)).toBe(true)
    }
    expect(errors).toEqual([])
  })
}
