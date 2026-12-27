// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { flattenToRoot, newSubDiagram } from '../model/diagrams'
import { stageGapsOf } from '../model/stageGaps'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type * as Compare from './arrivesEqual'
import { useRemote } from './status'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { workspace } from './testkit'

/*
 * The steps of Undo in a tab that follows a file of the workspace, when another hand writes a version that says
 * the drawing as the tab holds it: no step is laid for it and what could be redone stays, while every version
 * that says anything else lays its one step. All by counts of steps, of saves and of asks, on a made workspace.
 * The drawing is a bakery: a mixer, an oven and a counter joined by a belt and a tray, a cellar with a diagram
 * inside it (a crate and a jar joined by a hoist), and a sack of flour on the loft above.
 */

/** How often the tab asked whether a version says what it holds: the real question, counted. */
const asked = vi.hoisted(() => ({ times: 0 }))
vi.mock('./arrivesEqual', async (original) => {
  const real = await original<typeof Compare>()
  const counted: typeof real.arrivesEqual = (held, arrives) => {
    asked.times += 1
    return real.arrivesEqual(held, arrives)
  }
  return { arrivesEqual: counted }
})

const PLACE = 'bakery'
const INSIDE = 'g_cellar'
/** Long enough for shapes on their way to land. */
const LANDED = 3000
/** Long enough for everything that the tab would send to be sent. */
const QUIET = 10_000
/** The bound of the row that reads a drawing of 5,000 shapes several times. */
const LARGE_DRAWING_MS = 240_000

function bakery(): ArchDocument {
  const doc = createDocument('Bakery')
  doc.layers = [createLayer('Shop', 0, 'shop'), createLayer('Loft', 1, 'loft')]
  doc.groundLayerId = 'shop'
  const box = (id: string, label: string, x: number, layerId = 'shop'): NodeItem => createNode({ id, layerId, kind: 'box', label, x, z: 0 })
  doc.nodes = {
    mixer: box('mixer', 'Mixer', 0),
    oven: box('oven', 'Oven', 200),
    counter: box('counter', 'Counter', 400),
    cellar: { ...box('cellar', 'Cellar', 600), explodesTo: INSIDE },
    flour: box('flour', 'Flour', 0, 'loft'),
  }
  doc.edges = {
    belt: createEdge({ id: 'belt', source: 'mixer', target: 'oven', label: 'Belt' }),
    tray: createEdge({ id: 'tray', source: 'oven', target: 'counter' }),
  }
  const store = {
    ...newSubDiagram('Cellar store', INSIDE),
    layers: [createLayer('Shelves', 0, 'shelves')],
    groundLayerId: 'shelves',
    nodes: { crate: box('crate', 'Crate', 0, 'shelves'), jar: box('jar', 'Jar', 200, 'shelves') },
    edges: { hoist: createEdge({ id: 'hoist', source: 'crate', target: 'jar' }) },
  }
  doc.diagrams = { [INSIDE]: store }
  return doc
}

/** A yard of `count` sheds on one layer, each joined to the next one. */
function yard(count: number): ArchDocument {
  const doc = createDocument('Yard')
  const layerId = doc.groundLayerId
  const shed = (at: number): string => `shed${at}`
  for (let at = 0; at < count; at++) {
    doc.nodes[shed(at)] = createNode({ id: shed(at), layerId, kind: 'box', label: `Shed ${at}`, x: (at % 100) * 160, z: Math.floor(at / 100) * 160 })
    doc.edges[`path${at}`] = createEdge({ id: `path${at}`, source: shed(at), target: shed((at + 1) % count) })
  }
  return doc
}

type Workspace = ReturnType<typeof workspace>
type Change = (doc: ArchDocument) => void

const stage = (): ArchDocument => useDoc.getState().doc
/** The steps that Undo and Redo hold. */
const steps = (): [undo: number, redo: number] => [useDoc.getState().past.length, useDoc.getState().future.length]
const link = (): string => useRemote.getState().state
const tick = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
/** A drawing as its file says it, the main diagram on top. */
const written = (doc: ArchDocument): string => serializeDocument(flattenToRoot(doc), { compact: true })
/** A drawing as the reader lays what its file says: a copy that shares nothing with `doc`. */
const readAgain = (doc: ArchDocument): ArchDocument => parseDocument(serializeDocument(flattenToRoot(doc))).doc
const inFile = (server: Workspace): ArchDocument => server.holds(PLACE) as ArchDocument
/** The file's drawing with one thing changed. */
function changed(server: Workspace, change: Change): ArchDocument {
  const next = readAgain(inFile(server))
  change(next)
  return next
}

/** A tab that follows the drawing in a workspace. */
async function linked(drawing: ArchDocument = bakery()): Promise<Workspace> {
  const server = workspace({ [PLACE]: drawing })
  expect(await openWorkspaceDiagram(PLACE)).toBe(true)
  return server
}

/** Another hand writes `next` into the file, and the tab has laid it and come to rest. */
async function arrives(server: Workspace, next: ArchDocument): Promise<void> {
  server.change(PLACE, next)
  await tick(LANDED)
}

/** Another hand writes the drawing that the file holds into it again. */
const sameAgain = (server: Workspace): Promise<void> => arrives(server, inFile(server))

/** Nothing more goes to the workspace than `sent` saves, and the link says saved. */
async function restsSaved(server: Workspace, sent = 0): Promise<void> {
  await tick(QUIET)
  expect([link(), useDoc.getState().dirty, server.written.length]).toEqual(['saved', false, sent])
}

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ toasts: [] })
})

afterEach(() => {
  disconnectFromWorkspace()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a bend that only the file said is taken out of the file', () => {
  it('lays no step, leaves the steps as they stood, shows the version and sends nothing', async () => {
    const drawing = bakery()
    const server = workspace({ [PLACE]: drawing })
    const file = JSON.parse(serializeDocument(drawing)) as { edges: Record<string, Record<string, unknown>> }
    file.edges.tray.bow = 12
    server.wroteByHand(PLACE, file)
    expect(await openWorkspaceDiagram(PLACE)).toBe(true)
    await tick(QUIET)
    expect(stage().edges.tray).not.toHaveProperty('bow')
    const before = { steps: steps(), sent: server.written.length }

    await arrives(server, drawing)
    expect(steps()).toEqual(before.steps)
    expect(written(stage())).toBe(written(readAgain(drawing)))
    await restsSaved(server, before.sent)
    expect(steps()).toEqual(before.steps)
  })
})

describe('the same drawing written into the file again', () => {
  it('lays no step in a tab where the person did nothing', async () => {
    const server = await linked()
    await sameAgain(server)
    await sameAgain(server)
    expect(steps()).toEqual([0, 0])
    await restsSaved(server)
  })

  it('lays no step after three steps of the person, and one Undo takes back their last', async () => {
    const server = await linked()
    useDoc.getState().updateNode('oven', { label: 'Deck oven' })
    await tick(QUIET)
    useDoc.getState().updateNode('mixer', { position: { x: 40, z: 80 } })
    await tick(QUIET)
    useDoc.getState().addNode({ id: 'till', layerId: 'shop', kind: 'box', label: 'Till', x: 800, z: 0 })
    await tick(QUIET)
    const before = { steps: steps(), sent: server.written.length }
    expect(before.steps).toEqual([3, 0])

    await sameAgain(server)
    await sameAgain(server)
    expect(steps()).toEqual(before.steps)
    await restsSaved(server, before.sent)
    useDoc.getState().undo()
    expect(stage().nodes.till).toBeUndefined()
    expect(stage().nodes.mixer.position).toEqual({ x: 40, z: 80 })
  })

  it('lays no step while the diagram inside a shape is open, and that diagram stays open', async () => {
    const server = await linked()
    expect(useDoc.getState().enterDiagram('cellar')).toBe(true)
    await tick(QUIET)
    const before = { steps: steps(), sent: server.written.length }

    await sameAgain(server)
    expect(steps()).toEqual(before.steps)
    expect(Object.keys(stage().nodes)).toEqual(['crate', 'jar'])
    await restsSaved(server, before.sent)
  })

  it('leaves what the person could redo, and Undo then takes back their step before it', async () => {
    const server = await linked()
    useDoc.getState().updateNode('oven', { label: 'Deck oven' })
    await tick(QUIET)
    useDoc.getState().updateNode('mixer', { position: { x: 40, z: 80 } })
    await tick(QUIET)
    useDoc.getState().undo()
    await tick(QUIET)
    const before = { steps: steps(), sent: server.written.length }
    expect(before.steps).toEqual([1, 1])

    await sameAgain(server)
    expect(steps()).toEqual(before.steps)
    await restsSaved(server, before.sent)
    useDoc.getState().redo()
    expect(stage().nodes.mixer.position).toEqual({ x: 40, z: 80 })
    useDoc.getState().undo()
    useDoc.getState().undo()
    expect(stage().nodes.oven.label).toBe('Oven')
    expect(steps()).toEqual([0, 2])
  })
})

describe('a version that says one thing otherwise lays its one step and stands on the stage', () => {
  const ONE_THING: [what: string, change: Change][] = [
    ['one label', (doc) => void (doc.nodes.oven.label = 'Deck oven')],
    ['one place of a shape', (doc) => void (doc.nodes.oven.position = { x: 260, z: 40 })],
    ['one word of a style', (doc) => void (doc.nodes.oven.style.fill = '#224466')],
    ['an end of a connector', (doc) => void (doc.edges.belt.target = { ...doc.edges.belt.target, nodeId: 'counter' })],
    ['a shape inside the diagram of a shape', (doc) => void ((doc.diagrams ?? {})[INSIDE].nodes.crate.label = 'Crate of jars')],
    ['a setting of the drawing', (doc) => void (doc.settings.layerSpacing = 260)],
    ['its name', (doc) => void (doc.name = 'Bakery at the mill')],
    [
      'the order of two shapes',
      (doc) => {
        const { mixer, oven, ...others } = doc.nodes
        doc.nodes = { oven, mixer, ...others }
      },
    ],
    ['the order of two layers', (doc) => void (doc.layers = [doc.layers[1], doc.layers[0]])],
    ['a line width of 0', (doc) => void (doc.nodes.oven.style.strokeWidth = 0)],
    ['a layer that says false for shown', (doc) => void (doc.layers[1].visible = false)],
    ['an empty text for the label of a connector', (doc) => void (doc.edges.belt.label = '')],
    ['a number that differs in its last digit', (doc) => void (doc.nodes.oven.position.x = 200.00000000000003)],
  ]

  it.each(ONE_THING)('%s', async (_, change) => {
    const server = await linked()
    const before = written(stage())
    const next = changed(server, change)
    expect(written(next)).not.toBe(before)

    await arrives(server, next)
    expect(steps()).toEqual([1, 0])
    expect(written(stage())).toBe(written(readAgain(next)))
    await restsSaved(server)
    useDoc.getState().undo()
    expect(written(stage())).toBe(before)
  })

  it('a shape of the main diagram while the diagram inside a shape is open', async () => {
    const server = await linked()
    expect(useDoc.getState().enterDiagram('cellar')).toBe(true)
    await tick(QUIET)
    const [undo] = steps()
    const next = changed(server, (doc) => void (doc.nodes.oven.label = 'Deck oven'))

    await arrives(server, next)
    expect(steps()).toEqual([undo + 1, 0])
    expect(Object.keys(stage().nodes)).toEqual(['crate', 'jar'])
    expect(written(stage())).toBe(written(readAgain(next)))
  })
})

describe('versions that arrive one after another', () => {
  const ovenAt = (x: number): Change => (doc) => void (doc.nodes.oven.position = { x, z: 0 })

  it('are one step where the first says the same and two more move the drawing, and Undo lays what stood before them', async () => {
    const server = await linked()
    const before = written(stage())
    await sameAgain(server)
    await arrives(server, changed(server, ovenAt(260)))
    await arrives(server, changed(server, ovenAt(320)))
    expect(steps()).toEqual([1, 0])
    expect(stage().nodes.oven.position.x).toBe(320)
    useDoc.getState().undo()
    expect(written(stage())).toBe(before)
  })

  it('are one step where one that says the same stands between two that move the drawing', async () => {
    const server = await linked()
    const before = written(stage())
    await arrives(server, changed(server, ovenAt(260)))
    await sameAgain(server)
    await arrives(server, changed(server, ovenAt(320)))
    expect(steps()).toEqual([1, 0])
    useDoc.getState().undo()
    expect(written(stage())).toBe(before)
  })

  it('carry a step of the person that is not yet sent over a later version, after one that said the same', async () => {
    const server = await linked()
    await sameAgain(server)
    useDoc.getState().updateNode('oven', { label: 'Deck oven' })
    server.change(PLACE, changed(server, (doc) => void (doc.nodes.counter.position = { x: 520, z: 0 })))
    await tick(LANDED)
    expect([stage().nodes.oven.label, stage().nodes.counter.position.x]).toEqual(['Deck oven', 520])
    await restsSaved(server, 1)
    expect(steps()).toEqual([2, 0])
    expect([inFile(server).nodes.oven.label, inFile(server).nodes.counter.position.x]).toEqual(['Deck oven', 520])
    useDoc.getState().undo()
    expect([stage().nodes.oven.label, stage().nodes.counter.position.x]).toEqual(['Oven', 520])
  })

  it('land shapes where the file has them when the same version comes again while they are on their way', async () => {
    const server = await linked()
    const next = changed(server, ovenAt(900))
    server.change(PLACE, next)
    await tick(100)
    const onItsWay = stage().nodes.oven.position.x
    expect(onItsWay).toBeGreaterThan(200)
    expect(onItsWay).toBeLessThan(900)
    await sameAgain(server)
    expect(stage().nodes.oven.position.x).toBe(900)
    expect(steps()).toEqual([1, 0])
    await restsSaved(server)
  })

  it('leave the room under a layer where the same version comes again', async () => {
    const server = await linked()
    useDoc.getState().setLayerGap('loft', 90)
    const before = steps()
    await sameAgain(server)
    expect({ ...stageGapsOf(stage()) }).toEqual({ loft: 90 })
    expect(steps()).toEqual(before)
    await restsSaved(server)
  })
})

describe('how often a tab asks whether a version says what it holds', () => {
  it('is once for each version that would lay a step, and never within a run whose step is laid', async () => {
    const server = await linked()
    asked.times = 0
    for (let at = 0; at < 20; at++) await sameAgain(server)
    expect([asked.times, steps()]).toEqual([20, [0, 0]])

    asked.times = 0
    for (let at = 1; at <= 20; at++) {
      if (at % 2 === 0) await sameAgain(server)
      else await arrives(server, changed(server, (doc) => void (doc.nodes.oven.position = { x: 200 + at * 10, z: 0 })))
    }
    expect([asked.times, steps()]).toEqual([1, [1, 0]])
  })
})

describe('a drawing of 5,000 shapes and 5,000 connectors', () => {
  it(
    'lays no step where it arrives the same, and one where its last shape moved',
    async () => {
      const server = await linked(yard(5000))
      await sameAgain(server)
      expect(steps()).toEqual([0, 0])
      await arrives(server, changed(server, (doc) => void (doc.nodes.shed4999.position = { x: 40, z: 40 })))
      expect(steps()).toEqual([1, 0])
      expect(stage().nodes.shed4999.position).toEqual({ x: 40, z: 40 })
    },
    LARGE_DRAWING_MS,
  )
})
