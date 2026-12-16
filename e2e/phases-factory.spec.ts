import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressOrRun } from './keys.ts'

/**
 * Phases where a person works in AI factory: on a drawing with phases the window "Phases" stands over the stage
 * in Build, Story, Simulate and Observe as in the view "Phases", a press on a phase shows the drawing as of it,
 * and what is drawn, pasted and deleted there belongs to that phase. On the example "Ticket to pull request in three phases", in both
 * interfaces, with a real pointer and real keys; the drawing is read from the app, the window from the page.
 */

/** The example as it opens: in Build, with all phases at once. */
const EXAMPLE = 'sample=ticket-in-three-phases&mode=2d'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
/** The views that run, in which a phase holds the stage as in Build. */
const RUNNING_VIEWS = ['Story', 'Simulate', 'Observe'] as const
const SIZES = [
  { width: 1280, height: 720 },
  { width: 1024, height: 720 },
] as const

const bar = (page: Page) => page.getByTestId('phase-bar')
const chip = (page: Page) => page.getByTestId('phases-chip')
const phase = (page: Page, name: string) => bar(page).getByRole('radio', { name, exact: true })
/** The tab of a view, in the row of views of either interface. */
const place = (page: Page, name: string) => page.locator('.factory-tabs [role="tab"], .lean-places [role="tab"]').filter({ hasText: name }).first()
/** Everything of phases that can stand over the stage. */
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
const overStage = (page: Page) => page.locator('.ph-band, [data-testid="phase-bar"], [data-testid="phases-chip"], [data-testid="phase-plate"]')

interface Now {
  interface: string
  view: string
  inHand: string | null
  /** The shapes on the stage, sorted; null: every shape of every phase. */
  shown: string[] | null
}

const now = (page: Page): Promise<Now> =>
  page.evaluate(() => {
    const ui = window.__app.useUI.getState() as unknown as { appMode: string; factoryView: string; phaseAt: string | null; shownNodeIds: string[] | null }
    const phases = (window.__app.useDoc.getState().doc as unknown as { phases?: Array<{ id: string; name: string }> }).phases ?? []
    return { interface: ui.appMode, view: ui.factoryView, inHand: phases.find((one) => one.id === ui.phaseAt)?.name ?? null, shown: ui.shownNodeIds ? [...ui.shownNodeIds].sort() : null }
  })

/** The phase a thing comes in with and the phase it is gone from, as the file has them. */
const marksOf = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const node = (window.__app.useDoc.getState().doc as unknown as { nodes: Record<string, { phase?: string; until?: string }> }).nodes[nodeId]
    return { comesIn: node?.phase ?? null, goneFrom: node?.until ?? null }
  }, id)
/** What the status line says while a run of every phase is on the stage. */
const RUN_OF_ALL = 'This run is of all phases at once.'
/** A shape that comes in with Pilot, and one that comes in with Scale. */
const WITH_PILOT = 'Reviewer agent'
const WITH_SCALE = 'Deploy pipeline'
/** The button that plays and pauses, in either interface. */
const playButton = (page: Page) => page.locator(`button[aria-keyshortcuts="${PLAY_KEY}"]:visible`).first()

/** The shapes of the open diagram that the run on the stage names, by their names; null with no run. */
const shapesOfRun = (page: Page): Promise<string[] | null> =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const { run } = window.__app.factory.useRun.getState()
    return run === null ? null : Object.keys(run.stations).flatMap((id) => (doc.nodes[id] ? [doc.nodes[id].label] : []))
  })

/** The shapes that the stage shows, by their names. */
const shapesOnStage = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const holds = window.__app.useUI.getState().phaseHolds
    return (holds ? holds.shapes : Object.keys(doc.nodes)).map((id: string) => doc.nodes[id].label)
  })

/** Waits for the run that stands after a press on a phase: worked out, and naming the shape or not as the phase has it. */
const runStands = (page: Page, shape: string, named: boolean) =>
  page.waitForFunction(
    ([label, wanted]) => {
      const { doc } = window.__app.useDoc.getState()
      const { run, status } = window.__app.factory.useRun.getState()
      return run !== null && status === 'ready' && Object.keys(run.stations).some((id) => doc.nodes[id]?.label === label) === wanted
    },
    [shape, named] as const,
  )

/** The shapes that the run names and the stage does not show. */
const runBeyondStage = async (page: Page): Promise<string[]> => {
  const onStage = await shapesOnStage(page)
  return ((await shapesOfRun(page)) ?? []).filter((shape) => !onStage.includes(shape))
}

/** What must be the same at the end: the drawing as it is written, and how many steps Undo has. */
const written = (page: Page): Promise<{ drawing: string; undo: number }> =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState()
    return { drawing: JSON.stringify(doc), undo: past.length }
  })

const toasts = (page: Page) => page.evaluate(() => (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))

for (const [ui, shell] of INTERFACES) {
  test(`in ${ui} a drawing with phases has the window Phases in Build, Story, Simulate and Observe; a press on a phase shows the drawing as of it; the phase stays in hand from view to view and in the view Phases; Bottleneck draws every phase, and Basic shows the drawing as of the phase in hand`, async ({ page }) => {
    await page.setViewportSize(SIZES[0])
    const errors = await openApp(page, EXAMPLE + shell)
    await expect(bar(page)).toBeVisible()
    expect(await now(page)).toMatchObject({ view: 'build', inHand: null, shown: null })

    await phase(page, 'Pilot').click()
    await expect.poll(async () => (await now(page)).shown?.length).toBe(6)
    const ofPilot = (await now(page)).shown!
    expect(ofPilot).toContain('n_reviewer_agent')
    expect(ofPilot).not.toContain('n_deploy_pipeline')

    for (const view of RUNNING_VIEWS) {
      await place(page, view).click()
      await expect(phase(page, 'Pilot')).toHaveAttribute('aria-checked', 'true')
      expect(await now(page), view).toMatchObject({ view: view.toLowerCase(), inHand: 'Pilot', shown: ofPilot })
    }

    await place(page, 'Phases').click()
    await expect(phase(page, 'Pilot')).toHaveAttribute('aria-checked', 'true')
    expect(await now(page)).toMatchObject({ view: 'phases', inHand: 'Pilot', shown: ofPilot })

    await place(page, 'Bottleneck').click()
    await expect(overStage(page)).toHaveCount(0)
    expect(await now(page)).toMatchObject({ view: 'bottleneck', inHand: 'Pilot', shown: null })

    await place(page, 'Build').click()
    await expect(phase(page, 'Pilot')).toHaveAttribute('aria-checked', 'true')
    expect(await now(page)).toMatchObject({ view: 'build', inHand: 'Pilot', shown: ofPilot })

    await page.keyboard.press('Shift+0')
    await expect.poll(async () => (await now(page)).interface).toBe('basic')
    await expect(phase(page, 'Pilot')).toHaveAttribute('aria-checked', 'true')
    expect(await now(page)).toMatchObject({ inHand: 'Pilot', shown: ofPilot })
    expect(errors).toEqual([])
  })

  test(`in ${ui} what is drawn, pasted and deleted in Build while a phase is in hand belongs to that phase, and one Undo takes each back`, async ({ page }) => {
    await page.setViewportSize(SIZES[0])
    await openApp(page, EXAMPLE + shell)
    await phase(page, 'Pilot').click()
    await viewAtRest(page)
    const shapes = await nodeCount(page)

    // A shape drawn with Pilot in hand: gone as of Today, back as of Pilot.
    const review = await shapeOnPage(page, 'n_review')
    await pressOrRun(page, 'insert.roundedBox')
    await page.mouse.click(review.x, review.y + 90)
    await page.waitForTimeout(250)
    await page.keyboard.type('Audit')
    await page.keyboard.press('Enter')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
    const [drawn] = await lastNodeIds(page, 1)
    expect((await marksOf(page, drawn)).comesIn).toBe('p_pilot')
    await phase(page, 'Today').click()
    expect((await now(page)).shown).not.toContain(drawn)
    await phase(page, 'Pilot').click()
    expect((await now(page)).shown).toContain(drawn)

    // A shape of Today copied and pasted with Pilot in hand: the copy comes in with Pilot.
    await viewAtRest(page)
    const ticket = await shapeOnPage(page, 'n_ticket')
    await page.mouse.click(ticket.x, ticket.y)
    await page.keyboard.press('ControlOrMeta+c')
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 2)
    const [pasted] = await lastNodeIds(page, 1)
    expect(await marksOf(page, pasted)).toEqual({ comesIn: 'p_pilot', goneFrom: null })
    expect((await marksOf(page, 'n_ticket')).comesIn).toBeNull()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 1)

    // Delete with Scale in hand leaves the shape in Today and Pilot, and says so.
    await phase(page, 'Scale').click()
    await viewAtRest(page)
    const still = await shapeOnPage(page, 'n_ticket')
    await page.mouse.click(still.x, still.y)
    await page.keyboard.press('Delete')
    expect(await nodeCount(page)).toBe(shapes + 1)
    expect((await marksOf(page, 'n_ticket')).goneFrom).toBe('p_scale')
    expect((await toasts(page)).some((said) => said.startsWith('“Ticket” is gone from “Scale”. It stays in earlier phases.'))).toBe(true)
    expect((await now(page)).shown).not.toContain('n_ticket')
    for (const before of ['Today', 'Pilot']) {
      await phase(page, before).click()
      expect((await now(page)).shown).toContain('n_ticket')
    }
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await marksOf(page, 'n_ticket')).goneFrom).toBeNull()
  })

  for (const size of SIZES) {
    test(`in ${ui} at ${size.width} x ${size.height} the window lies on no card, play bar, dock or legend of Build, Story, Simulate and Observe, nor on the bar over a selected shape`, async ({ page }) => {
      await page.setViewportSize(size)
      await openApp(page, EXAMPLE + shell)
      await phase(page, 'Pilot').click()
      await viewAtRest(page)
      const review = await shapeOnPage(page, 'n_review')
      await page.mouse.click(review.x, review.y)
      for (const view of ['Build', ...RUNNING_VIEWS]) {
        await place(page, view).click()
        await expect(bar(page)).toBeVisible()
        await viewAtRest(page)
        const crossed = await page.evaluate(() => {
          const box = (selector: string) => [...document.querySelectorAll(selector)].map((element) => element.getBoundingClientRect()).filter((at) => at.width >= 1 && at.height >= 1)
          const [window] = box('[data-testid="phase-bar"]')
          const others = ['[data-testid="stage-card"]', '[data-testid="playback-bar"]', '[data-testid="factory-dock"]', '[data-testid="legend"]', '[data-testid="selection-toolbar"]', '[data-testid="show-only-bar"]']
          return others.filter((selector) => box(selector).some((at) => at.left < window.right && window.left < at.right && at.top < window.bottom && window.top < at.bottom))
        })
        expect(crossed, view).toEqual([])
      }
    })
  }

  test(`in ${ui} with a run on the stage in Story and a phase in hand, the run names no shape that the phase lacks and the status line says nothing of all phases; with all phases at once it says whole that the run is of all phases at once`, async ({ page }) => {
    await page.setViewportSize(SIZES[0])
    await openApp(page, EXAMPLE + shell)
    await phase(page, 'Today').click()
    await place(page, 'Story').click()
    await expect(phase(page, 'Today')).toHaveAttribute('aria-checked', 'true')
    await runStands(page, WITH_PILOT, false)
    expect(await runBeyondStage(page)).toEqual([])
    await expect(page.getByText(RUN_OF_ALL)).toHaveCount(0)
    await page.getByTestId('phase-all').click()
    await runStands(page, WITH_SCALE, true)
    await expect(statusLine(page)).toContainText(RUN_OF_ALL)
    // The words are in the page whether they are cut or not: a line that is cut is wider than its box.
    expect(await statusLine(page).evaluate((line) => line.scrollWidth - line.clientWidth)).toBeLessThanOrEqual(0)
  })

  test(`in ${ui} the window put away leaves a chip that names the phase in hand and steps it, in Build, in Story and in the view Phases`, async ({ page }) => {
    await page.setViewportSize(SIZES[0])
    await openApp(page, EXAMPLE + shell)
    await phase(page, 'Pilot').click()
    // The x: the chip stands in its corner of the stage, names the phase in hand, and its arrows step it.
    await bar(page).getByRole('button', { name: 'Hide the phases’ window' }).click()
    await expect(bar(page)).toHaveCount(0)
    await expect(chip(page)).toContainText('Pilot, 2 of 3')
    await chip(page).getByRole('button', { name: 'Next phase' }).click()
    await expect(chip(page)).toContainText('Scale, 3 of 3')
    expect((await now(page)).inHand).toBe('Scale')

    // Put away in Build is put away in Story and in the view Phases, and back.
    for (const view of ['Story', 'Phases']) {
      await place(page, view).click()
      await expect(chip(page)).toBeVisible()
      await expect(bar(page)).toHaveCount(0)
    }
    await place(page, 'Build').click()
    await expect(chip(page)).toBeVisible()
    await chip(page).getByRole('button', { name: 'Show the phases’ window' }).click()
    await expect(phase(page, 'Scale')).toHaveAttribute('aria-checked', 'true')
    await expect(chip(page)).toHaveCount(0)
  })
}

test('Present from Build and from Story with a phase in hand keeps the drawing as of that phase on a bare stage with no plate, tells the story as of it, names the phase in its line, and the phase still holds when presenting ends', async ({ page }) => {
  await page.setViewportSize(SIZES[0])
  const errors = await openApp(page, EXAMPLE)
  const presenting = () => page.evaluate(() => (window.__app.useUI.getState() as unknown as { presenting: boolean }).presenting)
  await phase(page, 'Pilot').click()
  await expect.poll(async () => (await now(page)).shown?.length).toBe(6)
  const ofPilot = (await now(page)).shown!
  for (const view of ['Build', 'Story'] as const) {
    await place(page, view).click()
    await page.mouse.click(700, 560)
    await page.keyboard.press('Shift+5')
    await expect.poll(presenting).toBe(true)
    await expect(overStage(page)).toHaveCount(0)
    expect(await now(page), view).toMatchObject({ inHand: 'Pilot', shown: ofPilot })
    await runStands(page, WITH_PILOT, true)
    expect(await runBeyondStage(page), view).toEqual([])
    await expect(page.locator('.modes-note__line'), view).toContainText('as of “Pilot”')
    await page.keyboard.press('Escape')
    await expect.poll(presenting).toBe(false)
    await expect(phase(page, 'Pilot')).toHaveAttribute('aria-checked', 'true')
    expect(await now(page), view).toMatchObject({ inHand: 'Pilot', shown: ofPilot })
  }
  expect(errors).toEqual([])
})

for (const [ui, shell] of INTERFACES) {
  test(`in ${ui}, in Build, Story, Simulate and Observe a run is of the phase in hand: on Pilot no work is at a shape that Pilot lacks, a press on Today goes on with the work of Today, with all phases at once the run is of the whole drawing, and in Bottleneck it is of every phase whatever is in hand`, async ({ page }) => {
    // Four views, each with three phases in hand and a run worked out anew at every press.
    test.slow()
    await page.setViewportSize(SIZES[0])
    const errors = await openApp(page, EXAMPLE + shell)
    await viewAtRest(page)
    const atStart = await written(page)

    await phase(page, 'Pilot').click()
    await page.keyboard.press(PLAY_KEY)
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'true')
    await runStands(page, WITH_PILOT, true)
    expect(await runBeyondStage(page)).toEqual([])
    await phase(page, 'Today').click()
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'true')
    await runStands(page, WITH_PILOT, false)
    expect(await runBeyondStage(page)).toEqual([])
    await page.keyboard.press(PLAY_KEY)
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'false')

    for (const view of RUNNING_VIEWS) {
      await place(page, view).click()
      await phase(page, 'Pilot').click()
      await runStands(page, WITH_PILOT, true)
      await runStands(page, WITH_SCALE, false)
      expect(await runBeyondStage(page), view).toEqual([])
      await expect(page.getByText(RUN_OF_ALL), view).toHaveCount(0)
      await phase(page, 'Today').click()
      await runStands(page, WITH_PILOT, false)
      expect(await runBeyondStage(page), view).toEqual([])
      await page.getByTestId('phase-all').click()
      await runStands(page, WITH_SCALE, true)
      expect(await shapesOfRun(page), view).toEqual(expect.arrayContaining([WITH_PILOT, WITH_SCALE]))
      await expect(statusLine(page), view).toContainText(RUN_OF_ALL)
    }

    await phase(page, 'Pilot').click()
    await runStands(page, WITH_SCALE, false)
    await place(page, 'Bottleneck').click()
    await runStands(page, WITH_SCALE, true)
    await expect(statusLine(page)).toContainText(RUN_OF_ALL)

    expect(await written(page)).toEqual(atStart)
    expect(errors).toEqual([])
  })
}

test('with a phase in hand in Simulate the page reports the run as of that phase and a kept run is named with it; with all phases at once neither names a phase', async ({ page }) => {
  await page.setViewportSize(SIZES[0])
  const errors = await openApp(page, EXAMPLE)
  await viewAtRest(page)
  const headline = () => page.evaluate(() => window.__app.remote.currentViewState().run.headline as string)
  const keptNames = () => page.evaluate(() => ((window.__app.useDoc.getState().doc.factory?.kept ?? []) as Array<{ name: string }>).map((run) => run.name))
  const keep = () => page.evaluate(() => window.__app.runCommand('run.keep'))
  const OF_PILOT = `, as of ${String.fromCharCode(0x201c)}Pilot${String.fromCharCode(0x201d)}`

  await phase(page, 'Pilot').click()
  await place(page, 'Simulate').click()
  await runStands(page, WITH_PILOT, true)
  await runStands(page, WITH_SCALE, false)
  expect((await headline()).endsWith(OF_PILOT)).toBe(true)
  await keep()
  expect(await keptNames()).toEqual(['Run 1 (Pilot)'])
  expect((await toasts(page)).filter((message) => message.startsWith('Kept as') && message.includes('Run 1 (Pilot)'))).toHaveLength(1)
  await page.getByRole('button', { name: /^Compared with/ }).click()
  await page.getByRole('combobox', { name: 'Compared with' }).click()
  await expect(page.getByRole('option', { name: /Run 1 \(Pilot\)/ })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.getByTestId('phase-all').click()
  await runStands(page, WITH_SCALE, true)
  expect(await headline()).not.toContain('as of')
  await keep()
  expect(await keptNames()).toEqual(['Run 1 (Pilot)', 'Run 2'])
  expect(errors).toEqual([])
})
