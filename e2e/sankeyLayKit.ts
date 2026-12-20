import type { Page } from '@playwright/test'
import { settled, viewAtRest } from './helpers.ts'

/**
 * For the browser tests that lay a Sankey into the store of the page by the helpers of the unit rows. The page
 * asks the development server for those source files, so a test that reads this file cannot run on a built copy.
 */

/** The source files that the page imports to lay a Sankey: the layout that settles one, the budget and its record, and the model that joins them. */
export const HELPERS = ['/src/geometry/testing/sankeys.ts', '/src/model/testing/sankeys.ts', '/src/model/sankey.ts']

/** Lays the budget, each column `fall` lower than the one before it, and fits the view to it. */
export async function layBudget(page: Page, fall = 0): Promise<void> {
  await page.evaluate(
    async ({ paths, fall }) => {
      const [{ settledInto }, { budget, sankeyRecord }, { withSankey }] = await Promise.all(paths.map((path) => import(path)))
      const { useDoc, bridge } = window.__app
      useDoc.getState().setDocument(settledInto(withSankey(budget(), { ...sankeyRecord(), fall })))
      bridge.camera?.fit('all', { animate: false })
    },
    { paths: HELPERS, fall },
  )
  await viewAtRest(page)
  await settled(page)
}
