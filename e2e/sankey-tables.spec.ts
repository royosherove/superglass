import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { BUDGET_IN_BOX_LINES, BUDGET_ROWS } from '../src/model/testing/budgetTables.ts'
import { nodeCount, openApp } from './helpers.ts'

/**
 * A table that was copied out of an answer, drawn with box lines and a rule between every two rows, becomes a
 * Sankey when it is pasted by the key of the page: a bar for each of its thirteen names, a band for each of
 * its twelve rows with the amount of the row, and one sentence that counts the rows and none of the rules.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** A text put on the clipboard and pasted by its key. */
async function paste(page: Page, text: string): Promise<void> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate((said) => navigator.clipboard.writeText(said), text)
  await page.keyboard.press('ControlOrMeta+v')
}

/** The selected bars by their names, and the selected bands as from, to and amount. */
const made = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { nodes, edges } = useDoc.getState().doc
    const { selection } = useUI.getState()
    const name = (id: string): string => nodes[id]?.label
    return {
      bars: (selection.nodeIds as string[]).map(name).sort(),
      bands: (selection.edgeIds as string[]).flatMap((id) => (edges[id] ? [[name(edges[id].source.nodeId), name(edges[id].target.nodeId), edges[id].value]] : [])),
    }
  })

test('a pasted table of box lines becomes a Sankey of thirteen bars, a band for each of its twelve rows', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const shapes = await nodeCount(page)
  await paste(page, BUDGET_IN_BOX_LINES)
  await expect(page.getByText('Made a Sankey from 12 rows.')).toBeVisible()
  const bars = [...new Set(BUDGET_ROWS.flatMap((row) => [row.from, row.to]))].sort()
  expect(bars).toHaveLength(13)
  await expect.poll(() => made(page)).toEqual({ bars, bands: BUDGET_ROWS.map((row) => [row.from, row.to, row.value]) })
  expect(await nodeCount(page)).toBe(shapes + 13)
})
