import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The shapes of the pack "Open Factory Spec" are found after "/" by their names, in the Library by the pack's
 * name and on the left bar by the pack's icon, in both interfaces. Each lands as a tile of its own in Icon tiles,
 * shows the picture of a built-in shape in the other sets that have pictures, and is its outline in Classic
 * shapes.
 */

const INTERFACES = [
  { name: 'AI factory', query: 'sample=tiny&mode=2d' },
  { name: 'Basic', query: 'app=basic&sample=tiny&mode=2d' },
]
const SHELLS = [
  { name: 'the simple UI', shell: 'lean' },
  { name: 'the classic UI', shell: 'full' },
]
/** The twelve in the catalogue's order, each with the title of its row. */
const SHAPES = [
  { concept: 'open-factory-configuration', title: 'Factory configuration' },
  { concept: 'open-factory-stage', title: 'Blueprint stage' },
  { concept: 'open-factory-gate', title: 'Human gate' },
  { concept: 'open-factory-start', title: 'Blueprint start' },
  { concept: 'open-factory-end', title: 'Blueprint end' },
  { concept: 'open-factory-foreman', title: 'Foreman' },
  { concept: 'open-factory-worker', title: 'Factory worker' },
  { concept: 'open-factory-automation', title: 'Factory automation' },
  { concept: 'open-factory-webhook', title: 'Webhook source' },
  { concept: 'open-factory-runner', title: 'Factory runner' },
  { concept: 'open-factory-scorer', title: 'Scorer' },
  { concept: 'open-factory-benchmark', title: 'Factory benchmark' },
]
const FOREMAN = { concept: 'open-factory-foreman', label: 'Foreman', kind: 'art', art: 'tiles/open-factory-foreman', fill: '#1fc8b8' }
const HUMAN_GATE = { concept: 'open-factory-gate', label: 'Human gate', kind: 'art', art: 'tiles/open-factory-gate', fill: '#ff9a3d' }
const WORKER = { concept: 'open-factory-worker', label: 'Worker', kind: 'art', art: 'tiles/open-factory-worker', fill: '#a8ecc0' }

type Laid = { concept?: string; label: string; kind: string; art?: string; fill: string }

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const barIcon = (page: Page, pack: string) => page.locator(`[data-rail="family"][data-family="${pack}"]`)
const laid = (page: Page, id: string): Promise<Laid> =>
  page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, fill: node.style.fill }
  }, id)

/** Clicks the shape in hand onto the stage and answers the id of what landed; in the simple UI, the id of the shape that the list has just put on the drawing. */
async function layAt(page: Page, dx: number, dy: number): Promise<string> {
  // In the simple UI the list's Return has put the shape on the drawing already: nothing is in the hand to click down.
  if (!(await simple(page))) {
    const before = await nodeCount(page)
    const centre = await stageCentre(page)
    await page.mouse.click(centre.x + dx, centre.y + dy)
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
  }
  const [id] = await lastNodeIds(page, 1)
  // The new shape's name is being edited: leave it as it is.
  await page.keyboard.press('Escape')
  return id
}

/** Whether the page is in the simple UI, where the list's Return puts a shape on the drawing. */
const simple = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('.app--lean') !== null)

/**
 * Takes a shape by what is typed after "/". In the classic UI it waits in the hand (with a shape selected AI factory
 * would lay it at once, joined to it). In the simple UI the same Return puts it on the drawing as a shape of its own,
 * its name open.
 */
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

for (const { name, query } of INTERFACES) {
  for (const { name: ui, shell } of SHELLS) {
    test(`${name}, ${ui}: each of the twelve shapes of the pack ${shell === 'lean' ? 'is put on the drawing' : 'is taken in hand'} by its name typed after "/", and the Foreman lands as its own tile in Icon tiles`, async ({ page }) => {
      const errors = await openApp(page, `${query}&shell=${shell}`)
      await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))

      for (const { concept, title } of SHAPES.filter((one) => one.concept !== FOREMAN.concept)) {
        await takeByTyping(page, title.toLowerCase(), title, concept)
        // Escape lets the shape go again.
        await page.keyboard.press('Escape')
        await expect.poll(() => inHand(page), title).toBeNull()
      }
      await takeByTyping(page, 'foreman', 'Foreman', FOREMAN.concept)
      expect(await laid(page, await layAt(page, 260, 220))).toEqual(FOREMAN)
      expect(errors).toEqual([])
    })
  }

  test(`${name}: the Library of the classic UI finds the twelve by "open factory spec", the card "Factory configuration" first, and the Human gate picked there lands as its own tile`, async ({ page }) => {
    const errors = await openApp(page, `${query}&shell=full`)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
    await page.locator('[data-rail="library"]').click()
    const field = page.getByRole('combobox', { name: 'Search concepts' })
    await expect(field).toBeFocused()
    await field.fill('open factory spec')

    const library = page.locator('.rail-library')
    await expect(library.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', 'open-factory-configuration')
    expect(await library.locator('[data-pick]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick')))).toEqual(SHAPES.map((one) => one.concept))

    await library.locator('[data-pick="open-factory-gate"]').click()
    await expect.poll(() => inHand(page)).toBe('open-factory-gate')
    expect(await laid(page, await layAt(page, 260, 220))).toEqual(HUMAN_GATE)
    expect(errors).toEqual([])
  })

  test(`${name}: the left bar shows the pack's icon between "C4 model" and "Abstract bindings"; it opens the twelve under the pack's name, and the Factory worker picked there lands as its own tile`, async ({ page }) => {
    const errors = await openApp(page, query)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
    const packs = await page.locator('[data-rail="family"]').evaluateAll((all) => all.map((one) => one.getAttribute('data-family')))
    expect(packs.slice(-3)).toEqual(['C4 model', 'Open Factory Spec', 'Abstract bindings'])

    const icon = barIcon(page, 'Open Factory Spec')
    await expect(icon).toHaveAttribute('aria-label', 'Open Factory Spec. Click to add Factory configuration. Hold, right-click or press Right for all 12')
    await icon.click({ button: 'right' })
    expect(await page.locator('.rail-flyout [data-section]').evaluateAll((all) => all.map((one) => one.getAttribute('data-section')))).toEqual(['Open Factory Spec'])
    expect(await page.locator('.rail-flyout [data-pick]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick')))).toEqual(SHAPES.map((one) => one.concept))
    await page.locator('.rail-flyout [data-pick="open-factory-worker"]').click()
    await expect.poll(() => inHand(page)).toBe('open-factory-worker')
    await expect(icon).toHaveAttribute('data-shows', 'open-factory-worker')
    expect(await laid(page, await layAt(page, 260, 220))).toEqual(WORKER)
    expect(errors).toEqual([])
  })
}

test('a stage and a human gate that are laid are their own tiles in Icon tiles, show another shape\'s picture in the other sets with pictures, and are their outlines in Classic shapes; the drawing exports as a picture and as a file that name them', async ({ page }) => {
  const errors = await openApp(page)
  await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
  await takeByTyping(page, 'blueprint stage', 'Blueprint stage', 'open-factory-stage')
  const stage = await layAt(page, 260, 220)
  await takeByTyping(page, 'human gate', 'Human gate', 'open-factory-gate')
  const gate = await layAt(page, -320, 250)

  const sets = await page.evaluate(() => (window.__app.art.shapeThemes() as Array<{ id: string }>).map((set) => set.id))
  expect(sets).toContain('classic')
  expect(sets).toContain('tiles')
  expect(sets.length).toBeGreaterThan(2)
  for (const set of sets) {
    await page.evaluate((theme) => window.__app.useDoc.getState().setShapeTheme(theme), set)
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.settings.shapeTheme), set).toBe(set)
    const [asStage, asGate] = [await laid(page, stage), await laid(page, gate)]
    if (set === 'classic') {
      expect(asStage, set).toEqual({ concept: 'open-factory-stage', label: 'Stage', kind: 'roundedBox', art: undefined, fill: '#8fc7ff' })
      expect(asGate, set).toEqual({ concept: 'open-factory-gate', label: 'Human gate', kind: 'hexagon', art: undefined, fill: '#ff9a3d' })
    } else {
      expect(asStage, set).toMatchObject({ concept: 'open-factory-stage', label: 'Stage', kind: 'art', art: `${set}/open-factory-stage` })
      expect(asGate, set).toMatchObject({ concept: 'open-factory-gate', label: 'Human gate', kind: 'art', art: `${set}/open-factory-gate` })
    }
    if (set === 'tiles') expect([asStage.fill, asGate.fill], set).toEqual(['#8fc7ff', '#ff9a3d'])
  }

  const picture = await page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg', {})).blob.text())
  for (const label of ['Stage', 'Human gate']) expect(picture, label).toContain(`>${label}<`)
  const file = await page.evaluate(async () => (await window.__app.exportApi.exportDiagram('json', {})).blob.text())
  const concepts = Object.values((JSON.parse(file) as { nodes: Record<string, { concept?: string }> }).nodes).map((node) => node.concept)
  expect(concepts).toEqual(expect.arrayContaining(['open-factory-stage', 'open-factory-gate']))
  expect(errors).toEqual([])
})
