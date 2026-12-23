import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearClipboard, copySelection, duplicateSelection, pasteText } from '../../../commands/clipboard'
import { createDocument, createLayer, createNode, DEFAULT_EDGE_STYLE, resolveEdgeFlow } from '../../../model/defaults'
import type { NewNodeInput } from '../../../model/defaults'
import * as model from '../../../model/factory'
import { connectDefaults, defaultLinkRole, edgeLookForRole, resolveEdgeFactory } from '../../../model/factory'
import type { ArchDocument, EdgeItem, EdgeStyle, ID, LinkRole } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { lookWhenDrawn } from '../create'
import type { DotSide } from '../dots'
import type { Mods, PointerSample, PressInfo } from '../pointer'
import { landSameAgain, waitingPull } from '../pullWaits'
import { useVisuals } from '../visuals'
import { createConnectGesture } from './connect'

/**
 * What a connector drawn by hand is given when it is made, in each interface: its look (docs/design/
 * ai-factory-core.md 2.4) and its data flow (docs/design/ai-factory-spec.md 3.2 and 2.10). The same stand-in
 * camera as gestures.test.ts: it looks straight down with one pixel per world unit, so a pointer at client (x, y)
 * is over the layer-plane point (x, z = y). The stores, the rules and the commands are the real thing.
 */
vi.mock('../../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../stage', () => ({
  stageOrigin: () => ({ left: 0, top: 0 }),
  isOverStage: () => true,
}))

/** The four looks as the design words them, written out here and not read from the model. */
const HAND_OFF: EdgeStyle = { color: 'auto', width: 2.5, dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow', opacity: 1 }
const CALL: EdgeStyle = { ...HAND_OFF, width: 1.75 }
const USES: EdgeStyle = { ...HAND_OFF, dash: 'dashed', arrowEnd: 'dot' }
const RELATION: EdgeStyle = { ...HAND_OFF, dash: 'dotted', arrowEnd: 'none' }

const NONE: Mods = { shift: false, alt: false, mod: false }
const at = (x: number, y: number): PointerSample => ({ clientX: x, clientY: y, mods: NONE })
const press = (x: number, y: number): PressInfo => ({ ...at(x, y), pointerId: 1, pointerType: 'mouse' })

type NodeSpec = Omit<NewNodeInput, 'layerId'>

/** An agent, and one of everything a connector from it can be: far enough apart that nothing overlaps. */
const SHAPES: NodeSpec[] = [
  { id: 'agent', concept: 'always-on-agent', x: 0, z: 0 },
  { id: 'model', concept: 'llm-inference', x: 400, z: 0 },
  { id: 'computer', concept: 'computer', x: 800, z: 0 },
  { id: 'queue', concept: 'queue', x: 0, z: 400 },
  { id: 'person', concept: 'reviewer', x: 400, z: 400 },
  { id: 'zone', kind: 'zone', x: 900, z: 500, size: { width: 300, depth: 200 } },
  { id: 'm1', concept: 'long-term-memory', x: 0, z: 800 },
  { id: 'm2', concept: 'long-term-memory', x: 400, z: 800 },
  { id: 'm3', concept: 'long-term-memory', x: 800, z: 800 },
  // A sticky note takes no part in a run: what is drawn from it or to it is a relation.
  { id: 'note', kind: 'note', x: -600, z: 800 },
  // The other kind of computer, and a computer that one test says takes no part in a run: far from the rest.
  { id: 'laptop', concept: 'local-computer', x: -1400, z: 0 },
  { id: 'idle', concept: 'computer', x: -1400, z: 400 },
]

function load(appMode: 'factory' | 'basic'): void {
  const doc: ArchDocument = createDocument('Test')
  doc.settings.shapeTheme = 'classic'
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  for (const input of SHAPES) {
    const node = createNode({ ...input, layerId: 'base' })
    doc.nodes[node.id] = node
  }
  useDoc.getState().setDocument(doc)
  useUI.setState({
    appMode,
    tool: 'select',
    placing: null,
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: 'base',
    focusLayerIds: [],
    ghostLayerIds: [],
    shownNodeIds: null,
    diagramTransition: null,
    editing: null,
    gesture: null,
    toasts: [],
  })
  useVisuals.setState({ marquee: null, guides: [], ghost: null, connection: null, dotHostId: null, hotDot: null })
}

const doc = () => useDoc.getState().doc
const history = () => useDoc.getState().past.length
const centre = (id: ID) => doc().nodes[id].position

/** The one connector the document has now and did not have before. */
function madeSince(before: ReadonlySet<ID>): EdgeItem {
  const made = Object.values(doc().edges).filter((e) => !before.has(e.id))
  expect(made).toHaveLength(1)
  return made[0]
}

/** Draws a connector with the Connect tool: press on one shape, drag to the middle of the other, let go. */
function draw(from: ID, to: ID): EdgeItem {
  const before = new Set(Object.keys(doc().edges))
  const a = centre(from)
  const b = centre(to)
  useUI.setState({ tool: 'connect' })
  const g = createConnectGesture(press(a.x, a.z), { nodeId: from, side: null })
  g.move(at((a.x + b.x) / 2, (a.z + b.z) / 2))
  g.move(at(b.x, b.z))
  expect(g.release(at(b.x, b.z))).toBe('done')
  useUI.setState({ tool: 'select' })
  return madeSince(before)
}

/** Pulls a connector out of a shape's connection dot (Select tool) and drops it on the middle of another shape. */
function pull(from: ID, side: DotSide, to: ID): EdgeItem {
  const before = new Set(Object.keys(doc().edges))
  const a = centre(from)
  const b = centre(to)
  const g = createConnectGesture(press(a.x, a.z), { nodeId: from, side })
  g.move(at((a.x + b.x) / 2, (a.z + b.z) / 2))
  g.move(at(b.x, b.z))
  expect(g.release(at(b.x, b.z))).toBe('done')
  return madeSince(before)
}

/** A point of the layer with no shape on or near it. */
const EMPTY: [number, number] = [200, 200]

/**
 * Pulls a shape out of a connection dot (Select tool): the dot is dragged onto empty space and dropped there, and
 * the first row of the list that opens is taken: the same shape again.
 */
function pullOut(from: ID, side: DotSide, to: [number, number]): EdgeItem {
  const before = new Set(Object.keys(doc().edges))
  const a = centre(from)
  const g = createConnectGesture(press(a.x, a.z), { nodeId: from, side })
  g.move(at((a.x + to[0]) / 2, (a.z + to[1]) / 2))
  g.move(at(to[0], to[1]))
  expect(g.release(at(to[0], to[1]))).toBe('done')
  landSameAgain(waitingPull()!)
  return madeSince(before)
}

/** A click on a connection dot: a shape like its own is added right beside it, connected to it. */
function clickDot(from: ID, side: DotSide): EdgeItem {
  const before = new Set(Object.keys(doc().edges))
  const a = centre(from)
  const g = createConnectGesture(press(a.x, a.z), { nodeId: from, side })
  expect(g.release(at(a.x, a.z))).toBe('done')
  return madeSince(before)
}

afterEach(() => useUI.setState({ appMode: 'factory', tool: 'select' }))

describe('in the AI factory interface, a connector drawn by hand looks like what it is', () => {
  beforeEach(() => load('factory'))

  const cases: Array<[to: ID, what: string, look: EdgeStyle]> = [
    ['model', 'a call: solid and thinner, with an arrow', CALL],
    ['computer', 'uses: dashed, with a dot at its end', USES],
    ['queue', 'a hand-off: solid, with an arrow', HAND_OFF],
    ['zone', 'a relation: dotted, with no arrowhead', RELATION],
    ['person', 'a call: solid and thinner, with an arrow', CALL],
  ]

  it.each(cases)('with the Connect tool, from an agent to a %s it is %s', (to, _what, look) => {
    const edge = draw('agent', to)
    expect(edge.source.nodeId).toBe('agent')
    expect(edge.target.nodeId).toBe(to)
    expect(edge.style).toEqual(look)
  })

  it.each(cases)('pulled out of a connection dot onto a %s it is %s', (to, _what, look) => {
    const edge = pull('agent', 'e', to)
    expect(edge.target.nodeId).toBe(to)
    expect(edge.style).toEqual(look)
    // As ever, a connector pulled out of a dot is selected.
    expect(useUI.getState().selection.edgeIds).toEqual([edge.id])
  })

  it('is one undo step with the connector: undo takes both away, redo brings both back', () => {
    const before = history()
    const edge = draw('agent', 'computer')
    expect(history()).toBe(before + 1)
    useDoc.getState().undo()
    expect(doc().edges[edge.id]).toBeUndefined()
    expect(Object.keys(doc().edges)).toHaveLength(0)
    expect(history()).toBe(before)
    useDoc.getState().redo()
    expect(doc().edges[edge.id].style).toEqual(USES)
    expect(history()).toBe(before + 1)
  })

  it('says nothing about what the connector is: only its look is stored and, on a use or a relation, its data flow', () => {
    for (const [to] of cases) {
      const edge = draw('agent', to)
      expect(edge.factory).toBeUndefined()
      const plain = ['id', 'label', 'routing', 'source', 'style', 'target']
      expect(Object.keys(edge).sort()).toEqual(to === 'computer' || to === 'zone' ? ['flow', ...plain] : plain)
    }
  })

  it('a look that is still the one it was given follows when a later connector changes what the connector is', () => {
    const call = draw('agent', 'model')
    expect(defaultLinkRole(doc(), doc().edges[call.id])).toBe('call')
    expect(call.style).toEqual(CALL)
    // The model now hands work on, so by the rules the connector into it has become a hand-off: it looks like one.
    const before = history()
    const onward = draw('model', 'queue')
    expect(onward.style).toEqual(HAND_OFF)
    expect(defaultLinkRole(doc(), doc().edges[call.id])).toBe('flow')
    expect(doc().edges[call.id].style).toEqual(HAND_OFF)
    // Nothing else of it changed, and nothing is said of what it is.
    expect({ ...doc().edges[call.id], style: CALL }).toEqual(call)
    expect(doc().edges[call.id].factory).toBeUndefined()
    // One undo step for the new connector and the look that followed it.
    expect(history()).toBe(before + 1)
    useDoc.getState().undo()
    expect(doc().edges[onward.id]).toBeUndefined()
    expect(doc().edges[call.id]).toBe(call)
    expect(history()).toBe(before)
    useDoc.getState().redo()
    expect(doc().edges[onward.id].style).toEqual(HAND_OFF)
    expect(doc().edges[call.id].style).toEqual(HAND_OFF)
  })

  it('drawn left to right, "agent, reviewer, merge" is a line of hand-offs: the reviewer is not left with the thin line of a call', () => {
    const asked = draw('agent', 'person')
    expect(asked.style).toEqual(CALL)
    const merged = draw('person', 'queue')
    expect(defaultLinkRole(doc(), merged)).toBe('flow')
    expect(defaultLinkRole(doc(), doc().edges[asked.id])).toBe('flow')
    expect(doc().edges[asked.id].style).toEqual(HAND_OFF)
    expect(merged.style).toEqual(HAND_OFF)
  })

  it('a look the person gave does not follow; a colour and an opacity are kept by a look that does', () => {
    const styled = draw('agent', 'model')
    const coloured = draw('person', 'model')
    useDoc.getState().updateEdge(styled.id, { style: { width: 6 } })
    useDoc.getState().updateEdge(coloured.id, { style: { color: '#ff0000', opacity: 0.4 }, flow: { speed: 90 } })
    const mine = doc().edges[styled.id]
    draw('model', 'queue')
    for (const id of [styled.id, coloured.id]) expect(defaultLinkRole(doc(), doc().edges[id])).toBe('flow')
    expect(doc().edges[styled.id]).toBe(mine)
    expect(doc().edges[coloured.id].style).toEqual({ ...HAND_OFF, color: '#ff0000', opacity: 0.4 })
    expect(doc().edges[coloured.id].flow).toStrictEqual({ speed: 90 })
  })

  it('a role a person chose is not changed by what is drawn next, and neither is its look', () => {
    const call = draw('agent', 'model')
    useDoc.getState().updateEdge(call.id, { factory: { role: 'call' } })
    const kept = doc().edges[call.id]
    draw('model', 'queue')
    expect(resolveEdgeFactory(doc(), doc().edges[call.id]).role).toBe('call')
    expect(doc().edges[call.id]).toBe(kept)
  })

  it('the look follows down a line of stores, not only at the two shapes of the new connector', () => {
    const first = draw('m1', 'm2')
    const second = draw('m2', 'm3')
    const third = draw('m3', 'model')
    for (const edge of [first, second, third]) expect(edge.style).toEqual(CALL)
    const before = history()
    const closing = draw('model', 'm1')
    expect(closing.style).toEqual(HAND_OFF)
    // The one in the middle is at neither end of the connector that closed the loop.
    for (const edge of [first, second, third]) {
      expect(defaultLinkRole(doc(), doc().edges[edge.id])).toBe('flow')
      expect(doc().edges[edge.id].style).toEqual(HAND_OFF)
    }
    expect(history()).toBe(before + 1)
    useDoc.getState().undo()
    for (const edge of [first, second, third]) expect(doc().edges[edge.id]).toBe(edge)
    expect(doc().edges[closing.id]).toBeUndefined()
  })

  it('leaves a look the person gave alone when more connectors are drawn at the same shapes', () => {
    const first = draw('agent', 'computer')
    useDoc.getState().updateEdge(first.id, { style: { dash: 'solid', color: '#ff0000', width: 6 } })
    const mine = doc().edges[first.id].style
    draw('agent', 'model')
    draw('person', 'computer')
    expect(doc().edges[first.id].style).toEqual(mine)
  })

  it('goes by what the connector is in the diagram as it will be: the one that closes a loop of stores is a hand-off', () => {
    // A store that hands nothing on is called; one in a loop hands work on, and so does the one before it.
    expect(draw('m1', 'm2').style).toEqual(CALL)
    expect(draw('m2', 'm3').style).toEqual(CALL)
    const closing = draw('m3', 'm1')
    expect(defaultLinkRole(doc(), doc().edges[closing.id])).toBe('flow')
    expect(closing.style).toEqual(HAND_OFF)
  })

  it('always agrees with what the model says the connector is, the moment it is there', () => {
    const pairs: Array<[ID, ID]> = [
      ['agent', 'model'],
      ['model', 'm1'],
      ['person', 'agent'],
      ['queue', 'agent'],
      ['agent', 'computer'],
      ['zone', 'agent'],
      ['m1', 'm2'],
      ['m2', 'person'],
      ['computer', 'queue'],
    ]
    for (const [from, to] of pairs) {
      const edge = draw(from, to)
      const role = defaultLinkRole(doc(), doc().edges[edge.id])
      expect(edge.style, `${from} to ${to}, ${role}`).toEqual({ ...DEFAULT_EDGE_STYLE, ...edgeLookForRole(role) })
    }
  })

  it('adds nothing when the connection cannot be made', () => {
    const g = createConnectGesture(press(0, 0), { nodeId: 'agent', side: null })
    g.move(at(200, 200))
    g.move(at(210, 210))
    expect(g.release(at(210, 210))).toBe('done')
    expect(Object.keys(doc().edges)).toHaveLength(0)
  })

})

describe('in the AI factory interface, a connector added with its shape looks like what it is too', () => {
  beforeEach(() => load('factory'))

  it('a shape pulled out of a dot onto empty space: an agent hands its copy work, whatever "uses" line it had', () => {
    const uses = draw('agent', 'computer')
    expect(uses.style).toEqual(USES)
    const edge = pullOut('agent', 's', EMPTY)
    expect(edge.source).toEqual({ nodeId: 'agent', side: 's' })
    expect(doc().nodes[edge.target.nodeId].concept).toBe('always-on-agent')
    expect(defaultLinkRole(doc(), doc().edges[edge.id])).toBe('flow')
    expect(edge.style).toEqual(HAND_OFF)
    // The connector it did not copy is as it was.
    expect(doc().edges[uses.id]).toBe(uses)
  })

  it('a click on a dot of a computer with nothing attached: its copy is used, dashed with a dot at its end', () => {
    const edge = clickDot('computer', 's')
    expect(doc().nodes[edge.target.nodeId].concept).toBe('computer')
    expect(defaultLinkRole(doc(), doc().edges[edge.id])).toBe('uses')
    expect(edge.style).toEqual(USES)
  })

  it('a click on a dot of a store with nothing attached: its copy hands nothing on, so it is called', () => {
    const edge = clickDot('m3', 'e')
    expect(doc().nodes[edge.target.nodeId].concept).toBe('long-term-memory')
    expect(defaultLinkRole(doc(), doc().edges[edge.id])).toBe('call')
    expect(edge.style).toEqual(CALL)
  })

  it('continues the colour, the opacity and the routing of a connector already at the source, and nothing else', () => {
    const first = draw('agent', 'computer')
    useDoc.getState().updateEdge(first.id, {
      routing: 'straight',
      style: { color: '#ff0000', opacity: 0.4, width: 6, dash: 'dotted', arrowStart: 'dot', arrowEnd: 'none' },
    })
    const edge = pullOut('agent', 's', EMPTY)
    expect(edge.routing).toBe('straight')
    expect(edge.style).toEqual({ ...HAND_OFF, color: '#ff0000', opacity: 0.4 })
    // The one arriving at the source is continued before one leaving it, as ever.
    const arriving = draw('queue', 'agent')
    useDoc.getState().updateEdge(arriving.id, { routing: 'curved', style: { color: '#00aa00', opacity: 0.8 } })
    const next = pullOut('agent', 'w', [-300, 200])
    expect(next.routing).toBe('curved')
    expect(next.style).toEqual({ ...HAND_OFF, color: '#00aa00', opacity: 0.8 })
  })

  it('is one undo step with its shape, and says nothing about what the connector is', () => {
    const before = history()
    const shapes = Object.keys(doc().nodes).length
    const edge = pullOut('agent', 's', EMPTY)
    expect(edge.factory).toBeUndefined()
    expect(Object.keys(edge).sort()).toEqual(['id', 'label', 'routing', 'source', 'style', 'target'])
    expect(history()).toBe(before + 1)
    useDoc.getState().undo()
    expect(doc().edges[edge.id]).toBeUndefined()
    expect(Object.keys(doc().nodes)).toHaveLength(shapes)
    useDoc.getState().redo()
    expect(doc().edges[edge.id].style).toEqual(HAND_OFF)
    expect(Object.keys(doc().nodes)).toHaveLength(shapes + 1)
  })

  it('a look that is still the one it was given follows a shape added with its connector too, in the same undo step', () => {
    // The agent asks the reviewer, who hands nothing on: a call. A second reviewer pulled out of the first is
    // handed the work, so the first reviewer hands work on and the agent's connector has become a hand-off.
    const asked = draw('agent', 'person')
    expect(asked.style).toEqual(CALL)
    const before = history()
    const shapes = Object.keys(doc().nodes).length
    const onward = clickDot('person', 's')
    expect(defaultLinkRole(doc(), onward)).toBe('flow')
    expect(defaultLinkRole(doc(), doc().edges[asked.id])).toBe('flow')
    expect(doc().edges[asked.id].style).toEqual(HAND_OFF)
    expect(history()).toBe(before + 1)
    useDoc.getState().undo()
    expect(doc().edges[asked.id]).toBe(asked)
    expect(doc().edges[onward.id]).toBeUndefined()
    expect(Object.keys(doc().nodes)).toHaveLength(shapes)
  })

  it('always agrees with what the model says the connector is, the moment it and its shape are there', () => {
    for (const id of ['agent', 'model', 'computer', 'queue', 'person', 'm1']) {
      const edge = clickDot(id, 'n')
      const role = defaultLinkRole(doc(), doc().edges[edge.id])
      expect(edge.style, `a copy of ${id}, ${role}`).toEqual({ ...DEFAULT_EDGE_STYLE, ...edgeLookForRole(role) })
    }
  })
})

/** All that is stored of the data flow of a connector made with it off. */
const OFF = { enabled: false }

/**
 * Data flow on is how every new connector is, with nothing stored about it; data flow off is stored, and nothing
 * else of the flow is. Either way it is what Basic plays by (`resolveEdgeFlow`).
 */
function expectDataFlow(edge: EdgeItem, carries: boolean): void {
  if (carries) expect('flow' in edge, 'nothing is stored about its data flow').toBe(false)
  else expect(edge.flow).toStrictEqual(OFF)
  expect(resolveEdgeFlow(edge).enabled).toBe(carries)
}

/** What the model's `connectDefaults` answers, as it is on a connector: its whole look and, where one is stored, its data flow. */
function given(edge: EdgeItem): Pick<EdgeItem, 'style' | 'flow'> {
  return 'flow' in edge ? { style: edge.style, flow: edge.flow } : { style: edge.style }
}

/**
 * A connector as it was before anything was given to it, in the diagram as it is with it: the default look (with
 * the colour and the opacity it continues, for one added with its shape) and nothing said about its data flow.
 */
function asMade(edge: EdgeItem, continued: Partial<EdgeStyle> = {}): [ArchDocument, EdgeItem] {
  const bare: EdgeItem = { ...edge, style: { ...DEFAULT_EDGE_STYLE, ...continued } }
  delete bare.flow
  return [{ ...doc(), edges: { ...doc().edges, [bare.id]: bare } }, bare]
}

describe('in the AI factory interface, a connector made by hand carries data when it is a hand-off or a call, and none when it is a use or a relation', () => {
  beforeEach(() => load('factory'))

  /** From the agent, one of each of the four things a connector can be. */
  const drawn: Array<[what: string, to: ID, role: LinkRole, carries: boolean]> = [
    ['a hand-off (to a queue) carries data', 'queue', 'flow', true],
    ['a call (to a model) carries data', 'model', 'call', true],
    ['a call to a person (a reviewer) carries data', 'person', 'call', true],
    ['a use (of a computer) has its data flow off', 'computer', 'uses', false],
    ['a relation (to a zone) has its data flow off', 'zone', 'link', false],
  ]

  it.each(drawn)('with the Connect tool, %s', (_what, to, role, carries) => {
    const edge = draw('agent', to)
    expect(defaultLinkRole(doc(), edge)).toBe(role)
    expectDataFlow(edge, carries)
  })

  it.each(drawn)('pulled out of a connection dot onto a shape, %s', (_what, to, role, carries) => {
    const edge = pull('agent', 'e', to)
    expect(defaultLinkRole(doc(), edge)).toBe(role)
    expectDataFlow(edge, carries)
  })

  /** A shape added with its connector, one for each of the four things the connector can be. */
  const copied: Array<[what: string, from: ID, role: LinkRole, carries: boolean]> = [
    ['a copy of an agent is handed work, and data flows to it', 'agent', 'flow', true],
    ['a copy of a store is called, and data flows to it', 'm3', 'call', true],
    ['a copy of a computer is used, and no data flows to it', 'computer', 'uses', false],
    ['a copy of a sticky note is related to it, and data flows to it: both stay out of a run', 'note', 'link', true],
  ]

  it.each(copied)('a click on a connection dot: %s', (_what, from, role, carries) => {
    const edge = clickDot(from, 's')
    expect(doc().nodes[edge.target.nodeId].concept).toBe(doc().nodes[from].concept)
    expect(defaultLinkRole(doc(), edge)).toBe(role)
    expectDataFlow(edge, carries)
  })

  it.each(copied)('a connection dot dropped on empty space: %s', (_what, from, role, carries) => {
    const edge = pullOut(from, 's', [centre(from).x + 200, centre(from).z + 200])
    expect(edge.source.nodeId).toBe(from)
    expect(defaultLinkRole(doc(), edge)).toBe(role)
    expectDataFlow(edge, carries)
  })

  it.each<[string, () => EdgeItem]>([
    ['with the Connect tool', () => draw('note', 'zone')],
    ['pulled out of a connection dot onto a shape', () => pull('note', 'e', 'zone')],
  ])('%s, between a sticky note and a zone, which both stay out of a run: a relation that carries data, in one undo step', (_how, make) => {
    const before = history()
    const edge = make()
    expect(history()).toBe(before + 1)
    expect(defaultLinkRole(doc(), edge)).toBe('link')
    expect(edge.style).toEqual(RELATION)
    expectDataFlow(edge, true)
    expect(edge.factory).toBeUndefined()
  })

  it('a local computer is used like a cloud one; a computer that takes no part in a run is not used: a relation', () => {
    // Rule 2 of 3.2 names both kinds of computer.
    const laptop = draw('agent', 'laptop')
    expect(defaultLinkRole(doc(), laptop)).toBe('uses')
    expect(laptop.style).toEqual(USES)
    expectDataFlow(laptop, false)
    // It holds while both ends take part. The reference's Local computer is said to take none: rule 4 reads
    // what is drawn to such a computer, and a dot pulled out of it, as a relation, dotted, with no data flowing.
    useDoc.getState().apply((draft) => {
      draft.nodes.idle.factory = { role: 'none' }
    })
    const drawnTo = draw('agent', 'idle')
    const copied = clickDot('idle', 's')
    for (const relation of [drawnTo, copied]) {
      expect(defaultLinkRole(doc(), relation)).toBe('link')
      expect(relation.style).toEqual(RELATION)
      expectDataFlow(relation, false)
      expect(relation.factory).toBeUndefined()
    }
    // The copy is a computer like any other (what a shape does is not copied): what is drawn to it is a use.
    expect(doc().nodes[copied.target.nodeId].factory).toBeUndefined()
    const toCopy = draw('agent', copied.target.nodeId)
    expect(defaultLinkRole(doc(), toCopy)).toBe('uses')
    expect(toCopy.style).toEqual(USES)
    expectDataFlow(toCopy, false)
  })

  it('the data flow is in the same undo step as the connector: undo takes both away, redo brings both back', () => {
    const before = history()
    const use = draw('agent', 'computer')
    expect(history()).toBe(before + 1)
    useDoc.getState().undo()
    expect(Object.keys(doc().edges)).toHaveLength(0)
    expect(history()).toBe(before)
    useDoc.getState().redo()
    expect(doc().edges[use.id].flow).toStrictEqual(OFF)
    expect(doc().edges[use.id].style).toEqual(USES)
    expect(history()).toBe(before + 1)
  })

  it('and in the same undo step as the shape a connector was added with', () => {
    const before = history()
    const shapes = Object.keys(doc().nodes).length
    const use = clickDot('computer', 's')
    expect(history()).toBe(before + 1)
    useDoc.getState().undo()
    expect(Object.keys(doc().edges)).toHaveLength(0)
    expect(Object.keys(doc().nodes)).toHaveLength(shapes)
    expect(history()).toBe(before)
    useDoc.getState().redo()
    expect(doc().edges[use.id].flow).toStrictEqual(OFF)
    expect(doc().edges[use.id].style).toEqual(USES)
    expect(Object.keys(doc().nodes)).toHaveLength(shapes + 1)
  })

  it('a drawn connector is stored with exactly what the model answers for it in the diagram with it, field for field', () => {
    const pairs: Array<[ID, ID]> = [
      ['agent', 'queue'],
      ['agent', 'model'],
      ['model', 'm1'],
      ['person', 'agent'],
      ['queue', 'agent'],
      ['agent', 'computer'],
      ['zone', 'agent'],
      ['note', 'agent'],
      ['m1', 'm2'],
      ['m2', 'person'],
      ['computer', 'queue'],
    ]
    const roles = new Set<LinkRole>()
    for (const [from, to] of pairs) {
      const stored = draw(from, to)
      expect(doc().edges[stored.id]).toBe(stored)
      const role = defaultLinkRole(doc(), stored)
      roles.add(role)
      // Asked of the connector as it was made, with the default look and nothing said about its data flow …
      expect(given(stored), `${from} to ${to}, ${role}`).toStrictEqual(connectDefaults(...asMade(stored)))
      // … and asking again of the connector as it stands changes nothing.
      expect(given(stored), `${from} to ${to}, ${role}, asked again`).toStrictEqual(connectDefaults(doc(), stored))
    }
    expect([...roles].sort()).toEqual(['call', 'flow', 'link', 'uses'])
  })

  it('the model is asked of the diagram as it will be: the connector that closes a loop of stores is stored as a hand-off', () => {
    const first = draw('m1', 'm2')
    const second = draw('m2', 'm3')
    const closing = draw('m3', 'm1')
    // Without the closing connector in the diagram it would have read as a call, as the two before it did.
    const without: ArchDocument = { ...doc(), edges: { [first.id]: first, [second.id]: second } }
    expect(connectDefaults(without, closing).style).toEqual(CALL)
    expect(given(closing)).toStrictEqual(connectDefaults(...asMade(closing)))
    expect(given(closing)).toStrictEqual({ style: HAND_OFF })
  })

  it('so is a connector added with its shape, asked of the diagram with both in it', () => {
    const roles = new Set<LinkRole>()
    for (const id of ['agent', 'model', 'computer', 'queue', 'person', 'm1', 'note']) {
      const stored = clickDot(id, 'n')
      expect(doc().edges[stored.id]).toBe(stored)
      const role = defaultLinkRole(doc(), stored)
      roles.add(role)
      expect(given(stored), `a copy of ${id}, ${role}`).toStrictEqual(connectDefaults(...asMade(stored)))
      expect(given(stored), `a copy of ${id}, ${role}, asked again`).toStrictEqual(connectDefaults(doc(), stored))
    }
    expect([...roles].sort()).toEqual(['call', 'flow', 'link', 'uses'])
  })

  it('a connector that continues a colour and an opacity is made with those two, and the model keeps what it was given', () => {
    const first = draw('agent', 'computer')
    useDoc.getState().updateEdge(first.id, {
      style: { color: '#ff0000', opacity: 0.4, width: 6, dash: 'dotted', arrowStart: 'dot' },
      flow: { speed: 90, weight: 3 },
    })
    const continued = { color: '#ff0000', opacity: 0.4 }
    // From the agent: its copy is handed work. Nothing of the flow of the connector it continues comes along.
    const handed = pullOut('agent', 's', EMPTY)
    expect(given(handed)).toStrictEqual(connectDefaults(...asMade(handed, continued)))
    expect(handed.style).toEqual({ ...HAND_OFF, ...continued })
    expectDataFlow(handed, true)
    // From the computer, where the same connector arrives: its copy is used.
    const used = clickDot('computer', 's')
    expect(given(used)).toStrictEqual(connectDefaults(...asMade(used, continued)))
    expect(used.style).toEqual({ ...USES, ...continued })
    expectDataFlow(used, false)
  })

  it('tells `connectShapes` the whole look and, only where one is set, the data flow; a loop is a relation; nothing for a connector that cannot be made', () => {
    expect(lookWhenDrawn({ source: 'agent', target: 'computer' })).toStrictEqual({ style: USES, flow: OFF })
    expect(lookWhenDrawn({ source: 'agent', target: 'zone' })).toStrictEqual({ style: RELATION, flow: OFF })
    expect(lookWhenDrawn({ source: 'agent', target: 'queue' })).toStrictEqual({ style: HAND_OFF })
    expect(lookWhenDrawn({ source: 'agent', target: 'model' })).toStrictEqual({ style: CALL })
    expect(lookWhenDrawn({ source: 'agent', target: 'agent' })).toStrictEqual({ style: RELATION, flow: OFF })
    expect(lookWhenDrawn({ source: 'agent', target: 'nobody' })).toBeUndefined()
    // Asking adds nothing to the diagram.
    expect(Object.keys(doc().edges)).toHaveLength(0)
    expect(history()).toBe(0)
  })

  it('is where the Connect tool and a dot pulled onto a shape get the look from: each stores what `lookWhenDrawn` answered just before', () => {
    // The table of 3.2 names `lookWhenDrawn` as the one that asks the model for these two ways of making a connector.
    const pairs: Array<[to: ID, role: LinkRole, look: EdgeStyle]> = [
      ['queue', 'flow', HAND_OFF],
      ['model', 'call', CALL],
      ['computer', 'uses', USES],
      ['note', 'link', RELATION],
    ]
    const ways: Array<[how: string, make: (to: ID) => EdgeItem]> = [
      ['the Connect tool', (to) => draw('agent', to)],
      ['a dot pulled onto a shape', (to) => pull('agent', 'e', to)],
    ]
    for (const [how, make] of ways) {
      load('factory')
      for (const [to, role, look] of pairs) {
        const asked = lookWhenDrawn({ source: 'agent', target: to })
        expect(asked?.style, `${how}, to the ${to}`).toEqual(look)
        const stored = make(to)
        expect(given(stored), `${how}, to the ${to}`).toStrictEqual(asked)
        expect(defaultLinkRole(doc(), stored), `${how}, to the ${to}`).toBe(role)
      }
    }
  })

  it('asks the model once for the look and once for what follows, of one and the same diagram as it will be', () => {
    const looks = vi.spyOn(model, 'connectDefaults')
    const follows = vi.spyOn(model, 'relookDefaults')
    try {
      const before = doc()
      const stored = draw('agent', 'computer')
      // One asking for the connector, by `lookWhenDrawn`; `connectShapes` does not ask a second time beside it.
      expect(looks).toHaveBeenCalledTimes(1)
      expect(follows).toHaveBeenCalledTimes(1)
      const [after, asked] = looks.mock.calls[0]
      // The diagram with the connector in it, and nothing else changed: the model reads it once for both answers.
      expect(follows.mock.calls[0][0]).toBe(before)
      expect(follows.mock.calls[0][1]).toBe(after)
      expect(after.nodes).toBe(before.nodes)
      expect(Object.keys(after.edges)).toEqual([asked.id])
      expect([asked.source.nodeId, asked.target.nodeId]).toEqual(['agent', 'computer'])
      expect(given(stored)).toStrictEqual(looks.mock.results[0].value)
    } finally {
      looks.mockRestore()
      follows.mockRestore()
    }
  })
})

describe('in the AI factory interface, what a connector was given when it was made is left alone afterwards', () => {
  beforeEach(() => {
    load('factory')
    clearClipboard()
  })

  it('a use drawn to a computer is still read as a use with its data flow off, whatever is drawn next', () => {
    const use = draw('agent', 'computer')
    expectDataFlow(use, false)
    expect(defaultLinkRole(doc(), use)).toBe('uses')
    expect(resolveEdgeFactory(doc(), use).role).toBe('uses')
    draw('agent', 'model')
    draw('person', 'computer')
    draw('queue', 'agent')
    expect(doc().edges[use.id]).toBe(use)
    expect(defaultLinkRole(doc(), doc().edges[use.id])).toBe('uses')
    expect(resolveEdgeFactory(doc(), doc().edges[use.id]).role).toBe('uses')
    // So is the copy of a computer, and the use of it.
    const copy = clickDot('computer', 's')
    expectDataFlow(copy, false)
    expect(resolveEdgeFactory(doc(), doc().edges[copy.id]).role).toBe('uses')
  })

  it('a relation drawn by hand stays a relation, with its data flow off', () => {
    const toZone = draw('agent', 'zone')
    const fromNote = draw('note', 'agent')
    for (const relation of [toZone, fromNote]) {
      expectDataFlow(relation, false)
      expect(resolveEdgeFactory(doc(), relation).role).toBe('link')
    }
    draw('agent', 'queue')
    draw('agent', 'model')
    for (const relation of [toZone, fromNote]) {
      expect(doc().edges[relation.id]).toBe(relation)
      expect(resolveEdgeFactory(doc(), doc().edges[relation.id]).role).toBe('link')
    }
  })

  it('leaves the data flow a person set alone when more connectors are drawn at the same shapes', () => {
    const use = draw('agent', 'computer')
    const call = draw('agent', 'model')
    useDoc.getState().updateEdge(use.id, { flow: { enabled: true, speed: 90 } })
    useDoc.getState().updateEdge(call.id, { flow: { enabled: false } })
    const mine = [doc().edges[use.id], doc().edges[call.id]]
    draw('person', 'computer')
    draw('queue', 'agent')
    clickDot('agent', 'n')
    clickDot('computer', 's')
    expect(doc().edges[use.id]).toBe(mine[0])
    expect(doc().edges[use.id].flow).toStrictEqual({ enabled: true, speed: 90 })
    expect(doc().edges[call.id]).toBe(mine[1])
    expect(doc().edges[call.id].flow).toStrictEqual(OFF)
  })

  /** The one connector among those just made by a command (the copies are selected). */
  function copyOf(before: ReadonlySet<ID>): EdgeItem {
    const made = madeSince(before)
    expect(useUI.getState().selection.edgeIds).toEqual([made.id])
    return made
  }

  it('duplicate makes no new connector in this sense: the copy keeps the look and the data flow its original has', () => {
    const use = draw('agent', 'computer')
    const call = draw('m1', 'm2')
    // What the person made of them since: nothing asks the rules again for a copy.
    useDoc.getState().updateEdge(call.id, { style: { dash: 'dashed', color: '#00aa00' }, flow: { enabled: false, weight: 4 } })
    for (const [original, ends] of [
      [use, ['agent', 'computer']],
      [call, ['m1', 'm2']],
    ] as const) {
      const before = new Set(Object.keys(doc().edges))
      const steps = history()
      useUI.getState().select({ nodeIds: [...ends] })
      expect(duplicateSelection()).toBe(true)
      const copy = copyOf(before)
      expect(history()).toBe(steps + 1)
      expect(copy.id).not.toBe(original.id)
      expect(copy.style).toEqual(doc().edges[original.id].style)
      expect(copy.flow).toStrictEqual(doc().edges[original.id].flow)
      expect(copy.factory).toBeUndefined()
    }
    // The copy of the use: dashed with a dot at its end, no data flowing, and still a use.
    const copies = Object.values(doc().edges).filter((e) => e.id !== use.id && e.id !== call.id)
    expect(copies[0].style).toEqual(USES)
    expect(copies[0].flow).toStrictEqual(OFF)
    expect(resolveEdgeFactory(doc(), copies[0]).role).toBe('uses')
    expect(copies[1].flow).toStrictEqual({ enabled: false, weight: 4 })
  })

  it('paste makes no new connector in this sense either: what is pasted keeps its look and its data flow', () => {
    const use = draw('agent', 'computer')
    const relation = draw('note', 'agent')
    const handOff = draw('agent', 'queue')
    useUI.getState().select({ nodeIds: ['agent', 'computer', 'note', 'queue'] })
    const text = copySelection()
    expect(text).not.toBeNull()
    const before = new Set(Object.keys(doc().edges))
    const steps = history()
    expect(pasteText(text!)).toBe(true)
    expect(history()).toBe(steps + 1)
    const pasted = Object.values(doc().edges).filter((e) => !before.has(e.id))
    expect(pasted).toHaveLength(3)
    const like = (original: EdgeItem): EdgeItem => {
      const copy = pasted.find((e) => doc().nodes[e.target.nodeId].concept === doc().nodes[original.target.nodeId].concept)
      expect(copy).toBeDefined()
      return copy!
    }
    expect(like(use).style).toEqual(USES)
    expect(like(use).flow).toStrictEqual(OFF)
    expect(resolveEdgeFactory(doc(), like(use)).role).toBe('uses')
    expect(like(handOff).style).toEqual(HAND_OFF)
    expectDataFlow(like(handOff), true)
    const related = pasted.find((e) => doc().nodes[e.source.nodeId].kind === 'note')!
    expect(related.style).toEqual(RELATION)
    expect(related.flow).toStrictEqual(OFF)
    expect(related.id).not.toBe(relation.id)
    for (const copy of pasted) expect(copy.factory).toBeUndefined()
  })
})

describe('in the Basic interface, a connector drawn by hand is as it always was', () => {
  beforeEach(() => load('basic'))

  it.each(['model', 'computer', 'queue', 'zone', 'person'])('with the Connect tool, from an agent to a %s', (to) => {
    const before = history()
    const edge = draw('agent', to)
    expect(edge.style).toEqual(DEFAULT_EDGE_STYLE)
    expect(edge).toEqual({
      id: edge.id,
      source: { nodeId: 'agent', side: 'auto' },
      target: { nodeId: to, side: 'auto' },
      routing: 'orthogonal',
      label: '',
      style: DEFAULT_EDGE_STYLE,
    })
    expect(history()).toBe(before + 1)
  })

  it.each(['model', 'computer', 'queue', 'person'])('pulled out of a connection dot onto a %s', (to) => {
    const edge = pull('agent', 'e', to)
    expect(edge.style).toEqual(DEFAULT_EDGE_STYLE)
    expect(edge.factory).toBeUndefined()
  })

  it('a shape added with its connector continues the whole look of a connector at its source, as it always did', () => {
    const first = draw('agent', 'computer')
    useDoc.getState().updateEdge(first.id, {
      routing: 'straight',
      style: { color: '#ff0000', opacity: 0.4, width: 6, dash: 'dashed', arrowStart: 'dot', arrowEnd: 'none' },
    })
    const mine = doc().edges[first.id].style
    const pulled = pullOut('agent', 's', EMPTY)
    expect(pulled.routing).toBe('straight')
    expect(pulled.style).toEqual(mine)
    const clicked = clickDot('agent', 'w')
    expect(clicked.routing).toBe('straight')
    expect(clicked.style).toEqual(mine)
    expect(clicked.factory).toBeUndefined()
  })

  it.each(['computer', 'model', 'm1'])('a shape added with its connector from a %s with nothing attached gets the default look', (id) => {
    const before = history()
    const edge = clickDot(id, 's')
    expect(edge).toEqual({
      id: edge.id,
      source: { nodeId: id, side: 's' },
      target: { nodeId: edge.target.nodeId, side: 'auto' },
      routing: 'orthogonal',
      label: '',
      style: DEFAULT_EDGE_STYLE,
    })
    expect(history()).toBe(before + 1)
  })

  it('nothing follows anything: "agent, reviewer, merge" drawn left to right leaves the first connector as it was made', () => {
    const asked = draw('agent', 'person')
    const before = history()
    draw('person', 'queue')
    clickDot('person', 's')
    expect(doc().edges[asked.id]).toBe(asked)
    expect(asked.style).toEqual(DEFAULT_EDGE_STYLE)
    expect(history()).toBe(before + 2)
  })

  it('switching to AI factory afterwards restyles nothing', () => {
    const edge = draw('agent', 'computer')
    useUI.setState({ appMode: 'factory' })
    draw('agent', 'model')
    expect(doc().edges[edge.id]).toBe(edge)
    expect(doc().edges[edge.id].style).toEqual(DEFAULT_EDGE_STYLE)
    expectDataFlow(doc().edges[edge.id], true)
  })

  it.each(['queue', 'model', 'person', 'computer', 'zone'])('with the Connect tool, to a %s: data flow on, as on every new connector', (to) => {
    const edge = draw('agent', to)
    expectDataFlow(edge, true)
    expect(edge.style).toEqual(DEFAULT_EDGE_STYLE)
  })

  it.each(['queue', 'model', 'person', 'computer'])('pulled out of a connection dot onto a %s: data flow on', (to) => {
    const edge = pull('agent', 'e', to)
    expectDataFlow(edge, true)
    expect(edge.style).toEqual(DEFAULT_EDGE_STYLE)
  })

  it.each(['agent', 'm3', 'computer', 'note'])('a shape added with its connector from a %s: data flow on, by a click on a dot and by a dot dropped on empty space', (from) => {
    const clicked = clickDot(from, 's')
    expectDataFlow(clicked, true)
    expect(clicked.style).toEqual(DEFAULT_EDGE_STYLE)
    // Up and to the right of each of them the layer is empty: clear of the zone, which would take the connector.
    const pulled = pullOut(from, 'e', [centre(from).x + 200, centre(from).z - 150])
    expectDataFlow(pulled, true)
    expect(pulled.style).toEqual(DEFAULT_EDGE_STYLE)
  })

  it('a shape added with its connector never continued the data flow of a connector at its source, and does not now', () => {
    const first = draw('agent', 'computer')
    useDoc.getState().updateEdge(first.id, { style: { dash: 'dashed' }, flow: { enabled: false, speed: 90 } })
    const copy = clickDot('agent', 's')
    expect(copy.style).toEqual({ ...DEFAULT_EDGE_STYLE, dash: 'dashed' })
    expectDataFlow(copy, true)
  })

  it('nothing is asked of the rules: there is nothing to give a connector', () => {
    expect(lookWhenDrawn({ source: 'agent', target: 'computer' })).toBeUndefined()
    expect(lookWhenDrawn({ source: 'agent', target: 'zone' })).toBeUndefined()
    expect(lookWhenDrawn({ source: 'agent', target: 'queue' })).toBeUndefined()
  })
})
