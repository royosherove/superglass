import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drawnInSoftware, openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * THE ROAD TO A PAUSED BREAKPOINT WHERE THE WATCH WINDOW STANDS, and what stands on it: read by the window’s two browser
 * files (e2e/run-watch-window.spec.ts: the window itself; e2e/run-watch-keys.spec.ts: its keys). On "AI software factory",
 * in Observe, a breakpoint on "Review agent"; Cmd+K, "watch", Enter brings the window. By real keys and a real pointer that
 * travels.
 */

const FACTORY = 'sample=ai-software-factory&view=observe'
export const GROUPS = ['The shape now', 'The piece of work that stopped here', 'What happens next here', 'The run so far']
const NEXT = ["Work goes inside: 'Inside an agent' runs in its place.", 'Then on to LLM gateway.']
/** The day's three pauses at "Review agent": the piece of work and the window's rows, group by group: the hover's rows of e2e/run-watch.spec.ts, each on a line of its own. */
export const PAUSES = [
  { piece: 'Pull request 3', rows: [['1 working, none in line, 1 inside. Nothing has ended here yet.'], ['First visit here.', '19 min so far, $1.98, 144k tokens'], NEXT, ['3 started, 0 done, 0 failed, 3 inside. $3.18 so far.']] },
  { piece: 'Pull request 10', rows: [['1 working, none in line, 1 inside. Last: done, 09:40.'], ['First visit here.', '14 min so far, $1.14, 96k tokens'], NEXT, ['10 started, 8 done, 0 failed, 2 inside. $12.54 so far.']] },
  { piece: 'Pull request 12', rows: [['1 working, none in line, 1 inside. Last: done, 13:34.'], ['First visit here.', '6.7 min so far, $0.72, 60k tokens'], NEXT, ['13 started, 11 done, 0 failed, 2 inside. $14.94 so far.']] },
]
/** Where the window is kept in this browser (src/ui/runWatch/windowKept.ts). */
export const KEY = 'superglass.watchWindow.v1'

interface Box {
  x: number
  y: number
  width: number
  height: number
}
export const lieOn = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
/** The window's top left corner and its width, to the px: what stays from stop to stop (its height does not). */
export const cornerAndWidth = (box: Box) => [box.x, box.y, box.width].map(Math.round)

export const runIsReady = (page: Page) =>
  page.waitForFunction(
    () => {
      // Where frames are slow the page is asked before the factory's stores are on it: not ready yet, never a fault.
      const run = window.__app?.factory?.useRun?.getState()
      return run?.status === 'ready' && run.run !== null
    },
    null,
    { timeout: 100_000 },
  )

export const reviewAgent = (page: Page) =>
  page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((shape) => shape.label === 'Review agent')!.id)

/** A key that moves the playhead, and then the moment the run stands again somewhere else: looked for in every frame. */
export async function toNextStop(page: Page, key: string): Promise<void> {
  const from = await page.evaluate(() => window.__app.factory.useRun.getState().time as number)
  await page.keyboard.press(key)
  await page.waitForFunction(
    (before) => {
      const state = window.__app.factory.useRun.getState()
      return !state.playing && state.time !== before
    },
    from,
    { timeout: 100_000 },
  )
}

/** The mark of the stop as the scene draws it, in pixels of the window; null while none is drawn. */
export const stopMark = (page: Page) =>
  page.evaluate(() => {
    let found: { x: number; y: number; width: number; height: number } | null = null
    const stage = window.__app.bridge.root.gl.domElement.getBoundingClientRect()
    window.__app.bridge.root.scene.traverse((object: { name: string; visible: boolean; userData: { box?: { x: number; y: number; width: number; height: number } | null } }) => {
      const box = object.userData.box
      if (object.name === 'break:stopped' && object.visible && box) found = { x: stage.left + box.x, y: stage.top + box.y, width: box.width, height: box.height }
    })
    return found as Box | null
  })

/** The pointer travels to the middle of the stop's mark, as a hand's does, and is left there. */
export async function ontoMark(page: Page): Promise<Box> {
  const mark = (await stopMark(page))!
  const x = mark.x + mark.width / 2
  const y = mark.y + mark.height / 2
  await page.mouse.move(x - 90, y + 70, { steps: 4 })
  await page.mouse.move(x, y, { steps: 8 })
  return mark
}

/** With the page open: the one breakpoint set by its key on "Review agent", selected as a person selects it, and the run played to its `pauses`-th pause there. */
export async function playToTheStop(page: Page, pauses: 1 | 2): Promise<void> {
  await runIsReady(page)
  const id = await reviewAgent(page)
  await page.evaluate((node) => window.__app.useUI.getState().select({ nodeIds: [node], edgeIds: [] }), id)
  await page.keyboard.press('Alt+p')
  for (let pause = 0; pause < pauses; pause++) await toNextStop(page, PLAY_KEY)
  await expect(page.getByText(pauses === 2 ? /^Paused at Review agent: pull request 10\./ : /^Paused at Review agent/).first()).toBeVisible()
  await expect.poll(() => stopMark(page)).not.toBeNull()
  // The shape comes into view by the least move and the mark beats as the run stops: what is read of the stage is read after that.
  await viewAtRest(page)
  await page.waitForTimeout(2200)
}

/** Opens the example at 1280 x 720 and plays to a pause at "Review agent": the second (pull request 10), or the first. */
export async function toTheStop(page: Page, mode: '2d' | '3d', pauses: 1 | 2 = 2): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, `${FACTORY}&mode=${mode}`)
  await playToTheStop(page, pauses)
  return errors
}

export const win = (page: Page) => page.locator('.watch-window')
export const hover = (page: Page) => page.locator('.watch-hover:not([data-placing])')
/** The rows of the list of commands (a view may have a list of its own on the page: Story's steps). */
export const rowsOfList = (page: Page) => page.locator('.palette__rows [role="option"]')
export const stageBox = async (page: Page): Promise<Box> => (await page.getByTestId('stage').boundingBox())!
export const winBox = async (page: Page): Promise<Box> => (await win(page).boundingBox())!
/** What the window says: each group's name with its rows. */
export const said = (page: Page) =>
  win(page).evaluate((shown) =>
    [...shown.querySelectorAll('.watch-group')].map((group): [string, string[]] => [group.querySelector('.watch-group__name')?.textContent ?? '', [...group.querySelectorAll('.watch-group__row')].map((row) => row.textContent ?? '')]),
  )
export const asGrouped = (rows: readonly string[][]) => GROUPS.map((name, index): [string, string[]] => [name, rows[index]])

/** Cmd+K and words typed into the list of commands. */
export async function typed(page: Page, words: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(rowsOfList(page).first()).toBeVisible()
  await page.keyboard.type(words)
}

/** Cmd+K, "watch", Enter: the first row is the command that will do something, and the window comes. */
export async function watchThisStop(page: Page): Promise<void> {
  await typed(page, 'watch')
  await expect(rowsOfList(page).first()).toContainText('Watch this stop')
  await page.keyboard.press('Enter')
  await expect(win(page)).toBeVisible()
}

/** A drag of the window by its head, as a hand makes it: taken at its name, carried in steps, let go. */
export async function dragBy(page: Page, dx: number, dy: number): Promise<void> {
  const name = (await win(page).locator('.k-window__title').boundingBox())!
  const from = { x: name.x + name.width / 2, y: name.y + name.height / 2 }
  await page.mouse.move(from.x, from.y, { steps: 3 })
  await page.mouse.down()
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 12 })
  await page.mouse.up()
}

/** How long a rest must last before "nothing came" is said: by what draws. */
export const aRest = async (page: Page): Promise<number> => ((await drawnInSoftware(page)) ? 4000 : 1500)

/** The drawing as text, with Undo's steps: what no key pressed in the window may change. */
export const drawingAsText = (page: Page) => page.evaluate(() => JSON.stringify([window.__app.useDoc.getState().doc, window.__app.useDoc.getState().past.length]))

/**
 * Where the scene draws a shape of the open diagram, on the page. In 3D a shape of a raised layer stands above its place on the
 * ground, which is where `shapeOnPage` of ./helpers.ts puts it: inside “Review agent” a press there lands under “Agent loop”.
 */
const shapeAsDrawn = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { camera, gl, scene } = window.__app.bridge.root
    const drawn = scene.getObjectByName(`node:${nodeId}`)
    camera.updateMatrixWorld()
    drawn.updateWorldMatrix(true, false)
    const [x, y, z] = drawn.matrixWorld.elements.slice(12, 15) as number[]
    const seen = camera.position.clone().set(x, y, z).project(camera)
    const stage = gl.domElement.getBoundingClientRect()
    return { x: stage.left + ((seen.x + 1) / 2) * stage.width, y: stage.top + ((1 - seen.y) / 2) * stage.height }
  }, id)

/** The stop’s message at the stop inside the diagram. */
export const messageInside = (page: Page) => page.locator('.chrome-toast', { hasText: /Paused at Agent loop/ }).first()

/** Opens the example at 1280 x 720 and plays to a stop INSIDE A DIAGRAM, at “Agent loop” inside “Review agent”: nothing is selected there. */
export async function toTheStopInside(page: Page, mode: '2d' | '3d'): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, `${FACTORY}&mode=${mode}`)
  await runIsReady(page)
  // Inside as a person goes: “Review agent” selected, the “Open” of its tools; then a press on the shape there, its breakpoint by the key, Space.
  const outside = await reviewAgent(page)
  await page.evaluate((node) => window.__app.useUI.getState().select({ nodeIds: [node], edgeIds: [] }), outside)
  await page.getByTestId('selection-toolbar').locator('button', { hasText: 'Open' }).first().click()
  await expect.poll(() => page.evaluate(() => (window.__app.useDoc.getState().doc.openDiagramId as string | undefined) ?? null)).not.toBeNull()
  await viewAtRest(page)
  const inside = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((shape) => shape.label === 'Agent loop')!.id)
  const at = await shapeAsDrawn(page, inside)
  await page.mouse.move(at.x - 40, at.y + 40, { steps: 4 })
  await page.mouse.move(at.x, at.y, { steps: 6 })
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press('Alt+p')
  await toNextStop(page, PLAY_KEY)
  await expect(messageInside(page)).toBeVisible()
  await expect.poll(() => stopMark(page)).not.toBeNull()
  await viewAtRest(page)
  await page.waitForTimeout(2200)
  return errors
}
