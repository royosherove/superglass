import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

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
    await page.keyboard.press('r')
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

  test(`in ${ui} with a run on the stage in Story and a phase in hand that leaves something out, the status line says whole that the run is of all phases at once`, async ({ page }) => {
    await page.setViewportSize(SIZES[0])
    await openApp(page, EXAMPLE + shell)
    await phase(page, 'Today').click()
    await place(page, 'Story').click()
    await expect(phase(page, 'Today')).toHaveAttribute('aria-checked', 'true')
    await expect(statusLine(page)).toContainText('This run is of all phases at once.')
    // The words are in the page whether they are cut or not: a line that is cut is wider than its box.
    expect(await statusLine(page).evaluate((line) => line.scrollWidth - line.clientWidth)).toBeLessThanOrEqual(0)
  })

  test(`in ${ui} the window put away leaves a chip that names the phase in hand and steps it, in Build, in Story and in the view Phases`, async ({ page }) => {
    await page.setViewportSize(SIZES[0])
    await openApp(page, EXAMPLE + shell)
    await phase(page, 'Pilot').click()
    // The x: the chip stands where the window stood, names the phase in hand, and its arrows step it.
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

test('Present from Build with a phase in hand tells the story on a stage with every phase drawn and no plate, and the phase holds the stage again when presenting ends', async ({ page }) => {
  await page.setViewportSize(SIZES[0])
  await openApp(page, EXAMPLE)
  await phase(page, 'Pilot').click()
  await expect.poll(async () => (await now(page)).shown?.length).toBe(6)
  await page.mouse.click(700, 560)
  await page.keyboard.press('Shift+5')
  await expect.poll(() => page.evaluate(() => (window.__app.useUI.getState() as unknown as { presenting: boolean }).presenting)).toBe(true)
  await expect(overStage(page)).toHaveCount(0)
  expect(await now(page)).toMatchObject({ inHand: 'Pilot', shown: null })
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => (window.__app.useUI.getState() as unknown as { presenting: boolean }).presenting)).toBe(false)
  await expect(phase(page, 'Pilot')).toHaveAttribute('aria-checked', 'true')
  expect((await now(page)).shown?.length).toBe(6)
})
