import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, edgeCount, lastNodeIds, nodeCount, nodePosition, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * The phases' bar on the stage (a factory as it is and as it is to be, in phases: a slider of the phases
 * and a roadmap view): a drawing gets phases with no key, the bar shows the drawing as of each, shapes are given
 * a phase several at once, and what is drawn while a phase is in hand comes in with it. At 1280 x 720 with a
 * real pointer and real keys; the drawing is read from the app, the bar and the messages from the page.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The example in Build, where it opens with all phases at once. */
const IN_BUILD = 'sample=ticket-in-three-phases&mode=2d'
/** The example in the view Phases, where the bar stands. */
const EXAMPLE = `${IN_BUILD}&view=phases`
const bar = (page: Page) => page.getByTestId('phase-bar')
/** Everything phases ever drew over the stage: the bar's band, the bar, the chip of the other views, the plate before a room. */
const overStage = (page: Page) => page.locator('.ph-band, [data-testid="phase-bar"], [data-testid="phases-chip"], [data-testid="phase-plate"]')
const tab = (page: Page, name: string) => page.locator('.factory-tabs [role="tab"]', { hasText: new RegExp(`^${name}$`) })
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
/** One of the two rows of the options, "Comes in with" or "Gone from", set to a phase by its name: a press on the field, a press on the name. */
async function setInOptions(page: Page, row: 'comes-in' | 'gone-from', name: string): Promise<void> {
  await page.locator(`.side .ph-mark-${row}`).getByRole('combobox').click()
  await page.getByRole('option', { name, exact: true }).click()
}
const phase = (page: Page, name: string) => bar(page).getByRole('radio', { name, exact: true })

interface Stage {
  phases: string[]
  inHand: string | null
  shown: number | null
  gone: number
  selected: number
  view: string
}

const stage = (page: Page): Promise<Stage> =>
  page.evaluate(() => {
    const ui = window.__app.useUI.getState() as unknown as {
      phaseAt: string | null
      phaseHolds: { gone: string[] } | null
      shownNodeIds: string[] | null
      selection: { nodeIds: string[]; edgeIds: string[] }
      factoryView: string
    }
    const phases = (window.__app.useDoc.getState().doc as unknown as { phases?: Array<{ id: string; name: string }> }).phases ?? []
    return {
      phases: phases.map((one) => one.name),
      inHand: phases.find((one) => one.id === ui.phaseAt)?.name ?? null,
      shown: ui.shownNodeIds?.length ?? null,
      gone: ui.phaseHolds?.gone.length ?? 0,
      selected: ui.selection.nodeIds.length + ui.selection.edgeIds.length,
      view: ui.factoryView,
    }
  })

const drawing = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))

/** What the stage draws, by the page's own account: the shapes it shows and the connectors between them that are not gone, by id. */
const picture = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const ui = window.__app.useUI.getState() as unknown as { shownNodeIds: string[] | null; phaseHolds: { gone: string[] } | null }
    const doc = window.__app.useDoc.getState().doc as unknown as { nodes: Record<string, unknown>; edges: Record<string, { id: string; source: { nodeId: string }; target: { nodeId: string } }> }
    const shown = new Set(ui.shownNodeIds ?? Object.keys(doc.nodes))
    const gone = new Set(ui.phaseHolds?.gone ?? [])
    const connectors = Object.values(doc.edges).filter((edge) => shown.has(edge.source.nodeId) && shown.has(edge.target.nodeId) && !gone.has(edge.id))
    return [...shown, ...connectors.map((edge) => edge.id)].sort()
  })
const toasts = (page: Page) => page.evaluate(() => (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))
const markOf = (page: Page, id: string, kind: 'nodes' | 'edges' = 'nodes') =>
  page.evaluate(([itemId, where]) => (window.__app.useDoc.getState().doc as unknown as Record<string, Record<string, { phase?: string; until?: string }>>)[where][itemId]?.phase ?? null, [id, kind] as const)

/** The phase a shape is gone from, as the file has it: its id, or null where it stays. */
const goneFromOf = (page: Page, id: string) => page.evaluate((nodeId) => (window.__app.useDoc.getState().doc as unknown as { nodes: Record<string, { until?: string }> }).nodes[nodeId]?.until ?? null, id)
/** Whether a shape is drawn on the stage as of the phase in hand. */
const drawn = (page: Page, id: string) => page.evaluate((nodeId) => (window.__app.useUI.getState() as unknown as { shownNodeIds: string[] }).shownNodeIds.includes(nodeId), id)

/** The connector that leads from one shape to another, as the file has it: its id, or '' where there is none. */
const connectorBetween = (page: Page, from: string, to: string) =>
  page.evaluate(
    ([source, target]) => Object.values(window.__app.useDoc.getState().doc.edges as Record<string, { id: string; source: { nodeId: string }; target: { nodeId: string } }>).find((edge) => edge.source.nodeId === source && edge.target.nodeId === target)?.id ?? '',
    [from, to] as const,
  )

/** Runs a command from the list of commands by what a person types. */
async function typed(page: Page, words: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(words)
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
}

test('a drawing with no phases has no bar; Factory, Views, "Phases view" opens the view, the button on its card makes two, and one undo takes both back', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  await expect(bar(page)).toHaveCount(0)
  const before = await drawing(page)

  await page.locator('[data-menu="factory"]').click()
  await page.getByRole('menuitem', { name: 'Views', exact: true }).click()
  await page.locator('[data-menu-command="factory.view.phases"]').click()
  await expect(bar(page)).toHaveCount(0)
  await page.getByTestId('phases-card').getByRole('button', { name: 'Add phases to this drawing' }).click()
  await expect(bar(page)).toBeVisible()
  expect(await stage(page)).toMatchObject({ phases: ['Today', 'Next'], inHand: 'Next', view: 'phases' })
  await expect(page.getByTestId('phase-card')).toContainText('Everything drawn so far is in “Today”. What you draw now comes in with “Next”. Select shapes and choose “Comes in with” to move them.')

  // The same command on a drawing that has phases, by its name there: none is made, and the keyboard is on the bar.
  await typed(page, 'Choose a phase with the arrow keys')
  expect((await stage(page)).phases).toEqual(['Today', 'Next'])
  await expect(phase(page, 'Next')).toBeFocused()

  // Escape gives the keyboard back to the stage; then ONE undo takes both phases and the bar away.
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(bar(page)).toHaveCount(0)
  expect(await drawing(page)).toBe(before)
  expect(errors).toEqual([])
})

test('the list of commands makes phases too: typed in Build it ends in the view Phases, and back in Build the window stands with the same phase in hand', async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  await typed(page, 'Add phases to this drawing')
  await expect(bar(page)).toBeVisible()
  expect(await stage(page)).toMatchObject({ phases: ['Today', 'Next'], inHand: 'Next', view: 'phases' })

  await tab(page, 'Build').click()
  await expect(bar(page)).toBeVisible()
  await expect(phase(page, 'Next')).toHaveAttribute('aria-checked', 'true')
  expect(await stage(page)).toMatchObject({ view: 'build', inHand: 'Next' })
})

test('pressing Today, Pilot, Scale shows the drawing as of each; the keys move the phase while the bar has the keyboard', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, EXAMPLE)
  await expect(bar(page)).toBeVisible()
  expect(await stage(page)).toMatchObject({ phases: ['Today', 'Pilot', 'Scale'], inHand: null, shown: null })

  await phase(page, 'Today').click()
  expect(await stage(page)).toMatchObject({ inHand: 'Today', shown: 5, gone: 0 })
  await expect(page.getByTestId('phase-news')).toHaveText('Today: 5 shapes and 4 connectors')
  await phase(page, 'Pilot').click()
  // The reviewer agent has come in, and the connector Build to Review is gone though both its ends stay.
  expect(await stage(page)).toMatchObject({ inHand: 'Pilot', shown: 6, gone: 1 })
  // The press took the story that can be told as of Pilot with it: nothing reads as a factory that will not run.
  await expect(page.getByTestId('phase-story')).toHaveCount(0)
  await expect(page.getByTestId('run-chip')).not.toContainText('will not run')
  // A person takes the first story back (the one told as of Today) while Pilot stays: the bar says so, and one press beside the line takes the one that fits.
  await page.evaluate(() => {
    const stories = (window.__app.useDoc.getState().doc as unknown as { factory: { scenarios: Array<{ id: string; name: string }> } }).factory.scenarios
    const ui = window.__app.useUI.getState() as unknown as { setScenario: (id: string) => void }
    ui.setScenario(stories.find((story) => story.name === 'A ticket, from the board to production')!.id)
  })
  await expect(page.getByTestId('phase-story')).toContainText('has steps that cannot happen in “Pilot”. “Pilot: a reviewer agent reads it first” fits.')
  await expect(page.getByTestId('run-chip')).toContainText('will not run')
  await page.getByTestId('phase-story-fits').click()
  await expect(page.getByTestId('phase-story')).toHaveCount(0)
  await expect(page.getByTestId('run-chip')).not.toContainText('will not run')

  // Keys only: "Next phase" from the list puts the keyboard on the bar, and the arrows go on from there.
  await page.getByTestId('phase-all').click()
  await page.mouse.click(700, 560)
  await typed(page, 'Next phase')
  await expect(phase(page, 'Today')).toBeFocused()
  for (const [key, name] of [['ArrowRight', 'Pilot'], ['ArrowRight', 'Scale'], ['Home', 'Today'], ['End', 'Scale']] as const) {
    await page.keyboard.press(key)
    expect((await stage(page)).inHand, key).toBe(name)
    await expect(phase(page, name)).toBeFocused()
  }
  // Escape gives the keyboard back and never puts the phase away, however often it is pressed.
  for (let press = 0; press < 3; press += 1) await page.keyboard.press('Escape')
  expect(await stage(page)).toMatchObject({ inHand: 'Scale', shown: 6 })
  await expect(phase(page, 'Scale')).not.toBeFocused()
})

test('two selected shapes come in with a phase by one choice: they leave the stage and the selection, and one undo brings both back', async ({ page }) => {
  await openApp(page, EXAMPLE)
  await phase(page, 'Today').click()
  // The view takes the phase's own fit and glides to it: a place is read when it has come to rest.
  await viewAtRest(page)
  const ticket = await shapeOnPage(page, 'n_ticket')
  const build = await shapeOnPage(page, 'n_build')
  await page.mouse.click(ticket.x, ticket.y)
  await page.keyboard.down('Shift')
  await page.mouse.click(build.x, build.y)
  await page.keyboard.up('Shift')
  expect((await stage(page)).selected).toBe(2)
  await expect(page.getByTestId('phase-marks')).toBeVisible()

  await page.locator('#phase-comes-in').click()
  await page.getByRole('option', { name: 'Scale', exact: true }).click()
  expect(await stage(page)).toMatchObject({ inHand: 'Today', shown: 3, selected: 0 })
  expect(await markOf(page, 'n_ticket')).toBe('p_scale')
  expect(await markOf(page, 'n_build')).toBe('p_scale')
  expect(await toasts(page)).toContain('2 shapes now come in with “Scale”. Press Scale to see them.')
  await phase(page, 'Scale').click()
  expect((await stage(page)).shown).toBe(6)

  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+z')
  expect(await markOf(page, 'n_ticket')).toBeNull()
  expect(await markOf(page, 'n_build')).toBeNull()
})

for (const [where, simple] of [['the classic UI', false], ['the simple UI', true]] as const) {
  test(`in ${where} Delete with Scale in hand leaves a shape that was there before in Today and Pilot and takes it away from Scale; undo puts it back; a shape that came in with Scale is deleted`, async ({ page }) => {
    await openApp(page, EXAMPLE)
    if (simple) await toSimpleUI(page)
    await phase(page, 'Scale').click()
    await viewAtRest(page)
    const shapes = await nodeCount(page)
    const ticket = await shapeOnPage(page, 'n_ticket')
    await page.mouse.click(ticket.x, ticket.y)
    expect((await stage(page)).selected).toBe(1)
    await page.keyboard.press('Delete')

    // The shape is still in the file, gone from Scale: off the stage and out of the selection, and the app says so.
    expect(await nodeCount(page)).toBe(shapes)
    expect(await goneFromOf(page, 'n_ticket')).toBe('p_scale')
    expect(await stage(page)).toMatchObject({ inHand: 'Scale', selected: 0 })
    expect(await drawn(page, 'n_ticket')).toBe(false)
    expect((await toasts(page)).some((said) => said.startsWith('“Ticket” is gone from “Scale”. It stays in earlier phases.'))).toBe(true)
    for (const before of ['Today', 'Pilot']) {
      await phase(page, before).click()
      expect(await drawn(page, 'n_ticket')).toBe(true)
    }

    await phase(page, 'Scale').click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    expect(await goneFromOf(page, 'n_ticket')).toBeNull()
    expect(await drawn(page, 'n_ticket')).toBe(true)

    // What came in with Scale itself was in no phase before it: Delete takes it out of the file.
    await viewAtRest(page)
    const pipeline = await shapeOnPage(page, 'n_deploy_pipeline')
    await page.mouse.click(pipeline.x, pipeline.y)
    expect((await stage(page)).selected).toBe(1)
    await page.keyboard.press('Delete')
    expect(await nodeCount(page)).toBe(shapes - 1)
  })
}

for (const [where, simple] of [['the classic UI', false], ['the simple UI', true]] as const) {
  test(`in ${where} Delete says all of what it did: with Scale in hand, what stays in the phases before and what was deleted; with all phases at once, that the shape went from every phase`, async ({ page }) => {
    await openApp(page, EXAMPLE)
    if (simple) await toSimpleUI(page)
    await phase(page, 'Scale').click()
    await viewAtRest(page)
    const ticket = await shapeOnPage(page, 'n_ticket')
    await page.mouse.click(ticket.x, ticket.y)
    const pipeline = await shapeOnPage(page, 'n_deploy_pipeline')
    await page.keyboard.down('Shift')
    await page.mouse.click(pipeline.x, pipeline.y)
    await page.keyboard.up('Shift')
    expect((await stage(page)).selected).toBe(2)
    const shapes = await nodeCount(page)
    await page.keyboard.press('Delete')
    expect(await nodeCount(page)).toBe(shapes - 1)
    expect(await goneFromOf(page, 'n_ticket')).toBe('p_scale')
    expect((await toasts(page)).at(-1)).toMatch(/^“Ticket” is gone from “Scale”\. It stays in earlier phases\. Deleted Deploy pipeline and 2 connectors\. \S+ brings them back\.$/)
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    expect(await nodeCount(page)).toBe(shapes)

    // With all phases at once every phase is drawn: Delete takes the shape out of all of them, and says so.
    await page.getByTestId('phase-all').click()
    await viewAtRest(page)
    const again = await shapeOnPage(page, 'n_ticket')
    await page.mouse.click(again.x, again.y)
    expect((await stage(page)).selected).toBe(1)
    await page.keyboard.press('Delete')
    expect(await nodeCount(page)).toBe(shapes - 1)
    expect((await toasts(page)).at(-1)).toMatch(/^Deleted Ticket and 1 connector from every phase\. \S+ brings them back\.$/)
  })
}

test('a shape and a connector drawn while Pilot is in hand come in with Pilot: gone as of Today, back as of Pilot', async ({ page }) => {
  await openApp(page, EXAMPLE)
  await phase(page, 'Pilot').click()
  await page.keyboard.press('Escape')
  const shapes = await nodeCount(page)
  const connectors = await edgeCount(page)
  await viewAtRest(page)
  const review = await shapeOnPage(page, 'n_review')

  await page.keyboard.press('r')
  await page.mouse.click(review.x, review.y + 90)
  await page.waitForTimeout(250)
  await page.keyboard.type('Second reviewer')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(700)
  expect(await nodeCount(page)).toBe(shapes + 1)
  const [drawn] = await lastNodeIds(page, 1)
  expect(await markOf(page, drawn)).toBe('p_pilot')

  await page.keyboard.press('c')
  await drag(page, await shapeOnPage(page, 'n_review'), await shapeOnPage(page, drawn))
  expect(await edgeCount(page)).toBe(connectors + 1)
  await page.keyboard.press('Escape')
  await page.keyboard.press('v')
  expect(await markOf(page, await connectorBetween(page, 'n_review', drawn), 'edges')).toBe('p_pilot')

  const shownIn = async (name: string) => {
    await phase(page, name).click()
    return page.evaluate((id) => (window.__app.useUI.getState() as unknown as { shownNodeIds: string[] }).shownNodeIds.includes(id), drawn)
  }
  expect(await shownIn('Today')).toBe(false)
  expect(await shownIn('Pilot')).toBe(true)
})

/** The simple UI, switched on by a press on the switch in the status bar: the page says so itself. */
async function toSimpleUI(page: Page): Promise<void> {
  await page.locator('button.chrome-status__shell').click()
  await expect(page.locator('.app--lean')).toBeVisible()
}

for (const [where, simple] of [['the classic UI', false], ['the simple UI', true]] as const) {
  test(`in ${where} what the keys add while Pilot is in hand comes in with Pilot: a shape beside the selected one, a shape picked from the list that joins it and one that lands on its own, a connector between two selected shapes`, async ({ page }) => {
    await openApp(page, EXAMPLE)
    if (simple) await toSimpleUI(page)
    await phase(page, 'Pilot').click()
    const news = page.getByTestId('phase-news')
    await expect(news).toContainText('Pilot: ')
    const brought = Number(/Pilot: (\d+) new/.exec(await news.innerText())?.[1])
    const shapes = await nodeCount(page)
    const connectors = await edgeCount(page)
    await viewAtRest(page)

    // Cmd+Right Arrow: a shape like the selected one beside it, joined to it.
    const ticket = await shapeOnPage(page, 'n_ticket')
    await page.mouse.click(ticket.x, ticket.y)
    await expect(page.getByTestId('phase-marks')).toBeVisible()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
    const [beside] = await lastNodeIds(page, 1)
    expect(await markOf(page, beside)).toBe('p_pilot')
    expect(await markOf(page, await connectorBetween(page, 'n_ticket', beside), 'edges')).toBe('p_pilot')
    // The new shape is the selected one, and the window says of it "Comes in with Pilot".
    await expect(page.getByTestId('phase-marks')).toContainText('Pilot')
    await page.keyboard.type('Triage')
    await page.keyboard.press('Enter')

    // The key /, a name, Return, Return: a queue lands beside the selected shape, joined to it; a factory stage,
    // which nothing is led to, lands on its own.
    const list = page.getByRole('listbox', { name: 'Commands' })
    const pick = async (name: string, many: number): Promise<string> => {
      await page.keyboard.press('/')
      await expect(list).toBeVisible()
      await page.keyboard.type(name)
      await expect(list.getByRole('option').first()).toContainText(name)
      await page.keyboard.press('Enter')
      await expect(list).toHaveCount(0)
      await page.keyboard.press('Enter')
      await expect.poll(() => nodeCount(page)).toBe(shapes + many)
      // The new shape's name is open: Escape keeps the name it has.
      await page.keyboard.press('Escape')
      return (await lastNodeIds(page, 1))[0]
    }
    const joined = await pick('Queue', 2)
    expect(await markOf(page, joined)).toBe('p_pilot')
    expect(await markOf(page, await connectorBetween(page, beside, joined), 'edges')).toBe('p_pilot')
    const alone = await pick('Factory stage', 3)
    expect(await markOf(page, alone)).toBe('p_pilot')
    expect(await edgeCount(page)).toBe(connectors + 2)

    // Shift+C: "Connect the selected shapes", in the order they were selected.
    await viewAtRest(page)
    const [from, to] = [await shapeOnPage(page, 'n_ticket'), await shapeOnPage(page, 'n_review')]
    await page.mouse.click(from.x, from.y)
    await page.keyboard.down('Shift')
    await page.mouse.click(to.x, to.y)
    await page.keyboard.up('Shift')
    expect((await stage(page)).selected).toBe(2)
    await page.keyboard.press('Shift+C')
    await expect.poll(() => edgeCount(page)).toBe(connectors + 3)
    expect(await markOf(page, await connectorBetween(page, 'n_ticket', 'n_review'), 'edges')).toBe('p_pilot')

    // With nothing selected the window counts all six for Pilot, and Today holds what it held.
    await page.keyboard.press('Escape')
    await expect(news).toContainText(`Pilot: ${brought + 6} new`)
    await phase(page, 'Today').click()
    await expect(news).toHaveText('Today: 5 shapes and 4 connectors')
  })
}

// The pointer's road to "Duplicate" for one pressed shape: the bar over it in the classic UI; in the simple UI, which lays no bar over one pressed shape, the shape's own menu at a right click.
for (const [where, simple, byPointer] of [
  ['the classic UI', false, "the bar's button"],
  ['the simple UI', true, "the shape's own menu at a right click"],
] as const) {
  test(`in ${where} a copy made while Pilot is in hand comes in with Pilot: Duplicate by its keys and by ${byPointer}, a drag with Option held, and Copy then Paste, of a shape of Today; Today is drawn as it was; Cut takes the shape out of Pilot and leaves it in Today, and a Paste after a Cut is a new shape of the phase in hand`, async ({ page }) => {
    await openApp(page, EXAMPLE)
    if (simple) await toSimpleUI(page)
    await phase(page, 'Today').click()
    const today = await picture(page)
    await phase(page, 'Pilot').click()
    const news = page.getByTestId('phase-news')
    await expect(news).toContainText('Pilot: ')
    const brought = Number(/Pilot: (\d+) new/.exec(await news.innerText())?.[1])
    const shapes = await nodeCount(page)
    /** A press on a shape of the stage, which is then the one selected shape. */
    const pressOn = async (id: string): Promise<void> => {
      await viewAtRest(page)
      const at = await shapeOnPage(page, id)
      await page.mouse.click(at.x, at.y)
      await expect.poll(() => page.evaluate(() => (window.__app.useUI.getState() as unknown as { selection: { nodeIds: string[] } }).selection.nodeIds)).toEqual([id])
    }

    // Cmd+D: the copy is the selected shape, and the window says of it "Comes in with Pilot".
    await pressOn('n_ticket')
    await page.keyboard.press('ControlOrMeta+d')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
    const [duplicate] = await lastNodeIds(page, 1)
    expect(await markOf(page, duplicate)).toBe('p_pilot')
    await expect(page.getByTestId('phase-marks')).toContainText('Pilot')

    // The button "Duplicate" of the bar over the selected shape; in the simple UI the row of that command in the menu that a right click on the shape opens.
    await pressOn('n_ticket')
    if (simple) {
      const at = await shapeOnPage(page, 'n_ticket')
      await page.mouse.click(at.x, at.y, { button: 'right' })
      const duplicate = await page.evaluate(() => window.__app.allCommands().find((one: { id: string }) => one.id === 'edit.duplicate').title as string)
      await page.getByRole('menu').getByRole('menuitem', { name: duplicate }).click()
    } else await page.getByRole('button', { name: 'Duplicate', exact: true }).click()
    await expect.poll(() => nodeCount(page)).toBe(shapes + 2)
    expect(await markOf(page, (await lastNodeIds(page, 1))[0])).toBe('p_pilot')

    // A drag with Option held leaves the shape where it stands and carries a copy of it.
    await viewAtRest(page)
    const production = await shapeOnPage(page, 'n_production')
    await page.keyboard.down('Alt')
    await drag(page, production, { x: production.x, y: production.y + 110 })
    await page.keyboard.up('Alt')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 3)
    expect(await markOf(page, (await lastNodeIds(page, 1))[0])).toBe('p_pilot')

    // Cmd+C, then Cmd+V.
    await pressOn('n_ticket')
    await page.keyboard.press('ControlOrMeta+c')
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 4)
    expect(await markOf(page, (await lastNodeIds(page, 1))[0])).toBe('p_pilot')

    // With nothing selected the window counts the four copies for Pilot, and Today is drawn as it was.
    await page.keyboard.press('Escape')
    await expect(news).toContainText(`Pilot: ${brought + 4} new`)
    await phase(page, 'Today').click()
    expect(await picture(page)).toEqual(today)

    // Cut takes out as Delete does: with Pilot in hand again, a shape of Today stays in the file, gone from Pilot and off the stage, and the app says so with the way back.
    await phase(page, 'Pilot').click()
    await pressOn('n_production')
    await page.keyboard.press('ControlOrMeta+x')
    await expect.poll(() => goneFromOf(page, 'n_production')).toBe('p_pilot')
    await expect.poll(async () => (await toasts(page)).at(-1)).toMatch(/^“Production” is gone from “Pilot”\. It stays in earlier phases\. (Ctrl\+Z|⌘Z) puts it back\.$/)
    await expect.poll(() => drawn(page, 'n_production')).toBe(false)
    expect(await stage(page)).toMatchObject({ inHand: 'Pilot', selected: 0 })
    expect(await nodeCount(page)).toBe(shapes + 4)

    // Cmd+V after it makes a new shape, which comes in with Pilot, and Today is drawn as it was at the start.
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 5)
    expect(await markOf(page, (await lastNodeIds(page, 1))[0])).toBe('p_pilot')
    await phase(page, 'Today').click()
    await expect.poll(() => picture(page)).toEqual(today)

    // A shape cut with Today in hand leaves the file; pasted with Pilot in hand it comes in with Pilot, and Today does not draw it.
    const line = await connectorBetween(page, 'n_ticket', 'n_build')
    await pressOn('n_ticket')
    await page.keyboard.press('ControlOrMeta+x')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 4)
    await phase(page, 'Pilot').click()
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 5)
    const [pasted] = await lastNodeIds(page, 1)
    expect(await markOf(page, pasted)).toBe('p_pilot')
    await expect.poll(() => drawn(page, pasted)).toBe(true)
    await phase(page, 'Today').click()
    await expect.poll(() => drawn(page, pasted)).toBe(false)
    expect(await picture(page)).toEqual(today.filter((id) => id !== 'n_ticket' && id !== line))
  })
}

// The pointer's road to "Duplicate" for two pressed shapes: the bar over them in the classic UI; in the simple UI, which lays no bar over what is pressed, the menu that a right click on one of them opens.
for (const [where, simple, byPointer] of [
  ['the classic UI', false, "the bar's button"],
  ['the simple UI', true, 'the menu at a right click'],
] as const) {
  test(`in ${where} a copy of two shapes that have no line between them in Pilot has none between the copies: Build and Review, by Duplicate's keys and ${byPointer}, a drag with Option held, and Copy then Paste; with all phases at once their line comes along`, async ({ page }) => {
    await openApp(page, EXAMPLE)
    if (simple) await toSimpleUI(page)
    await phase(page, 'Pilot').click()
    const shapes = await nodeCount(page)
    const connectors = await edgeCount(page)
    /** Build and Review, selected by a press and a press with Shift: the connector between them is gone from Pilot. Answers where Build stands. */
    const selectBoth = async (): Promise<{ x: number; y: number }> => {
      await viewAtRest(page)
      const [build, review] = [await shapeOnPage(page, 'n_build'), await shapeOnPage(page, 'n_review')]
      await page.mouse.click(build.x, build.y)
      await page.keyboard.down('Shift')
      await page.mouse.click(review.x, review.y)
      await page.keyboard.up('Shift')
      expect((await stage(page)).selected).toBe(2)
      return build
    }
    /** After a road made its two copies: so many shapes more, and no connector more. */
    const twoMoreAndNoLine = async (copies: number): Promise<void> => {
      await expect.poll(() => nodeCount(page)).toBe(shapes + copies)
      expect(await edgeCount(page)).toBe(connectors)
    }

    await selectBoth()
    await page.keyboard.press('ControlOrMeta+d')
    await twoMoreAndNoLine(2)

    // The button "Duplicate" of the bar over the two; in the simple UI the row of that command in the menu that a right click on one of the two opens.
    const onBuild = await selectBoth()
    if (simple) {
      await page.mouse.click(onBuild.x, onBuild.y, { button: 'right' })
      const duplicate = await page.evaluate(() => window.__app.allCommands().find((one: { id: string }) => one.id === 'edit.duplicate').title as string)
      await page.getByRole('menu').getByRole('menuitem', { name: duplicate }).click()
    } else await page.getByRole('button', { name: 'Duplicate', exact: true }).click()
    await twoMoreAndNoLine(4)

    const build = await selectBoth()
    await page.keyboard.down('Alt')
    await drag(page, build, { x: build.x, y: build.y + 110 })
    await page.keyboard.up('Alt')
    await twoMoreAndNoLine(6)

    await selectBoth()
    await page.keyboard.press('ControlOrMeta+c')
    await page.keyboard.press('ControlOrMeta+v')
    await twoMoreAndNoLine(8)

    // With all phases at once the connector from Build to Review is drawn, and a copy of the two takes it along.
    await page.getByTestId('phase-all').click()
    await selectBoth()
    await page.keyboard.press('ControlOrMeta+d')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 10)
    expect(await edgeCount(page)).toBe(connectors + 1)
  })
}

/** Where the stage draws a shape: its place in the units of the diagram, and the point of the page over its middle. */
const drawnAt = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { bridge } = window.__app
    const group = (bridge.root!.scene as unknown as { getObjectByName(name: string): { position: { x: number; z: number } } | undefined }).getObjectByName(`node:${nodeId}`)
    if (!group) throw new Error(`the stage draws no ${nodeId}`)
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(group.position.x, 0, group.position.z).project(camera)
    return { x: Math.round(group.position.x), z: Math.round(group.position.z), onPage: { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height } }
  }, id)

for (const [where, simple] of [['the classic UI', false], ['the simple UI', true]] as const) {
  test(`in ${where} a shape of Today dragged while Pilot is shown moves from Pilot on: the line says so once, whole; Today keeps it where it was; one Undo takes the drag back; an arrow key moves it there too; the drawing opened again shows the same; a shape that came in with Pilot says nothing`, async ({ page }) => {
    await openApp(page, EXAMPLE)
    if (simple) await toSimpleUI(page)
    const fromPilotOn = 'moved from “Pilot” on'
    const REVIEW = 'n_review'
    const show = async (name: string) => {
      await phase(page, name).click()
      await expect(phase(page, name)).toBeChecked()
    }
    /** Where the stage draws a shape, read once the view rests. */
    const at = async (id: string) => {
      await viewAtRest(page)
      return drawnAt(page, id)
    }
    /** Drags a shape a little way down the stage, from where it is drawn. */
    const dragDown = async (id: string) => {
      const { onPage } = await at(id)
      await drag(page, onPage, { x: onPage.x, y: onPage.y + 70 })
    }
    const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
    const steps = () => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)

    await show('Today')
    const inToday = await at(REVIEW)
    const inFile = await nodePosition(page, REVIEW)
    await show('Pilot')
    const inPilot = await at(REVIEW)

    // The reviewer agent came in with Pilot: it moves in the file, and the line says nothing of it.
    const agent = await nodePosition(page, 'n_reviewer_agent')
    await dragDown('n_reviewer_agent')
    expect(await nodePosition(page, 'n_reviewer_agent')).not.toEqual(agent)
    await expect(statusLine(page)).not.toContainText(fromPilotOn)

    // Review is there in Today: dragged with Pilot shown it moves from Pilot on, and the line says so, whole.
    const before = await steps()
    await dragDown(REVIEW)
    await expect(statusLine(page)).toHaveText('“Review” moved from “Pilot” on. Earlier phases keep it where it was.')
    expect(await statusLine(page).evaluate((line) => line.scrollWidth - line.clientWidth)).toBeLessThanOrEqual(0)
    expect(await steps()).toBe(before + 1)
    expect(await nodePosition(page, REVIEW)).toEqual(inFile)
    const dropped = await at(REVIEW)
    expect(dropped.z).toBeGreaterThan(inPilot.z)

    // Today shows it where it stood before the drag, to 2 px; Pilot where it was dropped.
    await show('Today')
    expect(apart((await at(REVIEW)).onPage, inToday.onPage)).toBeLessThanOrEqual(2)
    await show('Pilot')
    expect(await at(REVIEW)).toMatchObject({ x: dropped.x, z: dropped.z })

    // One Undo takes the whole drag back.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await at(REVIEW)).z).toBe(inPilot.z)
    expect(await steps()).toBe(before)

    // Once in a visit: the sentence leaves with its time, and the same drag again brings none.
    await expect(statusLine(page)).not.toContainText(fromPilotOn, { timeout: 10_000 })
    await dragDown(REVIEW)
    await expect.poll(async () => (await at(REVIEW)).z).toBeGreaterThan(inPilot.z)
    await expect(statusLine(page)).not.toContainText(fromPilotOn)
    const again = await at(REVIEW)

    // An arrow key moves it one step there, and Today still has it where it was.
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => (await at(REVIEW)).x).toBeGreaterThan(again.x)
    expect(await nodePosition(page, REVIEW)).toEqual(inFile)
    const nudged = await at(REVIEW)
    await show('Today')
    expect(apart((await at(REVIEW)).onPage, inToday.onPage)).toBeLessThanOrEqual(2)

    // The drawing written as a file and opened again shows the same in both phases.
    const file = await page.evaluate(() => JSON.stringify({ ...window.__app.useDoc.getState().doc, id: 'd_review_moved', name: 'Review moved from Pilot on' }))
    const chooser = page.waitForEvent('filechooser')
    await page.keyboard.press('ControlOrMeta+o')
    await (await chooser).setFiles({ name: 'review-moved.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file) })
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name), { timeout: 60_000 }).toBe('Review moved from Pilot on')
    await show('Today')
    expect(await at(REVIEW)).toMatchObject({ x: inToday.x, z: inToday.z })
    await show('Pilot')
    expect(await at(REVIEW)).toMatchObject({ x: nudged.x, z: nudged.z })
  })
}

/** The scene that the stage draws, as far as the body of a shape is read from it. */
type DrawnScene = {
  getObjectByName(name: string):
    | {
        children: Array<{ isMesh?: boolean; visible: boolean; scale: Record<'x' | 'y' | 'z', number>; geometry: { boundingBox: { min: Record<'x' | 'y' | 'z', number>; max: Record<'x' | 'y' | 'z', number> } | null; computeBoundingBox(): void } }>
        traverse(visit: (child: { text?: unknown }) => void): void
      }
    | undefined
}

/**
 * The body of a shape as the stage draws it, in the diagram's units: the solid that the pointer meets, which is
 * made from the outline and the size of the shape that is drawn. With the name that is drawn on it.
 */
const bodyOf = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const group = (window.__app.bridge.root!.scene as unknown as DrawnScene).getObjectByName(`node:${nodeId}`)
    const solid = group?.children.find((child) => child.isMesh && !child.visible)
    if (!group || !solid) return null
    solid.geometry.computeBoundingBox()
    const { min, max } = solid.geometry.boundingBox!
    const names: string[] = []
    group.traverse((child) => {
      if (typeof child.text === 'string' && child.text !== '') names.push(child.text)
    })
    return { width: Math.round((max.x - min.x) * solid.scale.x), depth: Math.round((max.z - min.z) * solid.scale.z), height: Math.round((max.y - min.y) * solid.scale.y), name: names[0] ?? null }
  }, id)

/** What the file says a shape is: its sort and its size, without what it says of later phases. */
const sortInFile = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { kind, concept, size } = window.__app.useDoc.getState().doc.nodes[nodeId] as { kind: string; concept?: string; size: unknown }
    return JSON.stringify({ kind, concept, size })
  }, id)

for (const [where, query, simple] of [
  ['the classic UI', EXAMPLE, false],
  ['the simple UI', EXAMPLE, true],
  ['Basic', 'app=basic&sample=ticket-in-three-phases&mode=2d', false],
] as const) {
  test(`in ${where} Change shape while Pilot is shown changes a shape of Today from Pilot on: the message says so, whole; Today keeps the shape as it was; one Undo turns it back; the old shape picked again takes the change away; a shape that came in with Pilot changes as before`, async ({ page }) => {
    await openApp(page, query)
    if (simple) await toSimpleUI(page)
    const REVIEW = 'n_review'
    const AGENT = 'n_reviewer_agent'
    const show = async (name: string) => {
      await phase(page, name).click()
      await expect(phase(page, name)).toBeChecked()
      await viewAtRest(page)
    }
    const body = async (id: string) => {
      await viewAtRest(page)
      return bodyOf(page, id)
    }
    const steps = () => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)
    const lastSaid = async () => (await toasts(page)).at(-1)
    const now = page.locator('[data-turn-into-now]')
    const lit = page.locator('[data-turn-into] [role="option"][aria-selected="true"] .pick__name')
    /** Selects a shape by a click on its body and opens the list of "Change shape…" by its key. */
    const openListOn = async (id: string) => {
      await viewAtRest(page)
      const { onPage } = await drawnAt(page, id)
      await page.mouse.click(onPage.x, onPage.y)
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([id])
      await pressChord(page, 'Alt+T', 'windows')
      await expect(now).toBeVisible()
    }
    /** Types into the list's search and takes the row it then stands on. */
    const pick = async (name: string) => {
      await page.keyboard.type(name)
      await expect(lit).toHaveText(name)
      await page.keyboard.press('Enter')
      await expect(now).toHaveCount(0)
    }

    await show('Today')
    const inToday = await body(REVIEW)
    await show('Pilot')
    const start = await drawing(page)
    const inFile = await sortInFile(page, REVIEW)
    const before = await steps()

    // The list opens on what is drawn; Database is picked: the message says, whole, from which phase on.
    await openListOn(REVIEW)
    const old = ((await now.textContent()) ?? '').replace('Now: ', '')
    await pick('Database')
    await expect.poll(lastSaid).toBe('Review changed to Database from “Pilot” on. Earlier phases keep it as it was. Ctrl+Z turns it back.')
    expect(await steps()).toBe(before + 1)
    expect(await sortInFile(page, REVIEW)).toBe(inFile)
    const inPilot = await body(REVIEW)
    expect(inPilot).not.toEqual(inToday)
    expect(inPilot!.name).toBe(inToday!.name)

    // Today keeps the body it had, to the unit; Pilot and Scale draw the new shape.
    await show('Today')
    expect(await body(REVIEW)).toEqual(inToday)
    await show('Scale')
    expect(await body(REVIEW)).toEqual(inPilot)
    await show('Pilot')
    expect(await body(REVIEW)).toEqual(inPilot)

    // One Undo turns it back: the drawing is the text it was.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => drawing(page)).toBe(start)
    expect(await steps()).toBe(before)

    // The change again: the list then opens on the new shape, and the old shape picked there takes the change away.
    await openListOn(REVIEW)
    await pick('Database')
    await expect.poll(async () => (await body(REVIEW))?.width).toBe(inPilot!.width)
    await openListOn(REVIEW)
    await expect(now).toHaveText('Now: Database')
    await expect(lit).toHaveText('Database')
    await pick(old)
    await expect.poll(lastSaid).toBe('Review is the same in every phase again. Ctrl+Z turns it back.')
    expect(await drawing(page)).toBe(start)

    // A shape that came in with Pilot changes in the file, and no message names a phase. The message of the
    // change before this one names “Pilot” and stands for some seconds: it is waited out first, so that the
    // last line reads the messages of this act alone.
    await expect.poll(async () => (await toasts(page)).filter((said) => said.includes('from “Pilot” on')).length, { timeout: 20_000 }).toBe(0)
    await viewAtRest(page)
    const agent = await drawnAt(page, AGENT)
    await page.mouse.click(agent.onPage.x, agent.onPage.y)
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([AGENT])
    await typed(page, 'Change shape to cylinder')
    await expect.poll(() => sortInFile(page, AGENT)).toContain('"kind":"cylinder"')
    expect((await toasts(page)).join(' ')).not.toContain('from “Pilot” on')
    expect(await page.evaluate(() => (window.__app.useUI.getState() as unknown as { appMode: string }).appMode)).toBe(where === 'Basic' ? 'basic' : 'factory')
  })
}

test('a phase is renamed by a double click and by Shift+Enter, added, moved and removed after a question that says what will be deleted', async ({ page }) => {
  await openApp(page, EXAMPLE)
  const shapes = await nodeCount(page)
  const connectors = await edgeCount(page)

  await phase(page, 'Pilot').dblclick()
  await page.keyboard.type('Trial')
  await page.keyboard.press('Enter')
  expect((await stage(page)).phases).toEqual(['Today', 'Trial', 'Scale'])
  await expect(phase(page, 'Trial')).toBeFocused()
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('Pilot')
  await page.keyboard.press('Enter')
  expect((await stage(page)).phases).toEqual(['Today', 'Pilot', 'Scale'])

  // "Add a phase" asks for the name at once; a move the model refuses says why and changes nothing.
  await typed(page, 'Add a phase')
  await page.keyboard.type('Everywhere')
  await page.keyboard.press('Enter')
  expect(await stage(page)).toMatchObject({ phases: ['Today', 'Pilot', 'Scale', 'Everywhere'], inHand: 'Everywhere' })
  await phase(page, 'Scale').click()
  await typed(page, 'Move this phase earlier')
  expect((await stage(page)).phases).toEqual(['Today', 'Pilot', 'Scale', 'Everywhere'])
  expect((await toasts(page)).some((said) => said.includes('cannot go before'))).toBe(true)

  // Removing the middle phase asks first where its changes go, each way in counts: the checklist inside the reviewer agent is in Pilot alone.
  await phase(page, 'Pilot').click()
  await bar(page).getByRole('button', { name: 'Change phases' }).click()
  await page.locator('[data-menu-command="phase.remove"]').click()
  await expect(page.getByTestId('phase-way-after')).toContainText('“Pilot” holds 3 shapes and 3 connectors. 2 shapes and 2 connectors of them will come in with “Scale”.')
  await expect(page.getByTestId('phase-way-after')).toContainText('1 connector is gone from “Pilot”. It will be gone from “Scale”.')
  await expect(page.getByTestId('phase-way-after')).toContainText('1 shape and 1 connector are in no other phase and will be deleted: “Checklist”')
  await page.getByTestId('phase-merge-after').click()
  expect(await stage(page)).toMatchObject({ phases: ['Today', 'Scale', 'Everywhere'], inHand: 'Scale' })
  expect(await nodeCount(page)).toBe(shapes)
  expect(await edgeCount(page)).toBe(connectors)
})

test('a phase added by the “+” with its name is one step of Undo: after the press, a typed name and Return one Undo takes the phase with its name and Redo brings both back; a name’s field left by a press elsewhere takes the name too, and that phase is one step as well', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const before = await drawing(page)
  await bar(page).getByTestId('phase-add').click()
  await expect(bar(page).getByRole('textbox')).toBeFocused()
  await page.keyboard.type('Later')
  await page.keyboard.press('Enter')
  expect(await stage(page)).toMatchObject({ phases: ['Today', 'Pilot', 'Scale', 'Later'], inHand: 'Later' })

  // Escape gives the keyboard back to the stage: Undo and Redo are the app's own from there.
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+z')
  expect((await stage(page)).phases).toEqual(['Today', 'Pilot', 'Scale'])
  expect(await drawing(page)).toBe(before)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  expect((await stage(page)).phases).toEqual(['Today', 'Pilot', 'Scale', 'Later'])

  await bar(page).getByTestId('phase-add').click()
  await expect(bar(page).getByRole('textbox')).toBeFocused()
  await page.keyboard.type('Wider')
  await bar(page).getByTestId('phase-all').click()
  expect(await stage(page)).toMatchObject({ phases: ['Today', 'Pilot', 'Scale', 'Later', 'Wider'], inHand: null })
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+z')
  expect((await stage(page)).phases).toEqual(['Today', 'Pilot', 'Scale', 'Later'])
  expect(errors).toEqual([])
})

for (const [where, simple] of [['the classic UI', false], ['the simple UI', true]] as const) {
  test(`in ${where} removing a phase asks where its changes go and says what will be deleted: Return merges into the phase before, which is then drawn as the removed phase was; the other button into the phase after; every other phase is drawn as it was, and undo brings the phase and what was deleted back`, async ({ page }) => {
    await openApp(page, EXAMPLE)
    if (simple) await toSimpleUI(page)
    const shapes = await nodeCount(page)
    const connectors = await edgeCount(page)
    const drawnIn = async (name: string): Promise<string[]> => {
      await phase(page, name).click()
      await expect.poll(async () => (await stage(page)).inHand).toBe(name)
      return picture(page)
    }
    const was = { today: await drawnIn('Today'), pilot: await drawnIn('Pilot'), scale: await drawnIn('Scale') }
    const askToRemovePilot = async () => {
      await phase(page, 'Pilot').click()
      await bar(page).getByRole('button', { name: 'Change phases' }).click()
      await page.locator('[data-menu-command="phase.remove"]').click()
    }

    // Both ways are named with what each does, the phase before first: the keyboard stands on it.
    await askToRemovePilot()
    await expect(page.getByTestId('phase-way-before')).toContainText('Merge into “Today”')
    await expect(page.getByTestId('phase-way-before')).toContainText('“Pilot” holds 3 shapes and 3 connectors. They will come in with “Today”.')
    await expect(page.getByTestId('phase-way-before')).toContainText('1 connector is in no other phase and will be deleted: “Build to Review”.')
    await expect(page.getByTestId('phase-way-after')).toContainText('Merge into “Scale”')
    await expect(page.getByTestId('phase-way-after')).toContainText('1 shape and 1 connector are in no other phase and will be deleted: “Checklist”')
    await expect(page.getByTestId('phase-question')).toContainText('brings the phase back, and everything that was deleted with it.')
    await expect(page.getByTestId('phase-merge-before')).toBeFocused()
    await page.keyboard.press('Enter')
    // The window stands on the phase that took the changes.
    expect(await stage(page)).toMatchObject({ phases: ['Today', 'Scale'], inHand: 'Today' })
    expect(await markOf(page, 'n_reviewer_agent')).toBeNull()
    expect(await nodeCount(page)).toBe(shapes)
    expect(await edgeCount(page)).toBe(connectors - 1)
    expect(await toasts(page)).toContain('Removed the phase “Pilot”. Its changes are merged into “Today”. 1 connector that was in no other phase was deleted.')
    // Today is drawn as Pilot was, and Scale as it was.
    expect(await drawnIn('Today')).toEqual(was.pilot)
    expect(await drawnIn('Scale')).toEqual(was.scale)

    // One Undo brings the phase back with what came in with it and what was deleted; the other way gives it to the phase after.
    await page.keyboard.press('ControlOrMeta+z')
    expect((await stage(page)).phases).toEqual(['Today', 'Pilot', 'Scale'])
    expect(await markOf(page, 'n_reviewer_agent')).toBe('p_pilot')
    expect(await edgeCount(page)).toBe(connectors)
    await askToRemovePilot()
    await page.getByTestId('phase-merge-after').click()
    expect(await stage(page)).toMatchObject({ phases: ['Today', 'Scale'], inHand: 'Scale' })
    expect(await markOf(page, 'n_reviewer_agent')).toBe('p_scale')
    expect(await nodeCount(page)).toBe(shapes)
    expect(await toasts(page)).toContain('Removed the phase “Pilot”. Its changes are merged into “Scale”. 1 shape and 1 connector that were in no other phase were deleted.')
    // Today and Scale are both drawn as they were.
    expect(await drawnIn('Today')).toEqual(was.today)
    expect(await drawnIn('Scale')).toEqual(was.scale)
    await page.keyboard.press('ControlOrMeta+z')
    expect((await stage(page)).phases).toEqual(['Today', 'Pilot', 'Scale'])
    expect(await drawnIn('Pilot')).toEqual(was.pilot)
  })
}

test('“Show only” under a phase chooses among what is there; “Show everything” gives the set back to the phase', async ({ page }) => {
  await openApp(page, EXAMPLE)
  await phase(page, 'Today').click()
  await viewAtRest(page)
  const ticket = await shapeOnPage(page, 'n_ticket')
  await page.mouse.click(ticket.x, ticket.y)
  await page.keyboard.press('Alt+q')
  await expect(page.getByTestId('show-only-bar')).toBeVisible()
  expect((await stage(page)).shown).toBe(1)
  // Both bars stand: the phases' first, "Show only" under it, neither on the other.
  const phases = (await bar(page).boundingBox())!
  const showOnly = (await page.getByTestId('show-only-bar').boundingBox())!
  expect(showOnly.y).toBeGreaterThanOrEqual(phases.y + phases.height)

  await page.keyboard.press('Alt+Shift+q')
  expect(await stage(page)).toMatchObject({ inHand: 'Today', shown: 5 })
  expect(await toasts(page)).toContain('Showing everything of “Today”.')
  await expect(page.getByTestId('show-only-bar')).toHaveCount(0)
})

test('while the first card is up, “Show only” stands under the whole bar, the card too', async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  await typed(page, 'Add phases to this drawing')
  await expect(page.getByTestId('phase-card')).toBeVisible()
  await viewAtRest(page)
  const agent = await shapeOnPage(page, 'n_agent')
  await page.mouse.click(agent.x, agent.y)
  await page.keyboard.press('Alt+q')
  await expect(page.getByTestId('show-only-bar')).toBeVisible()
  const phases = (await bar(page).boundingBox())!
  const card = (await page.getByTestId('phase-card').boundingBox())!
  const showOnly = (await page.getByTestId('show-only-bar').boundingBox())!
  expect(card.y + card.height).toBeLessThanOrEqual(phases.y + phases.height)
  expect(showOnly.y).toBeGreaterThanOrEqual(phases.y + phases.height)
})

for (const name of ['Bottleneck', 'Movie']) {
  test(`in ${name} nothing of phases stands over the stage, every phase is drawn, and the status line says whole that the run is of all phases at once`, { tag: '@smoke' }, async ({ page }) => {
    await openApp(page, IN_BUILD)
    await tab(page, name).click()
    await expect(statusLine(page)).toContainText('This run is of all phases at once.')
    await expect(overStage(page)).toHaveCount(0)
    expect((await stage(page)).shown).toBeNull()
    // The words are in the page whether they are cut or not: a line that is cut is wider than its box.
    expect(await statusLine(page).evaluate((line) => line.scrollWidth - line.clientWidth)).toBeLessThanOrEqual(0)
  })
}

test('Build on three phases opens with the window Phases over the stage and every shape of every phase under it, as wide as the same drawing with its phases taken out', async ({ page }) => {
  const errors = await openApp(page, IN_BUILD)
  await viewAtRest(page)
  await expect(bar(page)).toBeVisible()
  const windowBox = (await bar(page).boundingBox())!
  expect(await stage(page)).toMatchObject({ view: 'build', shown: null, phases: ['Today', 'Pilot', 'Scale'] })
  const places = async (): Promise<Array<{ x: number; y: number }>> => {
    const at = []
    for (const id of ['n_ticket', 'n_manual_deploy', 'n_reviewer_agent', 'n_deploy_pipeline']) at.push(await shapeOnPage(page, id))
    return at
  }
  const withPhases = await places()
  // The top shape's place is under the window: the drawing is framed in the room that the window leaves.
  expect(Math.min(...withPhases.map((at) => at.y))).toBeGreaterThan(windowBox.y + windowBox.height)
  // The same drawing with no phases: every mark and the list itself out of the file, then the app's own fit.
  await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    const doc = JSON.parse(JSON.stringify(store.doc)) as { phases?: unknown; nodes: Record<string, Record<string, unknown>>; edges: Record<string, Record<string, unknown>>; diagrams?: Record<string, { nodes: Record<string, Record<string, unknown>>; edges: Record<string, Record<string, unknown>> }> }
    delete doc.phases
    for (const content of [doc, ...Object.values(doc.diagrams ?? {})]) for (const item of [...Object.values(content.nodes), ...Object.values(content.edges)]) for (const mark of ['phase', 'until']) delete item[mark]
    store.setDocument(doc as unknown as Parameters<typeof store.setDocument>[0])
  })
  await page.evaluate(() => window.__app.runCommand('view.fit'))
  await viewAtRest(page)
  const without = await places()
  // This drawing is wide: its width bounds the fit, so under the window it is as large as with no window, and stands lower by the window's room alone.
  for (const [at, place] of withPhases.entries()) expect(Math.abs(place.x - without[at].x), `x of shape ${at}`).toBeLessThanOrEqual(0.5)
  expect(errors).toEqual([])
})

test('from Build the menu Factory, “Phases” leads to the roadmap’s sheet, whose row shows that phase in Build, and on a drawing with no phases to its first phases in the view Phases', async ({ page }) => {
  await openApp(page, IN_BUILD)
  await page.locator('[data-menu="factory"]').click()
  await page.getByRole('menuitem', { name: 'Phases', exact: true }).click()
  await page.locator('[data-menu-command="roadmap.show"]').click()
  await expect(page.locator('[data-roadmap="row"]')).toHaveCount(3)
  expect(await page.evaluate(() => window.__app.useUI.getState().dialog)).toBe('roadmap')
  await page.locator('[data-roadmap="row"][data-phase="p_scale"]').focus()
  await page.keyboard.press('Enter')
  await expect(phase(page, 'Scale')).toHaveAttribute('aria-checked', 'true')
  expect(await stage(page)).toMatchObject({ view: 'build', inHand: 'Scale' })

  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  await page.locator('[data-menu="factory"]').click()
  await page.getByRole('menuitem', { name: 'Phases', exact: true }).click()
  await page.locator('[data-menu-command="phase.start"]').click()
  await expect(page.getByTestId('phase-card')).toBeVisible()
  expect(await stage(page)).toMatchObject({ phases: ['Today', 'Next'], inHand: 'Next', view: 'phases' })
})

test('in Build a shape’s and a connector’s phase is set in its options, and the view Phases shows it', async ({ page }) => {
  await openApp(page, IN_BUILD)
  const ticket = await shapeOnPage(page, 'n_ticket')
  await page.mouse.click(ticket.x, ticket.y)
  expect((await stage(page)).selected).toBe(1)
  // A shape's two rows stand in "About it" of the right bar.
  await page.locator('.side [data-build-fold="shape-about"] .bf-fold__toggle').click()
  await expect(page.locator('.side .ph-mark-comes-in')).toContainText('Today')
  await setInOptions(page, 'comes-in', 'Pilot')
  expect(await markOf(page, 'n_ticket')).toBe('p_pilot')
  // A connector's stand at the foot of its "In a run".
  await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: ['e_build_reviewer_agent'] }))
  await expect(page.locator('.side .ph-mark-gone-from')).toContainText('it stays')
  await setInOptions(page, 'gone-from', 'Scale')
  expect(await page.evaluate(() => (window.__app.useDoc.getState().doc.edges.e_build_reviewer_agent as unknown as { until?: string }).until)).toBe('p_scale')

  await tab(page, 'Phases').click()
  await phase(page, 'Today').click()
  const today = await page.evaluate(() => (window.__app.useUI.getState() as unknown as { shownNodeIds: string[] }).shownNodeIds)
  expect(today).not.toContain('n_ticket')
  await phase(page, 'Pilot').click()
  expect(await page.evaluate(() => (window.__app.useUI.getState() as unknown as { shownNodeIds: string[] }).shownNodeIds)).toContain('n_ticket')
})

test('a shape drawn in Build with all phases at once is there from the first phase: its row and the status line say so, and the view shows it as of Today; drawn in the view with Pilot in hand it is not in Today', async ({ page }) => {
  await openApp(page, IN_BUILD)
  await viewAtRest(page)
  const shapes = await nodeCount(page)
  const review = await shapeOnPage(page, 'n_review')
  await page.keyboard.press('r')
  await page.mouse.click(review.x, review.y + 90)
  await page.waitForTimeout(250)
  // While the name is typed the line says the keys of typing; the sentence stands once the typing has ended.
  await page.keyboard.type('Audit')
  await page.keyboard.press('Enter')
  expect(await nodeCount(page)).toBe(shapes + 1)
  const [drawn] = await lastNodeIds(page, 1)
  expect(await markOf(page, drawn)).toBeNull()
  await expect(statusLine(page)).toHaveText('This shape is there from the first phase. Its options say “Comes in with”. To draw into a later phase, open the tab “Phases”.')
  // The words are in the page whether they are cut or not: a line that is cut is wider than its box.
  expect(await statusLine(page).evaluate((line) => line.scrollWidth - line.clientWidth)).toBeLessThanOrEqual(0)
  await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), drawn)
  await page.locator('.side [data-build-fold="shape-about"] .bf-fold__toggle').click()
  await expect(page.locator('.side .ph-mark-comes-in')).toContainText('Today')

  await tab(page, 'Phases').click()
  await phase(page, 'Today').click()
  expect(await page.evaluate(() => (window.__app.useUI.getState() as unknown as { shownNodeIds: string[] }).shownNodeIds)).toContain(drawn)
  await phase(page, 'Pilot').click()
  await addShapes(page, [{ id: 'n_in_view', label: 'In the view', x: 900, z: 300 }])
  expect(await markOf(page, 'n_in_view')).toBe('p_pilot')
  await phase(page, 'Today').click()
  expect(await page.evaluate(() => (window.__app.useUI.getState() as unknown as { shownNodeIds: string[] }).shownNodeIds)).not.toContain('n_in_view')
})

/** Adds shapes by the store, as a block or an agent does; `phase`: the index of the phase they come in with. Their ids. */
const addShapes = (page: Page, shapes: Array<{ id: string; label: string; x: number; z: number }>, phase?: number) =>
  page.evaluate(
    ([list, at]) => {
      const store = window.__app.useDoc.getState()
      const doc = store.doc as unknown as { phases: Array<{ id: string }>; nodes: Record<string, { layerId: string }> }
      const layerId = Object.values(doc.nodes)[0].layerId
      for (const shape of list) store.addNode({ ...shape, layerId, ...(at === null ? {} : { phase: doc.phases[at].id }) })
    },
    [shapes, phase ?? null] as const,
  )

/** Two shapes that come in with Pilot and send work round for ever: the whole drawing has that to fix, Today has not. */
async function addRoundOfPilot(page: Page): Promise<void> {
  await addShapes(page, [{ id: 'n_loop_a', label: 'Loop A', x: 200, z: 500 }, { id: 'n_loop_b', label: 'Loop B', x: 500, z: 500 }], 1)
  await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    for (const [source, target] of [['n_build', 'n_loop_a'], ['n_loop_a', 'n_loop_b'], ['n_loop_b', 'n_loop_a']]) store.addEdge({ source, target })
  })
}

test('in Build the check reads the drawing as of the phase in hand: what comes in with Pilot is to fix with all phases at once, and not as of Today', async ({ page }) => {
  await openApp(page, IN_BUILD)
  const check = page.locator('.bc-check .bc-note')
  await expect(check).toHaveText('Nothing to fix, 1 idea')
  await addRoundOfPilot(page)
  await expect(check).toHaveText('1 to fix, 1 idea')
  await expect(page.getByTestId('run-chip')).toContainText('1 worth fixing')

  await phase(page, 'Today').click()
  await expect(check).toHaveText('Nothing to fix, 1 idea')
  await expect(page.getByTestId('run-chip')).not.toContainText('worth fixing')
  await page.getByTestId('phase-all').click()
  await expect(check).toHaveText('1 to fix, 1 idea')
  await expect(page.getByTestId('run-chip')).toContainText('1 worth fixing')
})

test('in the view the count at the top reads the drawing as of the phase in hand: what comes in with Pilot is not to fix in Today', async ({ page }) => {
  await openApp(page, EXAMPLE)
  const chip = page.getByTestId('run-chip')
  await addRoundOfPilot(page)
  await expect(chip).toContainText('1 worth fixing')
  await expect(page.getByTestId('phase-news')).toHaveText('Every phase is drawn and checked together. Press a phase to see it.')

  await phase(page, 'Today').click()
  await expect(chip).not.toContainText('worth fixing')
  // The status bar counts what is there as of the phase.
  await expect(page.getByText('5 shapes, 4 connectors', { exact: true })).toBeVisible()

  await phase(page, 'Pilot').click()
  await expect(chip).toContainText('worth fixing')
  await page.getByTestId('phase-all').click()
  await expect(chip).toContainText('1 worth fixing')
})

test('“Show only” under a phase is counted against what is there as of it', async ({ page }) => {
  await openApp(page, EXAMPLE)
  await phase(page, 'Today').click()
  await page.evaluate(() => window.__app.useUI.getState().showOnly(['n_ticket', 'n_build'], 'person'))
  await expect(page.getByTestId('show-only-bar').getByRole('status')).toHaveText('Showing 2 of 5 shapes')
  await expect(page.getByText('2 of 5 shapes shown', { exact: true })).toBeVisible()
})

test('the phase in hand is kept by a reload', async ({ page }) => {
  // No example in the address: the browser keeps this drawing, as it keeps a person's own.
  await openApp(page, 'mode=2d&view=phases')
  await page.evaluate(() => window.__app.useDoc.getState().setPhases([{ name: 'Today' }, { name: 'Pilot' }, { name: 'Scale' }]))
  await phase(page, 'Pilot').click()
  expect((await stage(page)).inHand).toBe('Pilot')
  // The open drawing is copied to the browser half a second after a change.
  await page.waitForTimeout(1500)
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await expect(phase(page, 'Pilot')).toHaveAttribute('aria-checked', 'true')
  expect((await stage(page)).inHand).toBe('Pilot')
})

test('Present from Build tells the story: no plate names a phase, and every phase stays drawn', async ({ page }) => {
  await openApp(page, IN_BUILD)
  await page.mouse.click(700, 560)
  await page.keyboard.press('Shift+5')
  await expect.poll(() => page.evaluate(() => (window.__app.useUI.getState() as unknown as { presenting: boolean }).presenting)).toBe(true)
  await page.keyboard.press('ArrowRight')
  await expect(overStage(page)).toHaveCount(0)
  expect((await stage(page)).shown).toBeNull()
  await page.keyboard.press('Escape')
})

test('Present from the view Phases walks the phases: a plate names each large, then the roadmap, and the phase last shown stays in hand', async ({ page }) => {
  await openApp(page, EXAMPLE)
  const plate = page.getByTestId('phase-plate')
  const closing = page.getByTestId('phase-closing')
  await page.mouse.click(700, 560)
  // Two presses to the second phase: Shift+5, then Right.
  await page.keyboard.press('Shift+5')
  await expect(plate.locator('.ph-plate__name')).toHaveText('Today')
  await expect(plate.locator('.ph-plate__at')).toHaveText('1 of 3')
  await expect(bar(page)).toHaveCount(0)
  expect(await stage(page)).toMatchObject({ inHand: 'Today', shown: 5 })
  await page.keyboard.press('ArrowRight')
  await expect(plate.locator('.ph-plate__name')).toHaveText('Pilot')
  await expect(plate.locator('.ph-plate__at')).toHaveText('2 of 3')
  // The number with what it was, never nothing: worked out within a moment.
  await expect(plate.locator('.ph-plate__fact')).toContainText('a day')
  // No story is told by a walk: nothing is said of the story in hand.
  await expect(plate.locator('.ph-plate__cannot')).toHaveCount(0)
  // What a room reads: the name at 28 px or more, the fact at 24 px or more, under presenting's line and its message.
  const sizes = await plate.evaluate((element) => ['.ph-plate__name', '.ph-plate__fact'].map((part) => Number.parseFloat(getComputedStyle(element.querySelector(part)!).fontSize)))
  expect(sizes[0]).toBeGreaterThanOrEqual(28)
  expect(sizes[1]).toBeGreaterThanOrEqual(24)
  const plateBox = (await plate.boundingBox())!
  for (const over of [page.getByText('Presenting. Right click or → for the next phase', { exact: false }).first(), page.locator('.modes-note').first()]) {
    const box = (await over.count()) > 0 ? await over.boundingBox() : null
    if (box) expect(box.y + box.height).toBeLessThanOrEqual(plateBox.y)
  }
  await expect(page.locator('.modes-note__line')).toContainText('Presenting “Ticket to pull request in three phases”, phase 2 of 3: “Pilot”.')

  await page.keyboard.press('ArrowRight')
  await expect(plate.locator('.ph-plate__name')).toHaveText('Scale')
  // After the last phase one more Right shows the roadmap's table, and that holds.
  await page.keyboard.press('ArrowRight')
  await expect(closing).toBeVisible()
  await expect(closing).toContainText('Today')
  await expect(plate).toHaveCount(0)
  await page.keyboard.press('ArrowRight')
  await expect(closing).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(closing).toHaveCount(0)
  await expect(plate.locator('.ph-plate__name')).toHaveText('Scale')
  await page.keyboard.press('Home')
  await expect(plate.locator('.ph-plate__name')).toHaveText('Today')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(plate).toHaveCount(0)
  await expect(bar(page)).toBeVisible()
  expect(await stage(page)).toMatchObject({ inHand: 'Pilot', shown: 6 })
})

/** The largest share (0 to 1) of a shape that is there as of the phase on the stage that lies under the plate: by the boxes on the page, a shape's from its eight corners. */
const mostUnderPlate = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const there: string[] | null = useUI.getState().shownNodeIds
    const camera = bridge.root.camera
    camera.updateMatrixWorld()
    const stage = bridge.root.gl.domElement.getBoundingClientRect()
    const plate = document.querySelector('[data-testid="phase-plate"]')!.getBoundingClientRect()
    let most = 0
    for (const node of Object.values<{ id: string; position: { x: number; z: number }; size: { width: number; height: number; depth: number } }>(useDoc.getState().doc.nodes)) {
      if (there && !there.includes(node.id)) continue
      const xs: number[] = []
      const ys: number[] = []
      for (const dx of [-0.5, 0.5])
        for (const dz of [-0.5, 0.5])
          for (const up of [0, 1]) {
            const at = camera.position.clone().set(node.position.x + dx * node.size.width, up * node.size.height, node.position.z + dz * node.size.depth).project(camera)
            xs.push(stage.left + ((at.x + 1) / 2) * stage.width)
            ys.push(stage.top + ((1 - at.y) / 2) * stage.height)
          }
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
      const across = Math.max(0, Math.min(x1, plate.right) - Math.max(x0, plate.left))
      const down = Math.max(0, Math.min(y1, plate.bottom) - Math.max(y0, plate.top))
      most = Math.max(most, (across * down) / ((x1 - x0) * (y1 - y0)))
    }
    return most
  })

for (const [mode, said] of [
  ['3d', 'in 3D'],
  ['2d', 'in the flat view'],
])
  test(`while the phases are presented no shape as of the phase lies under the plate, ${said}`, async ({ page }) => {
    await openApp(page, `sample=ticket-in-three-phases&mode=${mode}&view=phases`)
    const plate = page.getByTestId('phase-plate')
    await page.keyboard.press('Shift+5')
    for (const name of ['Today', 'Pilot', 'Scale']) {
      await expect(plate.locator('.ph-plate__name')).toHaveText(name)
      await expect(plate.locator('.ph-plate__fact')).toContainText('a day')
      await viewAtRest(page)
      expect(await mostUnderPlate(page), name).toBe(0)
      await page.keyboard.press('ArrowRight')
    }
  })

test('shapes that come into the drawing above it are brought clear of the bar', async ({ page }) => {
  await openApp(page, EXAMPLE)
  await phase(page, 'Pilot').click()
  await viewAtRest(page)
  // The camera is placed by hand first: the framing is a person's then, and no fit of the view moves the drawing.
  await page.mouse.move(640, 420)
  await page.mouse.wheel(0, 120)
  await viewAtRest(page)
  // Three shapes come in with Pilot, far above the line, as a block does: where the bar is.
  const top = await page.evaluate(() => Math.min(...Object.values(window.__app.useDoc.getState().doc.nodes).map((node) => (node as { position: { z: number } }).position.z)))
  await addShapes(page, ['Reviewers', 'Risk router', 'Second reader'].map((label, at) => ({ id: `n_above_${at}`, label, x: -340 + at * 260, z: top - 330 })))
  await page.waitForTimeout(1500)
  const under = (await bar(page).boundingBox())!
  // The pixels a unit of the drawing takes on the page, read from two shapes of the line.
  const scale = ((await shapeOnPage(page, 'n_build')).x - (await shapeOnPage(page, 'n_ticket')).x) / ((await nodePosition(page, 'n_build')).x - (await nodePosition(page, 'n_ticket')).x)
  for (const at of [0, 1, 2]) {
    const middle = await shapeOnPage(page, `n_above_${at}`)
    const depth = await page.evaluate((id) => (window.__app.useDoc.getState().doc.nodes[id] as unknown as { size: { depth: number } }).size.depth, `n_above_${at}`)
    // The shape's upper edge on the page stands under the bar's lower edge.
    expect(middle.y - (depth / 2) * scale, `n_above_${at}`).toBeGreaterThanOrEqual(under.y + under.height)
  }
})

test('in Basic nothing of phases is drawn over a drawing with no phases, and the whole drawing shows', async ({ page }) => {
  await openApp(page, 'app=basic&sample=tiny&mode=2d')
  await expect(overStage(page)).toHaveCount(0)
  expect((await stage(page)).shown).toBeNull()
})
