import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { nodeCount, openApp } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * Building a story has to be plain to a person who is new to the app: where the steps go, where each is
 * explained, and whether a story is the same thing as a scenario. The page itself must make that obvious,
 * with nothing to learn first.
 *
 * A person who was told nothing draws four shapes in a line and builds a story on them, in a window of
 * 1280 x 720, by a real pointer and real keys: the card on the stage offers the first step while the Story tab
 * is not in front; the tab says what a story is, shows the list of steps with one button that adds a step and
 * the line that says what the press will do, and has the box "Caption" right under it; then the story is
 * played and presented. Then the same on a line that ends in a call, and the stories an example ships with.
 *
 * The drawing is made as a person makes one by keys: the list of commands, a shape's name, Enter (the shape
 * lands joined to the one in hand). What the test holds of the story it reads from the document.
 */

test.use({ viewport: { width: 1280, height: 720 } })
test.setTimeout(240_000)

const STORY_IS = 'A story is a scenario told step by step. The scenario says what work arrives; each step is one move of it, or words alone, with a caption.'

/** A new drawing with these shapes in a line, each joined to the one before it; the last stays selected. */
async function drawLine(page: Page, shapes: readonly string[]): Promise<void> {
  await openApp(page, 'mode=2d')
  await page.evaluate(() => window.__app.runCommand('file.new'))
  const nameIsOpen = () => page.evaluate(() => window.__app.useUI.getState().editing !== null)
  for (const [at, shape] of shapes.entries()) {
    await page.keyboard.press('/')
    await page.keyboard.type(shape)
    await page.keyboard.press('Enter')
    // With a shape selected the list's own Return has landed the next one, joined; the first waits in the hand for a second Return.
    await page.waitForFunction((before) => Object.keys(window.__app.useDoc.getState().doc.nodes).length === before + 1 || window.__app.useUI.getState().tool === 'place', at)
    if ((await nodeCount(page)) === at) await page.keyboard.press('Enter')
    await expect.poll(() => nodeCount(page)).toBe(at + 1)
    // The new shape's name is open, and one Return keeps it. A Return more would open the shape's options, which take the next "/" as text.
    await expect.poll(nameIsOpen).toBe(true)
    await page.keyboard.press('Enter')
    await expect.poll(nameIsOpen).toBe(false)
  }
}

interface Link {
  from: string
  to: string
  role: string
}

/** The connectors of the drawing as a run reads them: where each leaves, where it arrives, and what it is. */
const links = (page: Page): Promise<Link[]> =>
  page.evaluate(() => {
    const graph = window.__app.factory.factoryGraph()
    return [...graph.links.values()].map((link: { from: string; to: string; role: string }) => ({ from: graph.stations.get(link.from).label, to: graph.stations.get(link.to).label, role: link.role }))
  })

interface Step {
  /** "Developer > Ephemeral agent"; '' for a step that is only a caption. */
  hop: string
  say: string
}

/** The steps of the scenario in hand, as the document holds them. */
const steps = (page: Page): Promise<Step[]> =>
  page.evaluate(() => {
    const { factory } = window.__app
    const graph = factory.factoryGraph()
    const all = [...graph.links.values()] as Array<{ edgeId: string; from: string; to: string }>
    return factory.openScenario().steps.map((step: { hops: Array<{ edge: string }>; say: string }) => ({
      hop: step.hops
        .map((hop) => {
          const link = all.find((one) => one.edgeId === hop.edge)
          return link ? `${graph.stations.get(link.from).label} > ${graph.stations.get(link.to).label}` : '?'
        })
        .join(' + '),
      say: step.say,
    }))
  })

const tab = (page: Page) => page.getByTestId('story-tab')
const card = (page: Page) => page.getByTestId('work-card')
const addInTab = (page: Page) => page.locator('[data-story-place="add"]')
const addLine = (page: Page) => page.getByTestId('add-step-line')
const captionBox = (page: Page) => page.locator('[data-story-place="caption"]')
const rowTitles = (page: Page) => page.locator('.story-steps__list [role="option"] .story-steps__title').allTextContents()
/** The words under the drawing, as the stage is told to draw them. */
const underDrawing = (page: Page) => page.evaluate(() => window.__app.factory.useRun.getState().caption?.text ?? null)
const sidePanel = (page: Page) => page.evaluate(() => window.__app.useUI.getState().sidePanel)
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
/** A press on the tab of the view Story, in the strip over the drawing. */
const openStory = (page: Page) => page.getByTestId('factory-strip').getByRole('tab', { name: 'Story' }).click()

/** True when an element lies whole inside the side panel as it stands, unrolled. */
async function wholeInPanel(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((selector) => {
    const el = document.querySelector(selector)
    const panel = document.querySelector('.app__side')
    if (!el || !panel) return false
    const box = el.getBoundingClientRect()
    const room = panel.getBoundingClientRect()
    return box.height > 0 && box.top >= room.top && box.bottom <= room.bottom
  }, selector)
}

test("a newcomer's questions: where the steps go, where they are explained, and what a story is, on a line of four shapes", async ({ page }) => {
  await drawLine(page, ['developer', 'ephemeral agent', 'agent step', 'pull request'])
  // Every connector of this drawing is a hand-off, and no shape of it is a source.
  expect(await links(page)).toEqual([
    { from: 'Developer', to: 'Ephemeral agent', role: 'flow' },
    { from: 'Ephemeral agent', to: 'Agent step', role: 'flow' },
    { from: 'Agent step', to: 'Pull request', role: 'flow' },
  ])

  // T0, the tab not in front. First with the Agent tab in front, then the view Story.
  await page.locator('.app__side [role="tab"]', { hasText: 'Agent' }).click()
  await openStory(page)
  await expect(card(page)).toBeVisible()
  expect(await sidePanel(page)).toBe('agent')
  await expect(card(page).getByTestId('work-count')).toHaveText('No steps yet.')
  const first = card(page).locator('button.k-btn').first()
  await expect(first).toContainText('Add the first step')
  await first.click()
  await expect.poll(() => steps(page)).toHaveLength(1)
  expect(await sidePanel(page)).toBe('view')
  await expect(tab(page)).toBeVisible()
  expect(await rowTitles(page)).toHaveLength(1)
  await undo(page)
  await expect.poll(() => steps(page)).toHaveLength(0)

  // Then with the side panel put away: the card is the door, and the press brings the panel back with the tab in front.
  await page.locator('.app__side [data-command="view.panel.side"]').click()
  await expect(tab(page)).toBeHidden()
  await expect(card(page).locator('button.k-btn').first()).toContainText('Add the first step')
  await card(page).locator('button.k-btn').first().click()
  await expect.poll(() => steps(page)).toHaveLength(1)
  await expect(tab(page)).toBeVisible()
  expect(await rowTitles(page)).toHaveLength(1)
  await undo(page)
  await expect.poll(() => steps(page)).toHaveLength(0)

  // T1, where the steps go: without rolling the panel, top to bottom.
  await expect(tab(page).locator('.story-notice__say')).toContainText('Nothing starts work')
  await expect(tab(page).getByTestId('story-is')).toHaveText(STORY_IS)
  await expect(tab(page).locator('.story-steps .story-count').first()).toHaveText('0')
  await expect(tab(page).locator('.story-steps')).toContainText('No steps yet.')
  await expect(addInTab(page)).toContainText('Add the first step')
  await expect(addInTab(page)).toContainText('Shift')
  await expect(addInTab(page)).toHaveClass(/k-btn--primary/)
  await expect(addLine(page)).toContainText('The work starts at Developer. This step moves it to Ephemeral agent.')
  await expect(addLine(page).getByRole('button', { name: 'Start elsewhere' })).toBeVisible()
  for (const part of ['.story-notice', '[data-testid="story-is"]', '[data-story-place="add"]', '[data-testid="add-step-line"]', '.story-doors [data-command="scenario.fromHere"]', '.story-doors [data-command="story.record"]']) {
    expect(await wholeInPanel(page, part), part).toBe(true)
  }
  // "the lead" is in no sentence a person meets: the tab's, the stage card's, the status bar's.
  for (const words of [await tab(page).innerText(), await card(page).innerText(), await page.locator('.chrome-status').innerText()]) {
    expect(words).not.toMatch(/the lead\b/i)
  }

  await addInTab(page).click()
  await expect.poll(() => steps(page)).toHaveLength(1)
  expect((await steps(page))[0].hop).toBe('Developer > Ephemeral agent')
  expect(await rowTitles(page)).toHaveLength(1)
  await expect.poll(() => underDrawing(page)).toBe((await steps(page))[0].say)
  await expect(addInTab(page)).toContainText('Add a step')
  await expect(addLine(page)).toHaveText('The work is at Ephemeral agent. This step moves it to Agent step.')

  // The story should begin elsewhere: "Start elsewhere" leads to "Starts at".
  await undo(page)
  await expect.poll(() => steps(page)).toHaveLength(0)
  const startElsewhere = async (shape: string | RegExp): Promise<void> => {
    await addLine(page).getByRole('button', { name: 'Start elsewhere' }).click()
    const startsAt = tab(page).locator('.story-head__start')
    await expect(startsAt).toBeVisible()
    await expect(startsAt).toBeFocused()
    await page.keyboard.press('Enter')
    await page.getByRole('option', { name: shape }).click()
  }
  await startElsewhere('Agent step')
  await expect(addLine(page)).toContainText('The work starts at Agent step. This step moves it to Pull request.')
  // The keyboard is the stage's again: the key adds the first step from the new start.
  await page.keyboard.press('Shift+Digit6')
  await expect.poll(async () => (await steps(page)).map((step) => step.hop)).toEqual(['Agent step > Pull request'])
  await undo(page)
  await expect.poll(() => steps(page)).toHaveLength(0)
  await startElsewhere(/^Developer/)
  await expect(addLine(page)).toContainText('The work starts at Developer. This step moves it to Ephemeral agent.')
  await addInTab(page).click()
  await expect.poll(() => steps(page)).toHaveLength(1)

  // T2, where they are explained: "Caption", first under the list.
  const written = (await steps(page))[0].say
  await expect(tab(page).locator('.story-step .k-section__title')).toHaveText('Step 1 of 1')
  await expect(tab(page).locator('.story-step .k-field').first().locator('.k-field__label')).toContainText('Caption')
  await expect(captionBox(page)).toHaveValue(written)
  await expect(tab(page).locator('.story-step__caption .k-field__hint')).toContainText('Shown under the drawing at this step.')
  for (const part of ['.story-steps__row[aria-selected="true"]', '[data-story-place="add"]', '[data-story-place="caption"]']) expect(await wholeInPanel(page, part), part).toBe(true)
  await tab(page).locator('.story-step__caption [data-command="story.caption"]').click()
  await expect(captionBox(page)).toBeFocused()
  expect(await captionBox(page).evaluate((box: HTMLTextAreaElement) => [box.selectionStart, box.selectionEnd])).toEqual([0, written.length])
  await page.keyboard.type('A developer writes what should change')
  await expect.poll(() => underDrawing(page)).toBe('A developer writes what should change')
  expect(await rowTitles(page)).toEqual(['A developer writes what…'])
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await steps(page))[0].say).toBe('A developer writes what should change')
  await expect(captionBox(page)).not.toBeFocused()
  // A plain click puts the cursor where it was clicked and selects nothing.
  await captionBox(page).click()
  expect(await captionBox(page).evaluate((box: HTMLTextAreaElement) => box.selectionStart === box.selectionEnd)).toBe(true)
  await page.keyboard.press('Escape')

  // T3, more: the key walks the line, and at its end adds a step that is only a caption.
  await page.keyboard.press('Shift+Digit6')
  await expect.poll(() => steps(page)).toHaveLength(2)
  await page.keyboard.press('Shift+Digit6')
  await expect.poll(() => steps(page)).toHaveLength(3)
  expect((await steps(page)).map((step) => step.hop)).toEqual(['Developer > Ephemeral agent', 'Ephemeral agent > Agent step', 'Agent step > Pull request'])
  await expect(addLine(page)).toHaveText('No connector leads on from Pull request. This step is words alone.')
  await page.keyboard.press('Shift+Digit6')
  await expect.poll(() => steps(page)).toHaveLength(4)
  await expect(captionBox(page)).toBeFocused()
  await page.keyboard.type('And there it waits for a review')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await steps(page))[3]).toEqual({ hop: '', say: 'And there it waits for a review' })
  expect(await rowTitles(page)).toHaveLength(4)

  // T4, tell it: the opening words at the start, then the four captions in their order.
  await page.locator('[data-testid="playback-bar"] [data-command="run.restart"]').click()
  await expect(tab(page).locator('.story-step .k-section__title')).toHaveText('The start')
  const opening = tab(page).locator('.story-step .k-field').first()
  await expect(opening.locator('.k-field__label')).toHaveText('Opening words')
  await opening.locator('textarea').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('One change, from a developer to a pull request')
  // As typed, before Enter: the words stand under the drawing, and the document still holds the old ones.
  await expect.poll(() => underDrawing(page)).toBe('One change, from a developer to a pull request')
  expect(await page.evaluate(() => window.__app.factory.openScenario().about)).not.toBe('One change, from a developer to a pull request')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().about)).toBe('One change, from a developer to a pull request')
  await expect.poll(() => underDrawing(page)).toBe('One change, from a developer to a pull request')
  // Escape drops what is typed: the document's words stand under the drawing again.
  await opening.locator('textarea').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Words that are dropped')
  await expect.poll(() => underDrawing(page)).toBe('Words that are dropped')
  await page.keyboard.press('Escape')
  await expect.poll(() => underDrawing(page)).toBe('One change, from a developer to a pull request')
  expect(await page.evaluate(() => window.__app.factory.openScenario().about)).toBe('One change, from a developer to a pull request')
  const told = (await steps(page)).map((step) => step.say)
  await page.evaluate(() => {
    const seen: string[] = []
    const { useRun } = window.__app.factory
    const note = (): void => {
      const text = useRun.getState().caption?.text
      if (text && seen[seen.length - 1] !== text) seen.push(text)
    }
    note()
    useRun.subscribe(note)
    ;(window as unknown as { storySeen: string[] }).storySeen = seen
  })
  await page.locator('[data-command="run.toggle"]').first().click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { storySeen: string[] }).storySeen.slice(0, 5)), { timeout: 120_000 }).toEqual(['One change, from a developer to a pull request', ...told])

  // Present, and out again.
  await page.locator('[data-command="factory.present"]').first().click()
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().presenting)).toBe(true)
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().presenting)).toBe(false)
  // And the page still says what a story is.
  await expect(tab(page).getByTestId('story-is')).toHaveText(STORY_IS)

  // T5, order and delete: the row in hand wears its three buttons, and it is moved and deleted where it stands.
  // Step 2 after step 3 is a step that cannot happen, and so is step 3 with step 2 gone: the tab opens "Problems"
  // for either and must not roll the list away from under the pointer to show it.
  const list = tab(page).locator('.story-steps__list')
  const order = (await steps(page)).map((step) => step.say)
  const row = (n: number) => list.locator('[role="option"]').nth(n - 1)
  const deed = (command: string) => list.locator(`[aria-selected="true"] [data-command="${command}"]`)
  const listTop = async () => Math.round((await list.boundingBox())?.y ?? Number.NaN)
  /** After an Undo the run is worked out again: the rows are the story's own again once the list is no longer dimmed. */
  const back = async (): Promise<void> => {
    await undo(page)
    await expect.poll(async () => (await steps(page)).map((step) => step.say)).toEqual(order)
    await expect(list.locator('[role="option"]')).toHaveCount(order.length)
    await expect(tab(page).locator('.story-steps.is-stale')).toHaveCount(0)
  }
  await page.evaluate(() => void (document.querySelector('[data-testid="view-panel"]') as HTMLElement).scrollTo(0, 0))
  await row(2).click()
  await expect(row(2)).toHaveAttribute('aria-selected', 'true')
  const stood = await listTop()
  const keys = { 'story.stepEarlier': 'Alt+Up', 'story.stepLater': 'Alt+Down', 'story.deleteStep': 'Delete' }
  for (const [command, key] of Object.entries(keys)) {
    const title = await page.evaluate((id) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === id)!.title, command)
    await expect(deed(command)).toHaveAccessibleName(`${title} (${key} in the list)`)
  }
  await deed('story.stepLater').click()
  await expect.poll(async () => (await steps(page)).map((step) => step.say)).toEqual([order[0], order[2], order[1], order[3]])
  await expect(row(3)).toHaveAttribute('aria-selected', 'true')
  await expect(tab(page).locator('.story-problems')).toBeVisible()
  expect(await listTop()).toBe(stood)
  expect(await wholeInPanel(page, '.story-steps__list')).toBe(true)
  await back()

  await row(2).click()
  await deed('story.deleteStep').click()
  await expect.poll(async () => (await steps(page)).map((step) => step.say)).toEqual([order[0], order[2], order[3]])
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message))).toContainEqual(expect.stringMatching(/^Deleted step 2\. .+ brings it back\.$/))
  await expect(tab(page).locator('.story-problems')).toBeVisible()
  expect(await listTop()).toBe(stood)
  await back()

  // A row that is clicked keeps the keyboard in the list: the key its tip names takes the ROW, never the shape
  // that is still selected in the drawing, and one Undo brings the step back.
  const drawn = () => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)
  expect(await page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.length)).toBe(1)
  await row(2).click()
  await expect(list).toBeFocused()
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await steps(page)).map((step) => step.say)).toEqual([order[0], order[2], order[3]])
  expect(await drawn()).toBe(4)
  await back()
  await row(2).click()
  await page.keyboard.press('Alt+ArrowDown')
  await expect.poll(async () => (await steps(page)).map((step) => step.say)).toEqual([order[0], order[2], order[1], order[3]])
  await back()
  // Escape hands the keyboard back to the stage.
  await row(2).click()
  await page.keyboard.press('Escape')
  await expect(list).not.toBeFocused()
})

test('after a click on a row every key but the list\'s own is the app\'s, and a delete says the number the row wears', async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&view=story&mode=2d')
  const list = tab(page).locator('.story-steps__list')
  const sixth = list.locator('[role="option"]:not([data-folded])').nth(5)
  const view = () => page.evaluate(() => window.__app.useUI.getState().viewMode)
  const where = () => page.evaluate(() => JSON.stringify(Object.values(window.__app.useDoc.getState().doc.nodes).map((node) => (node as { position: unknown }).position)))
  const undoSteps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)
  // A step before the sixth row is told with the one before it: the row's number is lower than its step's place.
  await expect(sixth.locator('.story-steps__number')).toHaveText('6')
  expect(await sixth.evaluate((row) => Number((row as HTMLElement).dataset.row))).toBeGreaterThan(5)

  // A shape selected on the stage, then a pointer's click on the row: the list holds the keyboard.
  await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const tools = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === 'Tools')
    useUI.getState().select({ nodeIds: [tools!.id], edgeIds: [] })
  })
  await sixth.click()
  await expect(list).toBeFocused()
  await expect(tab(page).locator('.story-step .k-section__title')).toHaveText('Step 6 of 10')

  // The digits are the views', as the app says when the example opens: the story stays on its step.
  await page.keyboard.press('3')
  await expect.poll(view).toBe('3d')
  await page.keyboard.press('2')
  await expect.poll(view).toBe('2d')
  await expect(tab(page).locator('.story-step .k-section__title')).toHaveText('Step 6 of 10')
  // An arrow to the side nudges the selected shape, as one undo step.
  const stood = await where()
  await page.keyboard.press('ArrowRight')
  await expect.poll(where).not.toBe(stood)
  expect(await undoSteps()).toBe(1)
  await undo(page)
  await expect.poll(where).toBe(stood)

  // The list still holds the keyboard: Down walks to the next step, Up comes back, Delete takes the row.
  await expect(list).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(tab(page).locator('.story-step .k-section__title')).toHaveText('Step 7 of 10')
  await page.keyboard.press('ArrowUp')
  await expect(tab(page).locator('.story-step .k-section__title')).toHaveText('Step 6 of 10')
  const shapes = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)
  await page.keyboard.press('Delete')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message))).toContainEqual(expect.stringMatching(/^Deleted step 6\. .+ brings it back\.$/))
  await expect(tab(page).locator('.story-step .k-section__title')).toHaveText('Step 6 of 9')
  expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)).toBe(shapes)
})

test('a line that ends in a call: the press makes the call once, then adds words alone, and the call stays a row to choose', async ({ page }) => {
  await drawLine(page, ['developer', 'ephemeral agent', 'agent step', 'slack'])
  expect((await links(page)).map((link) => link.role)).toEqual(['flow', 'flow', 'call'])
  await openStory(page)
  await expect(addInTab(page)).toBeVisible()
  for (const count of [1, 2]) {
    await page.keyboard.press('Shift+Digit6')
    await expect.poll(() => steps(page)).toHaveLength(count)
  }
  // The work is at Agent step, and Slack, which it calls, is still selected.
  await expect(addLine(page)).toHaveText('This step has Agent step call Slack. The work stays at Agent step.')
  await page.keyboard.press('Shift+Digit6')
  await expect.poll(() => steps(page)).toHaveLength(3)
  expect((await steps(page))[2].hop).toBe('Agent step > Slack')
  await expect(addLine(page)).toHaveText('Nothing else leads on from Agent step. This step is words alone.')
  await expect(tab(page).getByTestId('ways-on')).toContainText('You can also choose:')
  await expect(tab(page).getByTestId('ways-on').getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Shift+Digit6')
  await expect.poll(() => steps(page)).toHaveLength(4)
  // Never the same call twice by a press: the fourth step is a caption alone.
  expect((await steps(page))[3].hop).toBe('')
  await expect(captionBox(page)).toBeFocused()
})

test('what was there: the stories of "Ticket to merged pull request" open and tell as they are stored', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&view=story&mode=2d')
  const stored = await page.evaluate(() =>
    (window.__app.useDoc.getState().doc.factory?.scenarios ?? [])
      .filter((scenario: { steps: unknown[] }) => scenario.steps.length > 0)
      .map((scenario: { id: string; name: string; steps: Array<{ say: string; hops: unknown[] }> }) => ({ id: scenario.id, name: scenario.name, steps: scenario.steps.map((step) => ({ say: step.say, moves: step.hops.length > 0 })) })),
  )
  expect(stored.length).toBeGreaterThanOrEqual(2)
  const before = await page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc.factory))
  // The page can stand before the run's store has loaded: a story is picked through it.
  await page.waitForFunction(() => !!window.__app.factory?.useRun)
  for (const story of stored) {
    await page.evaluate((id) => window.__app.factory.useRun.getState().pickScenario?.(id) ?? window.__app.useUI.getState().setScenario?.(id), story.id)
    await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().id)).toBe(story.id)
    await expect(tab(page).getByTestId('story-is')).toHaveText(STORY_IS)
    // One numbered row for each step told by itself; a step with no caption of its own is told with the one before.
    const stops = story.steps.filter((step: { say: string; moves: boolean }) => !(step.moves && step.say.trim() === ''))
    await expect(tab(page).locator('.story-steps__list [role="option"]:not([data-folded])')).toHaveCount(stops.length)
    await expect(addInTab(page)).toContainText('Add a step')
    // Stepped from the start to the end with the key, each stop puts its stored caption under the drawing.
    await page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })
    for (const stop of stops) {
      await page.keyboard.press("'")
      await expect.poll(() => underDrawing(page)).toBe(stop.say)
    }
  }
  expect(await page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc.factory))).toBe(before)
})

test('the row that keeps the path shows its key only while nothing is selected, and one line under the doors starts the tutorial that builds a story', async ({ page, context }) => {
  await drawLine(page, ['developer', 'ephemeral agent', 'agent step', 'pull request'])
  await openStory(page)
  const caps = (within: Locator) => within.locator('[data-command="scenario.fromHere"] .k-kbd__key').allTextContents()
  // The last shape drawn is still selected: pressed now, the key would make a scenario from that shape.
  expect(await page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.length)).toBe(1)
  await expect(card(page).locator('[data-command="scenario.fromHere"]')).toBeVisible()
  expect(await caps(card(page))).toEqual([])
  expect(await caps(tab(page))).toEqual([])
  await page.keyboard.press('Escape')
  await expect.poll(() => caps(card(page))).toEqual(['Shift', '7'])
  expect(await caps(tab(page))).toEqual(['Shift', '7'])

  // The tutorial: one quiet line under the doors, in the command's own words, whole in the panel unrolled.
  const lesson = '.story-doors [data-command="help.tutorial.storyBuild"]'
  await expect(tab(page).locator(lesson)).toHaveText('Show me how: the tutorial “Build a story”')
  expect(await wholeInPanel(page, lesson)).toBe(true)
  // This tab holds a person's drawing, so the tutorial opens in a tab beside it; there its card says what to
  // do, and the line is not drawn.
  const [beside] = await Promise.all([context.waitForEvent('page'), tab(page).locator(lesson).click()])
  // A page that loads anew gets the time a load may take, as `openApp` gives it: on a busy machine the app is not
  // up within the five seconds an expectation waits.
  await beside.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await expect(beside.locator('[data-tutorial-card="storyBuild"] [data-tutorial-count]')).toHaveText('1 of 6')
  await expect(beside.locator('[data-story-place="add"]')).toBeVisible()
  await expect(beside.locator(lesson)).toHaveCount(0)
  expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)).toBe(4)
})

test('the tutorial that builds a story after an Undo at each task, the whole path kept and a step deleted: the card says what is gone and how it comes back, or the task goes on as it says', async ({ page }) => {
  await openApp(page, 'tutorial=storyBuild')
  const lesson = page.locator('[data-tutorial-card="storyBuild"]')
  const count = lesson.locator('[data-tutorial-count]')
  const tick = lesson.locator('[data-tutorial-then]')
  const amiss = lesson.locator('[data-tutorial-note="amiss"]')
  const putBack = lesson.locator('[data-tutorial-button="putBack"]')
  const redo = () => page.keyboard.press('ControlOrMeta+Shift+z')
  const told = async () => (await steps(page)).map((step) => step.hop)
  const TO_AGENT = 'Ticket > Agent'
  const TO_REVIEW = 'Agent > Review'

  // Task 1, by its key, once the practice drawing is up and the card stands by the ringed button.
  await expect(count).toHaveText('1 of 6')
  await expect(lesson).toHaveAttribute('data-phase', 'task')
  await expect(lesson).toHaveAttribute('data-placed', '')
  await expect(addInTab(page)).toBeVisible()
  await expect.poll(async () => (await links(page)).length).toBe(3)
  await page.keyboard.press('Shift+Digit6')
  await expect(count).toHaveText('2 of 6')
  await expect(tick).toContainText('Step 1 is in the list')

  // Task 2, one Undo (the key the card teaches at the next task): step 1 is gone, and the card says so beside its tick.
  await undo(page)
  await expect(amiss).toHaveText('The story is not the one step to Agent. “Put it back” makes that step again: your own words and scenarios are removed.')
  await expect(putBack).toBeVisible()
  expect(await told()).toEqual([])
  // Doing what the sentence says all the same keeps the whole path (the caption's key with no step): still said.
  await page.keyboard.press('Shift+KeyQ')
  await page.keyboard.type('Mine')
  await page.keyboard.press('Enter')
  await expect.poll(told).toEqual([TO_AGENT, TO_REVIEW])
  await expect(amiss).toContainText('“Put it back”')
  await expect(count).toHaveText('2 of 6')
  // The way back the card names.
  await putBack.click()
  await expect.poll(told).toEqual([TO_AGENT])
  await expect(amiss).toHaveCount(0)
  // What the note named is gone: the step is made again in the app's words, and the person's are not there.
  expect((await steps(page)).map((step) => step.say)).not.toContain('Mine')
  // The putting back is over when the card is at its task again: a press that comes while the drawing is still
  // being put back is done and then taken back by the tutorials' engine, which puts the drawing back once more.
  await expect(lesson).toHaveAttribute('data-phase', 'task')
  // A step deleted by the cross on its row (drawn once the pointer is over the list) is said the same; added again
  // by its key, it is the step the task writes on, under whatever id.
  const row = page.locator('.story-steps__list [role="option"]').first()
  await row.hover()
  await row.getByRole('button', { name: /^Delete this step/ }).click()
  await expect(amiss).toBeVisible()
  expect(await told()).toEqual([])
  await page.keyboard.press('Shift+Digit6')
  await expect(amiss).toHaveCount(0)
  expect(await told()).toEqual([TO_AGENT])
  await page.keyboard.press('Shift+KeyQ')
  await page.keyboard.type('An agent takes it')
  await page.keyboard.press('Enter')
  await expect(count).toHaveText('3 of 6')

  // Task 3: one Undo takes the words back and the ticked line is still true; a second takes the step, and that is said.
  await undo(page)
  await expect.poll(async () => (await steps(page)).map((step) => step.say)).not.toContain('An agent takes it')
  await expect(tick).toHaveText('The step’s caption stands under the drawing and on its row.')
  await expect(amiss).toHaveCount(0)
  await undo(page)
  await expect(amiss).toContainText('“Put it back”')
  await redo()
  await redo()
  await expect(amiss).toHaveCount(0)
  expect((await steps(page)).map((step) => step.say)).toEqual(['An agent takes it'])
  const marked = () => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.map((id: string) => window.__app.useDoc.getState().doc.nodes[id]?.label))
  for (let presses = 0; presses < 6 && (await marked()).join() !== 'Review'; presses++) await page.keyboard.press('Tab')
  expect(await marked()).toEqual(['Review'])
  await page.keyboard.press('Shift+Digit6')
  await expect(count).toHaveText('4 of 6')

  // Task 4: an Undo takes the step to Review; Redo brings it back, and the last words are typed straight after the key.
  await expect(lesson.locator('[data-tutorial-say]')).toContainText('this step is words alone')
  await undo(page)
  await expect(amiss).toContainText('This task adds one step of words alone.')
  await redo()
  await expect(amiss).toHaveCount(0)
  await page.keyboard.press('Shift+Digit6')
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA')
  await page.keyboard.type('The review is done')
  await page.keyboard.press('Enter')
  await expect(count).toHaveText('5 of 6')
  await expect(tick).toContainText('With the pointer over the list, the row in hand shows arrows')

  // Task 5: an Undo takes the last words, and nothing is amiss: the task asks only to play and stop a story that has a step.
  await undo(page)
  await expect(amiss).toHaveCount(0)
  // Every step deleted by the cross the ticked line teaches (it is on the row in hand): a story of none is said, with the way back.
  const cross = page.locator('.story-steps__list').getByRole('button', { name: /^Delete this step/ })
  await page.locator('.story-steps__list [role="option"]').first().hover()
  for (const left of [2, 1]) {
    await cross.click()
    await expect.poll(async () => (await steps(page)).length).toBe(left)
    await expect(amiss).toHaveCount(0)
  }
  await cross.click()
  await expect(amiss).toHaveText('The steps built here are not in hand. “Put it back” builds the story again: your own words and scenarios are removed.')
  expect(await told()).toEqual([])
  await putBack.click()
  await expect.poll(async () => (await steps(page)).length).toBe(3)
  await expect(amiss).toHaveCount(0)
  await expect(lesson).toHaveAttribute('data-phase', 'task')
  await expect(count).toHaveText('5 of 6')
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => page.evaluate(() => window.__app.factory.useRun.getState().playing)).toBe(true)
  await page.keyboard.press(PLAY_KEY)
  await expect(count).toHaveText('6 of 6')
  expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)).toBe(4)
})
