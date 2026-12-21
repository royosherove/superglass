import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { ADD_GRADIENT, GRADIENT_COMMAND, NO_GRADIENT_HERE, REMOVE_GRADIENT } from '../src/commands/defs/gradientWords.ts'
import { openApp } from './helpers.ts'

/** A gradient on the fill of a shape, by the list of commands: added, taken off again, and greyed with its reason on a shape that draws none. */

const INTERFACES = { full: 'mode=2d', simple: 'mode=2d&shell=lean' }
const TEAL = '#0f766e'

/** What these cases read of a shape as the page keeps it. */
interface Fill {
  fill: string
  fillFrom?: string
  fillTo?: string
}

/** A box in a colour of its own and a can, laid on the open drawing. */
const boxAndCan = (page: Page, fill: string) =>
  page.evaluate((colour) => {
    const store = window.__app.useDoc.getState()
    const layerId = window.__app.useUI.getState().activeLayerId as string
    return {
      box: store.addNode({ layerId, kind: 'box', x: 0, z: 420, label: 'Ledger', style: { fill: colour } }) as string,
      can: store.addNode({ layerId, kind: 'cylinder', x: 320, z: 420, label: 'Vault' }) as string,
    }
  }, fill)

const select = (page: Page, id: string) => page.evaluate((nodeId) => window.__app.useUI.getState().select({ nodeIds: [nodeId], edgeIds: [] }), id)
const fillOf = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { fill, fillFrom, fillTo } = window.__app.useDoc.getState().doc.nodes[nodeId].style as Fill
    return { fill, fillFrom, fillTo }
  }, id)
const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)

/** Opens the list of commands, types the words and gives the row of the command, which leads. */
async function leadingRow(page: Page, words: string): Promise<Locator> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(words)
  const row = page.locator(`.palette__row[data-command="${GRADIENT_COMMAND}"]`)
  await expect(row).toHaveAttribute('aria-selected', 'true')
  return row
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`“gradient” in the list of commands adds a gradient to the fill of a selected box and takes it off again; over a can the row is greyed and says why (the ${name} interface)`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&${query}`)
    const { box, can } = await boxAndCan(page, TEAL)
    await select(page, box)
    const before = await steps(page)

    const adds = await leadingRow(page, 'gradient')
    await expect(adds).toContainText(ADD_GRADIENT)
    await expect(adds).not.toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Enter')
    await expect.poll(() => steps(page)).toBe(before + 1)
    const laid = await fillOf(page, box)
    expect(laid.fillFrom).toBe(TEAL)
    expect(laid.fillTo).toMatch(/^#[0-9a-f]{6}$/)
    expect(laid.fill).not.toBe(TEAL)

    // The same word leads with the same command over a shape that has a gradient: Enter takes it off.
    const removes = await leadingRow(page, 'gradient')
    await expect(removes).toContainText(REMOVE_GRADIENT)
    await expect(removes).not.toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Enter')
    await expect.poll(() => steps(page)).toBe(before + 2)
    expect(await fillOf(page, box)).toEqual({ fill: TEAL, fillFrom: undefined, fillTo: undefined })

    await select(page, can)
    const greyed = await leadingRow(page, 'gradient')
    await expect(greyed).toContainText(ADD_GRADIENT)
    await expect(greyed).toHaveAttribute('aria-disabled', 'true')
    await expect(greyed).toContainText(NO_GRADIENT_HERE)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    expect(await steps(page)).toBe(before + 2)
    expect(errors).toEqual([])
  })
}
