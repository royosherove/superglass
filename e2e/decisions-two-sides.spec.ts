import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * Two sides each record a decision on one workspace drawing at one moment: a person in the Decisions window of
 * this tab, and an agent on the file. A decision's number is given once, so the person's takes the next one: the
 * tab says so, it is in what the tab sends to the file under that number, and it is there at the next loading.
 *
 * No server of the app runs. The app's doors are stood in by the page's own routes; an address is stood in
 * only where it BEGINS with the doors' path, so that the page's own sources under /src/api load as they are.
 * The stand-in holds the file, hands the tab the news of the agent's version, refuses a save that was made on
 * an older version, and keeps what the tab sends.
 */

test.use({ viewport: { width: 1280, height: 800 } })

interface Written {
  id: string
  number: number
  title: string
  state: string
  about: unknown[]
}

interface Drawing {
  name: string
  decisions?: { given: number; records: Written[] }
}

const ROW = '[data-decisions="row"]'
const DOORS = '/api/diagrams/checkout'

const decision = (number: number, title: string): Written => ({ id: `dec${number}`, number, title, state: 'decided', about: [] })

const table = (drawing: Drawing | null): string => `given ${drawing?.decisions?.given}: ${(drawing?.decisions?.records ?? []).map((record) => `D${record.number} ${record.title}`).join(', ')}`

const onStage = (page: Page): Promise<string> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__arch3d.useDoc.getState().doc)) as never).then((drawing) => table(drawing as Drawing))

async function runFromList(page: Page, typed: string, row: string): Promise<void> {
  await page.keyboard.press('Control+k')
  await page.keyboard.type(typed)
  const rows = page.getByRole('option')
  await expect(rows.filter({ hasText: row }).first()).toBeVisible()
  const above = (await rows.allTextContents()).findIndex((text) => text.trim().startsWith(row))
  for (let n = 0; n < above; n++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
}

test('a person saves a decision while an agent records one: the tab says its new number, sends it under that number, and shows it at the next loading', async ({ page }) => {
  // The drawing that the file and the tab agree on: an example as the app itself holds it, with the decisions D1 and D2.
  await openApp(page)
  const agreed = (await page.evaluate(
    (records) => {
      window.__arch3d.useDoc.getState().apply((draft: { decisions?: unknown }) => {
        draft.decisions = { given: records.length, records }
      })
      return JSON.parse(JSON.stringify(window.__arch3d.useDoc.getState().doc)) as never
    },
    [decision(1, 'first'), decision(2, 'second')],
  )) as Drawing

  const file = { holds: agreed, revision: 1 }
  /** The revision that the tab was last told of, and the news that is still on its way to it. */
  let told = 1
  const news: string[] = []
  const sent: Drawing[] = []
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path === '/api/health') return route.fulfill({ json: { name: 'arch3d' } })
      if (path === `${DOORS}/ui`) return route.fulfill({ json: {} })
      if (path === `${DOORS}/events`) {
        // The stream ends with each answer and the tab asks again: what is on its way arrives with the next one.
        const arrives = news.splice(0)
        const body = `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ revision: told })}\n\n${arrives.join('')}`
        if (arrives.length > 0) told = file.revision
        return route.fulfill({ contentType: 'text/event-stream', body })
      }
      if (path !== DOORS) return route.fulfill({ status: 404, json: { error: 'Not here.' } })
      if (request.method() === 'GET') return route.fulfill({ json: { document: file.holds, revision: file.revision } })
      if (request.headers()['if-match'] !== `"${file.revision}"`) return route.fulfill({ status: 409, json: { error: 'Changed elsewhere.', revision: file.revision } })
      file.holds = JSON.parse(request.postData() ?? '') as Drawing
      file.revision += 1
      told = file.revision
      sent.push(file.holds)
      return route.fulfill({ json: { revision: file.revision, warnings: [], changed: true } })
    },
  )
  await openApp(page, 'doc=checkout')
  await viewAtRest(page)
  await expect.poll(() => onStage(page)).toBe('given 2: D1 first, D2 second')

  // The person: the list of commands (Cmd+K on a Mac), "Decisions…", "Add a decision", a title.
  await runFromList(page, 'Decisions…', 'Decisions…')
  await page.locator('[data-decisions="add"]').click()
  await page.locator('[data-decisions="title"]').fill('the person\'s')
  // The agent's decision is on the file, and the news of it reaches the tab a moment after the person's save.
  file.holds = { ...agreed, decisions: { given: 3, records: [...agreed.decisions!.records, decision(3, 'the agent\'s')] } }
  file.revision = 2
  await page.keyboard.press('Control+Enter')
  news.push(`event: change\ndata: ${JSON.stringify({ kind: 'updated', revision: 2, by: 'agent' })}\n\n`)

  // A moment ago the tab said that D3 was saved: it says which number the decision has now.
  await expect(page.locator('.chrome-toast', { hasText: 'D3 is now D4: another decision took D3 at the same moment.' })).toBeVisible()
  const both = 'given 4: D1 first, D2 second, D3 the agent\'s, D4 the person\'s'
  await expect.poll(() => onStage(page)).toBe(both)
  await expect(page.locator(ROW)).toHaveCount(4)
  await expect(page.locator(ROW).last()).toContainText('D4')
  await expect(page.locator(ROW).last()).toContainText('the person\'s')
  // What the tab sent to the file holds both, each under a number of its own.
  await expect.poll(() => sent.map(table)).toEqual([both])
  await expect.poll(() => page.evaluate(() => window.__arch3d.useDoc.getState().dirty)).toBe(false)

  // The next loading.
  await page.reload()
  await page.waitForFunction(() => !!window.__arch3d?.bridge?.root, null, { timeout: 75_000 })
  await expect.poll(() => onStage(page)).toBe(both)
})
