import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The Title of the pack "Text blocks" is found after "/" by its name, in both interfaces, and lands as one text shape
 * in the monospace font: a line of letters in Classic shapes, in Icon tiles and in a set that a script writes, never
 * a tile. A Code block and a Terminal are found the same way and land as one note each, in the monospace font on a
 * ground of its own: a note in every icon set too. The lines typed into one are kept with the spaces before them.
 * The Library by pack has a section for the pack, and the pack has no icon on the left bar until a person ticks it.
 */

const SHELLS = [
  { name: 'the simple UI', shell: 'lean' },
  { name: 'the classic UI', shell: 'full' },
]
const CONCEPT = 'text-blocks-title'
/** A new Title as it lands, whatever the icon set of the drawing: its words stand and face the reader in 3D. */
const LANDED = { concept: CONCEPT, label: 'Title', kind: 'text', art: undefined, font: 'mono', fontSize: 28, labelMode: 'billboard', width: 480, depth: 60 }
const SETS = ['classic', 'tiles', 'schematic']
/** The two blocks of several lines: what is typed after "/", the row that is lit, the row under it where an older shape stands there, and the note that lands. */
const BLOCKS = [
  { typed: 'code block', name: 'Code block', says: 'Lines of code in the monospace font', under: undefined, landed: { concept: 'text-blocks-code-block', label: 'Code block', kind: 'note', art: undefined, font: 'mono', fill: '#dfe5ee', width: 420, depth: 180 } },
  { typed: 'terminal', name: 'Terminal', says: 'The lines of a shell', under: 'Terminal agent', landed: { concept: 'text-blocks-terminal', label: '$', kind: 'note', art: undefined, font: 'mono', fill: '#1d1f24', width: 420, depth: 140 } },
]
/** Three lines of a made-up bakery: the second stands four blanks in from the left. */
const LINES = ['for loaf in oven:', '    cool(loaf)', 'shelve()']
const PACK = 'Text blocks'

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const barIcons = (page: Page) => page.locator('[data-rail="family"]')
/** Whether the page is in the simple UI, where the list's Return puts a shape on the drawing. */
const simple = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('.app--lean') !== null)

const rowsOfTheList = (page: Page) => page.locator('[role="dialog"] [role="option"]')

/** Takes a shape of the pack by its name typed after "/": in the classic UI it waits in the hand, in the simple UI the same Return puts it on the drawing with its name open. */
async function takeByTyping(page: Page, typed = 'title', name = 'Title', says = 'One large line in the monospace font', concept = CONCEPT, under?: string): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  const before = await nodeCount(page)
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
  await expect(lit(page)).toContainText(name)
  await expect(lit(page)).toContainText(says)
  if (under !== undefined) {
    await expect(rowsOfTheList(page).nth(0)).toHaveAttribute('aria-selected', 'true')
    await expect(rowsOfTheList(page).nth(1)).toContainText(under)
  }
  await page.keyboard.press('Enter')
  if (!(await simple(page))) {
    await expect.poll(() => inHand(page)).toBe(concept)
    return
  }
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  await expect(page.locator('[data-testid="label-editor"] textarea')).toBeFocused()
}

/** Clicks the shape in hand onto the stage where the classic UI holds one, and answers the id of the newest shape of the drawing. */
async function landedId(page: Page, place: number): Promise<string> {
  if (!(await simple(page))) {
    const before = await nodeCount(page)
    const centre = await stageCentre(page)
    await page.mouse.click(centre.x - 200, centre.y + 150 + place * 45)
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
  }
  const [id] = await lastNodeIds(page, 1)
  return id
}

/** What the newest shape of the drawing is, its name left as it is: a Title. */
async function landed(page: Page, place: number) {
  const id = await landedId(page, place)
  await page.keyboard.press('Escape')
  return page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, font: node.style.font, fontSize: node.style.fontSize, labelMode: node.style.labelMode, width: node.size.width, depth: node.size.depth }
  }, id)
}

/** What a note of the drawing is: its concept, its words, its font, its ground and its room. */
const noteOf = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, font: node.style.font, fill: node.style.fill, width: node.size.width, depth: node.size.depth }
  }, id)

for (const { name, shell } of SHELLS) {
  test(`AI factory, ${name}: "title" typed after "/" and Return lands one line of letters in the monospace font, in Classic shapes, in Icon tiles and in Schematic`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    for (const [place, set] of SETS.entries()) {
      await page.evaluate((id) => window.__app.useDoc.getState().setShapeTheme(id), set)
      const before = await nodeCount(page)
      await takeByTyping(page)
      expect(await landed(page, place), set).toEqual(LANDED)
      expect(await nodeCount(page), set).toBe(before + 1)
    }
    expect(errors).toEqual([])
  })
}

for (const { name, shell } of SHELLS) {
  for (const block of BLOCKS) {
    test(`AI factory, ${name}: "${block.typed}" typed after "/" lights ${block.name}${block.under === undefined ? '' : ` with ${block.under} under it`}, and Return lands one note in the monospace font on its ground, in Classic shapes, in Icon tiles and in Schematic`, async ({ page }) => {
      const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
      for (const [place, set] of SETS.entries()) {
        await page.evaluate((id) => window.__app.useDoc.getState().setShapeTheme(id), set)
        const before = await nodeCount(page)
        // The row under the lit one is asked on the drawing that holds no such note yet: once one stands there, the list offers to go to it.
        await takeByTyping(page, block.typed, block.name, block.says, block.landed.concept, place === 0 ? block.under : undefined)
        const id = await landedId(page, place)
        await page.keyboard.press('Escape')
        expect(await noteOf(page, id), set).toEqual(block.landed)
        expect(await nodeCount(page), set).toBe(before + 1)
      }
      expect(errors).toEqual([])
    })
  }
}

test('AI factory, the simple UI: the row that faces the camera is ticked for a new Title, and "Label: Lie flat" of the list of commands lays its words down in one step', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=lean')
  await takeByTyping(page)
  const id = await landedId(page, 0)
  await page.keyboard.press('Escape')
  const said = () => page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId].style.labelMode ?? null, id)
  const ticked = (command: string) => page.evaluate((asked) => window.__app.allCommands().find((one: { id: string }) => one.id === asked).checked() as boolean, command)
  const steps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)
  await page.evaluate((nodeId) => window.__app.useUI.getState().select({ nodeIds: [nodeId], edgeIds: [] }), id)
  expect([await said(), await ticked('look.label.billboard'), await ticked('look.label.flat')]).toEqual(['billboard', true, false])
  const before = await steps()
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('label lie flat')
  await expect(page.locator('.palette__row[aria-selected="true"]')).toContainText('Label: Lie flat')
  await page.keyboard.press('Enter')
  await expect.poll(said).toBe('flat')
  expect([await steps(), await ticked('look.label.billboard'), await ticked('look.label.flat')]).toEqual([before + 1, false, true])
  expect(errors).toEqual([])
})

test('AI factory, the simple UI: three lines typed into a new Code block, the second begun with four blanks, are kept to the letter', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=lean')
  const [code] = BLOCKS
  await takeByTyping(page, code.typed, code.name, code.says, code.landed.concept)
  const id = await landedId(page, 0)
  // The name of the new shape is open with its words selected: the lines are typed over them, a line break by Shift and Return.
  for (const [at, line] of LINES.entries()) {
    if (at > 0) await page.keyboard.press('Shift+Enter')
    await page.keyboard.type(line)
  }
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await noteOf(page, id)).label).toBe(LINES.join('\n'))
  expect(await noteOf(page, id)).toEqual({ ...code.landed, label: LINES.join('\n') })
  expect(errors).toEqual([])
})

test('the Library by pack has a section Text blocks with three tiles, Title, Code block and Terminal, leads with Title for "headline" and with the Code block for "snippet", and the left bar has no icon for the pack', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  // The bar stands still first: its count is read twice a moment apart.
  await expect.poll(async () => [await barIcons(page).count(), await barIcons(page).count()]).toEqual([22, 22])
  expect(await barIcons(page).evaluateAll((all) => all.map((one) => one.getAttribute('data-family')))).not.toContain(PACK)

  await page.locator('[data-rail="library"]').click()
  const field = page.getByRole('combobox', { name: 'Search concepts' })
  await expect(field).toBeFocused()
  const library = page.locator('.rail-library')
  await expect(page.getByRole('radiogroup', { name: 'Group shapes' }).getByRole('radio', { name: 'By pack', exact: true })).toBeChecked()
  const sections = await library.locator('[data-section]').evaluateAll((titles) => titles.map((title) => title.getAttribute('data-section')))
  expect(sections.slice(sections.indexOf('Tests'), sections.indexOf('Threat modelling') + 1)).toEqual(['Tests', PACK, 'Threat modelling'])
  expect(await library.locator('[data-pick^="text-blocks-"]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick')))).toEqual([CONCEPT, ...BLOCKS.map((block) => block.landed.concept)])

  await field.fill('headline')
  await expect(library.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', CONCEPT)
  await field.fill('snippet')
  await expect(library.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', BLOCKS[0].landed.concept)
  expect(errors).toEqual([])
})
