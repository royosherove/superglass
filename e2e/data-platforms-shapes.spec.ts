import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The twenty-five shapes of the pack "Data platforms" are found after "/" by their names and in the Library, in both
 * interfaces, and three of them by a short name or an everyday word: "kusto", "mf4" and "jupyter". A ClickHouse lands as a tile of its own in Icon
 * tiles and its table as a plain rounded box. The Library by pack has a section for the pack, and the pack has no
 * icon on the left bar until a person ticks it.
 */

const SHELLS = [
  { name: 'the simple UI', shell: 'lean' },
  { name: 'the classic UI', shell: 'full' },
]
/** The twenty-five in the catalogue's order, each with the title of its row: the eight general shapes, then the seventeen of products and formats. */
const SHAPES = [
  { concept: 'data-catalog', title: 'Data catalog' },
  { concept: 'ingestion-job', title: 'Ingestion job' },
  { concept: 'topic', title: 'Topic' },
  { concept: 'query-engine', title: 'Query engine' },
  { concept: 'data-warehouse', title: 'Data warehouse' },
  { concept: 'dashboard', title: 'Dashboard' },
  { concept: 'notebook', title: 'Notebook' },
  { concept: 'data-lake', title: 'Data lake' },
  { concept: 'clickhouse', title: 'ClickHouse' },
  { concept: 'clickhouse-table', title: 'ClickHouse table' },
  { concept: 'databricks', title: 'Databricks' },
  { concept: 'databricks-managed-table', title: 'Databricks managed table' },
  { concept: 'databricks-foreign-catalog', title: 'Databricks foreign catalog' },
  { concept: 'azure-data-explorer', title: 'Azure Data Explorer' },
  { concept: 'azure-data-explorer-table', title: 'Azure Data Explorer table' },
  { concept: 'iceberg-table', title: 'Iceberg table' },
  { concept: 'delta-table', title: 'Delta table' },
  { concept: 'parquet-files', title: 'Parquet files' },
  { concept: 'mdf-recording', title: 'MDF recording' },
  { concept: 'signal-catalog', title: 'Signal catalog' },
  { concept: 'dataset', title: 'Dataset' },
  { concept: 'edelbyte', title: 'Edelbyte' },
  { concept: 'edelbyte-table', title: 'Edelbyte table' },
  { concept: 'edelbyte-lake-table', title: 'Edelbyte lake table' },
  { concept: 'snowflake', title: 'Snowflake' },
]
const IDS = SHAPES.map((one) => one.concept)
/** A short name that people say for a shape, with the shape it finds. */
const SHORT_NAMES = [
  { typed: 'kusto', concept: 'azure-data-explorer', title: 'Azure Data Explorer' },
  { typed: 'mf4', concept: 'mdf-recording', title: 'MDF recording' },
  { typed: 'jupyter', concept: 'notebook', title: 'Notebook' },
]
const CLICKHOUSE = { concept: 'clickhouse', label: 'ClickHouse', kind: 'art', art: 'tiles/clickhouse', fill: '#faff69' }
const ITS_TABLE = { concept: 'clickhouse-table', label: 'ClickHouse table', kind: 'roundedBox', art: undefined, fill: '#faff69' }
const PACK = 'Data platforms'

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const barIcons = (page: Page) => page.locator('[data-rail="family"]')
/** Whether the page is in the simple UI, where the list's Return puts a shape on the drawing. */
const simple = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('.app--lean') !== null)

/** Takes a shape by what is typed after "/": in the classic UI it waits in the hand, in the simple UI the same Return puts it on the drawing with its name open. */
async function takeByTyping(page: Page, typed: string, title: string, concept: string): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  const before = await nodeCount(page)
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
  await expect(lit(page), typed).toContainText(title)
  await page.keyboard.press('Enter')
  if (!(await simple(page))) {
    await expect.poll(() => inHand(page), typed).toBe(concept)
    return
  }
  await expect.poll(() => nodeCount(page), typed).toBe(before + 1)
  await expect(page.locator('[data-testid="label-editor"] textarea'), typed).toBeFocused()
  const [id] = await lastNodeIds(page, 1)
  expect(await page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId].concept, id), typed).toBe(concept)
}

/** Lets the shape in hand go again, or closes the name of the one that was put on the drawing. */
async function letGo(page: Page, typed: string): Promise<void> {
  await page.keyboard.press('Escape')
  await expect.poll(() => inHand(page), typed).toBeNull()
}

/** Clicks the shape in hand onto the stage where the classic UI holds one, and answers what the newest shape of the drawing is. */
async function landed(page: Page, right: number) {
  if (!(await simple(page))) {
    const before = await nodeCount(page)
    const centre = await stageCentre(page)
    await page.mouse.click(centre.x + right, centre.y + 220)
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
  test(`AI factory, ${name}: each of the twenty-five shapes of the pack Data platforms is taken by its name typed after "/", kusto finds Azure Data Explorer, mf4 finds MDF recording and jupyter finds Notebook, and a ClickHouse lands as its own tile in Icon tiles, its table as a plain rounded box`, async ({ page }) => {
    // Twenty-four names, each typed letter by letter into a list that is made anew for every letter.
    test.slow()
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))

    for (const { concept, title } of SHAPES.filter((one) => one.concept !== CLICKHOUSE.concept && one.concept !== ITS_TABLE.concept)) {
      await takeByTyping(page, title.toLowerCase(), title, concept)
      await letGo(page, title)
    }
    for (const { typed, concept, title } of SHORT_NAMES) {
      await takeByTyping(page, typed, title, concept)
      await letGo(page, typed)
    }
    await takeByTyping(page, CLICKHOUSE.label.toLowerCase(), CLICKHOUSE.label, CLICKHOUSE.concept)
    expect(await landed(page, 160)).toEqual(CLICKHOUSE)
    await takeByTyping(page, ITS_TABLE.label.toLowerCase(), ITS_TABLE.label, ITS_TABLE.concept)
    expect(await landed(page, 360)).toEqual(ITS_TABLE)
    expect(errors).toEqual([])
  })
}

test('the Library by pack has a section Data platforms with twenty-five tiles, leads with Azure Data Explorer for "kusto", and the left bar has no icon for the pack', async ({ page }) => {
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
  // The sections stand A to Z: this one between Context and Decisions, whichever pack joins the two.
  const between = sections.slice(sections.indexOf('Context'), sections.indexOf('Decisions') + 1)
  expect(between).toContain(PACK)
  expect(between).toEqual([...between].sort((one, other) => (one ?? '').localeCompare(other ?? '')))
  const tiles = await library.locator('[data-pick]').evaluateAll((all) => all.map((tile) => tile.getAttribute('data-pick') ?? ''))
  expect(tiles.filter((tile) => IDS.includes(tile))).toEqual(IDS)

  await field.fill('kusto')
  await expect(library.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', 'azure-data-explorer')
  expect(errors).toEqual([])
})
