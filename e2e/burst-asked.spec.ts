import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { openApp, savedToTheWorkspace } from './helpers.ts'

/*
 * A program of the person sends a burst of the data flow on their page in Basic, the view action "flow" with
 * the verb "burst", and lights the route of a story in AI factory, the view action "playback" with the verbs
 * "route" and "stepOnly". It sends one piece of work into a run, the verb "sendOne", up to the number that a
 * program sends into one run; and while the person records a take, nothing of it is done.
 *
 * No server of the app runs. The workspace is stood in by the page's own routes, as e2e/raise-asked.spec.ts
 * stands one in: a list of actions is written into the next answer of the stream of its diagram, as the server
 * sends one, and what the page says of it is read from its report.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** What the page says of a list that found the person's own window standing as it arrived. */
const IN_A_DIALOG = "dropped: the hand was busy. The person's hand was busy (in a dialog): nothing was changed. Try again."
const BURST = { type: 'flow', do: 'burst' }
const SEND_ONE = { type: 'playback', do: 'sendOne' }
/** The most pieces of work that a program sends into one run, and what the next one is answered. */
const IN_RUN = 50
const FULL = 'refused: 50 pieces of work that a program sent are in this run, which is the most for one run. They stay in it however it is played: tell the person that another scenario or a reload makes room.'
/** What the page says of a list that holds a burst while the person records a take. */
const IN_A_TAKE = 'held back: The person is recording a take, and this would be in it: nothing was changed. Ask again after the take.'

/** The workspace: one diagram, every save taken, and the lists of actions that a caller sends to its page. */
async function workspaceOf(page: Page, place: string, document: object) {
  const file = { doc: document, revision: 1 }
  let unsaid: string[] = []
  const did = new Map<number, string[]>()
  let requests = 0
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path === '/api/health') return route.fulfill({ json: { name: TECH.healthName.written } })
      if (path === '/api/events') return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ api: 1 })}\n\n` })
      const [, written, rest] = /^\/api\/diagrams\/([^/]+)(\/.*)?$/.exec(path) ?? []
      if (written === undefined || decodeURIComponent(written) !== place || (rest !== undefined && rest !== '/ui' && rest !== '/events')) return route.fulfill({ status: 404, json: { error: 'Not here.' } })
      if (rest === '/ui') {
        const report = JSON.parse(request.postData() ?? '{}') as { request?: number; did?: string[] }
        if (typeof report.request === 'number' && Array.isArray(report.did)) did.set(report.request, report.did)
        return route.fulfill({ json: {} })
      }
      if (rest === '/events') {
        const lists = unsaid
        unsaid = []
        return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ id: place, revision: file.revision })}\n\n${lists.join('')}` })
      }
      if (request.method() === 'GET') return route.fulfill({ json: { document: file.doc, revision: file.revision } })
      file.doc = JSON.parse(request.postData() ?? '') as object
      file.revision += 1
      return route.fulfill({ json: { revision: file.revision, warnings: [], changed: true } })
    },
  )
  return {
    /** Sends the page one list of actions, and answers with what the page says of each. */
    async sends(...actions: object[]): Promise<string[]> {
      const request = ++requests
      unsaid.push(`event: ui\ndata: ${JSON.stringify({ id: place, actions, by: 'mcp', revision: file.revision, request })}\n\n`)
      await expect.poll(() => did.get(request), { timeout: 30_000 }).toBeDefined()
      return did.get(request)!
    },
  }
}

/** The app on a drawing of the workspace: a brickworks where the quarry and the clay pit each send to the kiln. `query`: the interface and the view. */
async function brickworks(page: Page, query = 'app=basic') {
  await openApp(page, 'sample=tiny&app=basic')
  const drawing = (await page.evaluate(() => {
    type Shape = { id: string; label: string; sim?: object }
    type Line = { id: string; source: string; target: string }
    const doc = JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as { name: string; nodes: Record<string, Shape>; edges: Record<string, Line> }
    const [quarry, pit, kiln] = Object.values(doc.nodes)
    const [line] = Object.values(doc.edges)
    doc.name = 'Brickworks'
    doc.nodes = { [quarry.id]: { ...quarry, label: 'Quarry', sim: { ...quarry.sim, rate: 2 } }, [pit.id]: { ...pit, label: 'Clay pit', sim: { ...pit.sim, rate: 3 } }, [kiln.id]: { ...kiln, label: 'Kiln' } }
    doc.edges = { quarryToKiln: { ...line, id: 'quarryToKiln', source: quarry.id, target: kiln.id }, pitToKiln: { ...line, id: 'pitToKiln', source: pit.id, target: kiln.id } }
    // A story of its own: one load of stone goes from the quarry to the kiln.
    const firing = { id: 's_firing', name: 'One firing', about: '', load: 'one', starts: [{ at: { node: quarry.id }, when: 0, count: 1, label: 'Stone' }], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } }
    return { ...doc, factory: { scenarios: [firing], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] } } as never
  })) as object
  const workspace = await workspaceOf(page, 'brickworks', drawing)
  const errors = await openApp(page, `doc=brickworks&${query}&theme=dark`)
  await expect(() => savedToTheWorkspace(page)).toPass({ timeout: 60_000 })
  return { workspace, errors }
}

/** How many packets the data flow has sent, as the stats that the flow bar reads say it. */
const sent = (page: Page): Promise<number> => page.evaluate(() => window.__app.sim.useSim.getState().stats.emitted as number)
/** What a burst leaves alone: the steps of Undo and whether the drawing has unsaved changes. */
const written = (page: Page): Promise<[number, boolean]> => page.evaluate(() => [window.__app.useDoc.getState().past.length, window.__app.useDoc.getState().dirty] as [number, boolean])

test('a burst asked twice of a page in Basic: two packets leave each time, the answer says the same count, and nothing is written', async ({ page }, info) => {
  // The app is loaded twice here: on an example, and on the workspace's diagram.
  test.slow()
  const { workspace, errors } = await brickworks(page)
  const before = await written(page)
  expect(await sent(page)).toBe(0)
  expect(await workspace.sends(BURST)).toEqual(['done; 2 packets went on their way'])
  expect(await sent(page)).toBe(2)
  expect(await workspace.sends(BURST)).toEqual(['done; 2 packets went on their way'])
  expect(await sent(page)).toBe(4)
  // A moment after the burst: the packets are on their connectors.
  await page.waitForTimeout(350)
  await page.screenshot({ path: info.outputPath('burst-asked.png') })
  expect(await page.evaluate(() => window.__app.sim.useSim.getState().playing)).toBe(false)
  expect(await written(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('a burst asked while the person has Settings open is dropped, and no packet leaves after Settings is closed', async ({ page }) => {
  test.slow()
  const { workspace, errors } = await brickworks(page)
  await page.evaluate(() => window.__app.useUI.getState().openDialog('settings'))
  await expect(page.getByRole('dialog', { name: 'Settings', exact: true })).toBeVisible()
  expect(await workspace.sends(BURST)).toEqual([IN_A_DIALOG])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Settings', exact: true })).toBeHidden()
  // Longer than a list waits for the hand: nothing of the list is done after the window is closed.
  await page.waitForTimeout(4000)
  expect(await sent(page)).toBe(0)
  expect(errors).toEqual([])
})

test('the route of a story is lit by an action and put back to the step, and the switch is not turned where it stands as asked', async ({ page }) => {
  test.slow()
  const { workspace, errors } = await brickworks(page, 'app=factory&view=story')
  /** Whether the route so far is lit, as the person's own command says it by its tick. */
  const lit = (): Promise<boolean> => page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; checked?: () => boolean }>).find((command) => command.id === 'story.route')?.checked?.() === true)
  const before = await written(page)
  // A step on the stage first: the first one of the story.
  expect((await workspace.sends({ type: 'playback', do: 'pause', beat: 1 }))[0]).toMatch(/^(done|waited then done)/)
  expect(await lit()).toBe(false)
  expect(await workspace.sends({ type: 'playback', do: 'route' })).toEqual(['done; everything that the story told so far is lit.'])
  expect(await lit()).toBe(true)
  expect(await workspace.sends({ type: 'playback', do: 'route' })).toEqual(['nothing to do; everything that the story told so far is lit already.'])
  expect(await workspace.sends({ type: 'playback', do: 'stepOnly' })).toEqual(['done; only the step of the story is lit.'])
  expect(await lit()).toBe(false)
  expect(await written(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('fifty pieces of work asked of a run are sent and the next is refused in the sentence that says the bound, at the end of the run too; the key of the person still sends', async ({ page }) => {
  test.slow()
  const { workspace, errors } = await brickworks(page, 'app=factory&view=simulate')
  const before = await written(page)
  const status = (): Promise<string> => page.evaluate(() => window.__app.factory.useRun.getState().status as string)
  const answers = await workspace.sends(...Array.from({ length: IN_RUN }, () => SEND_ONE))
  expect(answers.filter((word) => word.startsWith('done; '))).toHaveLength(IN_RUN)
  expect(await workspace.sends(SEND_ONE)).toEqual([FULL])
  // The pieces stay in the run wherever its playhead is: a program that moves it to the end is refused there too.
  await expect.poll(status, { timeout: 30_000 }).toBe('ready')
  const end = await page.evaluate(() => window.__app.factory.useRun.getState().run.ended as number)
  expect(await workspace.sends({ type: 'playback', do: 'seek', time: end })).toEqual(['done'])
  expect(await page.evaluate(() => window.__app.factory.useRun.getState().time as number)).toBe(end)
  expect(await workspace.sends(SEND_ONE)).toEqual([FULL])
  // The person's own key is not counted: it sends, and the program is still refused after it.
  await page.keyboard.press('e')
  await expect.poll(status, { timeout: 30_000 }).toBe('ready')
  expect(await workspace.sends(SEND_ONE)).toEqual([FULL])
  expect(await written(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('a burst asked while the person records a take is not sent, and is sent once the take has ended', async ({ page }) => {
  test.slow()
  const { workspace, errors } = await brickworks(page)
  expect(await workspace.sends({ type: 'record', do: 'start' })).toEqual(['Recording. Send "stop" to end the take.'])
  expect(await workspace.sends(BURST)).toEqual([IN_A_TAKE])
  expect(await workspace.sends({ type: 'playback', do: 'speed', speed: 2 }, BURST)).toEqual([IN_A_TAKE, IN_A_TAKE])
  expect(await sent(page)).toBe(0)
  await workspace.sends({ type: 'record', do: 'stop' })
  expect(await workspace.sends(BURST)).toEqual(['done; 2 packets went on their way'])
  expect(errors).toEqual([])
})
