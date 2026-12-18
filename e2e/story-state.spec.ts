import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MARKS_NAME } from '../src/scene/cornerMarks/named.ts'
import { rowSaid, STATES_TITLE } from '../src/ui/states/words.ts'
import { openApp, ui, viewAtRest } from './helpers.ts'

/**
 * A story step gives a shape a state: as the story is told, the shape wears the mark of the state that the
 * steps told so far give it and the card "States" counts it, and everywhere else the drawing is as it was
 * drawn. On the example "Ticket to merged pull request", a drawing with no state, in the view Story, on its
 * story in which CI goes red once, with looks laid on three of its steps through what the page hands a case:
 * one step gives CI a state, a later step gives it another, and the step after that puts it back. With real
 * keys and a real pointer; what the stage draws is read from the scene, once the view rests.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const STORY = 's_told'
const SHAPE = 'n_ci'
/** The looks, by the id of their step. */
const LOOKS = {
  s_told_9: [{ node: SHAPE, state: 'open' }],
  s_told_11: [{ node: SHAPE, state: 'closed' }],
  s_told_12: [{ node: SHAPE, asDrawn: true }],
}

/** How many marks of a state the stage draws now: none while no shape that it draws has a state. */
const marks = (page: Page): Promise<number> =>
  page.evaluate((name) => {
    const object = window.__app.bridge.root.scene.getObjectByName(name)
    return object ? (object.userData.seen() as unknown[]).length : 0
  }, MARKS_NAME)

const card = (page: Page) => page.getByTestId('states-card')
const cardRows = (page: Page) => page.getByRole('list', { name: STATES_TITLE, exact: true }).getByRole('listitem')
/** What a screen reader hears of each row of the card: the label of its button. */
const said = (page: Page): Promise<(string | null)[]> => cardRows(page).evaluateAll((all) => all.map((row) => row.querySelector('button')?.getAttribute('aria-label') ?? null))
const shownAlone = (page: Page) => ui<string[] | null>(page, 'shownNodeIds')

const beat = (page: Page) => page.evaluate(() => window.__app.factory.useRun.getState().beat as number)
const view = (page: Page) => page.evaluate(() => window.__app.useUI.getState().factoryView as string)
const file = (page: Page) => page.evaluate(() => ({ text: JSON.stringify(window.__app.useDoc.getState().doc), undo: window.__app.useDoc.getState().past.length as number }))
const steps = (page: Page) => page.getByTestId('story-tab').locator('.story-steps__list [role="option"]:not([data-folded])')
const toTheStage = (page: Page) => page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })

/** The stage at that step of the story, once the view rests: one mark and one row of the card for the state that the shape wears, or neither. */
async function reads(page: Page, at: number, state: string | null): Promise<void> {
  await expect.poll(() => beat(page)).toBe(at)
  await viewAtRest(page)
  await expect.poll(() => marks(page)).toBe(state === null ? 0 : 1)
  if (state === null) await expect(card(page)).toHaveCount(0)
  else await expect.poll(() => said(page)).toEqual([rowSaid({ word: state, count: 1 })])
}

for (const [shell, query] of [
  ['classic', ''],
  ['simple', '&shell=lean'],
] as const) {
  test(`in Story a shape wears the mark of the state that a step gives it from that step on and the card States counts it; before that step, after a step that puts it back and outside Story there is no mark and no card, and the drawing is not written (the ${shell} UI)`, async ({ page }) => {
    const errors = await openApp(page, `sample=ticket-to-pull-request&view=story&mode=2d${query}`)
    await page.waitForFunction(() => !!window.__app.factory?.useRun)
    // The story in hand, with its looks: one edit of the drawing, as a file or an agent brings them.
    const stops = await page.evaluate(
      ({ story, looks }) => {
        const app = window.__app
        app.useUI.getState().setScenario(story)
        app.useDoc.getState().apply((draft: { factory: { scenarios: Array<{ id: string; steps: Array<{ id: string; looks?: unknown }> }> } }) => {
          for (const step of draft.factory.scenarios.find((scenario) => scenario.id === story)!.steps) if (step.id in looks) step.looks = (looks as Record<string, unknown>)[step.id]
        })
        const told = app.useDoc.getState().doc.factory.scenarios.find((scenario: { id: string }) => scenario.id === story) as { steps: Array<{ id: string; say: string; hops: unknown[] }> }
        // A step with no caption of its own is told with the one before.
        return told.steps.filter((step) => !(step.hops.length > 0 && step.say.trim() === '')).map((step) => step.id)
      },
      { story: STORY, looks: LOOKS },
    )
    await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().id)).toBe(STORY)
    const before = await file(page)
    const [last, open, between, closed, back] = ['s_told_8', 's_told_9', 's_told_10', 's_told_11', 's_told_12'].map((id) => stops.indexOf(id))

    // Told forwards with the key, from the title: no mark and no card before the step that gives the state.
    await toTheStage(page)
    for (let at = 0; at < last; at++) {
      await page.keyboard.press("'")
      await expect.poll(() => beat(page)).toBe(at)
    }
    for (const [at, state] of [
      [last, null],
      [open, 'open'],
      [between, 'open'],
      [closed, 'closed'],
    ] as const) {
      await page.keyboard.press("'")
      await reads(page, at, state)
    }

    // A press on the row shows the shape that wears that state alone, and a second press shows everything again.
    const shown = await shownAlone(page)
    const row = cardRows(page).getByRole('button', { name: rowSaid({ word: 'closed', count: 1 }), exact: true })
    await row.click()
    await expect.poll(() => shownAlone(page)).toEqual([SHAPE])
    await expect(row).toHaveAttribute('aria-pressed', 'true')
    await row.click()
    await expect.poll(() => shownAlone(page)).toEqual(shown)
    await expect(row).toHaveAttribute('aria-pressed', 'false')

    // The step that puts the shape back.
    await toTheStage(page)
    await page.keyboard.press("'")
    await reads(page, back, null)

    // Straight to the step that gives the first state, without the steps before it: the same as the walk there.
    // The simple UI keeps the list of steps off the screen: there the run is sought through what the page hands a case.
    if (shell === 'classic') await steps(page).nth(open).click()
    else await page.evaluate((at) => window.__app.factory.useRun.getState().seekBeat(at), open)
    await reads(page, open, 'open')

    // In Build the drawing is as drawn while the step stays in hand, and Story wears the state again.
    await toTheStage(page)
    await page.keyboard.press('Shift+Digit1')
    await expect.poll(() => view(page)).toBe('build')
    await reads(page, open, null)
    await page.keyboard.press('Shift+Digit2')
    await expect.poll(() => view(page)).toBe('story')
    await reads(page, open, 'open')

    // Nothing was written: the drawing is the text that it was with its looks, and Undo gained no step.
    expect(await file(page)).toEqual(before)
    expect(errors).toEqual([])
  })
}
