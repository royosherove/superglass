import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * A person makes the outline of a zone dashed, dotted, corner brackets and solid again: by the command of the list of commands,
 * found by its typed words, and by the row under Border in the right bar. On a made-up drawing of one zone and one
 * box, with real keys and a real pointer; the outline is read from the drawing each time.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const COMMAND = 'style.zoneDash'
const POND = 'z_pond'
const SHED = 'bx_shed'

/** Lays the made-up drawing with the store's own steps, as a person would draw it. */
const layDrawing = (page: Page) =>
  page.evaluate(
    ({ pond, shed }) => {
      const { useDoc, runCommand } = window.__app
      useDoc.getState().newDocument('Garden')
      const store = useDoc.getState()
      const layerId = store.doc.layers[0].id
      store.addNode({ id: pond, layerId, kind: 'zone', x: 0, z: 0, label: 'Pond', size: { width: 360, depth: 280 } })
      store.addNode({ id: shed, layerId, kind: 'box', x: 520, z: 0, label: 'Shed' })
      runCommand('view.fit')
    },
    { pond: POND, shed: SHED },
  )

const select = (page: Page, id: string) => page.evaluate((nodeId) => window.__app.useUI.getState().select({ nodeIds: [nodeId], edgeIds: [] }), id)

/** What the drawing says of the outline of the zone: its corner brackets, its dashes, or that its style keeps no word of either. */
const outline = (page: Page): Promise<string> =>
  page.evaluate((id) => {
    const { style } = window.__app.useDoc.getState().doc.nodes[id]
    if ('frame' in style) return String(style.frame)
    return 'dash' in style ? String(style.dash) : 'no word'
  }, POND)

const titleOf = (page: Page): Promise<string> =>
  page.evaluate((id) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === id)!.title, COMMAND)

/** Opens the list of commands by its chord, types the words of the command and answers the row that leads. */
async function rowOfTheCommand(page: Page) {
  await pressChord(page, 'Mod+K', 'windows')
  await page.keyboard.type('zone dashes')
  const row = page.locator('[role="option"]').nth(0)
  await expect(row).toHaveAttribute('data-command', COMMAND)
  return row
}

const rightBar = (page: Page) => page.getByRole('complementary', { name: 'Layers and properties' })
const border = (page: Page) => rightBar(page).getByRole('button', { name: /^Border colour/ })
const rowUnderBorder = (page: Page) => rightBar(page).getByRole('radiogroup', { name: 'Zone dashes', exact: true })
const choice = (page: Page, name: string) => rowUnderBorder(page).getByRole('radio', { name, exact: true })

test('the outline of a selected zone goes dashed, dotted, corner brackets and solid by the list of commands and by the row under Border', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await layDrawing(page)
  await viewAtRest(page)
  await select(page, POND)
  const title = await titleOf(page)

  for (const then of ['dashed', 'dotted', 'brackets', 'no word']) {
    const row = await rowOfTheCommand(page)
    await expect(row.locator('.palette__title')).toHaveText(title)
    await expect(row).not.toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Enter')
    await expect.poll(() => outline(page)).toBe(then)
  }

  // The part Look of the right bar stands folded until a person opens it.
  await rightBar(page).getByRole('button', { name: 'Look', exact: true }).click()
  await expect(border(page)).toBeVisible()
  await expect(choice(page, 'Solid')).toHaveAttribute('aria-checked', 'true')
  await choice(page, 'Dotted').click()
  await expect.poll(() => outline(page)).toBe('dotted')
  await expect(choice(page, 'Dotted')).toHaveAttribute('aria-checked', 'true')
  await choice(page, 'Solid').click()
  await expect.poll(() => outline(page)).toBe('no word')

  await select(page, SHED)
  await expect(border(page)).toBeVisible()
  await expect(rowUnderBorder(page)).toHaveCount(0)
  await expect(await rowOfTheCommand(page)).toHaveAttribute('aria-disabled', 'true')
  expect(errors).toEqual([])
})
