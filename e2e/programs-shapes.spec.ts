import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The ten shapes of the pack "Files and programs" are found after "/" by their names and in the Library, in both
 * interfaces. A Script lands as a tile of its own in Icon tiles. The Library by pack has a section for the pack,
 * and the pack has no icon on the left bar until a person ticks it.
 */

const SHELLS = [
  { name: 'the simple UI', shell: 'lean' },
  { name: 'the classic UI', shell: 'full' },
]
/** The ten in the catalogue's order, each with the title of its row. */
const SHAPES = [
  { concept: 'programs-script', title: 'Script' },
  { concept: 'programs-system-service', title: 'System service' },
  { concept: 'programs-config-file', title: 'Config file' },
  { concept: 'programs-data-file', title: 'Data file' },
  { concept: 'programs-log-file', title: 'Log file' },
  { concept: 'programs-terminal-session', title: 'Terminal session' },
  { concept: 'programs-cli-tool', title: 'CLI tool' },
  { concept: 'programs-process', title: 'Process' },
  { concept: 'programs-timer', title: 'Timer' },
  { concept: 'programs-environment-variable', title: 'Environment variable' },
]
const SCRIPT = { concept: 'programs-script', label: 'Script', kind: 'art', art: 'tiles/programs-script', fill: '#5cc8b8' }
const PACK = 'Files and programs'

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const barIcons = (page: Page) => page.locator('[data-rail="family"]')
/** Whether the page is in the simple UI, where the list's Return puts a shape on the drawing. */
const simple = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('.app--lean') !== null)

/** Takes a shape by its name typed after "/": in the classic UI it waits in the hand, in the simple UI the same Return puts it on the drawing with its name open. */
async function takeByTyping(page: Page, title: string, concept: string): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  const before = await nodeCount(page)
  await page.keyboard.press('/')
  await page.keyboard.type(title.toLowerCase())
  await expect(lit(page), title).toContainText(title)
  await page.keyboard.press('Enter')
  if (!(await simple(page))) {
    await expect.poll(() => inHand(page), title).toBe(concept)
    return
  }
  await expect.poll(() => nodeCount(page), title).toBe(before + 1)
  await expect(page.locator('[data-testid="label-editor"] textarea'), title).toBeFocused()
  const [id] = await lastNodeIds(page, 1)
  expect(await page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId].concept, id), title).toBe(concept)
}

/** Clicks the shape in hand onto the stage where the classic UI holds one, and answers what the newest shape of the drawing is. */
async function landed(page: Page) {
  if (!(await simple(page))) {
    const before = await nodeCount(page)
    const centre = await stageCentre(page)
    await page.mouse.click(centre.x + 260, centre.y + 220)
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
  }
  const [id] = await lastNodeIds(page, 1)
  // The new shape's name is being edited: leave it as it is.
  await page.keyboard.press('Escape')
  return page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, fill: node.style.fill }
  }, id)
}

for (const { name, shell } of SHELLS) {
  test(`AI factory, ${name}: each of the ten shapes of the pack Files and programs is taken by its name typed after "/", and a Script lands as its own tile in Icon tiles`, async ({ page }) => {
    // Ten names, each typed letter by letter into a list that is made anew for every letter.
    test.slow()
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))

    for (const { concept, title } of SHAPES.filter((one) => one.concept !== SCRIPT.concept)) {
      await takeByTyping(page, title, concept)
      // Escape lets the shape go again, or closes its name.
      await page.keyboard.press('Escape')
      await expect.poll(() => inHand(page), title).toBeNull()
    }
    await takeByTyping(page, SCRIPT.label, SCRIPT.concept)
    expect(await landed(page)).toEqual(SCRIPT)
    expect(errors).toEqual([])
  })
}

test('the Library by pack has a section Files and programs with ten tiles, leads with Timer for "timer", and the left bar has no icon for the pack', async ({ page }) => {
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
  expect(sections.slice(sections.indexOf('Extensions'), sections.indexOf('Flow') + 1)).toEqual(['Extensions', PACK, 'Flow'])
  expect(await library.locator('[data-pick^="programs-"]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick')))).toEqual(SHAPES.map((one) => one.concept))

  await field.fill('timer')
  await expect(library.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', 'programs-timer')
  expect(errors).toEqual([])
})
