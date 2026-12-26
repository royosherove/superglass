import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { MOTION_HELD_COMMAND, MOTION_HELD_SWITCHED, MOTION_HELD_TITLE, SYSTEM_REDUCES_MOTION } from '../src/commands/defs/motionHeldWords.ts'
import { MENU as MENU_WORD } from '../src/factory/words/leanLines.ts'
import { TECH } from '../src/name.mjs'
import { openApp, savedToTheWorkspace, settled } from './helpers.ts'

/*
 * A program of the person holds every travelling dash and pulsing glow of their page still and starts them
 * again: the view action "view" with "moving". Held, the dashes keep their place and the stage draws no frame;
 * started, frames are drawn again. The sentence of the command of the person stands on the page and its tick
 * under View, Canvas. Where less motion is asked of the browser the answer is the refusal with the reason.
 *
 * No server of the app runs. The workspace is stood in by the routes of the page, as e2e/switch-asked.spec.ts
 * stands one in: a list of actions is written into the next answer of the stream of its diagram, and what the
 * page says of it is read from its report. Every row by counts of frames and of places.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const PLACE = 'weather-station'
const HELD = 'done; the page holds dashes and glows still now: the switch holds until the page is loaded again, and no drawing is changed.'
const MOVES = 'done; the page lets dashes and glows move now: the switch holds until the page is loaded again, and no drawing is changed.'

const SHAPES: Record<string, { label: string; x: number }> = { mast: { label: 'Mast', x: -340 }, vane: { label: 'Vane', x: 0 }, logger: { label: 'Logger', x: 340 } }

const shapeOf = ([id, { label, x }]: [string, (typeof SHAPES)[string]]) => [
  id,
  { id, layerId: 'l_roof', kind: 'box', label, position: { x, z: -120 }, lift: 0, size: { width: 140, depth: 90, height: 60 }, rotation: 0, style: { fill: '#3d5a45', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 } },
]

const joins = (id: string, from: string, to: string, style: object) => [
  id,
  { id, source: { nodeId: from, side: 'auto' }, target: { nodeId: to, side: 'auto' }, routing: 'orthogonal', label: '', style: { color: '#f4a261', width: 2.5, arrowStart: 'none', arrowEnd: 'arrow', opacity: 1, ...style } },
]

/** A weather station: the dashed `wire` says that its dashes travel, the glowing `beacon` that its glow pulses. */
const weatherStation = () => ({
  format: 'superglass',
  version: 1,
  id: 'd_weather_station',
  name: 'The weather station',
  settings: { background: '#14261c', layerSpacing: 240, showLayerPlanes: true, showGrid: true, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_roof', name: 'Roof', visible: true, locked: false, color: '#6fbf73' }],
  groundLayerId: 'l_roof',
  views: [],
  nodes: Object.fromEntries(Object.entries(SHAPES).map(shapeOf)),
  edges: Object.fromEntries([joins('wire', 'mast', 'vane', { dash: 'dashed', animate: 'march' }), joins('beacon', 'vane', 'logger', { dash: 'solid', glow: 0.8, animate: 'pulse' })]),
})

/** The workspace: one diagram, every save counted, and the lists of actions that a caller sends to its page. */
async function workspaceOf(page: Page, document: object) {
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
      if (written === undefined || decodeURIComponent(written) !== PLACE || (rest !== undefined && rest !== '/ui' && rest !== '/events')) return route.fulfill({ status: 404, json: { error: 'Not here.' } })
      if (rest === '/ui') {
        const report = JSON.parse(request.postData() ?? '{}') as { request?: number; did?: string[] }
        if (typeof report.request === 'number' && Array.isArray(report.did)) did.set(report.request, report.did)
        return route.fulfill({ json: {} })
      }
      if (rest === '/events') {
        const lists = unsaid
        unsaid = []
        return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ id: PLACE, revision: file.revision })}\n\n${lists.join('')}` })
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
      unsaid.push(`event: ui\ndata: ${JSON.stringify({ id: PLACE, actions, by: 'mcp', revision: file.revision, request })}\n\n`)
      await expect.poll(() => did.get(request), { timeout: 30_000 }).toBeDefined()
      return did.get(request)!
    },
    /** How often the drawing was written to the workspace. */
    saves: (): number => file.revision - 1,
  }
}

/** The app in Basic on the weather station, a drawing of the workspace. */
async function station(page: Page) {
  const workspace = await workspaceOf(page, weatherStation())
  const errors = await openApp(page, `doc=${PLACE}&mode=2d&app=basic`)
  await expect(() => savedToTheWorkspace(page)).toPass({ timeout: 60_000 })
  await page.waitForFunction(() => window.__app.bridge.root!.scene.getObjectByName('edge:beacon') !== undefined)
  return { workspace, errors }
}

interface Look {
  /** Where the dashes of the wire begin. */
  dashes: number
  /** How many frames the stage has drawn. */
  frames: number
}

const look = (page: Page): Promise<Look> =>
  page.evaluate(() => {
    const { scene, gl } = window.__app.bridge.root!
    const wire = scene.getObjectByName('edge:wire')!.children.find((child: any) => child.isLineSegments2 && child.name === '') as any
    return { dashes: wire.material.dashOffset, frames: gl.info.render.frame }
  })

/** Ten looks at the stage, each after the stage has drawn a frame more than at the look before. */
async function looksWhileItDraws(page: Page): Promise<Look[]> {
  const looks = [await look(page)]
  while (looks.length < 10) {
    await page.waitForFunction((drawn) => window.__app.bridge.root!.gl.info.render.frame > drawn, looks.at(-1)!.frames)
    looks.push(await look(page))
  }
  return looks
}

/** Ten looks at the stage, two frames of the browser apart, once the count of its frames stands still over three looks. */
async function looksAtRest(page: Page): Promise<Look[]> {
  const counts: number[] = []
  while (counts.length < 120 && !(counts.length >= 3 && counts.slice(-3).every((count) => count === counts.at(-1)))) {
    await settled(page)
    counts.push((await look(page)).frames)
  }
  const looks: Look[] = []
  while (looks.length < 10) {
    await settled(page)
    looks.push(await look(page))
  }
  return looks
}

const distinct = (values: number[]): number => new Set(values).size
const menuRow = (page: Page): Locator => page.locator(`.k-menu [data-menu-command="${MOTION_HELD_COMMAND}"]`)

/** Opens View, Canvas with the pointer: where the bar has no room for its menus they stand under the button of the menu. */
async function canvasOfView(page: Page): Promise<Locator> {
  const view = page.getByRole('menubar').getByRole('menuitem', { name: 'View', exact: true })
  if (await view.isVisible()) await view.click()
  else {
    await page.getByRole('button', { name: MENU_WORD, exact: true }).click()
    await page.locator('.k-menu').getByRole('menuitem', { name: 'View', exact: true }).hover()
  }
  await page.locator('.k-menu').getByRole('menuitem', { name: 'Canvas', exact: true }).hover()
  await expect(menuRow(page)).toBeVisible()
  return menuRow(page)
}

/** Closes every menu that stands open, by the key. */
async function menusClosed(page: Page): Promise<void> {
  for (let press = 0; press < 4 && (await page.locator('.k-menu').count()) > 0; press++) await page.keyboard.press('Escape')
  await expect(page.locator('.k-menu')).toHaveCount(0)
}

/** The whole drawing as the page keeps it, as one text, and how many steps Undo holds. */
const kept = (page: Page): Promise<{ text: string; steps: number }> =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState()
    return { text: JSON.stringify(doc), steps: past.length }
  })
/** How many keys the browser keeps for the page, in both of its memories. */
const keysKept = (page: Page): Promise<number> => page.evaluate(() => localStorage.length + sessionStorage.length)
/** The clock of the page, in thousandths of a second. */
const clockOf = (page: Page): Promise<number> => page.evaluate(() => performance.now())
/** Waits by the clock of the page until two seconds after `since`: a program turns one switch once in two seconds at the most. */
const restsSince = (page: Page, since: number) => page.waitForFunction((from) => performance.now() - from >= 2000, since)

test('held by an action, the dashes keep their place and the stage draws no frame, with the sentence and the tick of the command; started by an action, frames are drawn again; the drawing keeps every word', async ({ page }, info) => {
  const { workspace, errors } = await station(page)
  const [before, keys, saves] = [await kept(page), await keysKept(page), workspace.saves()]
  const moving = await looksWhileItDraws(page)
  expect(distinct(moving.map((seen) => seen.dashes))).toBeGreaterThan(1)

  expect(await workspace.sends({ type: 'view', moving: false })).toEqual([HELD])
  const turned = await clockOf(page)
  await expect(page.getByText(MOTION_HELD_SWITCHED.held, { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('held-said.png') })
  const row = await canvasOfView(page)
  await expect(row).toHaveAttribute('aria-checked', 'true')
  await expect(row.locator('.k-menu__label')).toHaveText(MOTION_HELD_TITLE)
  await page.screenshot({ path: info.outputPath('held-ticked.png') })
  await menusClosed(page)
  const held = await looksAtRest(page)
  expect([distinct(held.map((seen) => seen.dashes)), distinct(held.map((seen) => seen.frames))]).toEqual([1, 1])

  // Asked again there is nothing to do, and no sentence more is laid.
  expect(await workspace.sends({ type: 'view', moving: false })).toEqual(['nothing to do; the page holds dashes and glows still already.'])
  await expect(page.getByText(MOTION_HELD_SWITCHED.held, { exact: true })).toHaveCount(1)
  expect((await look(page)).dashes).toBe(held[0].dashes)

  await restsSince(page, turned)
  expect(await workspace.sends({ type: 'view', moving: true })).toEqual([MOVES])
  await expect(page.getByText(MOTION_HELD_SWITCHED.moving, { exact: true })).toBeVisible()
  await expect(page.getByText(MOTION_HELD_SWITCHED.held, { exact: true })).toHaveCount(0)
  const again = await looksWhileItDraws(page)
  expect(distinct(again.map((seen) => seen.dashes))).toBeGreaterThan(1)
  expect(again.at(-1)!.frames - again[0].frames).toBeGreaterThanOrEqual(9)
  await expect(await canvasOfView(page)).toHaveAttribute('aria-checked', 'false')
  await menusClosed(page)

  expect([await kept(page), await keysKept(page), workspace.saves()]).toEqual([before, keys, saves])
  info.annotations.push({ type: 'frames', description: `while held, over ten looks: ${held.at(-1)!.frames - held[0].frames}; after the start, over ten looks: ${again.at(-1)!.frames - again[0].frames}` })
  expect(errors).toEqual([])
})

test('where less motion is asked of the browser both ways are refused with the reason of the command, and no tick and no sentence come', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { workspace, errors } = await station(page)
  const before = await kept(page)
  const refusal = `refused: The page of the person says "${SYSTEM_REDUCES_MOTION}": every moving dash and pulsing glow holds still there already, and nothing was changed.`
  expect(await workspace.sends({ type: 'view', moving: false })).toEqual([refusal])
  expect(await workspace.sends({ type: 'view', moving: true })).toEqual([refusal])
  await expect(page.getByText(MOTION_HELD_SWITCHED.held, { exact: true })).toHaveCount(0)
  await expect(page.getByText(MOTION_HELD_SWITCHED.moving, { exact: true })).toHaveCount(0)
  const row = await canvasOfView(page)
  await expect(row).toHaveAttribute('aria-checked', 'false')
  await expect(row).toHaveAttribute('aria-disabled', 'true')
  await menusClosed(page)
  expect(await kept(page)).toEqual(before)
  expect(errors).toEqual([])
})
