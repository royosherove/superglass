import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * A story step lights shapes and connectors beside the work: as the story is told, the stage draws them at full
 * strength at that step, together with what the work touches, and lets them step back again at the step after
 * it. On the example "Ticket to merged pull request" in the view Story, on its story in which CI goes red once,
 * with lights laid on two of its steps through what the page hands a case, as a file or an agent brings them:
 * a shape and a connector far from the hop, then the same shape alone, twice in its list. With real keys; what
 * the stage draws is read from the stage's own looks, once the view rests and what is read stands still.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const STORY = 's_told'
/** The step with the lights (the agent clones the checkpoint) and the step after it, which lights the shape again. */
const STEP = 's_told_2'
const NEXT = 's_told_3'
/** What the lights name: the work touches neither until the story is nearly told. */
const LIT = { shape: 'n_main', connector: 'e_ci_to_reviewer_agent' }
/** The hop of the step with its two ends, and a shape that neither the hop nor the lights name: an end of the lit connector, which the connector does not light. */
const HOP = { connector: 'e_agent_to_checkpoint', ends: ['n_agent', 'n_checkpoint'], other: 'n_ci' }
const LIGHTS = {
  [STEP]: [{ node: LIT.shape }, { edge: LIT.connector }],
  [NEXT]: [{ node: LIT.shape }, { node: LIT.shape }],
}

interface Look {
  emphasis: number
}
interface Stage {
  stationLook(id: string): Look
  connectorLook(id: string): Look
  stagePicture(): { moving: Array<{ item: number; edgeId: string; t: number }>; resting: Array<{ item: number; nodeId: string; doing: string }> } | null
}

/** What stands at full strength on the stage: the lit shape, the lit connector, the hop with both its ends, and the shape that nothing names. */
const full = (page: Page) =>
  page.evaluate(
    ({ lit, hop }) => {
      const stage = window.__app.factory.stage as Stage
      return {
        shape: stage.stationLook(lit.shape).emphasis === 1,
        connector: stage.connectorLook(lit.connector).emphasis === 1,
        hop: stage.connectorLook(hop.connector).emphasis === 1 && hop.ends.every((id) => stage.stationLook(id).emphasis === 1),
        other: stage.stationLook(hop.other).emphasis === 1,
      }
    },
    { lit: LIT, hop: HOP },
  )

/** Where the tiles of the work are: those on a connector and those at a shape. */
const work = (page: Page) =>
  page.evaluate(() => {
    const frame = (window.__app.factory.stage as Stage).stagePicture()
    return JSON.stringify({ moving: frame?.moving.map((one) => [one.item, one.edgeId, one.t]), resting: frame?.resting.map((one) => [one.item, one.nodeId, one.doing]) })
  })

const beat = (page: Page) => page.evaluate(() => window.__app.factory.useRun.getState().beat as number)
const undo = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const sameRun = (page: Page) => page.evaluate(() => window.__app.factory.useRun.getState().run === (window as unknown as { runBefore: unknown }).runBefore)

/** Whether the middle of the lit shape lies inside the picture of the stage. */
async function inPicture(page: Page): Promise<boolean> {
  const at = await shapeOnPage(page, LIT.shape)
  const box = await page.evaluate(() => {
    const rect = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
  })
  return at.x > box.left && at.x < box.right && at.y > box.top && at.y < box.bottom
}

/** Where the tiles are once the step has arrived: nothing is on a connector any more. */
async function arrived(page: Page): Promise<string> {
  await expect.poll(async () => (JSON.parse(await work(page)) as { moving: unknown[] }).moving).toEqual([])
  return work(page)
}

/** The story stands at that step and the view rests. */
async function at(page: Page, index: number): Promise<void> {
  await expect.poll(() => beat(page)).toBe(index)
  await viewAtRest(page)
}

for (const [ui, query] of [
  ['classic', ''],
  ['simple', '&shell=lean'],
] as const) {
  test(`in Story a step lights the shapes and connectors that it names beside the work, together with what the work touches, and the step after it does not; the work does not move for a light, the run is not made anew and the camera holds what is lit (the ${ui} UI)`, async ({ page }) => {
    const errors = await openApp(page, `sample=ticket-to-pull-request&view=story&mode=2d${query}`)
    await page.waitForFunction(() => !!window.__app.factory?.useRun)
    const stops = await page.evaluate((story) => {
      const app = window.__app
      app.useUI.getState().setScenario(story)
      const told = app.useDoc.getState().doc.factory.scenarios.find((scenario: { id: string }) => scenario.id === story) as { steps: Array<{ id: string; say: string; hops: unknown[] }> }
      // A step with no caption of its own is told with the one before.
      return told.steps.filter((step) => !(step.hops.length > 0 && step.say.trim() === '')).map((step) => step.id)
    }, STORY)
    await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().id)).toBe(STORY)
    const [step, next] = [stops.indexOf(STEP), stops.indexOf(NEXT)]
    expect([step, next]).toEqual([1, 2])

    // Told with the key to the step, which has no lights yet: the hop and its two ends, and nothing else.
    await page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })
    for (let index = 0; index <= step; index++) {
      await page.keyboard.press("'")
      await at(page, index)
    }
    await expect.poll(() => full(page)).toEqual({ shape: false, connector: false, hop: true, other: false })
    const tiles = await arrived(page)
    const edits = await undo(page)
    await page.evaluate(() => {
      ;(window as unknown as { runBefore: unknown }).runBefore = window.__app.factory.useRun.getState().run
    })

    // The lights, by one edit of the drawing while the run stands: the stage lights them at once.
    await page.evaluate(
      ({ story, lights }) => {
        window.__app.useDoc.getState().apply((draft: { factory: { scenarios: Array<{ id: string; steps: Array<{ id: string; lights?: unknown }> }> } }) => {
          for (const one of draft.factory.scenarios.find((scenario) => scenario.id === story)!.steps) if (one.id in lights) one.lights = (lights as Record<string, unknown>)[one.id]
        })
      },
      { story: STORY, lights: LIGHTS },
    )
    // The same run, and the work where it was: the step does not play again and no tile travels the lit connector.
    expect(await work(page)).toBe(tiles)
    expect(await sameRun(page)).toBe(true)
    await expect.poll(() => full(page)).toEqual({ shape: true, connector: true, hop: true, other: false })
    expect(await beat(page)).toBe(step)
    expect(await work(page)).toBe(tiles)

    // The step before lights neither; come to again by the key, the step lights both and the camera holds the lit shape.
    await page.keyboard.press(';')
    await at(page, step - 1)
    await expect.poll(() => full(page)).toMatchObject({ shape: false, connector: false })
    await page.keyboard.press("'")
    await at(page, step)
    await expect.poll(() => full(page)).toEqual({ shape: true, connector: true, hop: true, other: false })
    await expect.poll(() => inPicture(page)).toBe(true)
    expect(await arrived(page)).toBe(tiles)

    // The step after it names the shape again, twice, and no connector; the step after that names neither.
    await page.keyboard.press("'")
    await at(page, next)
    await expect.poll(() => full(page)).toMatchObject({ shape: true, connector: false })
    await expect.poll(() => inPicture(page)).toBe(true)
    await page.keyboard.press("'")
    await at(page, next + 1)
    await expect.poll(() => full(page)).toMatchObject({ shape: false, connector: false })

    // With "Dim what the step does not touch" off nothing steps back and nothing is lit; on again, the light is back.
    await page.keyboard.press(';')
    await page.keyboard.press(';')
    await at(page, step)
    await expect.poll(() => full(page)).toEqual({ shape: true, connector: true, hop: true, other: false })
    await page.evaluate(() => window.__app.runCommand('story.dim'))
    await expect.poll(() => full(page)).toEqual({ shape: true, connector: true, hop: true, other: true })
    await page.evaluate(() => window.__app.runCommand('story.dim'))
    await expect.poll(() => full(page)).toEqual({ shape: true, connector: true, hop: true, other: false })

    // The drawing was written once, by the edit of this case, and the run is still the one that stood.
    expect(await undo(page)).toBe(edits + 1)
    expect(await sameRun(page)).toBe(true)
    expect(errors).toEqual([])
  })
}
