import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Object3D } from 'three'
import { letGo, openByKeys, said, TAB, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A PlantUML file opens as a new diagram where it is let go on the drawing and by File, Open diagram: a sequence
 * diagram with its messages as a story. A file that is not opened is kept as a file on a drop, and opens nothing
 * in Open; one sentence says why. The files are made here, a few lines each.
 */

const file = (...lines: string[]): string => ['@startuml', ...lines, '@enduml'].join('\n')

/** A shop: a buyer, a group of three shapes, a class with a body, and three links. */
const ORDERS = file('left to right direction', 'actor Buyer', 'package Shop {', '  [Checkout] --> (Pay)', '  database Orders', '}', 'class Receipt {', '  +total', '}', 'Buyer --> Checkout', 'Checkout --> Orders : saves')
/** A PlantUML sequence diagram: a participant, and a message each way. */
const SEQUENCE = file('participant Buyer', 'Buyer -> Shop : order', 'Shop --> Buyer : receipt')
/** A PlantUML sequence diagram as people write one: an actor and a database, no line of a participant, and a message each way. */
const EVERYDAY = file('actor Buyer', 'database Orders', 'Buyer -> Orders : save', 'Orders --> Buyer : saved')
/** What the sentence says of the story of the two messages. */
const STORY_OF_TWO = 'Its 2 steps are a story: press Play to walk them, and open Story to read their words.'
/** A PlantUML sequence diagram with a note of two lines, a divider and a block of two branches between its messages. */
const PROOF = file(
  'participant Typesetter',
  'Typesetter -> Press : Lock the forme',
  'note over Press',
  'Ink is low',
  'Fetch a tin',
  'end note',
  '== Proof ==',
  'alt the proof is clean',
  'Press --> Typesetter : Proof pulled',
  'else a letter is turned',
  'Press --> Typesetter : Reset line four',
  'end',
)
const MACROS = file('!include /opt/kit/Container.puml', 'Kit_Person(buyer, "Buyer")', 'Kit_Box(shop, "Shop")', 'Kit_Line(buyer, shop, "orders")')

const OPENED = 'Opened “orders.puml” as a new diagram, laid out by Superglass in its own colours. The PlantUML file stays as it is.'
const WHY = 'draws with included files or macros, which Superglass does not read'
const NOT_OPENED = `“kit.puml” ${WHY}, so nothing was opened.`
const KEPT = `“kit.puml” was added as the file “Kit”, kept inside this drawing. It ${WHY}, so it was kept as a file.`

/** A warehouse: a table with a key and three columns, a class with a field of each visibility and a static method, a class of twenty-five methods, and a class of a name alone. */
const ROUND = Array.from({ length: 25 }, (_, at) => `step${at + 1}()`)
const WAREHOUSE = file('entity Depot {', '  * depot_id : number', '  --', '  town : text', '  opened : date', '  doors : number', '}', 'class Parcel {', '  +weight: int', '  -seal: Seal', '  #route: Route', '  ~tag: string', '  {static} count(): int', '}', 'class Round {', ...ROUND, '}', 'class Slip', 'Parcel --> Depot')
const WAREHOUSE_OPENED = 'Opened “warehouse.puml” as a new diagram, laid out by Superglass in its own colours. Left out: the fields and methods of 1 class, cut short. The PlantUML file stays as it is.'
const BOXES = [
  'Depot\n* depot_id : number\ntown : text\nopened : date\ndoors : number',
  'Parcel\n+weight: int\n-seal: Seal\n#route: Route\n~tag: string\nstatic count(): int',
  ['Round', ...ROUND.slice(0, 20)].join('\n'),
  'Slip',
]

/** Twenty members, each one word with no blank that is far longer than a line of the widest box. */
const ENTRIES = Array.from({ length: 20 }, (_, at) => `+entry${at}${'OfTheLongestLedgerInTheDepot'.repeat(7)}`)
const LEDGER = file('class Above', 'class Ledger {', ...ENTRIES, '}', 'class Below', 'Above --> Ledger', 'Ledger --> Below')
const LEDGER_OPENED = 'Opened “ledger.puml” as a new diagram, laid out by Superglass in its own colours. Left out: the fields and methods of 1 class, cut short. The PlantUML file stays as it is.'
/** As many signs as the box keeps of such a word, the three dots among them. */
const WORD_KEPT = 48

/** A bike share drawn with the macros of the C4 model: two persons, a boundary of three containers, a system outside, four relations, and one macro that is not read. */
const C4 = file(
  '!include <C4/C4_Container>',
  'Person(rider, "Rider")',
  'Person_Ext(mechanic, "Mechanic")',
  'System_Boundary(share, "Bike share") {',
  '  Container(app, "Rider app", "Flutter")',
  '  ContainerDb(rides, "Rides", "MySQL")',
  '  ContainerQueue(events, "Dock events", "RabbitMQ")',
  '}',
  'System_Ext(bank, "Payment provider")',
  'Rel(rider, app, "opens", "HTTPS")',
  'Rel_Back(rides, app, "is read by")',
  'BiRel(app, events, "talks with")',
  'Rel(mechanic, share, "repairs for")',
  'AddProperty("team", "Depot")',
)
const C4_OPENED =
  'Opened “bikes.puml” as a new diagram, laid out by Superglass in its own colours. Left out: 1 other thing that was not read; 1 line of the preprocessor, not run. The PlantUML file stays as it is.'
const C4_INSIDE = ['Dock events\n[Container: RabbitMQ]', 'Rider app\n[Container: Flutter]', 'Rides\n[Container: MySQL]']
const C4_ON_STAGE = {
  name: 'bikes',
  shapes: [
    ['Bike share\n[Software system]', 'c4-boundary'],
    ['Dock events\n[Container: RabbitMQ]', 'c4-queue'],
    ['Mechanic\n[External person]', 'c4-person'],
    ['Payment provider\n[Software system]', 'c4-external-system'],
    ['Rider\n[Person]', 'c4-person'],
    ['Rider app\n[Container: Flutter]', 'c4-container'],
    ['Rides\n[Container: MySQL]', 'c4-database'],
  ],
  inside: C4_INSIDE,
  lines: [
    ['is read by', 'arrow', 'none'],
    ['opens\n[HTTPS]', 'none', 'arrow'],
    ['repairs for', 'none', 'arrow'],
    ['talks with', 'arrow', 'arrow'],
  ],
}

/** A sign-in drawn as a C4 sequence file: a boundary with no brace around two components, ended by `Boundary_End()`, with a row of properties for the first of them. */
const C4_SEQUENCE = file(
  '!include <C4/C4_Sequence>',
  'Container(page, "Rider page", "React")',
  'Container_Boundary(api, "Rides API")',
  '  AddProperty("Team", "Depot")',
  "  Component(door, 'Sign in door', 'Go') ' takes the name and the code",
  '  Component(guard, "Guard", "Go")',
  'Boundary_End()',
  'ContainerDb(riders, "Riders", "MySQL")',
  'Rel(page, door, "signs in at", "HTTPS")',
  'Rel(door, guard, "asks")',
  'Rel(guard, riders, "looks up", "SQL")',
  'SHOW_LEGEND()',
)
const C4_SEQUENCE_OPENED = 'Opened “signin.puml” as a new diagram, laid out by Superglass in its own colours. Left out: 1 line of the preprocessor, not run. The PlantUML file stays as it is.'
const C4_SEQUENCE_ON_STAGE = {
  name: 'signin',
  shapes: [
    ['Guard\n[Component: Go]', 'c4-component'],
    ['Rider page\n[Container: React]', 'c4-container'],
    ['Riders\n[Container: MySQL]', 'c4-database'],
    ['Rides API\n[Container]', 'c4-boundary'],
    ['Sign in door\n[Component: Go]\nTeam: Depot', 'c4-component'],
  ],
  inside: ['Guard\n[Component: Go]', 'Sign in door\n[Component: Go]\nTeam: Depot'],
  lines: [
    ['asks', 'none', 'arrow'],
    ['looks up\n[SQL]', 'none', 'arrow'],
    ['signs in at\n[HTTPS]', 'none', 'arrow'],
  ],
}

/** What the stage holds of a C4 drawing: each label with its concept, the labels of the shapes whose middle lies inside the outline of the zone, and each connector with its heads. */
const c4OnStage = (page: Page) =>
  page.evaluate(() => {
    type Stood = { label: string; concept?: string; kind: string; position: { x: number; z: number }; size: { width: number; depth: number } }
    const { doc } = window.__app.useDoc.getState()
    const nodes = Object.values(doc.nodes as Record<string, Stood>)
    const zone = nodes.find((node) => node.kind === 'zone')
    const inside = (node: Stood): boolean =>
      zone !== undefined && node !== zone && Math.abs(node.position.x - zone.position.x) < zone.size.width / 2 && Math.abs(node.position.z - zone.position.z) < zone.size.depth / 2
    const edges = Object.values(doc.edges as Record<string, { label: string; style: { arrowStart: string; arrowEnd: string } }>)
    return {
      name: doc.name as string,
      shapes: nodes.map((node) => [node.label, node.concept ?? '']).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
      inside: nodes.filter(inside).map((node) => node.label).sort(),
      lines: edges.map((edge) => [edge.label, edge.style.arrowStart, edge.style.arrowEnd]).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    }
  })

/** A harbour as a state diagram: a start, a state with a description of two lines, a state with braces that a transition names before its braces, a choice, a transition written backwards, an end and one note. */
const HARBOUR = file(
  '[*] --> Moored',
  'Moored : waits for the tide',
  'Moored : takes on stores',
  'Moored --> Underway : casts off',
  'state Underway {',
  '  [*] --> Rowing',
  '  Rowing --> Drifting : oars shipped',
  '}',
  'state Weather <<choice>>',
  'Underway --> Weather',
  'Weather --> Beached : storm',
  'Moored <-- Weather : calm',
  'Beached --> Careened',
  'Careened --> [*]',
  'note right of Moored : at the north quay',
)
const HARBOUR_OPENED = 'Opened “harbour.puml” as a new diagram, laid out by Superglass in its own colours. Left out: 1 note. The PlantUML file stays as it is.'
const GEOMETRY = '/src/model/geometry.ts'

/**
 * What the state diagram in front holds, as the page tells it: its name, its shapes by their kinds and words in
 * the order of the letters, the states that stand inside the outline of the zone, whether each sign is smaller
 * than every state, how many signs are a plain dot (no outline: a start) and how many a ringed dot (an outline
 * wider than a state's: an end), the count of its connectors, and the heads of the one that is written backwards.
 */
const statesOnStage = (page: Page) =>
  page.evaluate(async (geometry) => {
    const { footprintBounds } = await import(geometry)
    interface Shape {
      label: string
      kind: string
      size: { width: number; depth: number }
      style: { strokeWidth: number }
    }
    interface Bounds {
      minX: number
      maxX: number
      minZ: number
      maxZ: number
    }
    const { doc } = window.__app.useDoc.getState()
    const shapes = Object.values(doc.nodes as Record<string, Shape>)
    const edges = Object.values(doc.edges as Record<string, { label: string; style: { arrowStart: string; arrowEnd: string } }>)
    const within = (inner: Bounds, outer: Bounds): boolean => inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
    const area = (one: Shape): number => one.size.width * one.size.depth
    const states = shapes.filter((one) => one.kind === 'roundedBox')
    const signs = shapes.filter((one) => one.kind === 'ellipse')
    const zone: Bounds | undefined = shapes.filter((one) => one.kind === 'zone').map((one) => footprintBounds(one))[0]
    const backwards = edges.find((edge) => edge.label === 'calm')
    return {
      name: doc.name as string,
      shapes: shapes.map((one) => `${one.kind} ${one.label}`.trim()).sort(),
      insideTheZone: states.filter((one) => zone !== undefined && within(footprintBounds(one), zone)).map((one) => one.label).sort(),
      signsAreSmaller: signs.every((sign) => states.every((state) => area(sign) < area(state))),
      plainDots: signs.filter((sign) => sign.style.strokeWidth === 0).length,
      ringedDots: signs.filter((sign) => states.every((state) => sign.style.strokeWidth > state.style.strokeWidth)).length,
      connectors: edges.length,
      backwards: backwards && [backwards.style.arrowStart, backwards.style.arrowEnd],
    }
  }, GEOMETRY)

const HARBOUR_ON_STAGE = {
  name: 'harbour',
  shapes: ['diamond', 'ellipse', 'ellipse', 'ellipse', 'roundedBox Beached', 'roundedBox Careened', 'roundedBox Drifting', 'roundedBox Moored\nwaits for the tide\ntakes on stores', 'roundedBox Rowing', 'zone Underway'],
  insideTheZone: ['Drifting', 'Rowing'],
  signsAreSmaller: true,
  plainDots: 2,
  ringedDots: 1,
  connectors: 9,
  backwards: ['arrow', 'none'],
}

const ON_STAGE = { name: 'orders', labels: ['Buyer', 'Checkout', 'Orders', 'Pay', 'Receipt\n+total', 'Shop'], connectors: 3, unsaved: true }

/** What the stage holds, as the page tells it: the labels in the order of the alphabet. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc, dirty } = window.__app.useDoc.getState()
    const labels = Object.values(doc.nodes as Record<string, { label: string }>).map((node) => node.label)
    return { name: doc.name as string, labels: labels.sort(), connectors: Object.keys(doc.edges).length, unsaved: dirty as boolean }
  })

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a PlantUML file that is let go on the drawing opens laid out in a tab of its own, with Alt held it is kept as a file, and a file of macros is kept as a file with a sentence that says why`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await letGo(page, [{ name: 'orders.puml', text: ORDERS }])
    await expect(said(page, shell, 'orders.puml')).toContainText(OPENED, { timeout: 60_000 })
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(ON_STAGE)
    expect(await tabs(page)).toEqual([first.name, 'orders*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // With Alt held the file is kept in the drawing in front as the file it is, and no tab is added.
    await letGo(page, [{ name: 'held.puml', text: ORDERS }], true)
    await expect.poll(async () => (await onStage(page)).labels, { timeout: 60_000 }).toEqual([...ON_STAGE.labels, 'Held'].sort())

    // A file that is not opened is kept as a file too, and the sentence says why.
    await letGo(page, [{ name: 'kit.puml', text: MACROS }])
    await expect(said(page, shell, 'kit.puml')).toContainText(KEPT, { timeout: 60_000 })
    await expect.poll(async () => (await onStage(page)).labels, { timeout: 60_000 }).toEqual([...ON_STAGE.labels, 'Held', 'Kit'].sort())
    expect(await tabs(page)).toEqual([first.name, 'orders*'])

    // The command that opens a diagram is found by typing the name of the format.
    const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'file.open')!.title)
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('plantuml')
    await expect(page.locator('.palette__rows [role="option"][data-command="file.open"]')).toContainText(title, { timeout: 60_000 })
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })

  test(`in ${ui} a PlantUML class and an entity that are let go on the drawing open as boxes with their fields and methods as lines`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await letGo(page, [{ name: 'warehouse.puml', text: WAREHOUSE }])
    await expect(said(page, shell, 'warehouse.puml')).toContainText(WAREHOUSE_OPENED, { timeout: 60_000 })
    // Each box holds its name and its lines to the letter; the class of twenty-five keeps its first twenty.
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual({ name: 'warehouse', labels: [...BOXES].sort(), connectors: 1, unsaved: true })
    const depths = await page.evaluate(() => {
      const nodes = Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string; size: { depth: number } }>)
      return Object.fromEntries(nodes.map((node) => [node.label.split('\n')[0], node.size.depth]))
    })
    expect(depths.Depot).toBeGreaterThan(depths.Slip)
    expect(depths.Round).toBeGreaterThan(depths.Depot)

    // The tab is new, and the first drawing is as it was.
    expect(await tabs(page)).toEqual([first.name, 'warehouse*'])
    await page.locator(TAB).first().click()
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(first)
    expect(errors).toEqual([])
  })

  test(`in ${ui} a PlantUML C4 file that is let go on the drawing opens with the C4 shapes, its containers inside their boundary`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await letGo(page, [{ name: 'bikes.puml', text: C4 }])
    await expect(said(page, shell, 'bikes.puml')).toContainText(C4_OPENED, { timeout: 60_000 })
    await expect.poll(() => c4OnStage(page), { timeout: 60_000 }).toEqual(C4_ON_STAGE)
    expect(await tabs(page)).toEqual([first.name, 'bikes*'])

    // The first drawing is as it was.
    await page.locator(TAB).first().click()
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(first)
    expect(errors).toEqual([])
  })

  test(`in ${ui} File, Open diagram opens a PlantUML file laid out in a tab of its own, and says of a file of macros that nothing was opened`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    const first = await onStage(page)

    await openByKeys(page, 'orders.puml', ORDERS)
    await expect(said(page, shell, 'orders.puml')).toContainText(OPENED, { timeout: 60_000 })
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(ON_STAGE)
    expect(await tabs(page)).toEqual([first.name, 'orders*'])

    await openByKeys(page, 'kit.puml', MACROS)
    await expect(said(page, shell, 'kit.puml')).toContainText(NOT_OPENED, { timeout: 60_000 })
    // Nothing was opened and nothing was kept: the diagram in front is as it was.
    expect(await onStage(page)).toEqual(ON_STAGE)
    expect(await tabs(page)).toEqual([first.name, 'orders*'])
    expect(errors).toEqual([])
  })

  test(`in ${ui} a PlantUML state diagram that is let go on the drawing opens with its states, a start and an end, and the states of a state inside its zone`, async ({ page }) => {
    const asked: string[] = []
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)
    page.on('request', (request) => void asked.push(request.url()))

    await letGo(page, [{ name: 'harbour.puml', text: HARBOUR }])
    await expect(said(page, shell, 'harbour.puml')).toContainText(HARBOUR_OPENED, { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => statesOnStage(page), { timeout: 60_000 }).toEqual(HARBOUR_ON_STAGE)

    // The tab is new, and the first drawing is as it was.
    expect(await tabs(page)).toEqual([first.name, 'harbour*'])
    await page.locator(TAB).first().click()
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(first)
    expect(asked.filter((url) => !url.startsWith(new URL(page.url()).origin))).toEqual([])
    expect(errors).toEqual([])
  })
}

/**
 * How far the words of a box stand past it on the ground, across and in depth, in whole units of the drawing: 0
 * where they lie inside. Null until the stage has laid the words out.
 */
test('a PlantUML sequence diagram opens as a new diagram, let go on the drawing and picked in Open diagram: a shape for each participant, a connector for each sender and receiver, the key of Play walks its messages in the order of the file, and Story counts the step in hand', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  const first = await onStage(page)
  const talk = (name: string) => ({ name, labels: ['Buyer', 'Shop'], connectors: 2, unsaved: true })
  const openedAs = (name: string): string => `Opened “${name}” as a new diagram, laid out by Superglass in its own colours. ${STORY_OF_TWO} The PlantUML file stays as it is.`

  await letGo(page, [{ name: 'seq.puml', text: SEQUENCE }])
  await expect(said(page, 'full', 'seq.puml')).toContainText(openedAs('seq.puml'), { timeout: 60_000 })
  await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(talk('seq'))
  expect(await tabs(page)).toEqual([first.name, 'seq*'])
  await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

  await openByKeys(page, 'calls.puml', SEQUENCE)
  await expect(said(page, 'full', 'calls.puml')).toContainText(openedAs('calls.puml'), { timeout: 60_000 })
  await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(talk('calls'))
  const drawn = await page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const edges = Object.values(doc.edges as Record<string, { label: string; style: { dash: string } }>)
    const stories = (doc.factory?.scenarios ?? []) as Array<{ steps: Array<{ say: string }> }>
    return { connectors: edges.map((edge) => [edge.label, edge.style.dash]), captions: stories.map((story) => story.steps.map((step) => step.say)) }
  })
  expect(drawn).toEqual({
    connectors: [
      ['order', 'solid'],
      ['receipt', 'dashed'],
    ],
    captions: [['Buyer to Shop: order', 'Shop to Buyer: receipt']],
  })

  // The key of Play plays the story of the file: the run has a beat for each message and comes to the last.
  await page.waitForFunction(() => !!window.__app.factory?.build)
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(
    () => {
      const run = window.__app.factory.useRun.getState()
      return run.status === 'ready' && run.beats === 2 && run.beat === 1
    },
    null,
    { timeout: 30_000 },
  )

  // Story counts the step in hand of the steps of the file.
  await page.keyboard.press('Shift+Digit2')
  await expect(page.getByText('Step 2 of 2').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('the notes, the heads of the blocks and the dividers of a PlantUML sequence diagram are steps of its story: after the drop its captions stand in the order of the file, the key of Play walks them to the last, and Story counts the step in hand', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  await letGo(page, [{ name: 'proof.puml', text: PROOF }])
  await expect(said(page, 'full', 'proof.puml')).toContainText('Its 7 steps are a story: press Play to walk them, and open Story to read their words. Left out: 1 block, read as one run of messages. The PlantUML file stays as it is.', { timeout: 60_000 })
  const steps = () => page.evaluate(() => (window.__app.useDoc.getState().doc.factory?.scenarios ?? []).flatMap((story: { steps: Array<{ say: string; lights?: unknown[] }> }) => story.steps.map((step) => `${step.say} (${step.lights?.length ?? 0})`)))
  // Each caption with the count of the shapes that it lights: the note its own shape, the divider and a head the sender of the next message.
  expect(await steps()).toEqual([
    'Typesetter to Press: Lock the forme (0)',
    'Note at Press: Ink is low\nFetch a tin (1)',
    'Proof (1)',
    'If the proof is clean: (1)',
    'Press to Typesetter: Proof pulled (0)',
    'Else if a letter is turned: (1)',
    'Press to Typesetter: Reset line four (0)',
  ])

  // The key of Play plays the story of the file: the run has a beat for each step, a caption too, and comes to the last.
  await page.waitForFunction(() => !!window.__app.factory?.build)
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(
    () => {
      const run = window.__app.factory.useRun.getState()
      return run.status === 'ready' && run.beats === 7 && run.beat === 6
    },
    null,
    { timeout: 30_000 },
  )

  // Story counts the step in hand of the steps of the file.
  await page.keyboard.press('Shift+Digit2')
  await expect(page.getByText('Step 7 of 7').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('a PlantUML sequence file that declares an actor and a database and no participant opens with its story: a person, a box, the key of Play walks its messages, and Story counts the step in hand', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  await openByKeys(page, 'till.puml', EVERYDAY)
  await expect(said(page, 'full', 'till.puml')).toContainText(`Opened “till.puml” as a new diagram, laid out by Superglass in its own colours. ${STORY_OF_TWO} Left out: 1 other shape, now a plain box. The PlantUML file stays as it is.`, { timeout: 60_000 })
  await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual({ name: 'till', labels: ['Buyer', 'Orders'], connectors: 2, unsaved: true })
  const kinds = await page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { kind: string }>).map((node) => node.kind))
  expect(kinds).toEqual(['person', 'box'])

  await page.waitForFunction(() => !!window.__app.factory?.build)
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(
    () => {
      const run = window.__app.factory.useRun.getState()
      return run.status === 'ready' && run.beats === 2 && run.beat === 1
    },
    null,
    { timeout: 30_000 },
  )
  await page.keyboard.press('Shift+Digit2')
  await expect(page.getByText('Step 2 of 2').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('a PlantUML C4 sequence file that is let go on the drawing opens with its components inside the boundary that `Boundary_End()` ends', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)

  await letGo(page, [{ name: 'signin.puml', text: C4_SEQUENCE }])
  await expect(said(page, 'full', 'signin.puml')).toContainText(C4_SEQUENCE_OPENED, { timeout: 60_000 })
  await expect.poll(() => c4OnStage(page), { timeout: 60_000 }).toEqual(C4_SEQUENCE_ON_STAGE)
  expect(errors).toEqual([])
})

const wordsPastTheirBox = (page: Page, name: string) =>
  page.evaluate((name) => {
    const { bridge, useDoc } = window.__app
    const nodes = useDoc.getState().doc.nodes as Record<string, { label: string; size: { width: number; depth: number } }>
    const [id, node] = Object.entries(nodes).find(([, one]) => one.label.startsWith(`${name}\n`))!
    const box = bridge.root!.scene.getObjectByName(`node:${id}`)!
    let past: { across: number; deep: number } | null = null
    box.traverse((object: Object3D) => {
      const words = object as Object3D & { text?: unknown; textRenderInfo?: { blockBounds: number[]; parameters: { text: string } } | null }
      if (words.text !== node.label || words.textRenderInfo?.parameters.text !== node.label) return
      const [left, bottom, right, top] = words.textRenderInfo.blockBounds
      const corners = [[left, bottom], [right, top]].map(([x, y]) => box.worldToLocal(object.localToWorld(object.position.clone().set(x, y, 0))))
      const farthest = (axis: 'x' | 'z', room: number): number => Math.max(0, Math.ceil(Math.max(...corners.map((corner) => Math.abs(corner[axis]))) - room / 2))
      past = { across: farthest('x', node.size.width), deep: farthest('z', node.size.depth) }
    })
    return past
  }, name)

test('a PlantUML class whose members are words with no blank, each far longer than its box is wide, opens with every word cut to one line of the box, and the words lie inside the box', async ({ page }, testInfo) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)

  await letGo(page, [{ name: 'ledger.puml', text: LEDGER }])
  await expect(said(page, 'full', 'ledger.puml')).toContainText(LEDGER_OPENED, { timeout: 60_000 })
  const ledger = ['Ledger', ...ENTRIES.map((entry) => `${entry.slice(0, WORD_KEPT - 3)}...`)].join('\n')
  await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual({ name: 'ledger', labels: ['Above', 'Below', ledger], connectors: 2, unsaved: true })
  await viewAtRest(page)
  await expect.poll(() => wordsPastTheirBox(page, 'Ledger'), { timeout: 60_000 }).toEqual({ across: 0, deep: 0 })
  await page.screenshot({ path: testInfo.outputPath('long-word-2d.png') })
  expect(errors).toEqual([])
})
