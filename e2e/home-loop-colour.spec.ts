import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { homeLoopPoint, homeLoopReach, LOOP_MENU_ROWS, openApp, settled, ui, viewAtRest } from './helpers.ts'
import type { OnPage } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * The colour and the turn of a picked loop, in both interfaces, on the example of a home with three loops: the
 * loop from Home to South-west. By real keys and a real pointer: the rows of its menu, one Undo for each, and the
 * same two from the list of commands. What is read is what the page says: the ticked row of the menu, the tick of
 * each command, and the status line, which names the loop from the shape that it runs from.
 */

const INTERFACES = { advanced: 'sample=loops&mode=2d', simple: 'sample=loops&mode=2d&shell=lean' }
const LOOP = 'h_southwest'
/** The two rows of the menu (`COLOUR_ROW` and `REVERSE_ROW` of src/commands/defs/homeLoopWords.ts, whose own row holds the two to the letter). */
const COLOUR_ROW = 'Colour'
const REVERSE_ROW = 'Reverse'
const REVERSE = 'edit.homeLoop.reverse'
const COLOURS = 'edit.homeLoop.colour.'

test.use({ viewport: { width: 1280, height: 800 } })

/** A command of the page as its list has it: its title and whether it is ticked now. */
interface Listed {
  id: string
  title: string
  ticked: boolean
}

/** These commands of the page, in the order of its list: those whose id begins so. */
const commands = (page: Page, begins: string): Promise<Listed[]> =>
  page.evaluate(
    (prefix) =>
      (window.__app.allCommands() as Array<{ id: string; title: string; checked?: () => boolean }>)
        .filter((one) => one.id.startsWith(prefix))
        .map((one) => ({ id: one.id, title: one.title, ticked: one.checked?.() === true })),
    begins,
  )
/** The name of a colour as its row says it: what its title says after "Loop colour: ". */
const nameOf = ({ title }: Listed): string => title.slice(title.indexOf(': ') + 2)
/** The names of the colours that are ticked now: one where the loop has one of the six. */
const tickedColours = async (page: Page): Promise<string[]> => (await commands(page, COLOURS)).filter((one) => one.ticked).map(nameOf)

/** Waits until what the stage draws of the loop stands still. */
async function loopAtRest(page: Page): Promise<void> {
  let was = ''
  for (let look = 0; look < 100; look++) {
    const said = JSON.stringify(await homeLoopReach(page, LOOP))
    if (said !== 'null' && said === was) return
    was = said
    await settled(page)
  }
  throw new Error('What the stage draws of the loop did not come to rest.')
}

/** The open menus, the menu of the loop first and what opens from a row of it after it. */
const level = (page: Page, at: number): Locator => page.locator('.k-menu').nth(at)
const rows = (page: Page, at: number): Locator => level(page, at).locator('[role^="menuitem"]')
const row = (page: Page, at: number, words: string): Locator => rows(page, at).filter({ hasText: new RegExp(`^${words}`) })
const picked = (page: Page) => expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(LOOP)
const status = (page: Page): Locator => page.locator('.chrome-status__hint')

/** A click of the other button on the line of the loop: its menu is open, with its eight rows. */
async function openMenu(page: Page): Promise<void> {
  await loopAtRest(page)
  const line = (await homeLoopPoint(page, LOOP)) as OnPage
  await page.mouse.click(line.x, line.y, { button: 'right' })
  await expect(page.getByRole('menu', { name: 'Loop menu' })).toBeVisible()
  await expect(rows(page, 0)).toHaveText(LOOP_MENU_ROWS)
}

/** The list of commands by its key, a title typed, and Enter on the row that leads. */
async function fromTheList(page: Page, title: string): Promise<void> {
  await pressChord(page, 'Mod+K', 'windows')
  await expect(page.locator('.palette__field input')).toBeFocused()
  await page.keyboard.type(title)
  await expect(page.getByRole('option', { selected: true })).toContainText(title)
  await page.keyboard.press('Enter')
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`${name} UI: a picked loop takes another colour from the Colour row of its menu and is turned round by Reverse, each undone by one Undo; the list of commands does the same`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    await loopAtRest(page)

    // A click on its line picks the loop. It has one of the six colours, and the status line names it from Home.
    const line = (await homeLoopPoint(page, LOOP)) as OnPage
    await page.mouse.click(line.x, line.y)
    await picked(page)
    const colours = await commands(page, COLOURS)
    expect(colours).toHaveLength(6)
    const [first] = await tickedColours(page)
    expect(first).toBeDefined()
    const [other, third] = colours.map(nameOf).filter((colour) => colour !== first)
    const [reverse] = await commands(page, REVERSE)
    await expect(status(page)).toContainText('Loop from "Home" to "South-west".')

    // Its menu has six rows; Colour opens the six colours, the one of the loop ticked.
    await openMenu(page)
    await row(page, 0, COLOUR_ROW).hover()
    await expect(rows(page, 1)).toHaveText(colours.map((colour) => new RegExp(`^${nameOf(colour)}`)))
    await expect(level(page, 1).locator('[aria-checked="true"]')).toHaveText(new RegExp(`^${first}`))

    // A press on another colour: the loop has that colour and is still picked, and the menu ticks it.
    await row(page, 1, other).click()
    await expect.poll(() => tickedColours(page)).toEqual([other])
    await picked(page)
    await openMenu(page)
    await row(page, 0, COLOUR_ROW).hover()
    await expect(level(page, 1).locator('[aria-checked="true"]')).toHaveText(new RegExp(`^${other}`))
    // A press on the ticked colour closes the menu and lays no step: the one Undo that follows goes back to the first colour.
    await row(page, 1, other).click()
    await expect(page.locator('.k-menu')).toHaveCount(0)
    await picked(page)

    // One Undo: the colour of the beginning, the loop still picked.
    await pressChord(page, 'Mod+Z', 'windows')
    await expect.poll(() => tickedColours(page)).toEqual([first])
    await picked(page)

    // Reverse by its row: the status line names the loop from South-west. One Undo: from Home again.
    await openMenu(page)
    await row(page, 0, REVERSE_ROW).click()
    await expect(status(page)).toContainText('Loop from "South-west" to "Home".')
    await picked(page)
    await pressChord(page, 'Mod+Z', 'windows')
    await expect(status(page)).toContainText('Loop from "Home" to "South-west".')
    await picked(page)

    // The list of commands does the same two, each by its title.
    await fromTheList(page, reverse.title)
    await expect(status(page)).toContainText('Loop from "South-west" to "Home".')
    await picked(page)
    await fromTheList(page, colours.find((colour) => nameOf(colour) === third)!.title)
    await expect.poll(() => tickedColours(page)).toEqual([third])
    await picked(page)
    expect(errors).toEqual([])
  })
}
