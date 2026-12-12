import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * The number on a tab that is not in front: how many changes by others are still flagged in its diagram, in a
 * real browser, by a real pointer. No server stands behind these cases: a change is laid as the link to the
 * workspace lays it, the two versions of the drawing through the page's door for changes of others
 * (`window.__app.changeFlags`), by the name of an agent, and the newer one onto the stage.
 */

const EXAMPLE = 'sample=agent-platform-2027'
const SENTENCE = '3 changes by others are flagged in this diagram.'
/** A tab is a card of this height, in pixels. */
const TAB_HEIGHT = 26

const tabs = (page: Page) => page.locator('.doc-tabs [role="tab"]')
const plates = (page: Page) => page.locator('.doc-tabs__flags')
const countOnStage = (page: Page) => page.locator('.flag-count__count')

/** Somebody else renames the first `many` shapes of the drawing in front, in one change. */
const renamedOutside = (page: Page, many: number) =>
  page.evaluate((count) => {
    const { useDoc, changeFlags } = window.__app
    const before = useDoc.getState().doc
    const nodes = { ...before.nodes }
    for (const id of Object.keys(nodes).slice(0, count)) nodes[id] = { ...nodes[id], label: `${nodes[id].label} again` }
    const after = { ...before, nodes }
    changeFlags.noteOutsideChange(before, after, { by: 'mcp' })
    useDoc.setState((state: { revision: number }) => ({ doc: after, revision: state.revision + 1 }))
  }, many)

/** A box on the page: its left, top, right and bottom edge. */
async function edges(of: Locator): Promise<{ left: number; top: number; right: number; bottom: number }> {
  const { x, y, width, height } = (await of.boundingBox())!
  return { left: x, top: y, right: x + width, bottom: y + height }
}

for (const [ui, query] of [
  ['classic', EXAMPLE],
  ['simple', `${EXAMPLE}&shell=lean`],
] as const) {
  test(`a tab that is not in front says how many changes of others are flagged in its diagram, and says nothing once they are cleared (the ${ui} interface)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, query)
    await renamedOutside(page, 3)
    await expect(countOnStage(page)).toHaveText('3 changes')
    await expect(plates(page)).toHaveCount(0)

    await page.locator('.doc-tabs__new').click()
    await expect(tabs(page)).toHaveCount(2)
    await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'true')
    const behind = tabs(page).first()
    const plate = behind.locator('.doc-tabs__flags')
    await expect(plate).toHaveText('3')
    await expect(plates(page)).toHaveCount(1)
    await expect(behind).toHaveAttribute('aria-description', new RegExp(`${SENTENCE.replaceAll('.', '\\.')}$`))

    // The plate lies whole inside its tab, between the name and the cross.
    const card = page.locator('.doc-tabs__tab').first()
    const [cardBox, plateBox, nameBox, crossBox] = await Promise.all([edges(card), edges(plate), edges(behind.locator('.doc-tabs__label')), edges(card.locator('.doc-tabs__close'))])
    expect(cardBox.bottom - cardBox.top).toBe(TAB_HEIGHT)
    expect(plateBox.top).toBeGreaterThanOrEqual(cardBox.top)
    expect(plateBox.bottom).toBeLessThanOrEqual(cardBox.bottom)
    expect(plateBox.left).toBeGreaterThanOrEqual(nameBox.right)
    expect(plateBox.right).toBeLessThanOrEqual(crossBox.left)

    // Under a resting pointer the tab's tip says the same sentence.
    await page.mouse.move(cardBox.left + 30, cardBox.bottom + 60, { steps: 2 })
    await page.mouse.move(cardBox.left + 30, (cardBox.top + cardBox.bottom) / 2, { steps: 4 })
    await expect(page.locator('.doc-tabs__tip')).toContainText(SENTENCE)

    // A press on the plate is a press on its tab: the diagram comes to the front, where the count on the stage says it.
    await plate.click()
    await expect(behind).toHaveAttribute('aria-selected', 'true')
    await expect(plates(page)).toHaveCount(0)
    await expect(countOnStage(page)).toHaveText('3 changes')

    await page.locator('.flag-count__clear').click()
    await expect(countOnStage(page)).toHaveCount(0)
    await tabs(page).nth(1).click()
    await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'true')
    await expect(plates(page)).toHaveCount(0)
    expect(errors).toEqual([])
  })
}
