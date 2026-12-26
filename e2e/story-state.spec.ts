import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { MARKS_NAME } from '../src/scene/cornerMarks/named.ts'
import { LOOK_STATE, LOOK_STAYS } from '../src/ui/factory/story/storyWords.ts'
import { NO_STATE, READY_STATES_BUTTON } from '../src/ui/inspector/stateWords.ts'
import { rowSaid, STATES_TITLE } from '../src/ui/states/words.ts'
import { openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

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

/** The hand of the selected shape in the Story tab: the field of its state, the button of the ready states with the rows of its list, and "As drawn". */
const hand = (page: Page) => ({
  label: page.locator('.story-looks__state .k-field__label'),
  state: page.locator('.story-looks').getByRole('textbox', { name: LOOK_STATE, exact: true }),
  list: page.locator('.story-looks').getByRole('button', { name: READY_STATES_BUTTON, exact: true }),
  rows: page.getByRole('menuitemcheckbox'),
  asDrawn: page.locator('.story-looks').getByRole('button', { name: 'As drawn' }),
})

/** The looks that the step holds in the file, or nothing. */
const looksOf = (page: Page, step: string) =>
  page.evaluate(({ story, id }) => window.__app.useDoc.getState().doc.factory.scenarios.find((scenario: { id: string }) => scenario.id === story).steps.find((one: { id: string }) => one.id === id).looks as unknown, { story: STORY, id: step })

/**
 * Opens the example on its story, goes to the step at that place and selects the shape, so that its hand stands in
 * the Story tab: the step by its row of the list in the classic UI and by the key in the simple one, which keeps that
 * list off the screen and shows the tab when the command asks for it. Answers the errors of the page and the stops.
 */
async function toTheHand(page: Page, shell: 'classic' | 'simple', query: string, step: string): Promise<{ errors: string[]; at: number }> {
  const errors = await openApp(page, `sample=ticket-to-pull-request&view=story&mode=2d${query}`)
  await page.waitForFunction(() => !!window.__app.factory?.useRun)
  const stops = await page.evaluate((story) => {
    const app = window.__app
    app.useUI.getState().setScenario(story)
    const told = app.useDoc.getState().doc.factory.scenarios.find((scenario: { id: string }) => scenario.id === story) as { steps: Array<{ id: string; say: string; hops: unknown[] }> }
    return told.steps.filter((one) => !(one.hops.length > 0 && one.say.trim() === '')).map((one) => one.id)
  }, STORY)
  await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().id)).toBe(STORY)
  const at = stops.indexOf(step)
  if (shell === 'classic') {
    await steps(page).nth(at).click()
  } else {
    await toTheStage(page)
    for (let told = 0; told <= at; told++) {
      await page.keyboard.press("'")
      await expect.poll(() => beat(page)).toBe(told)
    }
  }
  await reads(page, at, null)
  const place = await shapeOnPage(page, SHAPE)
  await page.mouse.click(place.x, place.y)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([SHAPE])
  if (shell === 'simple') {
    await page.keyboard.press('ControlOrMeta+k')
    await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
    // The title of the command, read from the command.
    await page.keyboard.type(await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'story.look')!.title))
    await page.keyboard.press('Enter')
  }
  await expect(hand(page).state).toBeVisible()
  return { errors, at }
}

for (const [shell, query] of [
  ['classic', ''],
  ['simple', '&shell=lean'],
] as const) {
  test(`a person gives the selected shape a state from the step in hand on, a ready one by one press in the list and a word of their own typed and kept with Enter; the shape wears its mark from that step on and the card States counts it; each is one Undo, As drawn puts it back and the drawing is not written; the hand is whole at 150 per cent (the ${shell} UI)`, async ({ page }) => {
    const STEP = 's_told_9'
    const { errors, at } = await toTheHand(page, shell, query, STEP)
    const before = await file(page)
    // The shape of the document, kept by the page: an act of the hand must leave it the object that it is.
    await page.evaluate((id) => void ((window as unknown as { shapeWas: unknown }).shapeWas = window.__app.useDoc.getState().doc.nodes[id]), SHAPE)
    const sameShape = () => page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id] === (window as unknown as { shapeWas: unknown }).shapeWas, SHAPE)
    const { state, list, rows, asDrawn } = hand(page)

    // The shape wears no state: the field is empty and says "None", and the list has "None", ticked, before the five ready states.
    await expect(state).toHaveValue('')
    await expect(state).toHaveAttribute('placeholder', NO_STATE)
    await expect(asDrawn).toHaveCount(0)
    await list.click()
    await expect(rows).toHaveCount(6)
    const [none, , , , ready, other] = await rows.allTextContents()
    expect(none).toBe(NO_STATE)
    await expect(rows.first()).toHaveAttribute('aria-checked', 'true')

    // One press on a ready state: one mark, the card counts it, the field shows it, its row is ticked, one step of Undo.
    await rows.filter({ hasText: ready }).click()
    await reads(page, at, ready)
    await expect(state).toHaveValue(ready)
    expect(await looksOf(page, STEP)).toEqual([{ node: SHAPE, state: ready }])
    expect((await file(page)).undo).toBe(before.undo + 1)
    expect(await sameShape()).toBe(true)
    await list.click()
    await expect(rows.filter({ hasText: ready })).toHaveAttribute('aria-checked', 'true')
    await expect(rows.first()).toHaveAttribute('aria-checked', 'false')
    await page.keyboard.press('Escape')
    await expect(rows).toHaveCount(0)
    // In the simple UI the command put the cursor in the name, and the closed list gives it back there: Escape leaves the field.
    if (shell === 'simple') {
      await expect(page.locator('.story-looks__name input')).toBeFocused()
      await page.keyboard.press('Escape')
    }

    // From that step on: the step after it wears the state, the step before it none.
    await page.keyboard.press("'")
    await reads(page, at + 1, ready)
    await expect(state).toHaveValue(ready)
    await page.keyboard.press(';')
    await page.keyboard.press(';')
    await reads(page, at - 1, null)
    await expect(state).toHaveValue('')
    await page.keyboard.press("'")
    await reads(page, at, ready)

    // A word of their own, typed over and kept with Enter: nothing is written while it is typed.
    await state.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('In review')
    expect((await file(page)).undo).toBe(before.undo + 1)
    await page.keyboard.press('Enter')
    await reads(page, at, 'In review')
    expect((await file(page)).undo).toBe(before.undo + 2)

    // Escape on letters half typed writes nothing.
    await state.click()
    await page.keyboard.type(' never kept')
    await page.keyboard.press('Escape')
    await expect(state).toHaveValue('In review')
    expect((await file(page)).undo).toBe(before.undo + 2)

    // The field emptied and Enter: no mark, no card, and the step holds no look.
    await state.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Enter')
    await reads(page, at, null)
    expect(await looksOf(page, STEP)).toBeUndefined()
    expect((await file(page)).undo).toBe(before.undo + 3)

    // A state again, and "As drawn" takes it off.
    await list.click()
    await rows.filter({ hasText: other }).click()
    await reads(page, at, other)
    await asDrawn.click()
    await reads(page, at, null)
    await expect(state).toHaveValue('')
    await expect(asDrawn).toHaveCount(0)
    expect(await looksOf(page, STEP)).toBeUndefined()
    expect((await file(page)).undo).toBe(before.undo + 5)
    expect(await sameShape()).toBe(true)

    // Undo back to the beginning: the file is that of the beginning to the letter.
    for (let back = 0; back < 5; back++) await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => file(page)).toEqual(before)
    expect(errors).toEqual([])

    // Once more at 150 per cent, the size laid before the page loads: the hand is whole inside the tab and the open list inside the window.
    await page.addInitScript(() => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step: '150' })))
    const large = await toTheHand(page, shell, query, STEP)
    await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe('150')
    const tab = page.getByTestId('story-tab')
    const boxOf = async (one: Locator) => (await one.boundingBox())!
    const { label } = hand(page)
    const window_ = page.viewportSize()!
    const whole = async (said: string): Promise<number> => {
      const [tabBox, labelBox, fieldBox, buttonBox] = await Promise.all([boxOf(tab), boxOf(label), boxOf(state), boxOf(list)])
      for (const [name, box] of [
        ['the label', labelBox],
        ['the field', fieldBox],
        ['the button', buttonBox],
      ] as const) {
        expect(box.x, `${said}: ${name}`).toBeGreaterThanOrEqual(tabBox.x - 0.5)
        expect(box.x + box.width, `${said}: ${name}`).toBeLessThanOrEqual(Math.min(tabBox.x + tabBox.width, window_.width) + 0.5)
      }
      // The words of the label are not cut, and the field stands before its button on one line.
      expect(await label.evaluate((el) => el.scrollWidth - el.clientWidth), `${said}: the label is whole`).toBeLessThanOrEqual(0)
      expect(fieldBox.x + fieldBox.width, said).toBeLessThanOrEqual(buttonBox.x + 0.5)
      expect(await page.evaluate(() => [...document.querySelectorAll('.story-looks, [data-testid="story-tab"]')].map((el) => el.scrollWidth - el.clientWidth).concat(document.documentElement.scrollWidth - document.documentElement.clientWidth)), `${said}: nothing scrolls sideways`).toEqual([0, 0, 0])
      return fieldBox.width
    }
    await expect(label).toHaveText(LOOK_STATE)
    const width = await whole('no state')
    await list.click()
    await expect(rows).toHaveCount(6)
    const menu = await boxOf(page.getByRole('menu'))
    expect(menu.x).toBeGreaterThanOrEqual(0)
    expect(menu.y).toBeGreaterThanOrEqual(0)
    expect(menu.x + menu.width).toBeLessThanOrEqual(window_.width)
    expect(menu.y + menu.height).toBeLessThanOrEqual(window_.height)
    await page.keyboard.press('Escape')
    // The longest state scrolls inside its field and widens nothing.
    await state.click()
    await page.keyboard.type('W'.repeat(Number(await state.getAttribute('maxlength'))))
    await expect(page.locator('.story-looks__state .k-field__hint')).toBeVisible()
    expect(await whole('the longest state')).toBe(width)
    await page.keyboard.press('Escape')
    // One ready state, kept by one press in the list: the sentence that says how long a look stays is whole inside the tab, and the hand under it too.
    await list.click()
    await rows.filter({ hasText: ready }).click()
    await expect(state).toHaveValue(ready)
    const stays = page.locator('.story-looks__stays')
    await expect(stays).toBeVisible()
    await expect(stays).toHaveText(LOOK_STAYS)
    const [tabBox, staysBox] = await Promise.all([boxOf(tab), boxOf(stays)])
    expect(staysBox.x).toBeGreaterThanOrEqual(tabBox.x - 0.5)
    expect(staysBox.x + staysBox.width).toBeLessThanOrEqual(Math.min(tabBox.x + tabBox.width, window_.width) + 0.5)
    expect(await stays.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    expect(await whole('a ready state kept')).toBe(width)
    expect(large.errors).toEqual([])
  })
}
