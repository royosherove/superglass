import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { drawnAt, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { win } from './phasesWindow.ts'

/*
 * An example that has phases, opened from the dialog of examples: from AI factory it stands in the view "Phases",
 * on its first phase; from Basic it stays in Basic, on its first phase with the window "Phases" in sight. One
 * message says so. The next example, which has no phases, stands where the person was before. The other files
 * open this example by its address, which shows all its phases at once.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const PHASED = 'Ticket to pull request in three phases'
const PLAIN = 'Delivery workflow'
const OPENED = `Opened ${PHASED} on “Today”, phase 1 of 3`
const ARROWS = 'The arrows beside the phase names show the next.'

const FROM_A_VIEW = `${OPENED}. You are in the view “Phases”. ${ARROWS}`
/** Nobody is moved from Basic, so the message says nothing of a move. */
const FROM_BASIC = `${OPENED}. ${ARROWS}`

const BUILD = { appMode: 'factory', factoryView: 'build' }
const BASIC = { appMode: 'basic', factoryView: 'build' }
const PHASES = { appMode: 'factory', factoryView: 'phases' }

/** Where a person starts in each of the two interfaces, where the example with phases then stands, and what the message says. */
const STARTS = [
  { ui: 'classic', start: 'Build', query: 'sample=tiny&mode=2d', from: BUILD, stands: PHASES, says: FROM_A_VIEW },
  { ui: 'classic', start: 'Basic', query: 'sample=tiny&mode=2d&app=basic', from: BASIC, stands: BASIC, says: FROM_BASIC },
  { ui: 'simple', start: 'Basic', query: 'sample=tiny&mode=2d&app=basic&shell=lean', from: BASIC, stands: BASIC, says: FROM_BASIC },
  { ui: 'simple', start: 'Build', query: 'sample=tiny&mode=2d&shell=lean', from: BUILD, stands: PHASES, says: FROM_A_VIEW },
] as const

interface Place {
  drawing: string
  appMode: string
  factoryView: string
  /** The phase in hand, and the shapes the stage shows as of it, by their names. */
  inHand: string | null
  there: string[] | null
  /** What the classic UI keeps in this browser of the interface and the view that a person chose. */
  kept: Array<string | null>
}

const place = (page: Page): Promise<Place> =>
  page.evaluate(() => {
    const ui = window.__app.useUI.getState()
    const { doc } = window.__app.useDoc.getState()
    return {
      drawing: doc.name,
      appMode: ui.appMode,
      factoryView: ui.factoryView,
      inHand: (doc.phases ?? []).find((phase: { id: string }) => phase.id === ui.phaseAt)?.name ?? null,
      there: ui.phaseHolds ? ui.phaseHolds.shapes.map((id: string) => doc.nodes[id].label).sort() : null,
      kept: [localStorage.getItem('superglass.interface'), localStorage.getItem('superglass.factoryView')],
    }
  })

/** The key of "Browse examples", and a press on the example's card: under `tab` where one is named, else under the first tab that holds it. */
async function openExample(page: Page, name: string, tab?: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Alt+o')
  if (tab) await page.locator('.ex-dialog').getByRole('tab', { name: tab, exact: true }).click()
  await (await exampleCard(page, name)).click()
  await expect(page.locator('.ex-dialog')).toHaveCount(0)
  await expect.poll(async () => (await place(page)).drawing).toBe(name)
  await viewAtRest(page)
}

const onScreen = (page: Page, words: string) => page.getByText(words, { exact: true }).filter({ visible: true }).first()

/** How far the words on the screen are cut, in px: 0 where they stand whole (the simple UI's line holds two lines and ends a longer message with an ellipsis). */
const cut = (page: Page, words: string) => onScreen(page, words).evaluate((el) => Math.max(el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth, 0))

/** The numbers of a run that the phases' window draws: none in Basic, and none for a drawing that is marked as a picture. */
const numbers = (page: Page) => win(page).locator('.ph-plate__fact, [data-roadmap="number"]')

const TITLES = {
  Build: 'from Build, an example with phases, opened from the examples, stands in the view “Phases” on its first phase and says so; the next example stands where the person was',
  Basic: 'from Basic, an example with phases, opened from the examples, stays in Basic on its first phase with the window Phases in sight and says so; the next example stays in Basic',
} as const

for (const { ui, start, query, from, stands, says } of STARTS) {
  test(`in the ${ui} UI, ${TITLES[start]}`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    expect(await place(page)).toMatchObject({ ...from, kept: [null, null] })

    await page.keyboard.press('ControlOrMeta+Alt+o')
    await expect((await exampleCard(page, PHASED)).locator('.ex-card__meta')).toHaveText('3 phases, 1 layer, 7 shapes, 1 diagram inside')
    await page.keyboard.press('Escape')
    await expect(page.locator('.ex-dialog')).toHaveCount(0)

    await openExample(page, PHASED)
    expect(await place(page)).toEqual({
      drawing: PHASED,
      ...stands,
      inHand: 'Today',
      there: ['Build', 'Manual deploy', 'Production', 'Review', 'Ticket'],
      kept: [null, null],
    })
    await expect(onScreen(page, says)).toBeVisible()
    expect(await cut(page, says), 'the message stands whole').toBe(0)
    await expect(win(page).locator('[role="radio"][aria-checked="true"]')).toHaveText('Today')
    if (start === 'Basic') await expect(numbers(page)).toHaveCount(0)

    // The arrow beside the names, pressed twice: the reviewer agent comes in, then the deploy pipeline.
    const next = win(page).getByRole('button', { name: 'Next phase', exact: true })
    await next.click()
    await expect.poll(async () => (await place(page)).there).toContain('Reviewer agent')
    await next.click()
    await expect(win(page).locator('[role="radio"][aria-checked="true"]')).toHaveText('Scale')
    expect((await place(page)).there).toEqual(expect.arrayContaining(['Reviewer agent', 'Deploy pipeline']))

    await openExample(page, PLAIN)
    expect(await place(page)).toEqual({ drawing: PLAIN, ...from, inHand: null, there: null, kept: [null, null] })
    await expect(onScreen(page, `Opened ${PLAIN}`)).toBeVisible()
    expect(errors).toEqual([])
  })
}

const RELEASE = 'A release, rolled out in steps'

/** The phases' window: the phase at its head with its place, and its lower line with the px its words are cut by. */
const windowSays = (page: Page) =>
  win(page).evaluate((bar) => {
    const head = bar.querySelector('[data-testid="phase-named"]')
    const news = bar.querySelector('[data-testid="phase-news"]')!
    return {
      phase: head?.querySelector('.ph-plate__name')?.textContent,
      place: head?.querySelector('.ph-plate__at')?.textContent,
      brings: news.textContent,
      cut: news.scrollWidth - news.clientWidth,
    }
  })

for (const { ui, query, says } of STARTS.filter(({ start }) => start === 'Build')) {
  test(`in the ${ui} UI the release rolled out in steps, opened by its card under “Operations”, stands in the view “Phases” on “Before”, 1 of 4: the window says what the phase brings, whole, and nothing about a number; three presses on the arrow bring “After”, 4 of 4`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    await openExample(page, RELEASE, 'Operations')
    expect(await place(page)).toMatchObject({ drawing: RELEASE, appMode: 'factory', factoryView: 'phases', inHand: 'Before' })
    const opened = says.replace(OPENED, `Opened ${RELEASE} on “Before”, phase 1 of 4`)
    await expect(onScreen(page, opened)).toBeVisible()
    expect(await cut(page, opened), 'the message stands whole').toBe(0)
    expect(await windowSays(page)).toEqual({ phase: 'Before', place: '1 of 4', brings: 'Before: 8 shapes and 10 connectors', cut: 0 })
    // The drawing is marked as a picture: the window has no number, and no sentence in a number's place.
    await expect(numbers(page)).toHaveCount(0)
    await expect(win(page)).not.toContainText('No number')

    const next = win(page).getByRole('button', { name: 'Next phase', exact: true })
    for (const phase of ['Canary', 'Midway', 'After']) {
      await next.click()
      await expect(win(page).locator('[role="radio"][aria-checked="true"]')).toHaveText(phase)
    }
    expect(await windowSays(page)).toMatchObject({ phase: 'After', place: '4 of 4', cut: 0 })
    expect(errors).toEqual([])
  })
}

const CLOUD = 'From one server to two regions'
/** What the window says of each later phase, in the order the arrow brings them. */
const GROWS = [
  { phase: 'Balanced', place: '2 of 3', brings: 'Balanced: 6 new, 1 taken away' },
  { phase: 'Two regions', place: '3 of 3', brings: 'Two regions: 16 new, 1 taken away' },
] as const

for (const { ui, query, says } of STARTS.filter(({ start }) => start === 'Build')) {
  test(`in the ${ui} UI “From one server to two regions”, opened by its card under “Cloud”, stands in the flat view, in the view “Phases” on “One server”, 1 of 3: the window says what the phase brings, whole; two presses on the arrow bring “Two regions”, 3 of 3`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    await openExample(page, CLOUD, 'Cloud')
    expect(await place(page)).toMatchObject({ drawing: CLOUD, appMode: 'factory', factoryView: 'phases', inHand: 'One server' })
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode)).toBe('2d')
    const opened = says.replace(OPENED, `Opened ${CLOUD} on “One server”, phase 1 of 3`)
    await expect(onScreen(page, opened)).toBeVisible()
    expect(await cut(page, opened), 'the message stands whole').toBe(0)
    expect(await windowSays(page)).toEqual({ phase: 'One server', place: '1 of 3', brings: 'One server: 8 shapes and 2 connectors', cut: 0 })

    const next = win(page).getByRole('button', { name: 'Next phase', exact: true })
    for (const grown of GROWS) {
      await next.click()
      await expect(win(page).locator('[role="radio"][aria-checked="true"]')).toHaveText(grown.phase)
      await viewAtRest(page)
      expect(await windowSays(page)).toEqual({ ...grown, cut: 0 })
    }
    expect(errors).toEqual([])
  })
}

const NETWORK = 'Bike stations on the network'
/** What the window says of each later phase, in the order the arrow brings them. */
const JOINS = [
  { phase: 'Fibre', place: '2 of 3', brings: 'Fibre: 6 new, 6 taken away' },
  { phase: 'Spare link', place: '3 of 3', brings: 'Spare link: 1 new' },
] as const

for (const { ui, query, says } of STARTS.filter(({ start }) => start === 'Build')) {
  test(`in the ${ui} UI “Bike stations on the network”, opened by its card under “Network”, stands in the flat view, in the view “Phases” on “4G only”, 1 of 3: the window says what the phase brings, whole; two presses on the arrow bring “Spare link”, 3 of 3`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    await openExample(page, NETWORK, 'Network')
    expect(await place(page)).toMatchObject({ drawing: NETWORK, appMode: 'factory', factoryView: 'phases', inHand: '4G only' })
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode)).toBe('2d')
    const opened = says.replace(OPENED, `Opened ${NETWORK} on “4G only”, phase 1 of 3`)
    await expect(onScreen(page, opened)).toBeVisible()
    expect(await cut(page, opened), 'the message stands whole').toBe(0)
    expect(await windowSays(page)).toEqual({ phase: '4G only', place: '1 of 3', brings: '4G only: 17 shapes and 12 connectors', cut: 0 })

    const next = win(page).getByRole('button', { name: 'Next phase', exact: true })
    for (const joined of JOINS) {
      await next.click()
      await expect(win(page).locator('[role="radio"][aria-checked="true"]')).toHaveText(joined.phase)
      await viewAtRest(page)
      expect(await windowSays(page)).toEqual({ ...joined, cut: 0 })
    }
    expect(errors).toEqual([])
  })
}

const STATION = 'One station, filled two ways'
/** What the one station shows on "Design", by name: a gate, two stations and three slots, and no product. */
const DESIGN = ['Build', 'Code sandbox', 'Coding agent', 'Model service', 'Spec gate', 'Verify']
/** The row of products that each later phase brings, under its own name. */
const ROWS = [
  { phase: 'As services', brings: ['Claude Code', 'Claude Platform', 'E2B'] },
  { phase: 'On a laptop', brings: ['Docker Sandboxes', 'Ollama', 'OpenCode'] },
] as const

for (const { ui, query, says } of STARTS.filter(({ start }) => start === 'Build')) {
  test(`in the ${ui} UI the one station, opened by its card under “Factory specs”, stands in 3D in the view “Phases” on “Design”, 1 of 3, and no product is named on the screen; each press on “Next phase” shows one row of three products`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    await openExample(page, STATION, 'Factory specs')
    expect(await place(page)).toMatchObject({ drawing: STATION, appMode: 'factory', factoryView: 'phases', inHand: 'Design', there: DESIGN })
    expect(await page.evaluate(() => window.__app.useUI.getState().viewMode)).toBe('3d')
    await expect(onScreen(page, says.replace(OPENED, `Opened ${STATION} on “Design”, phase 1 of 3`))).toBeVisible()
    expect(await windowSays(page)).toMatchObject({ phase: 'Design', place: '1 of 3', brings: 'Design: 6 shapes and 5 connectors' })
    for (const product of ROWS.flatMap((row) => row.brings)) await expect(page.getByText(product).filter({ visible: true })).toHaveCount(0)

    const next = win(page).getByRole('button', { name: 'Next phase', exact: true })
    for (const { phase, brings } of ROWS) {
      await next.click()
      await expect(win(page).locator('[role="radio"][aria-checked="true"]')).toHaveText(phase)
      expect((await place(page)).there).toEqual([...DESIGN, ...brings, phase].sort())
    }
    expect(await windowSays(page)).toMatchObject({ phase: 'On a laptop', place: '3 of 3' })
    expect(errors).toEqual([])
  })
}

const FACTORY = 'Abstract factories with phases'
/** The ten products that "As services" brings to the whole factory, west to east, each after the slot that it fills. */
const FILLED = [
  ['Work tracker', 'GitHub Issues'],
  ['Spec store', 'Notion'],
  ['Code sandbox', 'E2B'],
  ['Coding agent', 'Claude Code'],
  ['Model gateway', 'OpenRouter'],
  ['Model service', 'Claude Platform'],
  ['CI runners', 'GitHub Actions'],
  ['Code host', 'GitHub'],
  ['Deploy tool', 'Octopus Deploy'],
  ['Monitoring', 'Datadog'],
] as const
/** The ten, each with the id of the shape that the Library has by its name. */
const IN_ITS_SHAPE = [
  ['GitHub Issues', 'github-issues'],
  ['Notion', 'notion'],
  ['E2B', 'e2b'],
  ['Claude Code', 'claude-code'],
  ['OpenRouter', 'openrouter'],
  ['Claude Platform', 'claude-platform'],
  ['GitHub Actions', 'github-actions'],
  ['GitHub', 'github'],
  ['Octopus Deploy', 'octopus-deploy'],
  ['Datadog', 'datadog'],
]

/** The eight products that "One cloud" brings, each after the slot that it fills and the id of its shape: one product fills two slots. */
const ONE_CLOUD = [
  ['Spec store', 'n_cloud_spec_store', 'Kiro'],
  ['Code sandbox', 'n_cloud_sandbox', 'AWS Lambda MicroVMs'],
  ['Coding agent', 'n_cloud_agent', 'Kiro'],
  ['Model service', 'n_cloud_model', 'AWS Bedrock'],
  ['CI runners', 'n_cloud_ci', 'AWS CodeBuild'],
  ['Code host', 'n_cloud_code_host', 'AWS CodeCommit'],
  ['Deploy tool', 'n_cloud_deployer', 'AWS CodeDeploy'],
  ['Monitoring', 'n_cloud_monitoring', 'AWS CloudWatch'],
] as const
/** The two products of "As services" that stay in "One cloud". */
const KEPT = ['GitHub Issues', 'OpenRouter']
/** The ten products of the last phase, west to east, each after the slot that it fills. */
const ON_YOUR_MACHINES = [
  ['Work tracker', 'Plane'],
  ['Spec store', 'GitHub Spec Kit'],
  ['Code sandbox', 'Agent Sandbox'],
  ['Coding agent', 'OpenCode'],
  ['Model gateway', 'LiteLLM'],
  ['Model service', 'vLLM'],
  ['CI runners', 'Dagger'],
  ['Code host', 'Forgejo'],
  ['Deploy tool', 'Argo CD'],
  ['Monitoring', 'SigNoz'],
] as const

for (const { ui, query, says } of STARTS.filter(({ start }) => start === 'Build')) {
  test(`in the ${ui} UI the whole factory, opened by its card “${FACTORY}” under “Factory specs”, stands in the view “Phases” on “Design”, 1 of 4, and no product is named on the screen; “Next phase” shows the row “As services” with ten products, each under its slot and each in the shape of its name; again, “One cloud”: eight slots get a new product and two keep theirs; again, the last phase: all ten change; the card of a product says that it is a product`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    await openExample(page, FACTORY, 'Factory specs')
    expect(await place(page)).toMatchObject({ drawing: FACTORY, appMode: 'factory', factoryView: 'phases', inHand: 'Design' })
    const design = (await place(page)).there!
    expect(design).toHaveLength(23)
    await expect(onScreen(page, says.replace(OPENED, `Opened ${FACTORY} on “Design”, phase 1 of 4`))).toBeVisible()
    expect(await windowSays(page)).toMatchObject({ phase: 'Design', place: '1 of 4', brings: 'Design: 23 shapes and 23 connectors' })
    for (const [, product] of FILLED) await expect(page.getByText(product).filter({ visible: true })).toHaveCount(0)

    const next = win(page).getByRole('button', { name: 'Next phase', exact: true })
    // The bar shortens its four names where the window is narrow: the phase in hand is read by its whole name.
    const inHand = win(page).locator('[role="radio"][aria-checked="true"]')
    await next.click()
    await expect(inHand).toHaveAccessibleName('As services')
    expect(await windowSays(page)).toMatchObject({ phase: 'As services', place: '2 of 4' })
    expect((await place(page)).there).toEqual([...design, 'As services', ...FILLED.map(([, product]) => product)].sort())
    const drawn = () =>
      page.evaluate(() => {
        const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ label: string; concept?: string; position: { x: number } }>
        return Object.fromEntries(nodes.map((node) => [node.label, { x: node.position.x, shape: node.concept ?? null }]))
      })
    const columns = await drawn()
    for (const [slot, product] of FILLED) expect(columns[product].x, product).toBe(columns[slot].x)
    // Each of the ten is made from the shape that the Library has by its name.
    await expect.poll(async () => Object.entries(await drawn()).filter(([name, { shape }]) => FILLED.some(([, product]) => product === name) && shape !== null).map(([name, { shape }]) => [name, shape]).sort()).toEqual([...IN_ITS_SHAPE].sort())

    await viewAtRest(page)
    const plate = await shapeOnPage(page, 'n_picked_deployer')
    await page.mouse.move(plate.x - 60, plate.y - 4)
    await page.mouse.move(plate.x, plate.y, { steps: 8 })
    const card = page.locator('.whatis')
    await expect(card).toContainText('A product: a single-purpose service.')
    await expect(card).toContainText('Here it fills the slot “Deploy tool”.')

    // A product in its shape: its card is headed as the card of that shape is, and then says what a plate says.
    await page.mouse.move(8, 8)
    await expect(card).toHaveCount(0)
    await viewAtRest(page)
    const agent = await shapeOnPage(page, 'n_picked_agent')
    await page.mouse.move(agent.x - 60, agent.y - 4)
    await page.mouse.move(agent.x, agent.y, { steps: 8 })
    await expect(card.locator('.whatis__name')).toHaveText('Claude Code')
    await expect(card.locator('.whatis__sentence')).toHaveText('Claude as a coding agent in the terminal, IDE, desktop or web.')
    await expect(card).toContainText('A product: a single-purpose service.')
    await expect(card).toContainText('Here it fills the slot “Coding agent”.')

    // "One cloud": a second row comes in with eight products, each under its slot; two slots keep the product they had.
    await page.mouse.move(8, 8)
    await expect(card).toHaveCount(0)
    await next.click()
    await expect(inHand).toHaveAccessibleName('One cloud')
    await expect.poll(() => windowSays(page)).toMatchObject({ phase: 'One cloud', place: '3 of 4', brings: 'One cloud: 17 new, 16 taken away' })
    await expect.poll(async () => (await place(page)).there).toEqual([...design, 'As services', 'One cloud', ...KEPT, ...ONE_CLOUD.map(([, , product]) => product)].sort())
    const xOf = await page.evaluate(() => {
      const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; position: { x: number } }>
      return Object.fromEntries(nodes.map((node) => [node.id, node.position.x]))
    })
    for (const [slot, id] of ONE_CLOUD) expect(xOf[id], id).toBe(columns[slot].x)

    // The last phase: the stage holds the design and one row of ten, each under its slot, and nothing of the two rows before it.
    await next.click()
    await expect(inHand).toHaveAccessibleName('On your machines')
    await expect.poll(() => windowSays(page)).toMatchObject({ phase: 'On your machines', place: '4 of 4', brings: 'On your machines: 21 new, 22 taken away' })
    await expect.poll(async () => (await place(page)).there).toEqual([...design, 'On your machines', ...ON_YOUR_MACHINES.map(([, product]) => product)].sort())
    for (const [slot, product] of ON_YOUR_MACHINES) expect(columns[product].x, product).toBe(columns[slot].x)

    // A product with no shape of its own stands on a plain plate: its card says what a product's card says.
    await viewAtRest(page)
    const plain = await shapeOnPage(page, 'n_own_deployer')
    await page.mouse.move(plain.x - 60, plain.y - 4)
    await page.mouse.move(plain.x, plain.y, { steps: 8 })
    await expect(card).toContainText('A product: open source that a team can run itself.')
    await expect(card).toContainText('Here it fills the slot “Deploy tool”.')
    expect(errors).toEqual([])
  })
}

interface Spot {
  x: number
  z: number
}

/** A rectangle of the drawing, by its four edges. */
interface Edges {
  west: number
  east: number
  north: number
  south: number
}

const inside = ({ west, east, north, south }: Edges, { x, z }: Spot): boolean => x > west && x < east && z > north && z < south

/** The first server of the western region as the drawing in the store has it: where it starts, where it stands from a later phase on, and the two subnets of the west. */
function serverThatMoves(page: Page): Promise<{ id: string; home: Spot; moved: Spot; open: Edges; closed: Edges }> {
  return page.evaluate(() => {
    const shapes: Array<{ id: string; label: string; position: Spot; size: { width: number; depth: number }; later?: Array<{ position: Spot }> }> = Object.values(window.__app.useDoc.getState().doc.nodes)
    const named = (label: string) => shapes.find((shape) => shape.label === label)!
    const edges = (label: string): Edges => {
      const { position, size } = named(label)
      return { west: position.x - size.width / 2, east: position.x + size.width / 2, north: position.z - size.depth / 2, south: position.z + size.depth / 2 }
    }
    const { id, position, later } = named('West server 1')
    return { id, home: { x: position.x, z: position.z }, moved: later![0].position, open: edges('Public subnet: West'), closed: edges('Private subnet: West') }
  })
}

const drawingText = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const stepsOfUndo = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)

for (const { ui, query } of STARTS.filter(({ start }) => start === 'Build')) {
  test(`in the ${ui} UI the first server of “From one server to two regions” is drawn in the public subnet on “One server” and in the private subnet from “Balanced” on: “Next phase” moves it, “Previous phase” puts it back, and nothing is written`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    await openExample(page, CLOUD, 'Cloud')
    const { id, home, moved, open, closed } = await serverThatMoves(page)
    expect([inside(open, home), inside(closed, home), inside(open, moved), inside(closed, moved)]).toEqual([true, false, false, true])
    const before = await drawingText(page)
    await expect.poll(() => drawnAt(page, id), 'on “One server”').toEqual(home)

    const arrow = (name: string) => win(page).getByRole('button', { name, exact: true })
    const presses = [
      { press: 'Next phase', brings: 'Balanced', stands: moved },
      { press: 'Next phase', brings: 'Two regions', stands: moved },
      { press: 'Previous phase', brings: 'Balanced', stands: moved },
      { press: 'Previous phase', brings: 'One server', stands: home },
    ]
    for (const { press, brings, stands } of presses) {
      await arrow(press).click()
      await expect(win(page).locator('[role="radio"][aria-checked="true"]')).toHaveText(brings)
      await expect.poll(() => drawnAt(page, id), `on “${brings}”`).toEqual(stands)
    }
    expect(await drawingText(page)).toBe(before)
    expect(await stepsOfUndo(page)).toBe(0)
    expect(errors).toEqual([])
  })
}

const presenting = (page: Page) => page.evaluate(() => (window.__app.useUI.getState() as unknown as { presenting: boolean }).presenting)

for (const { ui, query } of STARTS.filter(({ start }) => start === 'Build')) {
  test(`in the ${ui} UI “Present” in the window of phases walks “From one server to two regions” from the phase in hand: the plate names each phase and its place, the first server is drawn where that phase has it, and nothing is written`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    await openExample(page, CLOUD, 'Cloud')
    const { id, home, moved, open, closed } = await serverThatMoves(page)
    expect([inside(open, home), inside(closed, moved)]).toEqual([true, true])
    const before = await drawingText(page)
    const inHand = win(page).locator('[role="radio"][aria-checked="true"]')
    await win(page).getByRole('button', { name: 'Next phase', exact: true }).click()
    await expect(inHand).toHaveText('Balanced')

    await win(page).locator('button[data-command="factory.present"]').click()
    await expect(win(page)).toHaveCount(0)
    const plate = page.getByTestId('phase-plate')
    const slides = [
      { key: null, name: 'Balanced', at: '2 of 3', stands: moved },
      { key: 'ArrowRight', name: 'Two regions', at: '3 of 3', stands: moved },
      { key: 'ArrowLeft', name: 'Balanced', at: '2 of 3', stands: moved },
      { key: 'ArrowLeft', name: 'One server', at: '1 of 3', stands: home },
    ]
    for (const { key, name, at, stands } of slides) {
      if (key) await page.keyboard.press(key)
      await expect(plate.locator('.ph-plate__name')).toHaveText(name)
      await expect(plate.locator('.ph-plate__at')).toHaveText(at)
      await expect.poll(() => drawnAt(page, id), `presenting “${name}”`).toEqual(stands)
    }

    await page.keyboard.press('Escape')
    await expect.poll(() => presenting(page)).toBe(false)
    await expect(inHand).toHaveText('One server')
    expect(await drawingText(page)).toBe(before)
    expect(await stepsOfUndo(page)).toBe(0)
    expect(errors).toEqual([])
  })
}
