import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { GRADIENT_COMMAND, REMOVE_GRADIENT } from '../src/commands/defs/gradientWords.ts'
import { openApp } from './helpers.ts'

/**
 * The row Fill of the Design tab while the fill of a shape has a gradient: its two colours, four arrows for the
 * direction and Remove write what the drawing keeps, and a fill colour chosen in the list of commands makes the
 * shape one colour again.
 */

const FERN = '#3f6213'
const SKY = { name: 'Sky', colour: '#45b6ff' }
/** The colour halfway between the fern and the sky: what the drawing keeps as the fill while the gradient stands. */
const BETWEEN = '#428c89'
const RED = { command: 'style.fill.red', colour: '#ff6b63' }
const FIRST_COLOUR = 'First colour of the gradient'
const SECOND_COLOUR = 'Second colour of the gradient'

/** The fill of a shape as the drawing keeps it: its colour, and each word of a gradient that stands on it. */
const fillOf = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const style = window.__app.useDoc.getState().doc.nodes[nodeId].style as Record<string, unknown>
    return Object.fromEntries(Object.entries(style).filter(([word]) => word.startsWith('fill')))
  }, id)

/** Opens the list of commands, types the words and presses Enter on the row of the command, which leads. */
async function runByList(page: Page, words: string, command: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(words)
  await expect(page.locator(`.palette__row[data-command="${command}"]`)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
}

test('the row Fill shows the two colours, four arrows and Remove while a box has a gradient, writes each choice, and is one field again after “Fill: Red”', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const box = await page.evaluate((fill) => {
    const layerId = window.__app.useUI.getState().activeLayerId as string
    const id = window.__app.useDoc.getState().addNode({ layerId, kind: 'box', x: 0, z: 420, label: 'Greenhouse', style: { fill } }) as string
    window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] })
    return id
  }, FERN)
  await page.getByRole('tab', { name: 'Design' }).click()
  const bar = page.getByTestId('inspector')
  // The colours of a shape that does work in a run stand under the folds "More" and "Look" of the right bar.
  await bar.getByRole('button', { name: 'More', exact: true }).click()
  await bar.getByRole('button', { name: 'Look', exact: true }).first().click()
  const first = bar.getByRole('button', { name: new RegExp(`^${FIRST_COLOUR}`) })
  const second = bar.getByRole('button', { name: new RegExp(`^${SECOND_COLOUR}`) })
  const arrows = bar.getByRole('radiogroup', { name: 'Direction of the gradient' }).getByRole('radio')
  const oneField = bar.getByRole('button', { name: /^Fill: / })
  await expect(oneField).toBeVisible()
  await expect(first).toHaveCount(0)

  await runByList(page, 'gradient', GRADIENT_COMMAND)
  await expect(first).toBeVisible()
  await expect(second).toBeVisible()
  await expect(arrows).toHaveCount(4)
  await expect(arrows.nth(0)).toHaveAttribute('aria-checked', 'true')
  await expect(bar.getByRole('button', { name: REMOVE_GRADIENT })).toHaveText('Remove')
  await expect(oneField).toHaveCount(0)

  await bar.getByRole('radio', { name: 'Left to right' }).click()
  await expect.poll(() => fillOf(page, box)).toMatchObject({ fillFrom: FERN, fillDirection: 'right' })

  await second.click()
  await page.getByRole('radiogroup', { name: SECOND_COLOUR }).getByRole('radio', { name: SKY.name }).click()
  await expect.poll(() => fillOf(page, box)).toEqual({ fill: BETWEEN, fillFrom: FERN, fillTo: SKY.colour, fillDirection: 'right' })
  await page.keyboard.press('Escape')

  await runByList(page, 'Fill: Red', RED.command)
  await expect.poll(() => fillOf(page, box)).toEqual({ fill: RED.colour })
  await expect(oneField).toBeVisible()
  await expect(first).toHaveCount(0)

  await page.evaluate(() => window.__app.useDoc.getState().undo())
  await expect(first).toBeVisible()
  await expect(bar.getByRole('radio', { name: 'Left to right' })).toHaveAttribute('aria-checked', 'true')
  expect(await fillOf(page, box)).toEqual({ fill: BETWEEN, fillFrom: FERN, fillTo: SKY.colour, fillDirection: 'right' })
  expect(errors).toEqual([])
})
