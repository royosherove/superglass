import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The interfaces of Kiro and the products of Strands, as their own sites name them, are shapes of the catalogue:
 * found by name in the list of commands, offered on the left bar under their pack, in both interfaces, and drawn
 * by every icon set.
 */

const INTERFACES = [
  { name: 'AI factory', query: 'sample=tiny&mode=2d' },
  { name: 'Basic', query: 'app=basic&sample=tiny&mode=2d' },
]
const SETS = ['tiles', 'notation', 'schematic', 'slate', 'pictograms', 'factory-floor', 'silhouettes']
/** The new shapes by their pack on the left bar. Strands Box is a region: no set draws a picture for it. */
const BY_PACK: Record<string, string[]> = {
  Kiro: ['kiro-mobile', 'kiro-crew', 'kiro-vscode', 'kiro-acp', 'kiro-headless'],
  Strands: ['strands-factory', 'strands-harness', 'strands-harness-sdk', 'strands-decider', 'strands-stash', 'strands-labs', 'strands-shell', 'strands-evals', 'strands-box'],
}
const WITH_A_PICTURE = Object.values(BY_PACK).flat().filter((id) => id !== 'strands-box')
/** The shapes that came as files of a pack, each with a word of its own that finds it and where on the stage it is laid, from the middle. */
const FROM_FILES = [
  { typed: 'labs', concept: 'strands-labs', label: 'Strands Labs', dx: 260, dy: 220 },
  { typed: 'strands factory', concept: 'strands-factory', label: 'Strands Factory', dx: -320, dy: 250 },
  { typed: 'headless', concept: 'kiro-headless', label: 'Kiro headless', dx: -30, dy: 250 },
]

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const groupButton = (page: Page, group: string) => page.locator(`[data-rail="family"][data-family="${group}"]`)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')

/** Clicks the shape in hand onto the stage and answers what landed. */
async function layAt(page: Page, dx: number, dy: number): Promise<{ concept?: string; label: string; kind: string; art?: string }> {
  const before = await nodeCount(page)
  const centre = await stageCentre(page)
  await page.mouse.click(centre.x + dx, centre.y + dy)
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  const [id] = await lastNodeIds(page, 1)
  const landed = await page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art }
  }, id)
  // The new shape's name is being edited: leave it as it is.
  await page.keyboard.press('Escape')
  return landed
}

for (const { name, query } of INTERFACES) {
  test(`${name}: a Kiro interface and a Strands product are found by name after "/" and land as shapes`, async ({ page }) => {
    const errors = await openApp(page, query)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))

    await page.keyboard.press('/')
    await page.keyboard.type('kiro crew')
    await expect(lit(page)).toContainText('Kiro Crew')
    await page.keyboard.press('Enter')
    await expect.poll(() => inHand(page)).toBe('kiro-crew')
    expect(await layAt(page, 260, 220)).toEqual({ concept: 'kiro-crew', label: 'Kiro Crew', kind: 'art', art: 'tiles/kiro-crew' })

    // A region, as a sandbox is: it lands as a zone with its name and no picture.
    await page.keyboard.press('/')
    await page.keyboard.type('strands box')
    await expect(lit(page)).toContainText('Strands Box')
    await page.keyboard.press('Enter')
    await expect.poll(() => inHand(page)).toBe('strands-box')
    expect(await layAt(page, -320, 250)).toMatchObject({ concept: 'strands-box', label: 'Strands Box', kind: 'zone' })

    // "kiro" alone leads with the four shapes it led with before, and lists the new ones under them.
    await page.keyboard.press('/')
    await page.keyboard.type('kiro')
    await expect(lit(page)).toContainText('Kiro IDE')
    for (const title of ['Kiro Mobile', 'Kiro Crew', 'Kiro for VS Code', 'Kiro in an ACP editor']) {
      await expect(page.locator('[role="dialog"] [role="option"]').filter({ hasText: title }).first()).toBeAttached()
    }
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })

  test(`${name}: Strands Labs, Strands Factory and Kiro headless are found by a word of their own after "/" and land with a picture`, async ({ page }) => {
    const errors = await openApp(page, query)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))

    for (const { typed, concept, label, dx, dy } of FROM_FILES) {
      // With a shape selected AI factory lays the picked shape at once, joined to it: with none selected it comes in hand.
      await page.evaluate(() => window.__app.useUI.getState().clearSelection())
      await page.keyboard.press('/')
      await page.keyboard.type(typed)
      await expect(lit(page), typed).toContainText(label)
      await page.keyboard.press('Enter')
      await expect.poll(() => inHand(page), typed).toBe(concept)
      expect(await layAt(page, dx, dy), typed).toEqual({ concept, label, kind: 'art', art: `tiles/${concept}` })
    }
    expect(errors).toEqual([])
  })

  test(`${name}: the Library offers each of them under its group, and one picked there lands`, async ({ page }) => {
    const errors = await openApp(page, query)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))

    for (const [pack, ids] of Object.entries(BY_PACK)) {
      const button = groupButton(page, pack)
      await button.scrollIntoViewIfNeeded()
      await button.click({ button: 'right' })
      // One list under one title, the pack's name.
      expect(await page.locator('.rail-flyout [data-section]').evaluateAll((titles) => titles.map((title) => title.getAttribute('data-section')))).toEqual([pack])
      for (const id of ids) await expect(page.locator(`.rail-flyout [data-pick="${id}"]`), `${pack}: ${id}`).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.locator('.rail-flyout')).toHaveCount(0)
    }

    const strands = groupButton(page, 'Strands')
    await strands.scrollIntoViewIfNeeded()
    await strands.click({ button: 'right' })
    await page.locator('.rail-flyout [data-pick="strands-harness"]').click()
    await expect.poll(() => inHand(page)).toBe('strands-harness')
    expect(await layAt(page, 260, 220)).toEqual({ concept: 'strands-harness', label: 'Strands Harness', kind: 'art', art: 'tiles/strands-harness' })
    expect(errors).toEqual([])
  })
}

test('every icon set draws each of them, and a shape that is laid follows a change of set', async ({ page }) => {
  const errors = await openApp(page)
  await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
  await page.keyboard.press('/')
  await page.keyboard.type('kiro mobile')
  await expect(lit(page)).toContainText('Kiro Mobile')
  await page.keyboard.press('Enter')
  await expect.poll(() => inHand(page)).toBe('kiro-mobile')
  await layAt(page, 260, 220)
  const [id] = await lastNodeIds(page, 1)

  for (const set of SETS) {
    await page.evaluate((theme) => window.__app.useDoc.getState().setShapeTheme(theme), set)
    await expect.poll(() => page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId].art, id), set).toBe(`${set}/kiro-mobile`)
    const missing = await page.evaluate(
      ({ theme, ids }) => ids.filter((concept) => window.__app.art.packArtwork(`${theme}/${concept}`) === null),
      { theme: set, ids: WITH_A_PICTURE },
    )
    expect(missing, set).toEqual([])
    // Icon tiles has drawn each of them: no two are one picture. In the other sets two that are most like one concept wear one.
    const pictures = await page.evaluate(
      ({ theme, ids }) => ids.map((concept) => JSON.stringify(window.__app.art.packArtwork(`${theme}/${concept}`))),
      { theme: set, ids: WITH_A_PICTURE },
    )
    if (set === 'tiles') expect(new Set(pictures).size, set).toBe(WITH_A_PICTURE.length)
    expect(await page.evaluate((theme) => window.__app.art.themeArtId(theme, 'strands-box'), set), set).toBeNull()
  }
  expect(errors).toEqual([])
})
