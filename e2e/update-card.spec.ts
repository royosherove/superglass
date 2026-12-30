import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { NPM_PACKAGE } from '../src/name.mjs'
import { COPY_COMMAND } from '../src/ui/connect/words.ts'
import { heldWhole } from '../src/ui/update/room.ts'
import type { Box } from '../src/ui/update/room.ts'
import { newerSays, runSays, skipSays, whereSays } from '../src/ui/update/words.ts'
import { openApp, ui, viewAtRest } from './helpers.ts'

/**
 * The card that says a newer version is out. Every answer of a server is the test's own: the page's routes stand
 * in for it by a test of the path, so these cases run with no server behind the page, ask no network and install
 * nothing. With the stand-in the page asks three addresses under /api: whether a server is there, the news of a
 * newer version, and what the plug of the top bar reads; every other address is answered with nothing.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = [
  { where: 'the advanced UI', query: 'sample=tiny&mode=2d' },
  { where: 'the simple UI', query: 'sample=tiny&mode=2d&shell=lean' },
]

const CARD = '[data-update-card]'
/** The view cube of the 3D view: its middle stands 68 px in from the top and the right edge of the stage, and turned it reaches 120 px in and down. */
const CUBE_MARGIN = 68
const CUBE_CORNER = 120
/** The one key of the browser that the card keeps. */
const SKIPPED_KEY = 'superglass.update.skipped'
const TEXT_SIZE_KEY = 'superglass.textSize'
const COSTS = JSON.parse(readFileSync(new URL('../src/extend/view/examples/costs.superglass-ext.json', import.meta.url), 'utf8')) as { id: string }

const lineFor = (latest: string): string => `npm install -g ${NPM_PACKAGE}@${latest}`
/** What a server answers when a newer version is out. */
const newer = (latest = '0.4.0', line = lineFor(latest)) => ({ package: NPM_PACKAGE, version: '0.3.0', installed: 'global', check: 'on', state: 'newer', latest, line })

interface Server {
  /** What the server says of a newer version: an object, or a text that is sent as it is. */
  update: unknown
  /** How often the news was asked for. */
  asked: number
}

/** Stands in for a server on every address under /api: it is there, it says `update` of a newer version, and everything else gets nothing, quietly. */
async function standIn(page: Page, update: unknown = newer()): Promise<Server> {
  const server: Server = { update, asked: 0 }
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      if (pathname === '/api/health') return route.fulfill({ json: { ok: true, name: 'arch3d', api: 1 } })
      if (pathname !== '/api/update') return route.fulfill({ status: 204, body: '' })
      server.asked++
      return typeof server.update === 'string' ? route.fulfill({ contentType: 'application/json', body: server.update }) : route.fulfill({ json: server.update })
    },
  )
  return server
}

const card = (page: Page) => page.locator(CARD)
const copy = (page: Page) => card(page).getByRole('button', { name: COPY_COMMAND })
const cross = (page: Page, latest = '0.4.0') => card(page).getByRole('button', { name: skipSays(latest) })
/** The card is drawn. The page asks for the news once it is at rest, which a busy page is a little later. */
const stands = (page: Page): Promise<void> => expect(card(page)).toBeVisible({ timeout: 20_000 })
/** What the card says, line by line: its two sentences and the command. */
const lines = (page: Page): Promise<string[]> => card(page).locator('p, code').allTextContents()
const onBody = (page: Page): Promise<boolean> => page.evaluate(() => document.activeElement === document.body)
const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText())
const keys = (page: Page): Promise<string[]> => page.evaluate(() => Object.keys(window.localStorage).sort())

/** The page has asked for the news once more and what the answer led to is drawn. */
async function answered(page: Page, server: Server, times: number): Promise<void> {
  await expect.poll(() => server.asked, { timeout: 20_000 }).toBe(times)
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  await page.waitForTimeout(300)
}

async function loadedAgain(page: Page): Promise<void> {
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
}

const boxOf = (page: Page, selector: string): Promise<Box | null> =>
  page.evaluate((one) => {
    const box = document.querySelector(one)?.getBoundingClientRect()
    return box ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom } : null
  }, selector)

/** The card is whole inside the window and inside the stage, so over no bar: every bar stands outside the stage. */
async function expectWhole(page: Page, where: string): Promise<void> {
  const box = (await boxOf(page, CARD))!
  const stage = (await boxOf(page, '.app__stage'))!
  const view = page.viewportSize()!
  expect(heldWhole({ left: 0, top: 0, right: view.width, bottom: view.height }, box), `${where}: inside the window`).toBe(true)
  expect(heldWhole(stage, box), `${where}: inside the stage`).toBe(true)
  for (const bar of ['.app__top', '.app__strip', '.app__rail', '.app__side', '.app__status']) {
    const other = await boxOf(page, bar)
    if (other === null || other.right <= other.left || other.bottom <= other.top) continue
    const apart = box.right <= other.left || box.left >= other.right || box.bottom <= other.top || box.top >= other.bottom
    expect(apart, `${where}: clear of ${bar}`).toBe(true)
  }
}

for (const { where, query } of INTERFACES) {
  test.describe(`the card of a newer version, in ${where}`, () => {
    test('when the server says that a newer version is out one card stands at the top right of the stage with the newer version, the one you have and the command; the keyboard stays where it was and Copy takes the command to the letter', async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      const server = await standIn(page)
      const errors = await openApp(page, query)
      await stands(page)
      await expect(card(page)).toHaveCount(1)
      await answered(page, server, 1)
      expect(await lines(page)).toEqual([newerSays('0.4.0', '0.3.0'), 'To update, run:', lineFor('0.4.0')])
      await expect(card(page).getByRole('button')).toHaveCount(2)

      // At the top right of the stage, 12 px from its top and its right edge, and clear of every bar.
      await expectWhole(page, where)
      const box = (await boxOf(page, CARD))!
      const stage = (await boxOf(page, '.app__stage'))!
      expect(Math.round(stage.right - box.right)).toBe(12)
      expect(Math.round(box.top - stage.top)).toBe(12)

      // Nothing was focused as it came, and a press of the pointer on Copy leaves the keyboard where it was.
      expect(await onBody(page)).toBe(true)
      await copy(page).click()
      await expect.poll(() => clipboard(page)).toBe(lineFor('0.4.0'))
      expect(await onBody(page)).toBe(true)
      // The button says that it copied, for a moment, and then its own name again.
      await expect(copy(page)).toBeVisible({ timeout: 10_000 })

      // Every key of the app works while the card stands: the list of commands opens and closes.
      await page.keyboard.press('/')
      await expect.poll(() => ui<string | null>(page, 'dialog')).not.toBeNull()
      await page.keyboard.press('Escape')
      await expect.poll(() => ui<string | null>(page, 'dialog')).toBeNull()
      await stands(page)

      // Tab reaches Copy and then the cross; Space presses Copy, and Enter the cross. The keyboard that was on the
      // cross as the card closed goes back to where it came from.
      const before = page.locator('.app__top button:visible').first()
      await before.focus()
      await copy(page).focus()
      await page.keyboard.press('Tab')
      await expect(cross(page)).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(copy(page)).toBeFocused()
      await page.evaluate(() => navigator.clipboard.writeText(''))
      await page.keyboard.press('Space')
      await expect.poll(() => clipboard(page)).toBe(lineFor('0.4.0'))
      await page.keyboard.press('Tab')
      await page.keyboard.press('Enter')
      await expect(card(page)).toHaveCount(0)
      await expect(before).toBeFocused()
      expect(server.asked).toBe(1)
      expect(errors).toEqual([])
    })

    test('the cross closes the card for good for that version: a reload shows none, and another newer version brings it back', async ({ page }) => {
      // Three loads of the page.
      test.slow()
      const server = await standIn(page)
      const errors = await openApp(page, query)
      await stands(page)
      const kept = await keys(page)
      expect(kept).not.toContain(SKIPPED_KEY)

      await cross(page).click()
      await expect(card(page)).toHaveCount(0)
      // The one key of the browser, and no other key more.
      await expect.poll(async () => (await keys(page)).filter((key) => !kept.includes(key))).toEqual([SKIPPED_KEY])
      expect(await page.evaluate((key) => window.localStorage.getItem(key), SKIPPED_KEY)).toBe('0.4.0')
      expect(await onBody(page)).toBe(true)

      await loadedAgain(page)
      await answered(page, server, 2)
      await expect(card(page)).toHaveCount(0)

      server.update = newer('0.5.0')
      await loadedAgain(page)
      await stands(page)
      expect((await lines(page))[0]).toBe(newerSays('0.5.0', '0.3.0'))
      await expect(cross(page, '0.5.0')).toBeVisible()
      expect(errors).toEqual([])
    })

    test('no card while a dialog is open, with the interface hidden and while presenting, and it is back when they are gone', async ({ page }) => {
      await standIn(page)
      const errors = await openApp(page, query)
      await stands(page)

      await page.keyboard.press('/')
      await expect.poll(() => ui<string | null>(page, 'dialog')).not.toBeNull()
      await expect(card(page)).toHaveCount(0)
      await page.keyboard.press('Escape')
      await stands(page)

      await page.keyboard.press('ControlOrMeta+Backslash')
      await expect.poll(() => ui<boolean>(page, 'showUI')).toBe(false)
      await expect(card(page)).toHaveCount(0)
      await page.keyboard.press('ControlOrMeta+Backslash')
      await stands(page)

      await page.keyboard.press('Shift+5')
      await expect.poll(() => ui<boolean>(page, 'presenting')).toBe(true)
      await expect(card(page)).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect.poll(() => ui<boolean>(page, 'presenting')).toBe(false)
      await stands(page)
      // It came back each time with nothing focused.
      expect(await onBody(page)).toBe(true)
      expect(errors).toEqual([])
    })

    test('in the 3D view the card stands under the view cube, whole inside the stage, and a press on the cube reaches the stage; in the 2D view it stands at the top; where the stage cannot hold it under the cube it is not drawn', async ({ page }) => {
      await standIn(page)
      const errors = await openApp(page, query.replace('mode=2d', 'mode=3d'))
      await stands(page)
      expect(await ui<string>(page, 'viewMode')).toBe('3d')
      const place = async (): Promise<{ down: number; in: number }> => {
        const box = (await boxOf(page, CARD))!
        const stage = (await boxOf(page, '.app__stage'))!
        return { down: Math.round(box.top - stage.top), in: Math.round(stage.right - box.right) }
      }
      /** What stands at the middle of the view cube, and at its lowest and leftmost reach. */
      const atCube = async (): Promise<string[]> => {
        const stage = (await boxOf(page, '.app__stage'))!
        const points = [[CUBE_MARGIN, CUBE_MARGIN], [CUBE_MARGIN, CUBE_CORNER - 1], [CUBE_CORNER - 1, CUBE_MARGIN]]
        return page.evaluate(([right, top, all]) => (all as number[][]).map(([x, y]) => document.elementFromPoint((right as number) - x, (top as number) + y)?.tagName ?? 'nothing'), [stage.right, stage.top, points] as const)
      }

      // Under the cube: 12 px under the 120 px that the cube reaches, 12 px from the right edge as ever.
      expect(await place()).toEqual({ down: CUBE_CORNER + 12, in: 12 })
      await expectWhole(page, `${where}, 3D`)
      expect(await atCube()).toEqual(['CANVAS', 'CANVAS', 'CANVAS'])
      // A press on the cube turns the view: the card took nothing of it.
      const pose = (): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.bridge.camera?.getPose() ?? null))
      await viewAtRest(page)
      const before = await pose()
      const stage = (await boxOf(page, '.app__stage'))!
      await page.mouse.move(stage.right - CUBE_MARGIN, stage.top + CUBE_MARGIN)
      await page.mouse.down()
      await page.mouse.move(stage.right - CUBE_MARGIN - 30, stage.top + CUBE_MARGIN + 10, { steps: 5 })
      await page.mouse.up()
      await viewAtRest(page)
      expect(await pose()).not.toBe(before)
      await stands(page)

      // The 2D view has no cube: the card stands at the top, and comes down again in the 3D view.
      await page.keyboard.press('2')
      await expect.poll(place).toEqual({ down: 12, in: 12 })
      await expectWhole(page, `${where}, 2D`)
      await page.keyboard.press('3')
      await expect.poll(place).toEqual({ down: CUBE_CORNER + 12, in: 12 })

      // A window that grows low: under the cube the card needs 120 px more of the stage than at its top.
      const seen = { drawn: 0, away: 0 }
      for (const height of [720, 480, 420, 380, 340]) {
        await page.setViewportSize({ width: 1280, height })
        await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
        await page.waitForTimeout(400)
        await expect(card(page)).toHaveCount(1)
        const holds = heldWhole((await boxOf(page, '.app__stage'))!, (await boxOf(page, CARD))!)
        expect(await card(page).isVisible(), `1280 by ${height}, 3D: drawn where the stage holds it whole`).toBe(holds)
        seen[holds ? 'drawn' : 'away']++
      }
      expect(seen.drawn).toBeGreaterThan(0)
      expect(seen.away).toBeGreaterThan(0)
      // The same low window holds it at the top in the 2D view.
      await page.keyboard.press('2')
      await expect.poll(place).toEqual({ down: 12, in: 12 })
      await expect(card(page)).toBeVisible()
      expect(errors).toEqual([])
    })

    test('dark and light, at the largest text and in a narrow window the card is whole inside the window and covers no bar; where the stage cannot hold it, it is not drawn', async ({ page }) => {
      // Four loads of the page.
      test.slow()
      await standIn(page)
      for (const theme of ['dark', 'light']) {
        await openApp(page, `${query}&theme=${theme}`)
        await stands(page)
        await expectWhole(page, `${theme}, the usual text`)
      }

      // The largest text: the card grows down, and nothing of it is cut.
      const usual = (await boxOf(page, CARD))!
      await page.addInitScript((key) => window.localStorage.setItem(key, JSON.stringify({ step: '150' })), TEXT_SIZE_KEY)
      for (const theme of ['dark', 'light']) {
        await openApp(page, `${query}&theme=${theme}`)
        expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe('150')
        await stands(page)
        await expectWhole(page, `${theme}, the largest text`)
        const large = (await boxOf(page, CARD))!
        expect(large.right - large.left).toBeLessThanOrEqual(usual.right - usual.left)
        expect(large.bottom - large.top).toBeGreaterThan(usual.bottom - usual.top)
        expect(await card(page).evaluate((one) => [...one.querySelectorAll('p, code')].every((part) => part.scrollWidth <= part.clientWidth + 1))).toBe(true)
      }

      // A window that grows narrow and low: the card is drawn exactly where the stage holds it whole.
      const seen = { drawn: 0, away: 0 }
      for (const [width, height] of [[1280, 720], [900, 720], [640, 720], [520, 720], [440, 720], [380, 720], [1280, 420], [1280, 300]]) {
        await page.setViewportSize({ width, height })
        await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
        await page.waitForTimeout(400)
        await expect(card(page)).toHaveCount(1)
        const holds = heldWhole((await boxOf(page, '.app__stage'))!, (await boxOf(page, CARD))!)
        expect(await card(page).isVisible(), `${width} by ${height}: drawn where the stage holds it whole`).toBe(holds)
        if (holds) await expectWhole(page, `${width} by ${height}`)
        seen[holds ? 'drawn' : 'away']++
      }
      expect(seen.drawn).toBeGreaterThan(0)
      expect(seen.away).toBeGreaterThan(0)
    })
  })
}

test('no news, no card and nothing in the console: no server, a server that knows of nothing newer, one that did not look, an answer that cannot be read, a version that is called newer and is older or the one that runs', async ({ page }) => {
  // Six loads of the page.
  test.slow()
  const red: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') red.push(message.text())
  })
  const underApi = (address: string): string | null => {
    const { pathname } = new URL(address)
    return pathname.startsWith('/api/') ? pathname : null
  }
  const asked: string[] = []
  page.on('request', (request) => asked.push(underApi(request.url()) ?? ''))
  page.on('requestfailed', (request) => {
    if (underApi(request.url()) !== null) red.push(request.url())
  })

  // No server: the development server answers the quiet question with nothing, and the news is not asked for.
  // The quiet question is asked twice as the page loads: by the plug of the top bar, and by the news once the page is at rest.
  const errors = await openApp(page)
  await expect.poll(() => asked.filter((path) => path === '/api/health').length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2)
  await page.waitForTimeout(1_500)
  expect(asked).not.toContain('/api/update')
  await expect(card(page)).toHaveCount(0)

  const server = await standIn(page, { check: 'on', state: 'current', version: '0.3.0', latest: '0.3.0', line: null })
  const answers = [server.update, { check: 'off', why: 'installed', state: null, version: '0.3.0', latest: null, line: null }, 'not an object {', newer('0.2.9'), newer('0.3.0')]
  for (const [at, update] of answers.entries()) {
    server.update = update
    await loadedAgain(page)
    await answered(page, server, at + 1)
    await expect(card(page)).toHaveCount(0)
  }
  expect([...errors, ...red]).toEqual([])
})

test('a command that the page does not write itself is no card, and nothing of the answer is drawn: markup behind the command, a second command behind it, another package, a version that holds markup', async ({ page }) => {
  // Four loads of the page.
  test.slow()
  // A version that no release has: the app's own version stands in the top bar, and the page may say that one.
  const told = '97.96.95'
  const good = lineFor(told)
  const answers = [newer(told, `${good} <b>now</b> <img src=x onerror=alert(1)>`), newer(told, `${good} && more-of-a-stranger`), newer(told, good.replace(NPM_PACKAGE, `${NPM_PACKAGE}-of-a-stranger`)), newer(`<b>${told}</b>`)]
  const server = await standIn(page, answers[0])
  const errors = await openApp(page)
  for (const [at, update] of answers.entries()) {
    if (at > 0) {
      server.update = update
      await loadedAgain(page)
    }
    await answered(page, server, at + 1)
    await expect(card(page)).toHaveCount(0)
    expect(await page.evaluate((version) => document.body.innerHTML.includes(version), told)).toBe(false)
    expect(await page.evaluate(() => document.body.innerHTML.includes('stranger'))).toBe(false)
  }
  expect(errors).toEqual([])
})

test('the words follow the command: for a copy that npm laid into one project a line under the command says where to run it, and for a copy that npx fetched the card says that it is used; Copy takes each command to the letter', async ({ page, context }) => {
  // Two loads of the page.
  test.slow()
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const local = `npm install ${NPM_PACKAGE}@0.4.0`
  const npx = `npx ${NPM_PACKAGE}@0.4.0 start`
  const server = await standIn(page, newer('0.4.0', local))
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await stands(page)
  expect(await lines(page)).toEqual([newerSays('0.4.0', '0.3.0'), 'To update, run:', local, 'Run it in the project folder that has Superglass.'])
  expect([runSays('local'), whereSays('local')]).toEqual((await lines(page)).filter((_, at) => at === 1 || at === 3))
  await expectWhole(page, 'a copy in one project')
  await copy(page).click()
  await expect.poll(() => clipboard(page)).toBe(local)

  server.update = newer('0.4.0', npx)
  await loadedAgain(page)
  await stands(page)
  expect(await lines(page)).toEqual([newerSays('0.4.0', '0.3.0'), 'To use it, run:', npx])
  await expectWhole(page, 'a copy that npx fetched')
  await copy(page).click()
  await expect.poll(() => clipboard(page)).toBe(npx)
  expect(errors).toEqual([])
})

test('a server that has not heard yet is asked once more, 90 seconds after its answer, and the card comes with that answer; an hour later nothing more was asked', async ({ page }) => {
  // The page's clock is the test's: it runs as ever until the test moves it on.
  await page.clock.install()
  const server = await standIn(page, { check: 'on', state: 'unknown', version: '0.3.0', latest: null, line: null })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await answered(page, server, 1)
  await expect(card(page)).toHaveCount(0)

  server.update = newer()
  await page.clock.fastForward(60_000)
  await page.waitForTimeout(500)
  expect(server.asked).toBe(1)
  await page.clock.fastForward(31_000)
  await stands(page)
  expect(server.asked).toBe(2)
  expect(await lines(page)).toEqual([newerSays('0.4.0', '0.3.0'), 'To update, run:', lineFor('0.4.0')])

  await page.clock.fastForward(60 * 60 * 1000)
  await page.waitForTimeout(500)
  expect(server.asked).toBe(2)
  expect(errors).toEqual([])
})

test('a browser that keeps no drawing of its own gets the card from its second visit on', async ({ page }) => {
  test.slow()
  const server = await standIn(page)
  const errors = await openApp(page, 'mode=2d')
  await answered(page, server, 1)
  await expect(card(page)).toHaveCount(0)

  await loadedAgain(page)
  await stands(page)
  expect(errors).toEqual([])
})

test('a browser that can keep nothing gets the card at the first load, beside the card of a first run: every load of it is a first one', async ({ page }) => {
  await page.addInitScript(() => {
    // As a person's browser, which gets the card of a first run.
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await standIn(page)
  await openApp(page, 'mode=2d')
  await expect(page.locator('[data-agent-native]')).toBeVisible({ timeout: 20_000 })
  await stands(page)
  const [first, news] = await Promise.all([page.locator('[data-agent-native]').boundingBox(), card(page).boundingBox()])
  expect(first && news && (first.x + first.width <= news.x || first.y >= news.y + news.height)).toBe(true)
  await cross(page).click()
  await expect(card(page)).toHaveCount(0)
})

test('no card in a load whose card says that the app is agent native, at a first run and while an offer of an extension stands; an address that opens a drawing does not hide it', async ({ page }) => {
  // Three loads of the page.
  test.slow()
  const server = await standIn(page)

  // A first run, which shows a script no card of its own: the news waits for a later load all the same.
  const errors = await openApp(page, 'mode=2d')
  await expect(page.locator('[data-agent-native]')).toHaveCount(0)
  await answered(page, server, 1)
  await expect(card(page)).toHaveCount(0)

  // The card that says the app is agent native is this load's card.
  await openApp(page, 'mode=2d&agent=native')
  await expect(page.locator('[data-agent-native]')).toBeVisible()
  await answered(page, server, 2)
  await expect(card(page)).toHaveCount(0)

  // An address that opens a drawing shows it; an offer of an extension takes the corner, and gives it back.
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  await stands(page)
  await page.waitForFunction(() => !!window.__app.extend)
  await page.evaluate((extension) => window.__app.extend.offer(extension).then(() => undefined), COSTS)
  const offer = page.locator(`[data-extend-offer="${COSTS.id}"]`)
  await expect(offer).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  await offer.getByRole('button', { name: 'Not now' }).click()
  await expect(offer).toHaveCount(0)
  await stands(page)
  expect(errors).toEqual([])
})
