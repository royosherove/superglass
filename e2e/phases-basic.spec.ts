import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MORE_ROWS } from '../src/factory/words/leanLines.ts'
import { lastNodeIds, nodeCount, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { pressChord, pressOrRun } from './keys.ts'

/**
 * Phases in the Basic interface: a drawing with phases has the window "Phases" at the top of the stage there as
 * in AI factory, a press on a phase shows the drawing as of it, what is drawn and deleted there belongs to that
 * phase, and one command makes the first phases of a drawing that has none: in the list of commands, under Flow,
 * Phases in the menu bar, and under More of the simple UI. In both interfaces, with a real pointer and real keys;
 * the drawing is read from the app, the window from the page.
 */

const EXAMPLE = 'app=basic&sample=ticket-in-three-phases'
const NO_PHASES = 'app=basic&sample=tiny&mode=2d'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
const SIZES = [
  { width: 1280, height: 720 },
  { width: 1024, height: 720 },
] as const

const bar = (page: Page) => page.getByTestId('phase-bar')
const chip = (page: Page) => page.getByTestId('phases-chip')
const phase = (page: Page, name: string) => bar(page).getByRole('radio', { name, exact: true })
/** Everything of phases that can stand over the stage. */
const overStage = (page: Page) => page.locator('.ph-band, [data-testid="phase-bar"], [data-testid="phases-chip"], [data-testid="phase-plate"]')

interface Now {
  interface: string
  view: string
  inHand: string | null
  /** The shapes on the stage, sorted; null: every shape of every phase. */
  shown: string[] | null
  phases: string[]
}

const now = (page: Page): Promise<Now> =>
  page.evaluate(() => {
    const ui = window.__app.useUI.getState() as unknown as { appMode: string; factoryView: string; phaseAt: string | null; shownNodeIds: string[] | null }
    const phases = (window.__app.useDoc.getState().doc as unknown as { phases?: Array<{ id: string; name: string }> }).phases ?? []
    return { interface: ui.appMode, view: ui.factoryView, inHand: phases.find((one) => one.id === ui.phaseAt)?.name ?? null, shown: ui.shownNodeIds ? [...ui.shownNodeIds].sort() : null, phases: phases.map((one) => one.name) }
  })

/** The phase a thing comes in with and the phase it is gone from, as the file has them. */
const marksOf = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const node = (window.__app.useDoc.getState().doc as unknown as { nodes: Record<string, { phase?: string; until?: string }> }).nodes[nodeId]
    return { comesIn: node?.phase ?? null, goneFrom: node?.until ?? null }
  }, id)
const toasts = (page: Page) => page.evaluate(() => (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))

/** Takes the first row of the list of commands for what is typed, with real keys: the row says the typed words. */
async function takeFromList(page: Page, typed: string): Promise<void> {
  await pressChord(page, 'Mod+K', 'windows')
  await expect(page.locator('.palette__field input')).toBeFocused()
  await page.keyboard.type(typed)
  await expect(page.locator('.palette [aria-selected="true"]')).toContainText(typed, { ignoreCase: true })
  await page.keyboard.press('Enter')
}

for (const [ui, shell] of INTERFACES) {
  test(`in ${ui} in Basic a drawing with phases has the window Phases; a press on a phase shows the drawing as of it; the phase stays in hand in AI factory and back; the x leaves the chip`, async ({ page }) => {
    await page.setViewportSize(SIZES[0])
    const errors = await openApp(page, `${EXAMPLE}&mode=2d${shell}`)
    await expect(bar(page)).toBeVisible()
    expect(await now(page)).toMatchObject({ interface: 'basic', inHand: null, shown: null })

    await phase(page, 'Pilot').click()
    await expect.poll(async () => (await now(page)).shown?.length).toBe(6)
    const ofPilot = (await now(page)).shown!
    expect(ofPilot).toContain('n_reviewer_agent')
    expect(ofPilot).not.toContain('n_deploy_pipeline')
    expect((await now(page)).interface).toBe('basic')

    // To AI factory by the list of commands: Build has the same phase in hand and the same shapes; and back by the key of Basic.
    await takeFromList(page, 'Use the AI factory interface')
    await expect.poll(async () => (await now(page)).interface).toBe('factory')
    await expect(phase(page, 'Pilot')).toHaveAttribute('aria-checked', 'true')
    expect(await now(page)).toMatchObject({ view: 'build', inHand: 'Pilot', shown: ofPilot })
    await page.keyboard.press('Shift+0')
    await expect.poll(async () => (await now(page)).interface).toBe('basic')
    await expect(phase(page, 'Pilot')).toHaveAttribute('aria-checked', 'true')
    expect(await now(page)).toMatchObject({ inHand: 'Pilot', shown: ofPilot })

    // The x: the chip stands in its corner of the stage, names the phase in hand, and its arrows step it.
    await bar(page).getByRole('button', { name: 'Hide the phases’ window' }).click()
    await expect(bar(page)).toHaveCount(0)
    await expect(chip(page)).toContainText('Pilot, 2 of 3')
    await chip(page).getByRole('button', { name: 'Next phase' }).click()
    await expect(chip(page)).toContainText('Scale, 3 of 3')
    expect(await now(page)).toMatchObject({ interface: 'basic', inHand: 'Scale' })
    await chip(page).getByRole('button', { name: 'Show the phases’ window' }).click()
    await expect(phase(page, 'Scale')).toHaveAttribute('aria-checked', 'true')
    await expect(chip(page)).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test(`in ${ui} what is drawn and deleted in Basic while a phase is in hand belongs to that phase, and Undo takes each back`, async ({ page }) => {
    await page.setViewportSize(SIZES[0])
    await openApp(page, `${EXAMPLE}&mode=2d${shell}`)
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
    // The drawn shape is two steps, as everywhere: its typed name, then the shape.
    await page.keyboard.press('ControlOrMeta+z')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => nodeCount(page)).toBe(shapes)
    expect((await now(page)).interface).toBe('basic')
  })

  test(`in ${ui} in Basic a drawing with no phases shows nothing of phases; Add phases to this drawing in the list of commands makes Today and Next and stays in Basic`, async ({ page }) => {
    await page.setViewportSize(SIZES[0])
    const errors = await openApp(page, NO_PHASES + shell)
    await expect(overStage(page)).toHaveCount(0)
    const before = await now(page)
    expect(before).toMatchObject({ interface: 'basic', phases: [], shown: null })

    await takeFromList(page, 'add phases')

    await expect(bar(page)).toBeVisible()
    await expect(phase(page, 'Today')).toBeVisible()
    await expect(phase(page, 'Next')).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByTestId('phase-card')).toBeVisible()
    expect(await now(page)).toMatchObject({ interface: 'basic', view: before.view, phases: ['Today', 'Next'], inHand: 'Next' })

    // One Undo takes both phases away, and the window with them.
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await now(page)).phases).toEqual([])
    await expect(overStage(page)).toHaveCount(0)
    expect((await now(page)).interface).toBe('basic')
    expect(errors).toEqual([])
  })

  for (const size of SIZES) {
    for (const mode of ['2d', '3d'] as const) {
      test(`in ${ui} at ${size.width} x ${size.height} in ${mode} the window lies on no bar of Basic: not on “Show only”, the bar over a selected shape, the play bar of the data flow or the buttons of the camera`, async ({ page }) => {
        await page.setViewportSize(size)
        await openApp(page, `${EXAMPLE}&mode=${mode}${shell}`)
        await phase(page, 'Pilot').click()
        await viewAtRest(page)
        const review = await shapeOnPage(page, 'n_review')
        await page.mouse.click(review.x, review.y)
        await pressChord(page, 'Alt+Q', 'windows')
        await expect.poll(async () => (await now(page)).shown).toEqual(['n_review'])
        // The simple UI says "Show only" in a line of its own, not in a bar over the stage.
        if (shell === '') await expect(page.getByTestId('show-only-bar')).toBeVisible()
        await expect(page.getByTestId('selection-toolbar')).toBeVisible()
        await expect(page.getByTestId('flow-bar')).toBeVisible()
        await expect(bar(page)).toBeVisible()
        await viewAtRest(page)
        const crossed = await page.evaluate(() => {
          const box = (selector: string) => [...document.querySelectorAll(selector)].map((element) => element.getBoundingClientRect()).filter((at) => at.width >= 1 && at.height >= 1)
          const [window] = box('[data-testid="phase-bar"]')
          const others = ['[data-testid="show-only-bar"]', '[data-testid="selection-toolbar"]', '[data-testid="flow-bar"]', '[data-testid="flow-readout"]', '.chrome-viewbar']
          return others.filter((selector) => box(selector).some((at) => at.left < window.right && window.left < at.right && at.top < window.bottom && window.top < at.bottom))
        })
        expect(crossed).toEqual([])
      })
    }
  }
}

/** A row of the small list that stands open, by its command: the row that opened the list wears the command of its first row. */
const inSmallList = (page: Page, command: string) => page.locator('.k-menu').last().locator(`[data-menu-command="${command}"]`)

/** Opens the menu Flow and its small list "Phases" with a real pointer: the commands of that list's rows, in their order. */
async function openPhasesOfFlow(page: Page): Promise<Array<string | null>> {
  await page.locator('[data-menu="flow"]').click()
  await page.getByRole('menuitem', { name: 'Phases', exact: true }).click()
  await expect(page.locator('.k-menu')).toHaveCount(2)
  return page
    .locator('.k-menu')
    .last()
    .locator('[data-menu-command]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-menu-command')))
}

/** The open menu and its small list, each read once its box stands still: under the bar's own button and above the foot of the window. */
async function menusEndInsideWindow(page: Page): Promise<void> {
  const boxes = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.k-menu')].map((menu) => {
        const at = menu.getBoundingClientRect()
        return { top: Math.round(at.top), bottom: Math.round(at.bottom) }
      }),
    )
  let was = ''
  await expect
    .poll(async () => {
      const read = JSON.stringify(await boxes())
      const still = read === was
      was = read
      return still
    })
    .toBe(true)
  const button = (await page.locator('[data-menu="flow"]').boundingBox())!
  const { innerHeight } = await page.evaluate(() => ({ innerHeight: window.innerHeight }))
  for (const [at, box] of (await boxes()).entries()) {
    expect(box.top, `menu ${at} begins under the bar`).toBeGreaterThanOrEqual(Math.floor(button.y + button.height))
    expect(box.bottom, `menu ${at} ends above the foot of the window`).toBeLessThanOrEqual(innerHeight)
  }
}

test('in Basic the menu Flow has Phases: on a drawing with no phases its one row makes Today and Next and stays in Basic; on a drawing with phases its rows show the window that was put away and return the one that was moved; the menu and its small list end inside the window', async ({ page }) => {
  await page.setViewportSize(SIZES[0])
  const errors = await openApp(page, NO_PHASES)
  expect(await openPhasesOfFlow(page)).toEqual(['phase.start'])
  await menusEndInsideWindow(page)
  await inSmallList(page, 'phase.start').click()
  await expect(phase(page, 'Today')).toBeVisible()
  await expect(phase(page, 'Next')).toHaveAttribute('aria-checked', 'true')
  expect(await now(page)).toMatchObject({ interface: 'basic', phases: ['Today', 'Next'], inHand: 'Next' })
  // One Undo takes both phases away.
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await now(page)).phases).toEqual([])
  expect((await now(page)).interface).toBe('basic')

  // A drawing with phases, its window put away by its x: the row that shows it is there, the row that hides it is not, and nothing of the roadmap.
  await openApp(page, `${EXAMPLE}&mode=2d`)
  const home = (await bar(page).boundingBox())!
  await bar(page).getByRole('button', { name: 'Hide the phases’ window' }).click()
  await expect(bar(page)).toHaveCount(0)
  const putAway = await openPhasesOfFlow(page)
  expect(putAway).toContain('phase.window')
  expect(putAway).toContain('phase.chipCorner')
  expect(putAway).not.toContain('phase.windowHide')
  expect(putAway).not.toContain('roadmap.show')
  await menusEndInsideWindow(page)
  await inSmallList(page, 'phase.window').click()
  await expect(bar(page)).toBeVisible()

  // In sight where it stands: the row that hides it and the row that moves it. Moved with the arrow keys, the row that returns it is there too.
  expect(await openPhasesOfFlow(page)).toEqual(['phase.start', 'phase.windowHide', 'phase.windowMove'])
  await inSmallList(page, 'phase.windowMove').click()
  await expect(bar(page).getByRole('button', { name: 'Move the phases’ window' })).toBeFocused()
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Tab')
  await expect.poll(async () => (await bar(page).boundingBox())!.y).toBeGreaterThan(home.y)
  expect(await openPhasesOfFlow(page)).toEqual(['phase.start', 'phase.windowHide', 'phase.windowMove', 'phase.windowHome'])
  await menusEndInsideWindow(page)
  await inSmallList(page, 'phase.windowHome').click()
  await expect.poll(async () => (await bar(page).boundingBox())!.y).toBe(home.y)
  expect((await now(page)).interface).toBe('basic')
  expect(errors).toEqual([])
})

test('in Basic the list More has the rows of phases: Add phases to this drawing makes Today and Next and stays in Basic; with phases the list of the window is there', async ({ page }) => {
  await page.setViewportSize(SIZES[0])
  const errors = await openApp(page, `${NO_PHASES}&shell=lean`)
  const more = page.locator('[data-testid="lean-more"] button')
  const row = (words: string) => page.locator('.k-menu').first().locator('.k-menu__item', { hasText: words })
  const under = () =>
    page
      .locator('.k-menu')
      .last()
      .locator('[data-menu-command]')
      .evaluateAll((rows) => rows.map((one) => one.getAttribute('data-menu-command')))

  // No phases yet: the list of phases is there, the list of their window is not.
  await more.click()
  await expect(row(MORE_ROWS.phases)).toBeVisible()
  await expect(row(MORE_ROWS.phasesWindow)).toHaveCount(0)
  await row(MORE_ROWS.phases).click()
  await expect(page.locator('.k-menu')).toHaveCount(2)
  expect(await under()).toEqual(['phase.start', 'phase.add', 'phase.rename', 'phase.earlier', 'phase.later', 'phase.remove'])
  await inSmallList(page, 'phase.start').click()
  await expect(phase(page, 'Today')).toBeVisible()
  await expect(phase(page, 'Next')).toHaveAttribute('aria-checked', 'true')
  expect(await now(page)).toMatchObject({ interface: 'basic', phases: ['Today', 'Next'], inHand: 'Next' })

  // With phases: the list of the window, whose row puts the window away.
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-menu')).toHaveCount(0)
  await more.click()
  await row(MORE_ROWS.phasesWindow).click()
  await expect(page.locator('.k-menu')).toHaveCount(2)
  expect(await under()).toEqual(['phase.windowHide', 'phase.windowMove'])
  await inSmallList(page, 'phase.windowHide').click()
  await expect(bar(page)).toHaveCount(0)
  await expect(chip(page)).toBeVisible()
  expect((await now(page)).interface).toBe('basic')
  expect(errors).toEqual([])
})
