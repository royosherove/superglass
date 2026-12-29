import { copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PAUSE, PLAY, RECORD, RECORD_CORNER, SAVE, STOP } from '../src/ui/record/recordWords.ts'
import { chordOf, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * Each layer of a drawing in 3D is as strong in Play and in a video as it was on the screen: with the view fitted to
 * the selected shape, at a saved view close in, and after a zoom by the wheel at a shape, at 1280 x 720. How strong
 * the layers are is read from the stage as each picture is drawn.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const track = (page: Page) => corner(page).getByRole('slider')
const exportWindow = (page: Page) => page.getByRole('dialog', { name: 'Export', exact: true })
let held: string[] = []
test.beforeEach(async ({ request }) => void (held = await heldAfterStop(request)))
test.afterEach(({ page }) => forgetKeptTakes(page))
const takeIsHeld = (page: Page) => expect(page.locator('.record-corner').locator('button')).toHaveCount(held.length)

/** The page writes down how strong each layer is in each picture of the stage, the lowest layer first. */
async function layWatch(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { layerPresence } = await import('/src/scene/layerDive.ts' as string)
    const { scene } = window.__app.bridge.root!
    const now = () => window.__app.useDoc.getState().doc.layers.map((layer: { id: string }) => layerPresence(layer.id))
    const drawn: unknown[] = []
    const after = scene.onAfterRender
    scene.onAfterRender = (...told: unknown[]) => {
      ;(after as (...told: unknown[]) => void).apply(scene, told)
      drawn.push(now())
    }
    Object.assign(window, { caseLayers: { now, drawn } })
  })
}
interface Watch {
  caseLayers: { now: () => number[]; drawn: number[][] }
}
const strengthNow = (page: Page) => page.evaluate(() => (window as unknown as Watch).caseLayers.now())
/** The pictures since the last asking. */
const pictures = (page: Page) => page.evaluate(() => (window as unknown as Watch).caseLayers.drawn.splice(0))

const apart = (a: number[], b: number[]) => Math.max(...a.map((value, at) => Math.abs(value - b[at])))
/** The most by which one of these pictures is from every picture that the page showed. */
const unlike = (shown: number[][], page: number[][]) => Math.max(...shown.map((one) => Math.min(...page.map((other) => apart(one, other)))))
/** At most so far is a picture of Play or of a film from one that the page showed: two pictures of an easing are no nearer. */
const NEAR = 0.12

async function look(page: Page, name: string): Promise<void> {
  if (process.env.RECORD_KINDS_LOOK) await page.screenshot({ path: join(process.env.RECORD_KINDS_LOOK, name) })
}

const agentOf = (page: Page): Promise<string> => page.evaluate(() => Object.values<{ id: string; label: string }>(window.__app.useDoc.getState().doc.nodes).find(({ label }) => label === 'Coding agent')!.id)
/** The hand finds the shape in 3D, straight up from its place on the ground. */
async function handOn(page: Page, id: string): Promise<void> {
  const from = await shapeOnPage(page, id)
  for (let up = 0; up <= 160; up += 4) {
    await page.mouse.move(from.x, from.y - up)
    await page.waitForTimeout(50)
    if ((await page.evaluate(() => window.__app.useUI.getState().hoveredNodeId)) === id) return
  }
  throw new Error('The pointer did not find the shape above its place on the ground.')
}

interface Way {
  name: string
  before?: (page: Page) => Promise<void>
  /** What the person does while the take runs. */
  does: (page: Page) => Promise<void>
  /** What the page shows of the layers after it, the lowest first. */
  shows: number[]
}

const WAYS: Way[] = [
  {
    name: 'the view fitted to the selected shape',
    before: async (page) => {
      const id = await agentOf(page)
      await page.evaluate((one) => window.__app.useUI.getState().select({ nodeIds: [one] }), id)
    },
    // In the simple interface a letter names a shape to connect, so the command is run as its row in the menu runs it.
    does: async (page) => page.evaluate(() => void window.__app.runCommand('view.fitSelection')),
    shows: [1, 1, 1, 1],
  },
  {
    name: 'a saved view close in',
    before: async (page) => {
      await page.evaluate(() => {
        const { bridge } = window.__app
        const pose = bridge.camera.getPose()
        const near = pose.position.map((value: number, axis: number) => pose.target[axis] + (value - pose.target[axis]) * 0.45)
        void bridge.camera.setPose({ ...pose, position: near }, { duration: 0 })
      })
      await viewAtRest(page)
      await page.keyboard.press(await chordOf(page, 'view.saveView'))
      await page.keyboard.press(await chordOf(page, 'view.fit'))
      await viewAtRest(page)
    },
    does: async (page) => page.keyboard.press(await chordOf(page, `view.saved.${await page.evaluate(() => window.__app.useDoc.getState().doc.views.length)}`)),
    shows: [1, 1, 1, 1],
  },
  {
    name: 'a zoom by the wheel at a shape',
    before: async (page) => handOn(page, await agentOf(page)),
    does: async (page) => {
      for (let turn = 0; turn < 12; turn += 1) {
        await page.mouse.wheel(0, -160)
        await page.waitForTimeout(60)
      }
    },
    shows: [1, 1, 1, 0],
  },
]

for (const [at, way] of WAYS.entries())
  test(`Play and a video show each layer as strong as the page did: ${way.name}`, async ({ page }) => {
    test.setTimeout(150_000)
    const errors = await openApp(page, 'app=basic&sample=ai-software-factory&mode=3d&shell=lean')
    await viewAtRest(page)
    await layWatch(page)
    await page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name: RECORD, exact: true }).click()
    await way.before?.(page)
    await viewAtRest(page)
    const press = await strengthNow(page)
    await corner(page).getByRole('button', { name: RECORD }).focus()
    await pictures(page)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    await way.does(page)
    await viewAtRest(page)
    await page.waitForTimeout(700)
    const end = await strengthNow(page)
    await look(page, `layers-${at}-page.png`)
    await corner(page).getByRole('button', { name: new RegExp(`^${STOP}`) }).focus()
    await page.keyboard.press('Enter')
    await takeIsHeld(page)
    const live = [press, ...(await pictures(page))]
    const said: Record<string, unknown> = { press, end, entries: await page.evaluate(async () => (await import('/src/record/takeSession.ts' as string)).useTake.getState().take.strengths) }
    expect(end.map((value) => Math.round(value))).toEqual(way.shows)

    // Play: pulled straight to the end, back to the press, and stepped from there to the end.
    await corner(page).getByRole('button', { name: PLAY }).click()
    await corner(page).getByRole('button', { name: PAUSE }).click()
    await track(page).focus()
    await page.keyboard.press('End')
    await page.waitForTimeout(500)
    said.pulled = await strengthNow(page)
    await look(page, `layers-${at}-play.png`)
    await page.keyboard.press('Home')
    await page.waitForTimeout(400)
    said.back = await strengthNow(page)
    await pictures(page)
    const most = Number(await track(page).getAttribute('aria-valuemax'))
    for (let steps = 0; steps < 400 && Number(await track(page).getAttribute('aria-valuenow')) < most; steps += 1) await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(300)
    said.stepped = unlike(await pictures(page), live)
    await page.keyboard.press('Escape')
    await takeIsHeld(page)

    await corner(page).getByRole('button', { name: SAVE }).click()
    await exportWindow(page).locator('[role="option"][data-format="gif"]').click()
    await pictures(page)
    const coming = page.waitForEvent('download')
    await exportWindow(page).getByRole('button', { name: /^Export / }).click()
    const path = await (await coming).path()
    await expect(exportWindow(page)).toBeHidden()
    await takeIsHeld(page)
    const film = await pictures(page)
    said.film = unlike(film, live)
    if (process.env.RECORD_KINDS_LOOK) {
      copyFileSync(path, join(process.env.RECORD_KINDS_LOOK, `layers-${at}.gif`))
      writeFileSync(join(process.env.RECORD_KINDS_LOOK, `layers-${at}.json`), JSON.stringify(said, null, 1))
    }
    expect(apart(said.pulled as number[], end), 'pulled to the end').toBeLessThan(0.01)
    expect(apart(said.back as number[], press), 'pulled to the press').toBeLessThan(0.01)
    expect(said.stepped, 'stepped through').toBeLessThan(NEAR)
    expect(said.film, 'the video').toBeLessThan(NEAR)
    // The stage of the person is as it was.
    await expect.poll(async () => apart(await strengthNow(page), end)).toBeLessThan(0.01)
    expect(errors).toEqual([])
  })
