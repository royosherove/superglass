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
/** The title of the command that lights the selection at the step in hand, and the words of its button in the Story tab. */
const LIGHTS_TITLE = 'Light the selection at this step'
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

  test(`in Story a connector that a step lights beside the work glows at that step and at no other, the connector of the hop does not, and a lit connector whose far end is on a hidden layer is not lit (the ${ui} UI)`, async ({ page }) => {
    const errors = await openApp(page, `sample=ticket-to-pull-request&view=story&mode=2d${query}`)
    await page.waitForFunction(() => !!window.__app.factory?.useRun)
    // The lights, by one edit of the drawing: the connector far from the hop, and the one that leaves the line for the layer of the people.
    const { step, far, layer } = await page.evaluate(
      ({ story, stepId, first }) => {
        const app = window.__app
        app.useUI.getState().setScenario(story)
        const { doc } = app.useDoc.getState()
        const ends = (edge: { source: unknown; target: unknown }) => JSON.stringify([edge.source, edge.target])
        const far = (Object.values(doc.edges) as Array<{ id: string; source: unknown; target: unknown }>).find((edge) => ends(edge).includes('"n_reviewer_agent"') && ends(edge).includes('"n_reviewer"'))!.id
        app.useDoc.getState().apply((draft: { factory: { scenarios: Array<{ id: string; steps: Array<{ id: string; lights?: unknown }> }> } }) => {
          for (const one of draft.factory.scenarios.find((scenario) => scenario.id === story)!.steps) if (one.id === stepId) one.lights = [{ edge: first }, { edge: far }]
        })
        const told = doc.factory.scenarios.find((scenario: { id: string }) => scenario.id === story) as { steps: Array<{ id: string; say: string; hops: unknown[] }> }
        const stops = told.steps.filter((one) => !(one.hops.length > 0 && one.say.trim() === '')).map((one) => one.id)
        return { step: stops.indexOf(stepId), far, layer: doc.nodes.n_reviewer.layerId as string }
      },
      { story: STORY, stepId: STEP, first: LIT.connector },
    )
    await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().id)).toBe(STORY)
    /** What the stage says of the two lit connectors (marked, at full strength, with no sign of work that travels) and whether the connector of the hop is marked. */
    const lights = () =>
      page.evaluate(
        ({ first, second, hop }) => {
          const stage = window.__app.factory.stage as { connectorLook(id: string): { emphasis: number; lit?: number; glow: number; now: { carrying: number } | null } }
          const of = (id: string) => {
            const look = stage.connectorLook(id)
            return { mark: look.lit ?? 0, full: look.emphasis === 1, still: look.glow === 0 && (look.now?.carrying ?? 0) === 0 }
          }
          return { first: of(first), far: of(second), hop: stage.connectorLook(hop).lit ?? 0 }
        },
        { first: LIT.connector, second: far, hop: HOP.connector },
      )
    const camera = () => page.evaluate(() => JSON.stringify(window.__app.bridge.camera?.getPose()))
    const showLayer = (visible: boolean) =>
      page.evaluate(
        ({ id, visible }) =>
          window.__app.useDoc.getState().apply((draft: { layers: Array<{ id: string; visible: boolean }> }) => {
            for (const one of draft.layers) if (one.id === id) one.visible = visible
          }),
        { id: layer, visible },
      )
    const GLOWS = { mark: 1, full: true, still: true }
    const NO_MARK = { first: { mark: 0 }, far: { mark: 0 }, hop: 0 }

    // The step before marks neither; the step marks both and not the connector of the hop; the step after it marks nothing.
    await page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })
    for (let index = 0; index < step; index++) {
      await page.keyboard.press("'")
      await at(page, index)
    }
    await expect.poll(lights).toMatchObject(NO_MARK)
    await page.keyboard.press("'")
    await at(page, step)
    await arrived(page)
    await expect.poll(lights).toEqual({ first: GLOWS, far: GLOWS, hop: 0 })
    await page.keyboard.press("'")
    await at(page, step + 1)
    await expect.poll(lights).toMatchObject(NO_MARK)
    await page.keyboard.press(';')
    await at(page, step)
    await arrived(page)
    await expect.poll(lights).toEqual({ first: GLOWS, far: GLOWS, hop: 0 })

    // With "Dim what the step does not touch" off nothing is lit and nothing glows; on again, the glow is back.
    await page.evaluate(() => window.__app.runCommand('story.dim'))
    await expect.poll(lights).toMatchObject(NO_MARK)
    await page.evaluate(() => window.__app.runCommand('story.dim'))
    await expect.poll(lights).toEqual({ first: GLOWS, far: GLOWS, hop: 0 })

    // The layer of the far end hidden while the step stands: that connector steps back with no mark, the other keeps both, and the camera stands.
    await viewAtRest(page)
    const stood = await camera()
    await showLayer(false)
    await expect.poll(lights).toEqual({ first: GLOWS, far: { mark: 0, full: false, still: true }, hop: 0 })
    await viewAtRest(page)
    expect(await camera()).toBe(stood)
    await showLayer(true)
    await expect.poll(lights).toEqual({ first: GLOWS, far: GLOWS, hop: 0 })
    expect(errors).toEqual([])
  })

  test(`a person lights the selected shape and connector at the step in hand and takes the lights off again: each is one Undo, the stage follows at once, the work does not move and the run is not made anew (the ${ui} UI)`, async ({ page }) => {
    // The shape that the pointer clicks: at the step it stands in the picture, under nothing else and far from the hop. The lit shape of the cases above stands outside the picture until a step lights it.
    const CLICKED = 'n_pull_request'
    const clickedIsFull = () => page.evaluate((id) => (window.__app.factory.stage as Stage).stationLook(id).emphasis === 1, CLICKED)
    const errors = await openApp(page, `sample=ticket-to-pull-request&view=story&mode=2d${query}`)
    await page.waitForFunction(() => !!window.__app.factory?.useRun)
    const { stops, names } = await page.evaluate(
      ({ story, lit, clicked }) => {
        const app = window.__app
        app.useUI.getState().setScenario(story)
        const { doc } = app.useDoc.getState()
        const told = doc.factory.scenarios.find((scenario: { id: string }) => scenario.id === story) as { steps: Array<{ id: string; say: string; hops: unknown[] }> }
        const name = (id: string) => doc.nodes[id].label as string
        return {
          // A step with no caption of its own is told with the one before.
          stops: told.steps.filter((one) => !(one.hops.length > 0 && one.say.trim() === '')).map((one) => one.id),
          names: { clicked: name(clicked), shape: name(lit.shape), connector: `${name('n_ci')} to ${name('n_reviewer_agent')}` },
        }
      },
      { story: STORY, lit: LIT, clicked: CLICKED },
    )
    await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().id)).toBe(STORY)
    const [step, next] = [stops.indexOf(STEP), stops.indexOf(NEXT)]
    const group = page.getByRole('group', { name: 'Also lit at this step' })
    const line = group.locator('.story-lights__names')
    const light = group.getByRole('button', { name: LIGHTS_TITLE })
    const off = group.getByRole('button', { name: 'Take the lights off' })
    /** The press that lights the selection: the button of the tab; the simple UI shows the Story tab when the command asks for it, so by the list of commands. */
    const press = async () => {
      if (ui === 'classic') return light.click()
      await page.keyboard.press('ControlOrMeta+k')
      await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
      await page.keyboard.type(LIGHTS_TITLE)
      await page.keyboard.press('Enter')
    }

    // Told with the key to the step, which lights nothing yet: the hop and its two ends, and nothing else.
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

    // A click on the shape selects it; the press lights it at once, and nothing else.
    const point = await shapeOnPage(page, CLICKED)
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y) === window.__app.bridge.root!.gl.domElement, point)).toBe(true)
    expect(await clickedIsFull()).toBe(false)
    await page.mouse.click(point.x, point.y)
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([CLICKED])
    await press()
    await expect.poll(clickedIsFull).toBe(true)
    await expect.poll(() => full(page)).toEqual({ shape: false, connector: false, hop: true, other: false })
    await expect(line).toHaveText(names.clicked)
    expect(await undo(page)).toBe(edits + 1)
    expect(await work(page)).toBe(tiles)
    expect(await sameRun(page)).toBe(true)

    // A shape outside the picture and a connector join the selection through the store of the page (a thin line is no steady target of a pointer): the second press lights all three.
    await page.evaluate(({ clicked, lit }) => window.__app.useUI.getState().select({ nodeIds: [clicked, lit.shape], edgeIds: [lit.connector] }), { clicked: CLICKED, lit: LIT })
    await press()
    await expect.poll(() => full(page)).toEqual({ shape: true, connector: true, hop: true, other: false })
    expect(await clickedIsFull()).toBe(true)
    await expect(line).toHaveText(`${names.clicked}, ${names.shape}, ${names.connector}`)
    expect(await undo(page)).toBe(edits + 2)
    expect(await work(page)).toBe(tiles)

    // The step after it lights none of them: the lights are of the one step.
    await page.keyboard.press("'")
    await at(page, next)
    await expect.poll(() => full(page)).toMatchObject({ shape: false, connector: false })
    await expect.poll(clickedIsFull).toBe(false)
    await expect(line).toHaveText('nothing')
    await expect(off).toHaveCount(0)

    // Back at the step, the second button takes them all off: the hop alone is lit, and the button is gone.
    await page.keyboard.press(';')
    await at(page, step)
    await expect.poll(() => full(page)).toEqual({ shape: true, connector: true, hop: true, other: false })
    await off.click()
    await expect.poll(() => full(page)).toEqual({ shape: false, connector: false, hop: true, other: false })
    await expect.poll(clickedIsFull).toBe(false)
    await expect(line).toHaveText('nothing')
    await expect(off).toHaveCount(0)
    expect(await undo(page)).toBe(edits + 3)

    // The key of Undo brings the lights back, on the stage and in the line; the run is still the one that stood.
    await page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => full(page)).toEqual({ shape: true, connector: true, hop: true, other: false })
    expect(await clickedIsFull()).toBe(true)
    await expect(line).toHaveText(`${names.clicked}, ${names.shape}, ${names.connector}`)
    expect(await sameRun(page)).toBe(true)
    expect(errors).toEqual([])
  })
}
