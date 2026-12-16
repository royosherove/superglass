import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, ui, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/** The run on the stage, as the runtime has it. */
const run = (page: Page) =>
  page.evaluate(() => {
    const f = window.__app.factory
    const s = f.useRun.getState()
    return {
      status: s.status as string,
      playing: s.playing as boolean,
      motion: s.motion as string,
      beat: s.beat as number,
      beats: s.beats as number,
      time: s.time as number,
      done: (s.run?.totals.done ?? null) as number | null,
      started: (s.run?.totals.started ?? null) as number | null,
      whatIf: (s.whatIf ?? null) as string | null,
    }
  })

/** Waits until the AI factory side has loaded and, when asked, until a run is on the stage. */
async function factoryReady(page: Page, withRun = false): Promise<void> {
  // The handle names the factory's side as soon as one part of it has loaded: the run's store comes with the runtime.
  await page.waitForFunction(() => !!window.__app.factory?.useRun)
  if (withRun) await page.waitForFunction(() => window.__app.factory.useRun.getState().status === 'ready', null, { timeout: 30_000 })
}

/**
 * The scenario the example "Ticket to merged pull request" opens with: its first one, by the name the
 * specification gives it (docs/design/ai-factory-spec.md, 7.4, B). The strip names the scenario in hand.
 */
const SCENARIO = 'A ticket becomes a merged pull request'

test.describe('the AI factory interface', () => {
  test('the app opens in AI factory, in Build, with the strip and the playback bar; Shift+0 gives Basic back', { tag: '@smoke' }, async ({ page }) => {
    const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
    await factoryReady(page)
    expect(await ui(page, 'appMode')).toBe('factory')
    expect(await ui(page, 'factoryView')).toBe('build')
    await expect(page.locator('.app__strip')).toBeVisible()
    await expect(page.locator('.app__strip')).toContainText('Build')
    await expect(page.locator('.app__strip')).toContainText(SCENARIO)

    await page.keyboard.press('Shift+Digit0')
    await page.waitForTimeout(400)
    expect(await ui(page, 'appMode')).toBe('basic')
    await expect(page.locator('.app__strip')).toHaveCount(0)
    await expect(page.locator('.app__dock')).toHaveCount(0)

    // Shift+1 leads back to AI factory and to Build.
    await page.keyboard.press('Shift+Digit1')
    await page.waitForTimeout(400)
    expect(await ui(page, 'appMode')).toBe('factory')
    expect(await ui(page, 'factoryView')).toBe('build')
    expect(errors).toEqual([])
  })

  test('Shift+1 to Shift+4 walk the four views and keep the selection and the scenario', { tag: '@smoke' }, async ({ page }) => {
    const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
    await factoryReady(page)
    const ids = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).slice(0, 2))
    await page.evaluate((nodeIds) => window.__app.useUI.getState().select({ nodeIds }), ids)
    const scenario = await page.locator('.app__strip').textContent()
    for (const [key, view] of [
      ['Shift+Digit2', 'story'],
      ['Shift+Digit3', 'simulate'],
      ['Shift+Digit4', 'observe'],
      ['Shift+Digit1', 'build'],
    ] as const) {
      await page.keyboard.press(key)
      await page.waitForTimeout(700)
      expect(await ui(page, 'factoryView')).toBe(view)
      expect((await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds).toEqual(ids)
      await expect(page.locator('.app__strip')).toContainText(SCENARIO)
    }
    expect(scenario).toContain(SCENARIO)
    expect(errors).toEqual([])
  })

  test('Space plays the scenario and the piece of work comes to an end; the apostrophe steps', { tag: '@smoke' }, async ({ page }) => {
    const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
    await factoryReady(page)
    // Build says which part of the scenario Space plays: the lead, one piece of work. Build can load after the run's
    // store, and a Space pressed before it plays the whole load, which Build pauses as it comes.
    await page.waitForFunction(() => !!window.__app.factory.build)
    await page.keyboard.press(PLAY_KEY)
    await factoryReady(page, true)
    const playing = await run(page)
    expect(playing.started).toBe(1)
    expect(playing.done).toBe(1)
    expect(playing.beats).toBeGreaterThan(5)
    await page.keyboard.press(PLAY_KEY)
    await page.waitForTimeout(300)
    expect((await run(page)).playing).toBe(false)

    // Back to the start, then two steps forward and one back.
    await page.keyboard.press('Shift+p')
    await page.waitForTimeout(400)
    await page.keyboard.press("'")
    await page.waitForTimeout(1200)
    await page.keyboard.press("'")
    await page.waitForTimeout(1200)
    const two = (await run(page)).beat
    await page.keyboard.press(';')
    await page.waitForTimeout(1200)
    expect((await run(page)).beat).toBe(two - 1)
    // Data flow is Basic's: nothing of it plays here.
    expect(await page.evaluate(() => window.__app.sim.useSim.getState().playing)).toBe(false)
    expect(errors).toEqual([])
  })

  test('an old diagram with nothing set runs as it is, and changing a number works the run out again', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    await factoryReady(page)
    await page.keyboard.press(PLAY_KEY)
    await factoryReady(page, true)
    await page.keyboard.press(PLAY_KEY)
    const before = await run(page)
    expect(before.done).toBe(1)
    // Nothing was written into the document to make it run.
    expect(await page.evaluate(() => window.__app.useDoc.getState().doc.factory)).toBeUndefined()

    const id = await page.evaluate(() => {
      const { doc } = window.__app.useDoc.getState()
      const targets = new Set(Object.values(doc.edges).map((e) => (e as { target: { nodeId: string } }).target.nodeId))
      return Object.keys(doc.nodes).find((n) => targets.has(n)) as string
    })
    await page.evaluate((nodeId) => window.__app.useDoc.getState().updateNode(nodeId, { factory: { takes: 3600 } }), id)
    await page.waitForFunction(() => {
      const s = window.__app.factory.useRun.getState()
      return s.status === 'ready' && (s.run?.ended ?? 0) >= 3600
    }, null, { timeout: 15_000 })
    // Moving a shape changes nothing a run depends on.
    const runId = await page.evaluate(() => window.__app.factory.useRun.getState().run?.id)
    await page.evaluate((nodeId) => window.__app.useDoc.getState().updateNode(nodeId, { position: { x: 400 } }), id)
    await page.waitForTimeout(800)
    expect(await page.evaluate(() => window.__app.factory.useRun.getState().run?.id)).toBe(runId)
    expect(errors).toEqual([])
  })

  test('Simulate has a scorecard, Observe a trace, Story a caption', { tag: '@smoke' }, async ({ page }) => {
    const errors = await openApp(page, 'sample=ticket-to-pull-request&view=simulate&mode=2d')
    await factoryReady(page, true)
    // The scorecard opens in its short form (the specification, 10.3: parts 1 to 7): the scenario, what the
    // numbers cover, three rows and "More". Every result says it is a model (17, row 10): the tab's foot says so
    // at once (10.4), and the card once "More" has unfolded it (10.3, part 11).
    const card = page.getByTestId('stage-card')
    await expect(card).toContainText(SCENARIO)
    await expect(card).toContainText('whole run')
    for (const row of ['Done', 'Lead time', 'Waits most']) await expect(card).toContainText(row)
    await expect(page.locator('.app__side')).toContainText('A model, not a forecast')
    await card.getByRole('button', { name: 'More', exact: true }).click()
    await expect(page.locator('.app__stage')).toContainText('A model, not a forecast')

    // Observe reads the run that was on the stage, a working week: its dock lists every piece of work (11.3,
    // "All work"), and Enter on the first row opens that one's trace, which names the shapes it went through.
    await page.keyboard.press('Shift+Digit4')
    await factoryReady(page, true)
    await page.waitForTimeout(1200)
    const dock = page.locator('.app__dock')
    await expect(dock).toContainText('All work')
    await expect(dock).toContainText('pieces of work')
    // Opened by its chord, the list has the keyboard and shows it.
    const list = page.locator('[data-observe-rows]')
    await expect(list).toBeFocused()
    expect(await list.evaluate((one) => one.matches(':focus-visible'))).toBe(true)
    await page.keyboard.press('Enter')
    await expect(dock).toContainText('Coding agent')

    // After a press of the pointer on the tab the keys stay with the drawing: once the list stands no control has
    // the keyboard, and Tab selects a shape.
    const keysWithDrawing = () => page.evaluate(() => document.activeElement === document.body)
    const selected = async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds
    await page.keyboard.press('Shift+Digit1')
    await factoryReady(page, true)
    const before = await selected()
    await page.locator('.factory-tabs [role="tab"]').filter({ hasText: /^Observe/ }).click()
    await expect(list).toBeVisible()
    await viewAtRest(page)
    await expect.poll(keysWithDrawing).toBe(true)
    await page.keyboard.press('Tab')
    await expect.poll(async () => (await selected()).length).toBe(before.length + 1)
    expect(await keysWithDrawing()).toBe(true)
    await page.keyboard.press('Escape')
    await expect.poll(selected).toEqual(before)

    await page.keyboard.press('Shift+Digit2')
    await factoryReady(page, true)
    await page.keyboard.press("'")
    await page.waitForTimeout(1500)
    const caption = await page.evaluate(() => window.__app.factory.useRun.getState().caption?.text ?? '')
    expect(caption.length).toBeGreaterThan(10)
    expect(errors).toEqual([])
  })
})
