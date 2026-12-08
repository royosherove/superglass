import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { fileNamesRead } from '../src/model/fileEnds.ts'
import { TECH } from '../src/name.mjs'
import { keeping } from '../src/ui/chrome/keeping.ts'
import { drag, lastNodeIds, nodePosition, openApp, savedToTheWorkspace, shapeOnPage } from './helpers.ts'

/*
 * A tab that is linked to a workspace diagram sends a change, and the workspace refuses the save in a sentence of
 * its own. The page says that the diagram could not be saved and then that sentence: as a message, and at a rest
 * of the pointer on the words of where the diagram is kept. The tab sends the save again by itself, and once the
 * workspace takes it those words say that the diagram is saved.
 *
 * No server of the app runs. The app's doors are stood in by the page's own routes; an address is stood in
 * only where it BEGINS with the doors' path, so that the page's own sources under /src/api load as they are.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const DOORS = '/api/diagrams/checkout'

/** What the workspace answers a save of a diagram that has two files there, as the workspace words it. */
const REFUSAL = `"checkout" has 2 files in the workspace, ${fileNamesRead('drawing', 'checkout').join(' and ')}: rename all but one, and each is then a diagram of its own.`

/** What the page says of that save where it says its messages. */
const MESSAGE = `This diagram could not be saved to the workspace. ${REFUSAL}`

/** The words of where the diagram is kept after that refusal, as the app makes them. */
const KEPT = keeping({ dirty: false, browserCopy: 'kept', hasFile: false, workspace: 'error', refused: REFUSAL })

/** Where the page says where the drawing is kept: the badge of the classic top bar, the foot line's words in the simple UI. */
const WHERE_KEPT = '.chrome-keeping:visible, .lean-foot__kept:visible'

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

interface Drawing {
  nodes: Record<string, { position: { x: number; z: number } }>
}

/** The workspace: it holds the diagram "checkout", and refuses each save of it until `takes` is set. */
async function workspaceOf(page: Page, holds: Drawing): Promise<{ takes: boolean; file: () => Drawing }> {
  const file = { holds, revision: 1 }
  const workspace = { takes: false, file: () => file.holds }
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path === '/api/health') return route.fulfill({ json: { name: TECH.healthName.written } })
      if (path === `${DOORS}/ui`) return route.fulfill({ json: {} })
      // The stream ends with each answer, and the tab asks again.
      if (path === `${DOORS}/events`) return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ revision: file.revision })}\n\n` })
      if (path !== DOORS) return route.fulfill({ status: 404, json: { error: 'Not here.' } })
      if (request.method() === 'GET') return route.fulfill({ json: { document: file.holds, revision: file.revision } })
      if (!workspace.takes) return route.fulfill({ status: 422, json: { error: REFUSAL } })
      file.holds = JSON.parse(request.postData() ?? '') as Drawing
      file.revision += 1
      return route.fulfill({ json: { revision: file.revision, warnings: [], changed: true } })
    },
  )
  return workspace
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a save that the workspace refuses is said with the workspace’s own sentence, as a message and at a rest of the pointer on the words of where the diagram is kept; once the workspace takes the save those words say that it is saved, and the message has gone by itself, though the store had let go of it before`, async ({ page }) => {
    // The drawing that the workspace holds: an example as the app itself holds it.
    await openApp(page)
    const holds = (await page.evaluate(() => JSON.parse(JSON.stringify(window.__arch3d.useDoc.getState().doc)) as never)) as Drawing
    const workspace = await workspaceOf(page, holds)
    const errors = await openApp(page, `doc=checkout&mode=2d&shell=${shell}`)
    await savedToTheWorkspace(page)

    // The person moves a shape, and the workspace refuses the save.
    const [shape] = await lastNodeIds(page, 1)
    const from = await shapeOnPage(page, shape)
    await drag(page, from, { x: from.x + 90, y: from.y + 50 })
    const moved = await nodePosition(page, shape)
    expect(moved).not.toEqual(holds.nodes[shape].position)

    await expect(page.locator(SAID[shell])).toHaveText(MESSAGE, { timeout: 20_000 })
    const kept = page.locator(WHERE_KEPT).first()
    await expect(kept).toHaveText(KEPT.label)
    await kept.hover()
    // The classic UI's tip holds its title and the keys of Save around the sentence.
    await expect(page.getByRole('tooltip').first()).toContainText(KEPT.detail, { timeout: 20_000 })

    // A person takes longer to rename a file than the store keeps a message: it stands where they read it, and its words alone reach it.
    await page.waitForFunction((words) => !(window.__arch3d.useUI.getState().toasts as Array<{ message: string }>).some((one) => one.message === words), MESSAGE, { timeout: 20_000 })
    await expect(page.locator(SAID[shell])).toHaveText(MESSAGE)

    // The workspace takes the save: the tab sends it again by itself, and nothing is pressed.
    workspace.takes = true
    // The tab's next try is up to three seconds away: the wait for it has a bound of its own.
    await expect.poll(() => workspace.file().nodes[shape].position, { timeout: 20_000 }).toEqual(moved)
    await savedToTheWorkspace(page)
    await expect(page.locator(SAID[shell]).filter({ hasText: MESSAGE })).toHaveCount(0)
    expect(errors).toEqual([])
  })
}
