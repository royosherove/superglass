import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodeCount, openApp, servedByTheServer } from './helpers.ts'
import { drawingOfTicketLine } from './ticketLineDrawn.ts'

/**
 * "Open a factory folder (Open Factory Spec)…" in the File menu of the classic interface, in a window of
 * 1280 x 720: the window lists the factory folders that the server names, and Enter draws the one in hand in a
 * new tab. The server is stood in: its mark on the page and its two addresses under /api/open-factory, which
 * answer a made-up list and the drawing of the made-up folder "ticket-line" as the command line makes it.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const FOLDER = '/srv/diagrams/open-factory'
const LISTED = {
  path: FOLDER,
  folders: [
    { name: 'ticket-line', files: 11 },
    { name: 'page-line', files: 2 },
  ],
  said: [],
}

/** The two addresses of the server stood in. What comes back counts the drawings that were asked for. */
async function factoryFoldersAnswered(page: Page, file: string): Promise<() => number> {
  let drawn = 0
  await page.route(
    (url) => url.pathname === '/api/open-factory',
    (route) => route.fulfill({ json: LISTED }),
  )
  await page.route(
    (url) => url.pathname === '/api/open-factory/ticket-line/open',
    (route) => {
      drawn += 1
      return route.fulfill({ json: { name: 'ticket-line', file, shapes: 17, lines: 17, layers: 4, kept: 11, said: ['Kept in the drawing: 11 files, as they were read.'] } })
    },
  )
  return () => drawn
}

test('File, Open a factory folder lists the factory folders of the workspace, and Enter draws the one in hand in a new tab beside the drawing in front', async ({ page }) => {
  const drawing = await drawingOfTicketLine(true)
  await servedByTheServer(page)
  const drawn = await factoryFoldersAnswered(page, drawing.file)
  await openApp(page)
  const inFront = await nodeCount(page)

  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Open a factory folder (Open Factory Spec)…' }).click()
  const rows = page.locator('[data-factory-folders] [role="option"]')
  await expect(rows.locator('.recent-all__name')).toHaveText(['ticket-line', 'page-line'])
  await expect(rows.locator('.recent-all__detail')).toHaveText(['11 files', '2 files'])
  await expect(rows.first()).toBeFocused()
  await expect(page.getByRole('dialog')).toContainText(`These folders are in ${FOLDER}. Copy another one there and open this window again to see it.`)

  await page.keyboard.press('Enter')
  await expect(page.locator('[data-factory-folders]')).toHaveCount(0)
  await expect.poll(() => nodeCount(page)).toBe(drawing.shapes)
  expect(drawing.shapes).toBe(17)
  expect(drawn()).toBe(1)

  // The drawing that was in front stands in its own tab, as it was.
  const tabs = page.locator('.doc-tabs__tab')
  await expect(tabs).toHaveCount(2)
  await expect(page.locator('.doc-tabs__tab[data-front]')).toContainText('ticket-line')
  await tabs.first().click()
  await expect.poll(() => nodeCount(page)).toBe(inFront)
})
