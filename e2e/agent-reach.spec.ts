import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodePosition, openApp, shapeOnPage, ui } from './helpers.ts'

/**
 * An agent's view commands on a person's page: they wait for the person's
 * hand, and they zoom, step sideways, go to a layer and set a layer aside with nothing saved. The page takes a
 * list exactly as the server relays it (`window.__app.remote.applyUiActions`): no server stands behind these
 * cases; what goes through one is held in server/, mcp/ and cli/ (`viewReach.test.ts`).
 */

const REFERENCE = 'sample=agent-platform-2027&mode=2d'

/** Sends a list to the page as the server relays it; answers what became of each action when the page is done. */
const agentSends = (page: Page, actions: unknown[]): Promise<void> =>
  page.evaluate((list) => {
    const told = window.__app.remote.applyUiActions(list)
    ;(window as unknown as { told: Promise<boolean[]> }).told = told
  }, actions)
const agentDone = (page: Page) => page.evaluate(() => (window as unknown as { told: Promise<boolean[]> }).told)

const idOf = (page: Page, label: string) => page.evaluate((text) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((n) => n.label === text)!.id, label)
const layerId = (page: Page, name: string) => page.evaluate((text) => (window.__app.useDoc.getState().doc.layers as Array<{ id: string; name: string }>).find((l) => l.name === text)!.id, name)
const zoom = (page: Page) => page.evaluate(() => Math.round(window.__app.bridge.camera.getZoomPercent()))
const target = (page: Page) => page.evaluate(() => (window.__app.bridge.camera.getPose().target as number[]).map((n) => Math.round(n)))
const report = (page: Page) => page.evaluate(() => window.__app.remote.currentViewState())

/** Waits until the camera has stood still for some frames. */
const still = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const pose = () => JSON.stringify(window.__app.bridge.camera.getPose())
        let last = pose()
        let same = 0
        const look = () => {
          const now = pose()
          same = now === last ? same + 1 : 0
          last = now
          if (same >= 10) resolve()
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )

/** What takes a press at a point of the page: the tag of the element there, with its first class where it has one. */
const pressTakenBy = (page: Page, at: { x: number; y: number }) =>
  page.evaluate(({ x, y }) => {
    const under = document.elementFromPoint(x, y)
    return under ? [under.tagName.toLowerCase(), ...[...under.classList].slice(0, 1)].join('.') : 'nothing'
  }, at)

/** Presses on a shape and carries it a little way, the button still down. */
async function hold(page: Page, id: string): Promise<{ x: number; y: number }> {
  const at = await shapeOnPage(page, id)
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x + 30, at.y + 20, { steps: 3 })
  return at
}

test.describe('an agent never fights the person’s hand', () => {
  test('a view command that arrives during a drag waits for the button, and the shape lies where the person dropped it', async ({ page }) => {
    const errors = await openApp(page, REFERENCE)
    const lead = await idOf(page, 'Lead agent')
    const ledger = await idOf(page, 'Ledger system')
    const partner = await idOf(page, 'Partner')

    // The same drag with no agent: where the hand alone drops the shape.
    const from = await hold(page, lead)
    await page.mouse.move(from.x + 60, from.y + 40, { steps: 3 })
    await page.mouse.up()
    const alone = await nodePosition(page, lead)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => nodePosition(page, lead)).not.toEqual(alone)

    const again = await hold(page, lead)
    const zoomHeld = await zoom(page)
    await agentSends(page, [{ type: 'view', mode: '3d', fit: [ledger] }, { type: 'select', shapes: [partner] }])
    await page.waitForTimeout(600)
    // Nothing of the list has happened while the button is down.
    expect(await ui(page, 'viewMode')).toBe('2d')
    expect(await zoom(page)).toBe(zoomHeld)
    expect(((await ui(page, 'selection')) as { nodeIds: string[] }).nodeIds).toEqual([lead])
    await page.mouse.move(again.x + 60, again.y + 40, { steps: 3 })
    await page.mouse.up()
    // To the unit: the shape is where the lone drag dropped it.
    expect(await nodePosition(page, lead)).toEqual(alone)
    // Then the view goes.
    expect(await agentDone(page)).toEqual([true, true])
    expect(await ui(page, 'viewMode')).toBe('3d')
    expect(((await ui(page, 'selection')) as { nodeIds: string[] }).nodeIds).toEqual([partner])
    expect(errors).toEqual([])
  })

  test('a list that waited three seconds for a hand that stayed busy is dropped whole: nothing of it happens later', async ({ page }) => {
    await openApp(page, REFERENCE)
    const lead = await idOf(page, 'Lead agent')
    const partner = await idOf(page, 'Partner')
    await hold(page, lead)
    await agentSends(page, [{ type: 'view', mode: '3d' }, { type: 'select', shapes: [partner] }])
    await agentDone(page)
    expect(await ui(page, 'viewMode')).toBe('2d')
    await page.mouse.up()
    await page.waitForTimeout(500)
    expect(await ui(page, 'viewMode')).toBe('2d')
    expect(((await ui(page, 'selection')) as { nodeIds: string[] }).nodeIds).toEqual([lead])
  })

  test('while a name is typed the text box keeps the keyboard and stays in sight; after Enter the name is on its shape and the view goes', async ({ page }) => {
    await openApp(page, REFERENCE)
    const lead = await idOf(page, 'Lead agent')
    const ledger = await idOf(page, 'Ledger system')
    const at = await shapeOnPage(page, lead)
    await page.mouse.click(at.x, at.y)
    await page.keyboard.press('Shift+Enter')
    await expect.poll(() => ui(page, 'editing')).not.toBeNull()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('Half a na')
    await agentSends(page, [{ type: 'select', shapes: [ledger] }, { type: 'view', fit: 'selection' }])
    await page.waitForTimeout(600)
    const box = await page.evaluate(() => {
      const field = document.activeElement as HTMLTextAreaElement
      const rect = field.getBoundingClientRect()
      return { tag: field.tagName, value: field.value, inSight: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight }
    })
    expect(box).toEqual({ tag: 'TEXTAREA', value: 'Half a na', inSight: true })
    expect(((await ui(page, 'selection')) as { nodeIds: string[] }).nodeIds).toEqual([lead])
    await page.keyboard.type('me')
    await page.keyboard.press('Enter')
    await agentDone(page)
    expect(await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].label, lead)).toBe('Half a name')
    expect(((await ui(page, 'selection')) as { nodeIds: string[] }).nodeIds).toEqual([ledger])
  })

  test('a message alone does not wait for the hand', async ({ page }) => {
    await openApp(page, REFERENCE)
    await hold(page, await idOf(page, 'Lead agent'))
    await agentSends(page, [{ type: 'toast', message: 'The agent is here' }])
    await expect(page.getByText('The agent is here')).toBeVisible()
    await page.mouse.up()
  })
})

test.describe('an agent zooms, steps sideways and goes to an area', () => {
  test('one step of zoom is the step of the person’s key, and a percent is that percent', async ({ page }) => {
    await openApp(page, REFERENCE)
    const before = await zoom(page)
    await page.keyboard.press('=')
    await still(page)
    const byKey = await zoom(page)
    await page.keyboard.press('-')
    await still(page)
    expect(await zoom(page)).toBe(before)
    await agentSends(page, [{ type: 'view', zoom: 'in' }])
    await agentDone(page)
    await still(page)
    expect(await zoom(page)).toBe(byKey)
    await agentSends(page, [{ type: 'view', zoom: 100 }])
    await agentDone(page)
    await still(page)
    expect(await zoom(page)).toBe(100)
  })

  test('a shape framed with a percent stands in the middle of the stage at that percent', async ({ page }) => {
    await openApp(page, REFERENCE)
    const ledger = await idOf(page, 'Ledger system')
    await agentSends(page, [{ type: 'view', fit: [ledger], zoom: 100 }])
    await agentDone(page)
    await still(page)
    expect(await zoom(page)).toBe(100)
    const at = await shapeOnPage(page, ledger)
    const stage = (await page.getByTestId('stage').boundingBox())!
    expect(Math.abs(at.x - (stage.x + stage.width / 2))).toBeLessThan(stage.width / 6)
    expect(Math.abs(at.y - (stage.y + stage.height / 2))).toBeLessThan(stage.height / 6)
  })

  test('one step sideways is the step of the person’s arrow key', async ({ page }) => {
    await openApp(page, REFERENCE)
    const start = await target(page)
    await page.keyboard.press('ArrowLeft')
    await still(page)
    const byKey = await target(page)
    await page.keyboard.press('ArrowRight')
    await still(page)
    expect(await target(page)).toEqual(start)
    await agentSends(page, [{ type: 'view', pan: 'left' }])
    await agentDone(page)
    await still(page)
    expect(await target(page)).toEqual(byKey)
  })

  test('a layer is an area: its shapes fill the window; and a shape is brought in with the zoom kept', async ({ page }) => {
    await openApp(page, REFERENCE)
    const record = await layerId(page, 'Systems of record')
    await agentSends(page, [{ type: 'view', layers: [record] }])
    await agentDone(page)
    await still(page)
    const seen = await report(page)
    const onLayer = await page.evaluate((id) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; layerId: string }>).filter((n) => n.layerId === id).map((n) => n.id), record)
    expect(seen.inWindow.ids).toEqual(expect.arrayContaining(onLayer))
    expect(seen.zoom).toBeGreaterThan(60)

    // In sight: nothing moves. Out of sight: it comes in, and the percent is the same.
    const lead = await idOf(page, 'Lead agent')
    await agentSends(page, [{ type: 'view', fit: [lead], keepZoom: true }])
    await agentDone(page)
    await still(page)
    const kept = await report(page)
    expect(kept.zoom).toBe(seen.zoom)
    expect(kept.inWindow.ids).toContain(lead)
    const pose = await target(page)
    await agentSends(page, [{ type: 'view', fit: [lead], keepZoom: true }])
    await agentDone(page)
    await still(page)
    expect(await target(page)).toEqual(pose)
  })
})

test.describe('an agent sets a layer aside with nothing saved', () => {
  test('the layer and its shapes leave the stage, the document is what it was, and the person’s “Show everything” brings it back', async ({ page }) => {
    const errors = await openApp(page, REFERENCE)
    const people = await layerId(page, 'People and surfaces')
    const saved = () => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
    const steps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)
    const [before, undo] = [await saved(), await steps()]
    const all = (await report(page)).inWindow.of

    await agentSends(page, [{ type: 'focusLayers', hide: [people] }])
    await agentDone(page)
    await expect(page.getByText('People and surfaces is hidden here by an agent. Show everything brings it back.').first()).toBeVisible()
    const hidden = await report(page)
    expect(hidden.hiddenHere).toEqual([people])
    expect(hidden.inWindow.of).toBeLessThan(all)
    expect(await saved()).toBe(before)
    expect(await steps()).toBe(undo)

    // Found by its words in the list of commands, by keys alone.
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('show everything')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await report(page)).hiddenHere).toEqual([])
    expect((await report(page)).inWindow.of).toBe(all)
    expect(await saved()).toBe(before)
    expect(errors).toEqual([])
  })

  test('the list of layers hidden here stands for as long as a layer is hidden, whatever the person selects, and the corner of the status bar no longer counts it', async ({ page }) => {
    await openApp(page, REFERENCE)
    const corner = page.locator('.chrome-status__aside')
    const rows = page.locator('.layers-hidden').getByRole('button')
    await expect(rows).toHaveCount(0)
    await agentSends(page, [{ type: 'focusLayers', hide: [await layerId(page, 'People and surfaces')] }])
    await agentDone(page)
    await expect(rows).toHaveText(['People and surfaces'])
    await expect(corner).toHaveCount(0)
    // A real click on a shape that is on the stage, at once: the bar's sentence is the selection's now, the list
    // stays. The shape stands in the middle of the stage: at its foot the agent's own message comes in over the
    // shapes there, and what a press on a message does is the messages' to hold, not this case's.
    const lead = await idOf(page, 'Lead agent')
    const at = await shapeOnPage(page, lead)
    expect(await pressTakenBy(page, at), 'what takes a press where the shape stands').toBe('canvas')
    await page.mouse.click(at.x, at.y)
    await expect.poll(async () => ((await ui(page, 'selection')) as { nodeIds: string[] }).nodeIds).toEqual([lead])
    await expect(page.locator('.chrome-status__hint')).not.toContainText('hidden here')
    await expect(rows).toHaveText(['People and surfaces'])
    await expect(corner).toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(rows).toHaveCount(0)
  })

  test('a plain “show all” of the agent brings it back, and so does a reload', async ({ page }) => {
    await openApp(page, REFERENCE)
    const people = await layerId(page, 'People and surfaces')
    await agentSends(page, [{ type: 'focusLayers', hide: [people] }])
    await agentDone(page)
    await agentSends(page, [{ type: 'showAll' }])
    await agentDone(page)
    expect((await report(page)).hiddenHere).toEqual([])
    await agentSends(page, [{ type: 'focusLayers', hide: [people] }])
    await agentDone(page)
    expect((await report(page)).hiddenHere).toEqual([people])
    await openApp(page, REFERENCE)
    expect((await report(page)).hiddenHere).toEqual([])
  })
})

test.describe('a tutorial’s practice drawing', () => {
  test('is linked to no workspace diagram, so nothing an agent sends through the server is relayed to it', async ({ page }) => {
    await openApp(page, 'tutorial=firstSteps')
    // A view command travels to the pages that follow a workspace diagram's events, and to no other.
    expect(await page.evaluate(() => window.__app.remote.useRemote.getState().documentId)).toBeNull()
  })
})

test.describe('an agent at a breakpoint', () => {
  const OBSERVE = 'sample=ai-software-factory&view=observe&mode=2d&shell=lean'
  const STATUS = '[data-testid="stage-status"]'
  const CHIP = '[data-testid="lean-place"] [data-testid="lean-chip-stop"]'
  /** Where the simple interface says a sentence of the app. */
  const SAID = '[data-testid="lean-place"] [data-testid="lean-said"]'
  /** The page's words for an action that was done and for one that it refused (`DID` of src/api/view.ts). */
  const DONE = 'done'
  const REFUSED = 'refused: '
  /** What the screen says after the person's own press (src/runDebug/words.ts). */
  const CLEARED = 'Cleared the breakpoint.'
  const IS_BACK = 'The breakpoint is back.'
  const TAKES_NONE = 'A zone, a text and a note take no breakpoint'
  type Report = { breakpoints?: { count: number; shapes: string[] }; stop?: { words: string; shape?: string; which?: number; of?: number } }
  const said = (page: Page): Promise<Report> => report(page) as Promise<Report>
  /** Gives the page one action as the server relays it, and answers the page's word for it. */
  const agentAsks = (page: Page, action: Record<string, unknown>): Promise<string> =>
    page.evaluate(async (one) => ((await window.__app.remote.applyAndTell([one])) as Array<{ did: string }>)[0].did, action)
  const breakpoint = (page: Page, action: Record<string, unknown>): Promise<string> => agentAsks(page, { type: 'breakpoint', ...action })

  test('an agent sets a breakpoint on a shape, jumps to it and back, clears all and puts them back, and the page says each as after the person’s own press', async ({ page }) => {
    const errors = await openApp(page, OBSERVE)
    await page.waitForFunction(() => {
      const run = window.__app?.factory?.useRun?.getState()
      return run?.status === 'ready' && run.run !== null
    }, null, { timeout: 100_000 })
    const review = await idOf(page, 'Review agent')
    expect((await said(page)).breakpoints).toBeUndefined()

    // Set: the shape is selected with its mark, which the stage's status line says, and the report holds it.
    expect(await breakpoint(page, { do: 'set', shape: review })).toBe(DONE)
    await expect(page.locator(STATUS)).toContainText('breakpoint set')
    expect((await said(page)).breakpoints).toEqual({ count: 1, shapes: [review] })

    // Observe opens at the end of the record, so the run is put at its start first. The jump lands on the
    // first arrival: the chip says the stop, and the report holds its shape and the two numbers of the chip.
    await agentAsks(page, { type: 'playback', do: 'restart' })
    expect(await breakpoint(page, { do: 'next' })).toBe(DONE)
    const stop = (await said(page)).stop
    expect(stop).toMatchObject({ shape: review, which: 1 })
    await expect(page.locator(`${CHIP} .lean-chip__count`)).toHaveText(`Breakpoint ${stop?.which} of ${stop?.of}.`)
    expect(stop?.words).toBe(`${await page.locator(`${CHIP} .lean-chip__words`).innerText()} ${await page.locator(`${CHIP} .lean-chip__count`).innerText()}`)

    // The run leaves the stop, and the way back puts it there again.
    const time = await page.evaluate(() => window.__app.factory.useRun.getState().time as number)
    await agentAsks(page, { type: 'playback', do: 'pause', time: time + 1 })
    await expect.poll(async () => (await said(page)).stop).toBeUndefined()
    expect(await breakpoint(page, { do: 'back' })).toBe(DONE)
    await expect.poll(async () => (await said(page)).stop).toEqual(stop)

    // Clear all, then put back: the page says each sentence, and the report follows.
    expect((await breakpoint(page, { do: 'clearAll' })).startsWith(`${DONE}; ${CLEARED}`)).toBe(true)
    await expect(page.locator(SAID).filter({ hasText: CLEARED })).toBeVisible()
    expect((await said(page)).breakpoints).toBeUndefined()
    expect(await breakpoint(page, { do: 'putBack' })).toBe(`${DONE}; ${IS_BACK}`)
    await expect(page.locator(SAID).filter({ hasText: IS_BACK })).toBeVisible()
    expect((await said(page)).breakpoints).toEqual({ count: 1, shapes: [review] })

    // A zone takes none: refused with the sentence of the command, and nothing is changed.
    const zone = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; kind: string }>).find((node) => node.kind === 'zone')?.id)
    expect(zone).toBeDefined()
    expect(await breakpoint(page, { do: 'set', shape: zone })).toBe(`${REFUSED}${TAKES_NONE}`)
    expect((await said(page)).breakpoints).toEqual({ count: 1, shapes: [review] })

    // Then the person clears it by their own key: the report follows.
    await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), review)
    await page.keyboard.press('Alt+p')
    await expect.poll(async () => (await said(page)).breakpoints).toBeUndefined()
    expect(errors).toEqual([])
  })
})
