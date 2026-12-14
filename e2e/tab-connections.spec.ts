import { expect, test } from '@playwright/test'
import type { APIRequestContext, BrowserContext, Page } from '@playwright/test'
import { WAITING_FOR_SERVER, waitingHint } from '../src/api/connect.ts'
import { isHealthName } from '../src/api/wire.mjs'
import { nodeCount, openApp, stageCentre } from './helpers.ts'

/*
 * The app open in many tabs of one browser. A browser gives one address six connections, and every tab of the
 * app holds one for as long as it is open (the feed of its diagram). When six are held, a question of the chat
 * waits in the browser until the chat gives up on it. The chat then says that it waits, never that the server is
 * not running, and it is back by itself, with no press, once a tab is closed (docs/ARCHITECTURE.md §4.16).
 *
 * This needs the app's own server behind the page and real connections: a server that the test stands in for
 * inside the browser takes none of the six. So the cases are skipped where no server of the app answers behind
 * the page, as the cases of e2e/linked-diagram.spec.ts are. The pages of a case are in ONE browser context, which
 * shares the six as the tabs of one profile do: page A is the app on a workspace diagram, page B holds five
 * event streams of the same address.
 *
 * Each case holds its premise before anything else: with the six held, a plain request of page A has not been
 * answered after a second and a half, while the same address asked from outside the browser answers at once. In
 * a browser that does not hold six for one address the case fails and says so: it would show nothing.
 */

const INTERFACES = [
  { where: 'the classic interface', shell: '' },
  { where: 'the simple interface', shell: '&shell=lean' },
]

/** Whether the app's server answers behind the page: a build that is served as plain files has none. */
async function serverIsBehind(request: APIRequestContext): Promise<boolean> {
  const health = await request.get('/api/health').catch(() => null)
  const body = (await health?.json().catch(() => null)) as { name?: string } | null
  return isHealthName(body?.name)
}

const NO_SERVER_BEHIND = 'The app’s own server is not behind this page: only real connections to it can all be taken.'

/** A diagram of the workspace, made through the server: the id the workspace knows it by. */
async function make(request: APIRequestContext, name: string, ops: unknown[] = []): Promise<string> {
  const made = await request.post('/api/diagrams', { data: { name, ops } })
  expect(made.status(), `the workspace makes "${name}"`).toBe(201)
  return ((await made.json()) as { id: string }).id
}

/** How many shapes the workspace's file of a diagram holds, asked from outside the browser. */
async function shapesInFile(request: APIRequestContext, id: string): Promise<number> {
  const got = (await (await request.get(`/api/diagrams/${id}`)).json()) as { document: { nodes: Record<string, unknown> } }
  return Object.keys(got.document.nodes).length
}

const tag = (): string => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`

/** Page A: the app on a workspace diagram, linked to it, so that it holds the diagram's feed: one of the six. */
async function openLinked(page: Page, id: string, shell = ''): Promise<string[]> {
  const errors = await openApp(page, `doc=${id}&mode=2d${shell}`)
  await page.waitForFunction(() => window.__app.remote.useRemote.getState().connected === true)
  return errors
}

/** Page B: a page of the same address that is not the app, holding five event streams, each of them open. */
async function holdFive(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  await page.goto('/api/health')
  const open = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const held: EventSource[] = []
        ;(window as unknown as { held: EventSource[] }).held = held
        let open = 0
        for (let n = 0; n < 5; n++) {
          const stream = new EventSource('/api/events')
          held.push(stream)
          stream.addEventListener('open', () => {
            open += 1
            if (open === 5) resolve(open)
          })
        }
        setTimeout(() => resolve(open), 10_000)
      }),
  )
  expect(open, 'page B opens five event streams beside the one that page A holds').toBe(5)
  return page
}

/**
 * THE PREMISE. With six streams held, a plain request of page A is not answered, and the same address asked from
 * outside the browser is, at once. The request of page A is left waiting, as any other request of a full browser.
 */
async function holdsThePremise(page: Page, request: APIRequestContext): Promise<void> {
  await page.evaluate(() => {
    const seen = window as unknown as { answered?: boolean }
    seen.answered = false
    const done = (): void => void (seen.answered = true)
    void fetch('/api/health', { cache: 'no-store' })
      .then((answer) => answer.text())
      .then(done, done)
  })
  const began = Date.now()
  const outside = await request.get('/api/health')
  expect(outside.ok(), 'the server answers a request from outside the browser').toBe(true)
  expect(Date.now() - began, 'and answers it at once').toBeLessThan(1000)
  await page.waitForTimeout(1500)
  const answered = await page.evaluate(() => (window as unknown as { answered?: boolean }).answered)
  expect(answered, 'this browser does not hold six a host here: with six event streams held a plain request of the page was still answered, so this case would show nothing').toBe(false)
}

/** What the page remembers of itself from `watch` on. */
interface Watched {
  /** Whether anything in it, shown or not, ever said that the server is not running. */
  saidNotRunning: boolean
  /** How many times a button of the chat's panel came to say "Checking". */
  checkings: number
}

/** From here on the page remembers what it said, however briefly: a word that stood for a moment is not missed. */
async function watch(page: Page): Promise<void> {
  await page.evaluate(() => {
    const said = (): boolean => (document.body.textContent ?? '').includes('is not running')
    const checking = (): boolean => [...document.querySelectorAll('[data-agent-panel] button')].some((button) => button.textContent === 'Checking')
    const seen: Watched = { saidNotRunning: said(), checkings: 0 }
    ;(window as unknown as { watched: Watched }).watched = seen
    let was = checking()
    new MutationObserver(() => {
      if (said()) seen.saidNotRunning = true
      const now = checking()
      if (now && !was) seen.checkings += 1
      was = now
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
}
const watched = (page: Page): Promise<Watched> => page.evaluate(() => (window as unknown as { watched: Watched }).watched)

for (const { where, shell } of INTERFACES) {
  test(`${where}: with the browser's six connections held the chat says that it waits, never that the server is not running, and it is back by itself when a tab is closed`, async ({ page, context, request }) => {
    test.skip(!(await serverIsBehind(request)), NO_SERVER_BEHIND)
    const id = await make(request, `Many tabs ${tag()}`, [{ op: 'addShape', concept: 'service', label: 'Ledger' }])
    try {
      // a. Page A holds its diagram's feed, page B five streams: six.
      const errors = await openLinked(page, id, shell)
      const other = await holdFive(context)
      // b. The premise, before anything else.
      await holdsThePremise(page, request)

      // c. The chat of page A is opened now: its first look asks twice, four seconds each, and gets no answer.
      await page.bringToFront()
      await watch(page)
      await page.keyboard.press('j')
      const panel = page.locator('[data-agent-panel]')
      const title = panel.locator('.k-empty__title')
      const again = panel.getByRole('button', { name: 'Check again' })
      await expect(title).toHaveText(WAITING_FOR_SERVER, { timeout: 15_000 })
      await expect(panel).toHaveAttribute('data-agent-state', 'unanswered')
      // The page is linked to its server, so the line names no command: it says what to do with the other tabs.
      await expect(panel.locator('.k-empty__hint')).toHaveText(waitingHint(null))
      await expect(panel.locator('[data-agent-message]')).toHaveCount(0)
      // Three presses of "Check again": each look ends within its four seconds, and the same words stand.
      for (const press of [1, 2, 3]) {
        await again.click()
        await expect.poll(async () => (await watched(page)).checkings, `press ${press} shows that the chat is checking`).toBe(press)
        await expect(again, `press ${press} ends by itself`).toBeVisible({ timeout: 8_000 })
        await expect(title).toHaveText(WAITING_FOR_SERVER)
      }
      expect((await watched(page)).saidNotRunning, 'nothing in the page ever said that the server is not running').toBe(false)
      await expect(page.getByText('is not running')).toHaveCount(0)

      // d. Page B is closed: the chat is back by itself. Nothing is pressed.
      await other.close()
      await expect(panel.locator('[data-agent-message]')).toBeVisible({ timeout: 10_000 })
      await expect(panel).toHaveAttribute('data-agent-state', 'chat')
      await expect(title).toHaveCount(0)
      expect((await watched(page)).saidNotRunning).toBe(false)
      expect(errors).toEqual([])
    } finally {
      await request.delete(`/api/diagrams/${id}`).catch(() => null)
    }
  })
}

/*
 * A trial, written down and not judged: what becomes of an edit that is made while the browser has no free
 * connection, when its tab is then closed. The page's save waits in the browser as the chat's question does. What
 * the case holds is that the edit was made and that the file did not have it while the six were held; what the
 * file holds after the tab was closed is said in the run's report (the annotation "unsaved work") and decides
 * nothing here.
 */
test('a trial: an edit made while the six connections are held, and its tab then closed: what the workspace file holds is written down', async ({ page, context, request }, testInfo) => {
  test.skip(!(await serverIsBehind(request)), NO_SERVER_BEHIND)
  const id = await make(request, `Unsaved ${tag()}`)
  try {
    await openLinked(page, id)
    const other = await holdFive(context)
    await holdsThePremise(page, request)

    // The edit, as a person makes it: "/" finds a shape by its name, Enter takes it in hand, a click lays it down.
    await page.bringToFront()
    await page.keyboard.press('/')
    await page.keyboard.type('service')
    await expect(page.locator('[role="dialog"] [role="option"][aria-selected="true"]')).toBeVisible()
    await page.keyboard.press('Enter')
    const centre = await stageCentre(page)
    await page.mouse.click(centre.x, centre.y)
    await expect.poll(() => nodeCount(page)).toBe(1)
    await page.keyboard.press('Escape')

    // While the six are held the save cannot leave the browser: the page says that it is saving, the file has no shape.
    await page.waitForTimeout(3000)
    const saving = (await page.evaluate(() => window.__app.remote.useRemote.getState().state)) as string
    expect(await shapesInFile(request, id), 'the file does not have the edit while the six are held').toBe(0)

    // The tab is closed as a person closes it: what the page does at leaving is run, and a question of the browser is answered "leave".
    let asked: string | null = null
    page.on('dialog', (dialog) => {
      asked = `${dialog.type()}: ${dialog.message()}`
      void dialog.accept()
    })
    const closed = new Promise<void>((resolve) => page.once('close', () => resolve()))
    await page.close({ runBeforeUnload: true })
    await Promise.race([closed, new Promise((resolve) => setTimeout(resolve, 8000))])
    await new Promise((resolve) => setTimeout(resolve, 5000))
    const afterTab = await shapesInFile(request, id)
    await other.close()
    await new Promise((resolve) => setTimeout(resolve, 3000))
    const afterAll = await shapesInFile(request, id)

    // A tab opened anew on the diagram: what a person finds when they come back to it.
    const anew = await context.newPage()
    await openLinked(anew, id)
    const found = await nodeCount(anew)

    const said = [
      `While the six were held the page said "${saving}" of its save.`,
      asked === null ? 'The browser asked nothing as the tab was closed.' : `As the tab was closed the browser asked "${asked}".`,
      `Five seconds after the tab was closed the workspace file held ${afterTab} of the 1 shape that was added; with every other page closed too, ${afterAll}.`,
      `A tab opened anew on the diagram shows ${found}.`,
      afterAll === 1 && found === 1 ? 'The file has the edit.' : 'The file does not have the edit.',
    ].join(' ')
    testInfo.annotations.push({ type: 'unsaved work', description: said })
    console.log(`unsaved work: ${said}`)
    expect(page.isClosed()).toBe(true)
  } finally {
    await request.delete(`/api/diagrams/${id}`).catch(() => null)
  }
})
