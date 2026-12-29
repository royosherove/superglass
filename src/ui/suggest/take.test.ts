// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addConnectedShape, addPickedShape } from '../../commands/connectedShape'
import { doc, node, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { drawnAsFile, showLaterNames, wearNames } from '../../commands/phaseShownTestkit'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { resolveEdgeFactory, zoneOfNode } from '../../model/factory'
import type { EdgeItem, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { GOES_WITH } from '../../model/goesWith'
import type { ItemRow } from '../../model/goesWith'
import { useOffers } from './store'
import { takeOffer, takeRow } from './take'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const AGENT = 'agent-1'

afterEach(drawnAsFile)
beforeEach(() => {
  const drawing = createDocument()
  drawing.layers.push(createLayer('Above', 1))
  drawing.settings.snapToGrid = false
  drawing.nodes[AGENT] = createNode({ id: AGENT, concept: 'agent', label: 'Ali', layerId: drawing.layers[0].id, x: 0, z: 0 })
  resetApp(drawing)
  useUI.setState({ appMode: 'factory' })
  useOffers.setState({ put: new Set(), menu: null, said: null })
  useUI.setState({ viewMode: '2d' })
  select([AGENT])
})

const steps = (): number => useDoc.getState().past.length
const connectors = (): EdgeItem[] => Object.values(doc().edges)
const take = (concept: string, way: 'out' | 'in' | 'round'): ID => takeOffer(AGENT, concept, way)!

describe('choosing an offer', () => {
  it('adds what the shape calls under it, called by it, with nothing stored for a run, in one undo step', () => {
    const before = steps()
    const memory = take('long-term-memory', 'out')

    expect(steps()).toBe(before + 1)
    expect(node(memory)).toMatchObject({ concept: 'long-term-memory', label: 'Long-term memory', layerId: node(AGENT).layerId })
    expect(node(memory).position.z).toBeGreaterThan(node(AGENT).position.z)
    expect(node(memory).position.x).toBe(node(AGENT).position.x)
    const [edge] = connectors()
    expect([edge.source.nodeId, edge.target.nodeId]).toEqual([AGENT, memory])
    expect(edge.factory).toBeUndefined()
    expect(resolveEdgeFactory(doc(), edge).role).toBe('call')

    useDoc.getState().undo()
    expect(Object.keys(doc().nodes)).toEqual([AGENT])
    expect(connectors()).toEqual([])
  })

  it('adds an Identity under an agent, joined from it with nothing stored: a run reads the connector as a relation', () => {
    const identity = takeRow(AGENT, GOES_WITH.find((row) => row.id === 'identity') as ItemRow)!

    expect(node(identity)).toMatchObject({ concept: 'identity', label: 'Identity', layerId: node(AGENT).layerId })
    expect([node(identity).position.x, node(identity).position.z > node(AGENT).position.z]).toEqual([node(AGENT).position.x, true])
    const [edge] = connectors()
    expect([edge.source.nodeId, edge.target.nodeId, edge.factory]).toEqual([AGENT, identity, undefined])
    expect(resolveEdgeFactory(doc(), edge).role).toBe('link')
  })

  it('says the shape in hand by the name that the stage draws', () => {
    showLaterNames({ [AGENT]: 'Night agent' })
    take('long-term-memory', 'out')
    expect(toasts().at(-1)).toBe('Added “Long-term memory”: “Night agent” calls it.')
    wearNames({ [AGENT]: 'Agent at noon' })
    take('sandbox', 'round')
    expect(toasts().at(-1)).toBe('Added a “Sandbox” round “Agent at noon”.')
  })

  it('keeps the first shape in hand and opens no name, so that the next can be chosen at once', () => {
    take('long-term-memory', 'out')
    expect(ui().selection).toEqual({ nodeIds: [AGENT], edgeIds: [] })
    expect(ui().editing).toBeNull()

    const model = take('model', 'out')
    expect(node(model).label).toBe('Model')
    expect(connectors().map((edge) => edge.source.nodeId)).toEqual([AGENT, AGENT])
  })

  it('leaves less air under the shape in the flat view than in 3D, where the layer is seen at a slant', () => {
    const flat = node(take('long-term-memory', 'out')).position.z
    useDoc.getState().undo()
    select([AGENT])
    useUI.setState({ viewMode: '3d' })
    const slanted = node(take('long-term-memory', 'out')).position.z

    expect(slanted - flat).toBe(110 - 64)
  })

  it('notes the item a press made with what the app says of it', () => {
    const memory = take('long-term-memory', 'out')
    expect(useOffers.getState().said).toEqual({ nodeId: memory, hostId: AGENT, message: 'Added “Long-term memory”: “Ali” calls it.' })
  })

  it('adds a trigger at the left that leads INTO the shape: a hand-off', () => {
    const schedule = take('schedule', 'in')

    expect(node(schedule).position.x).toBeLessThan(node(AGENT).position.x)
    const [edge] = connectors()
    expect([edge.source.nodeId, edge.target.nodeId]).toEqual([schedule, AGENT])
    expect([edge.source.side, edge.target.side]).toEqual(['e', 'w'])
    expect(edge.factory).toBeUndefined()
    expect(resolveEdgeFactory(doc(), edge).role).toBe('flow')
  })

  it('draws a sandbox round the shape and its name, with no connector, in one undo step', () => {
    const before = steps()
    const sandbox = take('sandbox', 'round')

    expect(steps()).toBe(before + 1)
    expect(connectors()).toEqual([])
    expect(node(sandbox)).toMatchObject({ kind: 'zone', concept: 'sandbox', label: 'Sandbox', layerId: node(AGENT).layerId, position: node(AGENT).position })
    expect(zoneOfNode(doc(), node(AGENT))?.id).toBe(sandbox)
    expect(ui().selection.nodeIds).toEqual([AGENT])
  })

  it('draws the sandbox into the phase in hand, as whatever is drawn while a phase holds the stage; with no later phase in hand it is there from the first', () => {
    useDoc.getState().setPhases([{ name: 'Today' }, { name: 'Next' }])
    expect(node(take('sandbox', 'round'))).not.toHaveProperty('phase')
    useDoc.getState().undo()
    const next = doc().phases![1].id
    useDoc.getState().setPhaseForNew(next)
    expect(node(take('sandbox', 'round')).phase).toBe(next)
  })

  it.each([
    ['the sandbox first', ['sandbox', 'long-term-memory', 'model']],
    ['the sandbox last', ['long-term-memory', 'model', 'sandbox']],
  ])('holds the shape alone in its sandbox, not what was made under it: %s', (_order, concepts) => {
    const made = Object.fromEntries(concepts.map((concept) => [concept, take(concept, concept === 'sandbox' ? 'round' : 'out')]))

    expect(zoneOfNode(doc(), node(made['long-term-memory']))).toBeNull()
    expect(zoneOfNode(doc(), node(made.model))).toBeNull()
    expect(zoneOfNode(doc(), node(AGENT))?.id).toBe(made.sandbox)
  })

  it('leaves a shape 300 units away outside the sandbox', () => {
    const other = createNode({ concept: 'agent', layerId: node(AGENT).layerId, x: 300, z: 0 })
    useDoc.getState().apply((draft) => {
      draft.nodes[other.id] = other
    })
    take('sandbox', 'round')

    expect(zoneOfNode(doc(), node(other.id))).toBeNull()
  })

  it('puts the item on the shape\'s own layer, whichever layer is in hand', () => {
    useUI.setState({ activeLayerId: doc().layers[1].id })
    const memory = take('long-term-memory', 'out')
    const sandbox = take('sandbox', 'round')

    expect(node(memory).layerId).toBe(doc().layers[0].id)
    expect(node(sandbox).layerId).toBe(doc().layers[0].id)
  })

  it('says once what was added and how it is joined', () => {
    const said = (concept: string, way: 'out' | 'in' | 'round'): string | undefined => {
      take(concept, way)
      return toasts().at(-1)
    }

    expect(said('long-term-memory', 'out')).toBe('Added “Long-term memory”: “Ali” calls it.')
    expect(said('computer', 'out')).toBe('Added “Cloud computer”: “Ali” uses it.')
    expect(said('identity', 'out')).toBe('Added “Identity”: “Ali” is connected to it.')
    expect(said('sandbox', 'round')).toBe('Added a “Sandbox” round “Ali”.')
    expect(said('schedule', 'in')).toBe('Added “Schedule” in front of “Ali”: work starts there now.')
    expect(said('webhook', 'in')).toBe('Added “Webhook”: it hands work to “Ali”.')
  })

  it('notes each shape it makes as one a person put', () => {
    const memory = take('long-term-memory', 'out')
    expect([...useOffers.getState().put]).toEqual([memory])
  })

  it('makes nothing for a shape that is no longer the one in hand, or whose layer is locked', () => {
    select([])
    expect(takeOffer(AGENT, 'long-term-memory', 'out')).toBeNull()

    select([AGENT])
    useDoc.getState().updateLayer(node(AGENT).layerId, { locked: true })
    expect(takeOffer(AGENT, 'sandbox', 'round')).toBeNull()
    expect(Object.keys(doc().nodes)).toEqual([AGENT])
  })
})

describe('choosing an offer that leads into the shape, or that makes a shape that decides', () => {
  const MODEL = 'model-1'
  const SCHEDULE = 'schedule-1'
  const said = (host: ID, concept: string, way: 'out' | 'in', reads: 'call' | 'flow'): string | undefined => {
    select([host])
    takeOffer(host, concept, way, reads)
    return toasts().at(-1)
  }

  beforeEach(() => {
    useDoc.getState().apply((draft) => {
      draft.nodes[MODEL] = createNode({ id: MODEL, concept: 'model', label: 'Mo', layerId: draft.layers[0].id, x: 0, z: 600 })
      draft.nodes[SCHEDULE] = createNode({ id: SCHEDULE, concept: 'schedule', label: 'Nightly', layerId: draft.layers[0].id, x: 0, z: 1200 })
    })
  })

  it('adds a gateway in front of a model at its left, joined from it into the model with nothing stored: a run reads a call, one undo step takes it back, and the model stays in hand', () => {
    select([MODEL])
    const before = steps()
    const gateway = takeOffer(MODEL, 'llm-gateway', 'in', 'call')!

    expect(steps()).toBe(before + 1)
    expect(node(gateway)).toMatchObject({ concept: 'llm-gateway', label: 'LLM gateway', layerId: node(MODEL).layerId })
    expect([node(gateway).position.x < node(MODEL).position.x, node(gateway).position.z]).toEqual([true, node(MODEL).position.z])
    const [edge] = connectors()
    expect([edge.source.nodeId, edge.target.nodeId, edge.factory]).toEqual([gateway, MODEL, undefined])
    expect(resolveEdgeFactory(doc(), edge).role).toBe('call')
    expect(ui().selection).toEqual({ nodeIds: [MODEL], edgeIds: [] })
    expect(ui().editing).toBeNull()

    useDoc.getState().undo()
    expect([Object.keys(doc().nodes).includes(gateway), connectors()]).toEqual([false, []])
  })

  it('says of an item in front that calls the shape what it does to the shape, and never that work starts there', () => {
    expect(said(MODEL, 'llm-gateway', 'in', 'call')).toBe('Added “LLM gateway”: it calls “Mo”.')
  })

  it('says that work starts at an item in front only where that item is a source of work, and after a guardrail what is still to draw', () => {
    expect(said(AGENT, 'guardrail', 'in', 'flow')).toBe('Added “Guardrail”: it hands work to “Ali”. Still to draw: what starts work at the guardrail, and where denied work goes.')
  })

  it('says that work starts at a user in front of a channel, who is a source of work, and that a tool gateway in front calls its server', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes.channel = createNode({ id: 'channel', concept: 'slack', label: 'Helpdesk', layerId: draft.layers[0].id, x: 0, z: 1800 })
      draft.nodes.server = createNode({ id: 'server', concept: 'mcp-server', label: 'Tickets', layerId: draft.layers[0].id, x: 0, z: 2400 })
    })

    expect(said('channel', 'user', 'in', 'flow')).toBe('Added “User” in front of “Helpdesk”: work starts there now.')
    expect(said('server', 'tool-gateway', 'in', 'call')).toBe('Added “Tool gateway”: it calls “Tickets”.')
  })

  it('adds the agent of a trigger at its right, level with it, handed its work', () => {
    select([SCHEDULE])
    const agent = takeOffer(SCHEDULE, 'agent', 'out', 'flow')!

    expect([node(agent).position.x > node(SCHEDULE).position.x, node(agent).position.z]).toEqual([true, node(SCHEDULE).position.z])
    expect(toasts().at(-1)).toBe('Added “Agent”: “Nightly” hands work to it.')
  })

  it('says after a guardrail behind a trigger and after an evaluator behind an agent what is still to draw there', () => {
    expect(said(SCHEDULE, 'guardrail', 'out', 'flow')).toBe('Added “Guardrail”: “Nightly” hands work to it. Still to draw: where the guardrail hands work on, and where denied work goes.')
    expect(said(AGENT, 'evaluator', 'out', 'flow')).toBe('Added “Evaluator”: “Ali” hands work to it. Still to draw: where failed work goes.')
  })
})

describe('choosing an offer that the shape hands its work to', () => {
  const INBOX = 'inbox-1'
  const person = (): ID => takeOffer(INBOX, 'human-in-the-loop', 'out', 'flow')!

  beforeEach(() => {
    useDoc.getState().apply((draft) => {
      draft.nodes[INBOX] = createNode({ id: INBOX, concept: 'inbox', label: 'Inbox', layerId: draft.layers[0].id, x: 0, z: 600 })
    })
    select([INBOX])
  })

  it('adds it at the right of the shape and level with it, on the shape\'s own layer, handed its work with nothing stored for a run, in one undo step', () => {
    useUI.setState({ activeLayerId: doc().layers[1].id })
    const before = steps()
    const made = person()

    expect(steps()).toBe(before + 1)
    expect(node(made)).toMatchObject({ concept: 'human-in-the-loop', label: 'Human in the loop', layerId: node(INBOX).layerId })
    expect(node(made).position.x).toBeGreaterThan(node(INBOX).position.x)
    expect(node(made).position.z).toBe(node(INBOX).position.z)
    const [edge] = connectors()
    expect([edge.source.nodeId, edge.target.nodeId]).toEqual([INBOX, made])
    expect([edge.source.side, edge.target.side]).toEqual(['e', 'w'])
    expect(edge.factory).toBeUndefined()
    expect(resolveEdgeFactory(doc(), edge).role).toBe('flow')

    useDoc.getState().undo()
    expect(Object.keys(doc().nodes)).toEqual([AGENT, INBOX])
    expect(connectors()).toEqual([])
  })

  it('keeps the shape in hand and opens no name', () => {
    person()
    expect(ui().selection).toEqual({ nodeIds: [INBOX], edgeIds: [] })
    expect(ui().editing).toBeNull()
  })

  it('leaves the usual gap of a connected shape at the side, with no air added, in the flat view and in 3D alike', () => {
    const flat = node(person()).position
    useDoc.getState().undo()
    select([INBOX])
    useUI.setState({ viewMode: '3d' })
    const slanted = node(person()).position
    useDoc.getState().undo()
    select([INBOX])
    const picked = node(addPickedShape({ concept: 'human-in-the-loop' }, node(INBOX).layerId)!).position

    expect(slanted).toEqual(flat)
    expect(flat).toEqual(picked)
  })

  it('says once that the shape hands work to it', () => {
    const made = person()
    const message = 'Added “Human in the loop”: “Inbox” hands work to it.'

    expect(toasts().at(-1)).toBe(message)
    expect(useOffers.getState().said).toEqual({ nodeId: made, hostId: INBOX, message })
  })

  it('still adds under the shape what the shape calls or uses, whatever a run reads it as', () => {
    select([AGENT])
    const memory = takeOffer(AGENT, 'long-term-memory', 'out', 'call')!
    const computer = takeOffer(AGENT, 'computer', 'out', 'uses')!

    expect(node(memory).position.z).toBeGreaterThan(node(AGENT).position.z)
    expect(node(computer).position.z).toBeGreaterThan(node(AGENT).position.z)
  })
})

describe('the app\'s own makers, which pass none of the new fields', () => {
  it('a picked shape still stands at the right, led to by the shape in hand, in hand itself with its name open', () => {
    const queue = addPickedShape({ concept: 'queue' }, node(AGENT).layerId)!

    expect(node(queue).position.x).toBeGreaterThan(node(AGENT).position.x)
    expect(node(queue).position.z).toBe(node(AGENT).position.z)
    const [edge] = connectors()
    expect([edge.source.nodeId, edge.target.nodeId]).toEqual([AGENT, queue])
    expect(ui().selection.nodeIds).toEqual([queue])
    expect(ui().editing).toEqual({ type: 'node', id: queue })
  })

  it('a connected copy still stands one usual gap away', () => {
    useUI.setState({ appMode: 'basic' })
    const copy = addConnectedShape('right')!
    const { width } = node(AGENT).size

    // The shape's edge, the gap of 80 that Basic has always left, half the copy's width.
    expect(node(copy).position.x).toBe(width / 2 + 80 + width / 2)
    expect(ui().selection.nodeIds).toEqual([copy])
  })
})
