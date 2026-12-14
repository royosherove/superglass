import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * A person who has just made a new story must see at once how to add more steps to it: where the next step
 * goes, and what to do next. Before, the page did not say.
 *
 * What they met, made again by a real pointer and real keys in a window of 1280 x 720, in the classic UI and
 * in the simple UI (switched on by a press on the switch of the status bar), on the example they tried: a new
 * story, the side panel put away, and the card on the stage with its button "Add the first step". From the
 * example's first shape the work can go three ways, so the press adds nothing: the status bar must then say
 * what to choose and which way the key takes, and never that the key adds a step.
 *
 * And what a look of that answer found beside it (5 December 2026): the line named "the first" while the ring
 * stood on the second row; a way whose connector asks for an outcome read "Developer, on gave up" inside a
 * list; the picker's tip stood over the card after "A new story"; the plate of a scenario with no steps was
 * twice as wide as a story's. And the larger one: the press changed no pixel of the card that was pressed: the
 * card itself now asks, and offers the ways to press, for as long as the question stands.
 *
 * And what was found beside that card's bar: a key that steps through the path left
 * the question standing on a card that had lost its button; the arrows took the ring past the ways the question
 * names; and in the simple UI at 1024 x 640 the line at the foot was cut before the way the key takes.
 */

test.use({ viewport: { width: 1280, height: 720 } })
test.setTimeout(240_000)

const EXAMPLE = 'sample=ai-software-factory&view=story&mode=2d'
const SWITCH = 'button.chrome-status__shell'
const STEPPING = "' next step, ; back, Space plays by itself"

const root = (page: Page) => page.locator('.app')
const card = (page: Page) => page.getByTestId('work-card')
const addOnCard = (page: Page) => card(page).locator('[data-command="story.addStep"]')
const hint = (page: Page) => page.locator('.chrome-status__hint')
/** The question on the card, under its button: there only while a press that must choose is being answered. */
const askOnCard = (page: Page) => card(page).getByTestId('work-ask')
const rows = (page: Page) => page.locator('.story-next [data-testid="ways-on"]')
const tab = (page: Page) => page.getByTestId('story-tab')

/** The steps of the scenario in hand as the document holds them: the name of the shape each arrives at. */
const arrivals = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const { factory } = window.__app
    const graph = factory.factoryGraph()
    const links = [...graph.links.values()] as Array<{ edgeId: string; to: string }>
    return factory.openScenario().steps.map((step: { hops: Array<{ edge: string }> }) => {
      const link = links.find((one) => one.edgeId === step.hops[0]?.edge)
      return link ? graph.stations.get(link.to).label : ''
    })
  })

/** The example in Story, in the interface asked for: the simple UI by one press of the pointer on the switch. */
async function open(page: Page, ui: 'classic' | 'simple'): Promise<void> {
  await openApp(page, EXAMPLE)
  if (ui === 'classic') return
  const box = (await page.locator(SWITCH).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
  await expect(root(page)).toHaveClass(/(^| )app--lean( |$)/)
  // The simple UI's own two lines are fetched at the first switch and take the classic bars' cells as they come, with
  // any menu a classic bar has open: a press before them is a press on a bar that is leaving.
  await expect(page.getByTestId('lean-top')).toBeVisible()
  await expect(page.getByTestId('lean-foot')).toBeVisible()
}

/** A new story by the list of commands, named by keys, and the side panel put away: the card on the stage is what is left to go by. */
async function newStory(page: Page, name: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('new story')
  await expect(page.locator('.palette__rows [role="option"]').first()).toContainText('New story')
  await page.keyboard.press('Enter')
  await expect(page.locator('.story-head__top input')).toBeFocused()
  await page.keyboard.type(name)
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().name)).toBe(name)
  await page.keyboard.press('Alt+\\')
  await expect(tab(page)).toBeHidden()
  await expect(addOnCard(page)).toContainText('Add the first step')
}

for (const ui of ['classic', 'simple'] as const) {
  test(`in the ${ui} UI, a new story where the work can go three ways: the press that adds nothing says what to choose, and the line never promises a step`, async ({ page }) => {
    await open(page, ui)
    await newStory(page, 'My story')
    // Before any press the line says what the key will do here: it asks.
    await expect(hint(page)).toHaveText('This scenario has no steps yet. Shift+6 asks where the work goes: Slack, Teams or Email.')

    // Three presses, as a newcomer makes them: no step, and each time the question with the key that answers it.
    for (let press = 1; press <= 3; press++) {
      await addOnCard(page).click()
      await expect(rows(page)).toBeFocused()
      await expect(hint(page)).toHaveText('Choose where the work goes: Slack, Teams or Email. Enter takes Slack.')
      expect(await arrivals(page)).toEqual([])
    }
    await expect(tab(page)).toBeVisible()

    // The line names the way the key takes, and follows the ring: never "the first" while the ring stands elsewhere.
    await page.keyboard.press('ArrowDown')
    await expect(rows(page).getByRole('option', { selected: true })).toContainText('Teams')
    await expect(hint(page)).toHaveText('Choose where the work goes: Slack, Teams or Email. Enter takes Teams.')
    await page.keyboard.press('ArrowUp')
    await expect(hint(page)).toHaveText('Choose where the work goes: Slack, Teams or Email. Enter takes Slack.')

    // The key takes the way the line names, and the line goes back to the keys that step through a story.
    await page.keyboard.press('Enter')
    await expect.poll(() => arrivals(page)).toEqual(['Slack'])
    await expect(hint(page)).toHaveText(STEPPING)
  })
}

for (const ui of ['classic', 'simple'] as const) {
  test(`in the ${ui} UI, a way whose connector asks for an outcome has one name, as a person says it: in the question, on its row and as the way the key takes`, async ({ page }) => {
    await open(page, ui)
    await newStory(page, 'My story')
    // The example's main path by the key, to its first fork with an outcome: a question is answered by the key the line names.
    for (const [asks, to] of [[true, 'Slack'], [false, 'Chief of staff'], [false, 'Orchestrator'], [true, 'Planning'], [true, 'Coding agent']] as const) {
      const told = (await arrivals(page)).length
      await page.keyboard.press('Shift+Digit6')
      if (asks) {
        await expect(hint(page)).toContainText(`takes ${to}.`)
        await page.keyboard.press('Enter')
      }
      await expect.poll(() => arrivals(page)).toHaveLength(told + 1)
      expect((await arrivals(page))[told]).toBe(to)
    }

    // The foot line of the simple UI lists the ways only where it has room for the whole sentence (hint.ts measures
    // it), and the last case of this file holds that room: here the line may leave the list out and cuts no word.
    const ways = ': Pull request, RAG DB, or Developer if “gave up”'
    const lineTakes = async (way: string): Promise<void> => {
      const list = ui === 'simple' ? `(${ways})?` : ways
      await expect(hint(page)).toHaveText(new RegExp(`^Choose where the work goes${list}\\. Enter takes ${way}\\.$`))
      if (ui === 'classic') return
      const cut = await hint(page).evaluate((line) => [line, ...line.children].some((box) => box.scrollWidth > box.clientWidth))
      expect(cut, 'the foot line says its sentence whole').toBe(false)
    }

    await page.keyboard.press('Shift+Digit6')
    await expect(rows(page)).toBeFocused()
    await lineTakes('Pull request')
    await expect(rows(page).getByRole('option').nth(2)).toContainText('Developer if “gave up”')
    await expect(askOnCard(page).getByRole('button')).toHaveText([/^Pull request/, 'RAG DB', 'Developer if “gave up”'])
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await lineTakes('Developer if “gave up”')
    await page.keyboard.press('Enter')
    await expect.poll(() => arrivals(page)).toHaveLength(6)
    expect((await arrivals(page))[5]).toBe('Developer')
  })
}

for (const ui of ['classic', 'simple'] as const) {
  test(`in the ${ui} UI, the press is answered on the card that was pressed: it asks where the work goes and offers the ways, and a press on a way adds that step`, async ({ page }) => {
    await open(page, ui)
    await newStory(page, 'My story')
    // Nothing of the question stands before the press.
    await expect(askOnCard(page)).toHaveCount(0)

    await addOnCard(page).click()
    await expect(askOnCard(page).locator('p').first()).toHaveText('Choose where the work goes:')
    await expect(askOnCard(page).getByRole('button')).toHaveText([/^Slack/, 'Teams', 'Email'])
    // The way the key takes wears the key, and follows the ring of the rows.
    const keyed = askOnCard(page).locator('button:has(.k-kbd)')
    await expect(keyed).toHaveText(/^Slack/)
    await page.keyboard.press('ArrowDown')
    await expect(keyed).toHaveText(/^Teams/)

    // Esc ends the question and adds nothing; the same press asks again.
    await page.keyboard.press('Escape')
    await expect(askOnCard(page)).toHaveCount(0)
    expect(await arrivals(page)).toEqual([])
    await addOnCard(page).click()
    await expect(keyed).toHaveText(/^Slack/)

    // A press on a way, there: that one step, and the question has gone from the card and from the line.
    await askOnCard(page).getByRole('button', { name: 'Email' }).click()
    await expect.poll(() => arrivals(page)).toEqual(['Email'])
    await expect(askOnCard(page)).toHaveCount(0)
    await expect(hint(page)).toHaveText(STEPPING)
    await expect(card(page).getByTestId('work-count')).toHaveText('1 of 1')
  })
}

test('at 1920 x 1080 the question stands where the press was made: on the card, directly under the button that was pressed', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await open(page, 'simple')
  await newStory(page, 'My story')
  const pressed = (await addOnCard(page).boundingBox())!
  await addOnCard(page).click()
  await expect(askOnCard(page)).toBeVisible()
  const question = (await askOnCard(page).boundingBox())!
  const whole = (await card(page).boundingBox())!
  // Under the button and no further than a line from it, inside the card: the line at the window's foot is 900 px lower.
  const under = question.y - (pressed.y + pressed.height)
  expect(under).toBeGreaterThanOrEqual(0)
  expect(under).toBeLessThanOrEqual(12)
  expect(question.x).toBeGreaterThanOrEqual(whole.x)
  expect(question.x + question.width).toBeLessThanOrEqual(whole.x + whole.width + 1)
  // The button that was pressed stands where it stood: the card grew under it.
  expect((await addOnCard(page).boundingBox())!.y).toBe(pressed.y)
})

for (const ui of ['classic', 'simple'] as const) {
  test(`in the ${ui} UI, with the side panel away: the card keeps “Add a step” at the story's last step, and nowhere else`, async ({ page }) => {
    await open(page, ui)
    await newStory(page, 'My story')
    await addOnCard(page).click()
    await expect(rows(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => arrivals(page)).toEqual(['Slack'])

    // The side panel away again, as the simple UI rests: the card is what a person has to go by.
    await page.keyboard.press('Alt+\\')
    await expect(tab(page)).toBeHidden()
    await expect(card(page).getByTestId('work-count')).toHaveText('1 of 1')
    await expect(addOnCard(page)).toContainText('Add a step')
    await expect(addOnCard(page)).toContainText('6')

    // Two presses, two steps: one way leads on each time, and the stage goes to the step just added.
    await addOnCard(page).click()
    await expect.poll(() => arrivals(page)).toHaveLength(2)
    await expect(card(page).getByTestId('work-count')).toHaveText('2 of 2')
    await addOnCard(page).click()
    await expect.poll(() => arrivals(page)).toHaveLength(3)
    await expect(card(page).getByTestId('work-count')).toHaveText('3 of 3')

    // At an earlier step the card has no such button; back at the last it has it again; it folds with the card.
    await page.keyboard.press(';')
    await expect(card(page).getByTestId('work-count')).toHaveText('2 of 3')
    await expect(addOnCard(page)).toHaveCount(0)
    await page.keyboard.press("'")
    await expect(card(page).getByTestId('work-count')).toHaveText('3 of 3')
    await expect(addOnCard(page)).toBeVisible()
    // A window this low keeps what the work has been behind the fold mark: the first press shows it, the second folds the card.
    const fold = card(page).locator('.story-work__fold')
    await fold.click()
    await expect(addOnCard(page)).toBeVisible()
    await fold.click()
    await expect(card(page)).toHaveAttribute('data-folded', '')
    await expect(addOnCard(page)).toHaveCount(0)
    await fold.click()
    await expect(card(page)).not.toHaveAttribute('data-folded', '')
    await expect(addOnCard(page)).toBeVisible()
  })
}

for (const ui of ['classic', 'simple'] as const) {
  test(`in the ${ui} UI, the scenario picker of the view Story makes “A new story”: the Story tab comes with the name ready; in another view the row is “An empty scenario”`, async ({ page }) => {
    await open(page, ui)
    const picker = page.locator('button.factory-picker__button')
    const rowsOfNew = async (): Promise<string[]> => {
      await picker.click()
      await page.getByRole('menuitem', { name: 'New', exact: true }).click()
      await expect(page.getByRole('menuitem', { name: 'Work keeps arriving for a working day' })).toBeVisible()
      return page.locator('[role="menu"] [role="menuitem"] .k-menu__label').allTextContents()
    }

    const inStory = await rowsOfNew()
    expect(inStory).toContain('A new story')
    expect(inStory).not.toContain('An empty scenario')
    // The pointer comes onto the row from the drawing and presses at once, as a person who moves fast does.
    const row = (await page.getByRole('menuitem', { name: 'A new story' }).boundingBox())!
    await page.mouse.move(640, 600)
    await page.mouse.move(row.x + row.width / 2, row.y + row.height / 2, { steps: 4 })
    await page.mouse.down()
    await page.mouse.up()
    await expect(tab(page)).toBeVisible()
    await expect(page.locator('.story-head__top input')).toBeFocused()
    // The picker's tip took the pointer on that row for the pointer on the picker, and came up over the card while the name was open.
    expect(await tipComes(page), 'a tip while the name of the new story is open').toBe(false)
    await page.keyboard.type('Told by me')
    await page.keyboard.press('Enter')
    await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().name)).toBe('Told by me')
    await expect(page.locator('[data-story-place="add"]')).toContainText('Add the first step')

    await page.getByRole('tab', { name: 'Simulate', exact: true }).first().click()
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().factoryView)).toBe('simulate')
    const elsewhere = await rowsOfNew()
    expect(elsewhere).toContain('An empty scenario')
    expect(elsewhere).not.toContain('A new story')
  })
}

/** Looks in every frame, for twice as long as a tip waits before it shows, whether one has come. */
function tipComes(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const from = performance.now()
        const look = (): void => {
          if (document.querySelector('[role="tooltip"]')) resolve(true)
          else if (performance.now() - from > 900) resolve(false)
          else requestAnimationFrame(look)
        }
        look()
      }),
  )
}

/** The words under the drawing, as the stage is told to draw them. */
const underDrawing = (page: Page) => page.evaluate(() => window.__app.factory.useRun.getState().caption?.text ?? null)
const readout = (page: Page) => page.getByTestId('playback-readout')

for (const ui of ['classic', 'simple'] as const) {
  test(`in the ${ui} UI, a scenario with no steps is counted in stops of the work's own path, under the drawing and in the bar: nothing says “52 steps” beside “No steps yet.”`, async ({ page }) => {
    await open(page, ui)
    await newStory(page, 'My story')
    await expect(card(page).getByTestId('work-count')).toHaveText('No steps yet.')
    // No more words than a story's "14 steps. Press ' to begin.": the plate is as wide as its words, and lies on the drawing in a narrow window.
    await expect.poll(() => underDrawing(page)).toBe("52 stops. Press ' to begin.")
    await expect(readout(page)).toHaveText('The start, 52 stops')
    await expect(page.locator('body')).not.toContainText('52 steps')

    // The key steps through that path, and the bar counts its stops.
    await page.keyboard.press("'")
    await expect(readout(page)).toHaveText('Stop 1 of 52')
    await expect(page.locator('body')).not.toContainText('of 52 steps')

    // Kept as a story the path is told in steps, and what was a count of stops is a count of steps.
    await card(page).locator('[data-command="scenario.fromHere"]').click()
    await expect.poll(() => arrivals(page)).toHaveLength(14)
    await expect(readout(page)).toHaveText('Step 1 of 14')
    await page.keyboard.press(';')
    await expect(card(page).getByTestId('work-count')).toHaveText('14 steps')
    await expect.poll(() => underDrawing(page)).toBe("14 steps. Press ' to begin.")
    await expect(readout(page)).toHaveText('The start, 14 steps')
  })
}

for (const ui of ['classic', 'simple'] as const) {
  test(`in the ${ui} UI, at a stop of a scenario with no steps the Story tab heads it “Stop 1 of 52” under “No steps yet.”, as the bar counts it`, async ({ page }) => {
    await open(page, ui)
    await newStory(page, 'My story')
    await page.keyboard.press("'")
    await expect(readout(page)).toContainText('1 of 52')
    await page.keyboard.press('Alt+\\')
    await expect(tab(page)).toBeVisible()
    await expect(tab(page).locator('.story-steps')).toContainText('No steps yet.')
    await expect(tab(page).locator('.story-step .k-section__title')).toHaveText('Stop 1 of 52')
    await expect(readout(page)).toHaveText('Stop 1 of 52')
  })
}

for (const ui of ['classic', 'simple'] as const) {
  test(`in the ${ui} UI, a key that steps through the path while the card asks ends the question, as going elsewhere does: at the first step and at a later fork, and nothing is added`, async ({ page }) => {
    await open(page, ui)
    await newStory(page, 'My story')

    // At the first step. The key the plate invites steps the work's own path: the card shows that stop, and asks nothing under it.
    await addOnCard(page).click()
    await expect(askOnCard(page)).toBeVisible()
    await page.keyboard.press("'")
    await expect(readout(page)).toHaveText('Stop 1 of 52')
    await expect(askOnCard(page)).toHaveCount(0)
    await expect(hint(page)).not.toContainText('Choose where the work goes')
    // Back at the start the card has its button again. The key that steps back ends the question too, with nowhere for the stage to go.
    await page.keyboard.press(';')
    await expect(readout(page)).toHaveText('The start, 52 stops')
    await addOnCard(page).click()
    await expect(askOnCard(page)).toBeVisible()
    await page.keyboard.press(';')
    await expect(askOnCard(page)).toHaveCount(0)
    await expect(addOnCard(page)).toContainText('Add the first step')
    expect(await arrivals(page)).toEqual([])

    // At a later fork: three steps told, and from the third the work can go several ways.
    for (const asks of [true, false, false]) {
      const told = (await arrivals(page)).length
      await page.keyboard.press('Shift+Digit6')
      if (asks) {
        await expect(rows(page)).toBeFocused()
        await page.keyboard.press('Enter')
      }
      await expect.poll(() => arrivals(page)).toHaveLength(told + 1)
    }
    await expect(card(page).getByTestId('work-count')).toHaveText('3 of 3')
    await addOnCard(page).click()
    await expect(askOnCard(page)).toBeVisible()
    await page.keyboard.press(';')
    await expect(card(page).getByTestId('work-count')).toHaveText('2 of 3')
    await expect(askOnCard(page)).toHaveCount(0)
    await page.keyboard.press("'")
    await expect(card(page).getByTestId('work-count')).toHaveText('3 of 3')
    await addOnCard(page).click()
    await expect(askOnCard(page)).toBeVisible()
    // At the story's last step the key that steps on ends the question all the same.
    await page.keyboard.press("'")
    await expect(askOnCard(page)).toHaveCount(0)
    await expect(hint(page)).toHaveText(STEPPING)
    expect(await arrivals(page)).toHaveLength(3)
  })
}

for (const ui of ['classic', 'simple'] as const) {
  test(`in the ${ui} UI, while the card asks the arrows move among the ways it names and no further: the line never says that the key takes a row the question does not name`, async ({ page }) => {
    await open(page, ui)
    await newStory(page, 'My story')
    await addOnCard(page).click()
    const keyed = askOnCard(page).locator('button:has(.k-kbd)')
    await expect(keyed).toHaveText(/^Slack/)

    // Five times down: the ring stops on the last of the three, on the card, in the rows and in the line.
    for (let down = 0; down < 5; down++) await page.keyboard.press('ArrowDown')
    await expect(keyed).toHaveText(/^Email/)
    await expect(rows(page).getByRole('option', { selected: true })).toContainText('Email')
    await expect(hint(page)).toHaveText('Choose where the work goes: Slack, Teams or Email. Enter takes Email.')
    // Five times up: on the first.
    for (let up = 0; up < 5; up++) await page.keyboard.press('ArrowUp')
    await expect(keyed).toHaveText(/^Slack/)
    await expect(hint(page)).toHaveText('Choose where the work goes: Slack, Teams or Email. Enter takes Slack.')

    // End goes to the last of them, and the key takes what the line names.
    await page.keyboard.press('End')
    await expect(hint(page)).toHaveText('Choose where the work goes: Slack, Teams or Email. Enter takes Email.')
    await page.keyboard.press('Enter')
    await expect.poll(() => arrivals(page)).toEqual(['Email'])
  })
}

test('in the simple UI at 1024 x 640 the line at the foot keeps “Enter takes …” whole at each of the seven forks on the way to Production: where it has no room for the whole question, the list of ways goes first', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 })
  await open(page, 'simple')
  await newStory(page, 'My story')
  const forks: string[] = []
  // The example's main path by the key, to its end: a press that asks is answered by the key the line names.
  while ((await arrivals(page)).length < 14) {
    const told = (await arrivals(page)).length
    await page.keyboard.press('Shift+Digit6')
    const press = await page
      .waitForFunction((before) => {
        if (window.__app.factory.openScenario().steps.length > before) return 'added'
        return document.activeElement?.getAttribute('data-testid') === 'ways-on' ? 'asks' : null
      }, told)
      .then((answer) => answer.jsonValue())
    if (press === 'added') continue
    await expect(hint(page)).toHaveText(/^Choose where the work goes.* Enter takes [^.]+\.$/)
    const line = await hint(page).evaluate((el) => ({ says: el.textContent ?? '', cut: el.scrollWidth > el.clientWidth }))
    expect(line.cut, `fork ${forks.length + 1}: “${line.says}” stands whole in its line`).toBe(false)
    forks.push(line.says)
    await page.keyboard.press('Enter')
    await expect.poll(() => arrivals(page)).toHaveLength(told + 1)
  }
  expect(forks).toHaveLength(7)
  // The three whose whole sentence the line has no room for: the card lists the ways.
  expect(forks[2]).toBe('Choose where the work goes. Enter takes Coding agent.')
  expect(forks[3]).toBe('Choose where the work goes. Enter takes Pull request.')
  expect(forks[6]).toBe('Choose where the work goes. Enter takes Deploy pipeline.')
})
