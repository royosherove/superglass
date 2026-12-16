import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, viewAtRest as cameraAtRest } from './helpers.ts'

/**
 * The direction of the selected lines can be reversed. The command that turns connectors round was there and
 * hard to find: here a person drags a box over lines, reads "Reverse" on the bar, presses it, is told how many
 * were turned, and one Undo gives them back; typed as "reverse line direction on selected lines" it is found
 * in the list of commands. The example is "Ticket to merged pull request" in the flat view, in a window of 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ticket-to-pull-request&mode=2d'

interface End {
  nodeId: string
  side: string
  offset?: number
  inside?: string
}

interface Connector {
  id: string
  source: End
  target: End
  label: string
  labelAlong?: number
  waypoints?: Array<{ x: number; z: number }>
  style: { arrowStart: string; arrowEnd: string }
}

interface Point {
  x: number
  y: number
}

/** The command's one name, read from the command: the bar's tooltip and the list of commands say it. */
const titleOf = (page: Page) =>
  page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'style.reverse')!.title)

const connectors = (page: Page) => page.evaluate(() => structuredClone(window.__app.useDoc.getState().doc.edges)) as Promise<Record<string, Connector>>
const shapes = (page: Page) => page.evaluate(() => structuredClone(window.__app.useDoc.getState().doc.nodes)) as Promise<Record<string, unknown>>
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const selection = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection as { nodeIds: string[]; edgeIds: string[] })

/** The connector that leads from one shape to another, by the shapes' names. */
const connectorId = (page: Page, from: string, to: string) =>
  page.evaluate(
    ([from, to]) => {
      const { doc } = window.__app.useDoc.getState()
      const named = (name: string) => (Object.values(doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === name)!.id
      return (Object.values(doc.edges) as Connector[]).find((edge) => edge.source.nodeId === named(from) && edge.target.nodeId === named(to))!.id
    },
    [from, to],
  )

/** The box of a shape on the page, in the flat view. */
const boxOf = (page: Page, name: string) =>
  page.evaluate((name) => {
    const { useDoc, bridge } = window.__app
    const node = (Object.values(useDoc.getState().doc.nodes) as Array<{ label: string; position: { x: number; z: number }; size: { width: number; depth: number } }>).find((one) => one.label === name)!
    const { camera, gl } = bridge.root
    camera.updateMatrixWorld()
    const rect = gl.domElement.getBoundingClientRect()
    const onPage = (x: number, z: number) => {
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    }
    const a = onPage(node.position.x - node.size.width / 2, node.position.z - node.size.depth / 2)
    const b = onPage(node.position.x + node.size.width / 2, node.position.z + node.size.depth / 2)
    return { left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) }
  }, name)

/**
 * A connector as the stage draws it (the app's own router, served by the page's dev server): its line on the
 * plane, corner by corner, to a unit, and on the page; and where its bend points stand on the page.
 */
const drawn = (page: Page, id: string) =>
  page.evaluate(
    async ([id, router]) => {
      const { getRoutes } = await import(/* @vite-ignore */ router)
      const { useDoc, bridge } = window.__app
      const { camera, gl } = bridge.root
      camera.updateMatrixWorld()
      const rect = gl.domElement.getBoundingClientRect()
      const { doc } = useDoc.getState()
      const points = getRoutes(doc).get(id).points as Array<{ x: number; y: number; z: number }>
      const onPage = (p: { x: number; y: number; z: number }) => {
        const v = camera.position.clone().set(p.x, p.y, p.z).project(camera)
        return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
      }
      const plane = (p: { x: number; z: number }) => ({ x: Math.round(p.x), z: Math.round(p.z) })
      const bends = ((doc.edges[id].waypoints ?? []) as Array<{ x: number; z: number }>).map((p) => onPage({ ...p, y: 0 }))
      return { line: points.map(plane), onPage: points.map(onPage), bends }
    },
    [id, '/src/geometry/routing.ts'],
  ) as Promise<{ line: Array<{ x: number; z: number }>; onPage: Point[]; bends: Point[] }>

/** The middle of a connector's longest drawn stretch: where a press takes the connector and no shape. */
async function middleOf(page: Page, id: string): Promise<Point> {
  const { onPage } = await drawn(page, id)
  const stretches = onPage.slice(1).map((to, i) => ({ from: onPage[i], to, length: Math.hypot(to.x - onPage[i].x, to.y - onPage[i].y) }))
  const longest = stretches.reduce((a, b) => (b.length > a.length ? b : a))
  return { x: (longest.from.x + longest.to.x) / 2, y: (longest.from.y + longest.to.y) / 2 }
}

/** A click on a connector; with `shift`, added to what is selected. */
async function clickConnector(page: Page, id: string, shift = false): Promise<void> {
  // A place read while the view still moves is where the connector stood, and the click lands beside it.
  await cameraAtRest(page)
  const at = await middleOf(page, id)
  if (shift) await page.keyboard.down('Shift')
  await page.mouse.click(at.x, at.y)
  if (shift) await page.keyboard.up('Shift')
  await expect.poll(async () => (await selection(page)).edgeIds).toContain(id)
}

/** Waits until the view has come to rest: a shape stands on the page where it stood a moment before. */
async function viewAtRest(page: Page): Promise<void> {
  let last = ''
  await expect
    .poll(async () => {
      const now = JSON.stringify(await boxOf(page, 'Pull request'))
      const still = now === last
      last = now
      return still
    })
    .toBe(true)
}

/** Opens the example and waits for its view to rest, so that a place read from the page is where a press lands. */
async function openExample(page: Page, query = SAMPLE): Promise<string[]> {
  const errors = await openApp(page, query)
  await viewAtRest(page)
  return errors
}

/** Drags a box over the line from Pull request to Reviewer agent: it begins on empty canvas and catches the three shapes it touches. */
async function boxOverTheLine(page: Page): Promise<void> {
  const from = await boxOf(page, 'Pull request')
  const to = await boxOf(page, 'Reviewer agent')
  await page.mouse.move(from.left - 8, from.top - 14)
  await page.keyboard.down('ControlOrMeta')
  await page.mouse.down()
  await page.mouse.move((from.left + to.right) / 2, (from.top + to.bottom) / 2, { steps: 6 })
  await page.mouse.move((to.left + to.right) / 2, (to.top + to.bottom) / 2 + 6, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.up('ControlOrMeta')
  await expect.poll(async () => (await selection(page)).edgeIds.length).toBe(2)
}

/** The button on the bar over the selection, by the command's name. */
const reverseButton = async (page: Page) => page.getByTestId('selection-toolbar').getByRole('button', { name: await titleOf(page), exact: true })

/** The message a turn says, as a person reads it on the page. */
const said = (page: Page, words: RegExp) => expect(page.getByRole('log').getByText(words)).toBeVisible()

/** Every message of a turn that is up: each begins with the same word. */
const turnMessages = (page: Page) => page.getByRole('log').getByText(/^Reversed/)

/** The word on the bar's button, which a person reads only where it is shown: a hidden element keeps its text. */
const wordOn = (button: Locator) => button.getByText('Reverse', { exact: true })

/** What each connector of `before` must be after a turn: the ends changed places whole, the rest as it was. */
function turned(before: Connector): Connector {
  const after = { ...before, source: before.target, target: before.source }
  if (before.waypoints) after.waypoints = before.waypoints.toReversed()
  if (before.labelAlong !== undefined) after.labelAlong = Math.round((1 - before.labelAlong) * 1e5) / 1e5
  return after
}

/** T1: the selected lines reversed: by a box, the bar's word, the message and one Undo. */
async function theOwnersSentence(page: Page): Promise<void> {
  const before = await connectors(page)
  const shapesBefore = await shapes(page)
  await boxOverTheLine(page)
  const picked = await selection(page)
  expect(picked.nodeIds).toHaveLength(3)
  expect(picked.edgeIds).toHaveLength(2)
  const wasDrawn = await Promise.all(picked.edgeIds.map((id) => drawn(page, id)))

  const button = await reverseButton(page)
  await expect(wordOn(button)).toBeVisible()
  await button.hover()
  await expect(page.getByRole('tooltip')).toContainText(await titleOf(page))
  await button.click()
  await said(page, /^Reversed 2 connectors\. \S+ turns them back\.$/)

  const after = await connectors(page)
  for (const [at, id] of picked.edgeIds.entries()) {
    // The ends, the text and its place, from the document; the arrowhead, from the end of the drawn route.
    expect(after[id], id).toEqual(turned(before[id]))
    expect(after[id].style, id).toMatchObject({ arrowStart: 'none', arrowEnd: 'arrow' })
    // The same line, corner for corner, walked from its other end.
    expect((await drawn(page, id)).line, id).toEqual(wasDrawn[at].line.toReversed())
  }
  for (const id of Object.keys(before).filter((id) => !picked.edgeIds.includes(id))) expect(after[id], id).toEqual(before[id])
  expect(await shapes(page)).toEqual(shapesBefore)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => connectors(page)).toEqual(before)
  expect(await undoSteps(page)).toBe(0)
  // What the message said is no longer so: it goes with the turn.
  await expect(turnMessages(page)).toHaveCount(0)
}

test('T1: a box over two lines, "Reverse" on their bar, a message, and one Undo', async ({ page }) => {
  const errors = await openExample(page)
  await theOwnersSentence(page)
  expect(errors).toEqual([])
})

test('T2: three connectors picked one by one turn together and come back by one Undo', async ({ page }) => {
  const errors = await openExample(page)
  const before = await connectors(page)
  const three = [await connectorId(page, 'New ticket', 'Coding agent'), await connectorId(page, 'Pull request', 'CI pipeline'), await connectorId(page, 'LLM gateway', 'AWS Bedrock')]
  await clickConnector(page, three[0])
  await clickConnector(page, three[1], true)
  await clickConnector(page, three[2], true)
  expect((await selection(page)).edgeIds.toSorted()).toEqual(three.toSorted())

  await (await reverseButton(page)).click()
  await said(page, /^Reversed 3 connectors\. \S+ turns them back\.$/)
  const after = await connectors(page)
  for (const id of three) expect(after[id], id).toEqual(turned(before[id]))

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => connectors(page)).toEqual(before)
  // Redo turns the three again, and Undo gives them back once more.
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(() => connectors(page)).toEqual(after)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => connectors(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('T3: one connector says where it goes now; a second press, a right click and Shift+X turn it too', async ({ page }) => {
  const errors = await openExample(page)
  const before = await connectors(page)
  const passed = await connectorId(page, 'CI pipeline', 'Reviewer agent')
  await clickConnector(page, passed)

  await (await reverseButton(page)).click()
  await said(page, /^Reversed: it now goes from Reviewer agent to CI pipeline\. \S+ turns it back\.$/)
  expect((await connectors(page))[passed]).toEqual(turned(before[passed]))
  expect((await connectors(page))[passed].label).toBe('passed')

  // Pressed again, the document is the one it was.
  await (await reverseButton(page)).click()
  await said(page, /^Reversed: it now goes from CI pipeline to Reviewer agent\./)
  expect(await connectors(page)).toEqual(before)
  // The second message stands in the place of the first: never two ways at once.
  await expect(turnMessages(page)).toHaveCount(1)

  // By a right click on the connector: the row says the command's one name.
  const at = await middleOf(page, passed)
  await page.mouse.click(at.x, at.y, { button: 'right' })
  const row = page.getByRole('menuitem', { name: /^Reverse/ })
  await expect(row).toContainText(await titleOf(page))
  await row.click()
  await expect.poll(async () => (await connectors(page))[passed]).toEqual(turned(before[passed]))

  // By its key.
  await page.keyboard.press('Shift+X')
  await expect.poll(() => connectors(page)).toEqual(before)
  expect(errors).toEqual([])
})

/** What a turn did to a run: the second message, which only AI factory says. */
const NEVER_ENDS = 'The connector to CI pipeline waits for passed, but Reviewer agent never ends that way. 2 stories have steps that cannot happen now.'

test('T7: in AI factory a second message says what the turn did to a run, a second press takes it down, and "When" stays as set', async ({ page }) => {
  const errors = await openExample(page)
  const before = await connectors(page)
  const passed = await connectorId(page, 'CI pipeline', 'Reviewer agent')
  await clickConnector(page, passed)
  await (await reverseButton(page)).click()
  await said(page, /^Reversed: it now goes from Reviewer agent to CI pipeline\./)
  await expect(page.getByRole('log').getByText(NEVER_ENDS, { exact: true })).toBeVisible()
  await expect(page.getByTestId('selection-toolbar')).toContainText('passed')

  await (await reverseButton(page)).click()
  await said(page, /^Reversed: it now goes from CI pipeline to Reviewer agent\./)
  await expect(page.getByRole('log').getByText(NEVER_ENDS, { exact: true })).toHaveCount(0)
  expect(await connectors(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('T7 in Basic: the same turn says its own message and nothing of a run', async ({ page }) => {
  const errors = await openExample(page, `${SAMPLE}&app=basic`)
  await clickConnector(page, await connectorId(page, 'CI pipeline', 'Reviewer agent'))
  await (await reverseButton(page)).click()
  await said(page, /^Reversed: it now goes from Reviewer agent to CI pipeline\./)
  await expect(page.getByRole('log').getByText(/never ends that way|steps that cannot happen/)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('T8: with two shapes selected and no connector, Shift+X turns the connector between them and says which it took', async ({ page }) => {
  const errors = await openExample(page)
  const before = await connectors(page)
  const between = await connectorId(page, 'Coding agent', 'Pull request')
  for (const [name, shift] of [['Coding agent', false], ['Pull request', true]] as const) {
    const box = await boxOf(page, name)
    if (shift) await page.keyboard.down('Shift')
    await page.mouse.click((box.left + box.right) / 2, (box.top + box.bottom) / 2)
    if (shift) await page.keyboard.up('Shift')
  }
  expect(await selection(page)).toMatchObject({ edgeIds: [] })
  expect((await selection(page)).nodeIds).toHaveLength(2)

  await page.keyboard.press('Shift+X')
  await said(page, /^Reversed the connector between the selected shapes: it now goes from Pull request to Coding agent\./)
  expect((await connectors(page))[between]).toMatchObject({ source: before[between].target, target: before[between].source })
  expect(await undoSteps(page)).toBe(1)
  expect(errors).toEqual([])
})

test('T4: “reverse line direction on selected lines” finds the command first in the list of commands, and Enter turns what is selected', async ({ page }) => {
  const errors = await openExample(page)
  const before = await connectors(page)
  const passed = await connectorId(page, 'CI pipeline', 'Reviewer agent')
  await clickConnector(page, passed)

  await page.keyboard.press('ControlOrMeta+k')
  const list = page.getByRole('listbox', { name: 'Commands' })
  await expect(list).toBeVisible()
  // Typed as a person types it: the list's field has the keyboard when it opens.
  await page.keyboard.type('reverse line direction on selected lines')
  const first = list.getByRole('option').first()
  await expect(first).toHaveAttribute('data-command', 'style.reverse')
  await expect(first).toContainText(await titleOf(page))
  await expect(first).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')

  await expect.poll(async () => (await connectors(page))[passed]).toEqual(turned(before[passed]))
  await said(page, /^Reversed: it now goes from Reviewer agent to CI pipeline\./)
  expect(errors).toEqual([])
})

test('T5: everything selected, Shift+X turns all sixteen connectors, moves no shape, and one Undo gives them back', async ({ page }) => {
  const errors = await openExample(page)
  const before = await connectors(page)
  const shapesBefore = await shapes(page)
  expect(Object.keys(before)).toHaveLength(16)
  // A click on the empty canvas gives the keys to the stage.
  const corner = await boxOf(page, 'Pull request')
  await page.mouse.click(corner.left - 8, corner.top - 14)
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Shift+X')
  await said(page, /^Reversed 16 connectors\. /)

  // Among all sixteen some are another kind in a run once they are turned, and in AI factory their look follows
  // in the same step: the turn itself is held here, the look by the unit tests of the act.
  const withoutLook = ({ style: _style, ...rest }: Connector) => rest
  const after = await connectors(page)
  for (const id of Object.keys(before)) expect(withoutLook(after[id]), id).toEqual(withoutLook(turned(before[id])))
  expect(await shapes(page)).toEqual(shapesBefore)
  expect(await undoSteps(page)).toBe(1)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => connectors(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('T1 in Basic: the same box, the same word, the same message', async ({ page }) => {
  const errors = await openExample(page, `${SAMPLE}&app=basic`)
  await theOwnersSentence(page)
  expect(errors).toEqual([])
})

/** The bar over the selection, and on it the two things a short bar may do without: the word of "Reverse" and "Edit label". */
function selectionBar(page: Page) {
  const bar = page.getByTestId('selection-toolbar')
  return { bar, editText: bar.getByRole('button', { name: /^Edit label/ }) }
}

test('In Simulate, where the card and the legend leave little room, a bar gives up the word alone, and a bar with room for it shows it', async ({ page }) => {
  // The legend tells of a sign only once it has been on the board. At seven in the evening of the run's first day (ten
  // hours from its start at nine) the reviewer is closed and holds work up: the legend says so in a sentence, taller
  // than at the start of the run, where it is its title's line alone and every bar has room for its word. (A stage
  // this low has no room for the line of the signs over that sentence.)
  const errors = await openExample(page, `${SAMPLE}&view=simulate&at=${10 * 3600}`)
  const { bar, editText } = selectionBar(page)
  await expect(page.getByTestId('legend-waits-says')).toContainText('Reviewer holds up')

  // With the word this bar has no place clear of the stage's other bars; without it, it has one.
  await clickConnector(page, await connectorId(page, 'New ticket', 'Coding agent'))
  await expect(bar).toHaveAttribute('data-placed', 'true')
  await expect(await reverseButton(page)).toBeVisible()
  await expect(wordOn(await reverseButton(page))).toBeHidden()
  await expect(editText).toBeVisible()
  await expect(bar).not.toHaveAttribute('data-compact', 'true')

  // A shorter bar in the same window has room for the word: no width of the window takes it away.
  await clickConnector(page, await connectorId(page, 'LLM gateway', 'AWS Bedrock'))
  await expect(bar).toHaveAttribute('data-placed', 'true')
  await expect(wordOn(await reverseButton(page))).toBeVisible()
  expect(errors).toEqual([])
})

test('With the side panel dragged to its widest, the widest bar gives up the word and keeps "Edit label"; at the standard width the word is back', async ({ page }) => {
  const errors = await openExample(page)
  const { bar, editText } = selectionBar(page)
  await clickConnector(page, await connectorId(page, 'Reviewer', 'Coding agent'))
  await expect(wordOn(await reverseButton(page))).toBeVisible()

  const edge = page.getByRole('separator', { name: 'Side panel width' })
  const box = (await edge.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x - 300, box.y + box.height / 2, { steps: 8 })
  await page.mouse.up()

  await expect(wordOn(await reverseButton(page))).toBeHidden()
  await expect(editText).toBeVisible()
  await expect(bar).not.toHaveAttribute('data-compact', 'true')

  await edge.dblclick()
  await expect(wordOn(await reverseButton(page))).toBeVisible()
  expect(errors).toEqual([])
})

test('A bend point dragged off its line by its dot: turned, the connector stands on the line it stood on, and again at a second press', async ({ page }) => {
  const errors = await openExample(page)
  const approved = await connectorId(page, 'Reviewer', 'Main branch')
  await clickConnector(page, approved)
  const [dot] = (await drawn(page, approved)).bends
  await page.mouse.move(dot.x, dot.y)
  await page.mouse.down()
  await page.mouse.move(dot.x - 60, dot.y + 40, { steps: 8 })
  await page.mouse.up()
  const bent = await drawn(page, approved)
  expect(Math.hypot(bent.bends[0].x - dot.x, bent.bends[0].y - dot.y)).toBeGreaterThan(40)

  await (await reverseButton(page)).click()
  await said(page, /^Reversed: it now goes from Main branch to Reviewer\./)
  expect((await drawn(page, approved)).line).toEqual(bent.line.toReversed())
  await (await reverseButton(page)).click()
  await said(page, /^Reversed: it now goes from Reviewer to Main branch\./)
  expect((await drawn(page, approved)).line).toEqual(bent.line)
  expect(errors).toEqual([])
})
