// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { doc, node, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { drawnAsFile, showLaterNames } from '../../commands/phaseShownTestkit'
import { readFactory } from '../../factory/engine/graph'
import { budgetWatches } from '../../factory/engine/problems'
import { createDocument, createNode } from '../../model/defaults'
import { footprintBounds } from '../../model/geometry'
import { zoneOfNode } from '../../model/factory'
import type { NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useOffers } from '../suggest/store'
import { takeOffer } from '../suggest/take'
import { putIn } from './make'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const AGENT = 'agent-1'
const TOOL = 'tool-1'
const STORE = 'store-1'

afterEach(drawnAsFile)
beforeEach(() => {
  const drawing = createDocument()
  const layerId = drawing.layers[0].id
  drawing.settings.snapToGrid = false
  drawing.nodes[AGENT] = createNode({ id: AGENT, concept: 'agent', layerId, x: 0, z: 0 })
  drawing.nodes[TOOL] = createNode({ id: TOOL, concept: 'mcp-server', label: 'Tools', layerId, x: 400, z: 0 })
  drawing.nodes[STORE] = createNode({ id: STORE, concept: 'database', layerId, x: 200, z: 300 })
  resetApp(drawing)
  useUI.setState({ appMode: 'factory' })
  useOffers.setState({ put: new Set(), menu: null, said: null })
  select([AGENT])
})

const steps = (): number => useDoc.getState().past.length
const zones = (): NodeItem[] => Object.values(doc().nodes).filter((one) => one.kind === 'zone')
const zoneNamed = (label: string): NodeItem => zones().find((zone) => zone.label === label) as NodeItem
const said = (): string => toasts().at(-1) ?? ''

describe('a pick of "Put in…"', () => {
  it('draws a zone of the kind round the one shape, on its layer, named as its kind, and says that the shape stays on this drawing', () => {
    putIn({ concept: 'agent-runtime' })

    const [zone] = zones()
    expect(zone).toMatchObject({ concept: 'agent-runtime', label: 'Agent runtime', layerId: node(AGENT).layerId, rotation: 0 })
    expect(zoneOfNode(doc(), node(AGENT))?.id).toBe(zone.id)
    expect(said()).toBe('Put “Agent” in a new “Agent runtime”. It stays on this drawing.')
    expect(ui().toasts.at(-1)?.tone).toBe('success')
  })

  it('is ONE undo step; the shape stays in hand and no name is opened; Undo gives the drawing back and Redo the zone', () => {
    const before = doc()
    const stepsBefore = steps()
    putIn({ concept: 'sandbox' })

    expect(steps()).toBe(stepsBefore + 1)
    expect(ui().selection).toEqual({ nodeIds: [AGENT], edgeIds: [] })
    expect(ui().editing).toBeNull()

    useDoc.getState().undo()
    expect(doc().nodes).toEqual(before.nodes)
    expect(ui().selection.nodeIds).toEqual([AGENT])
    useDoc.getState().redo()
    expect(zones().map((zone) => zone.label)).toEqual(['Sandbox'])
  })

  it('draws for one agent the very zone the offer "+ Sandbox" draws', () => {
    putIn({ concept: 'sandbox' })
    const mine = footprintBounds(zones()[0])
    useDoc.getState().undo()
    select([AGENT])

    takeOffer(AGENT, 'sandbox', 'round')
    expect(footprintBounds(zones()[0])).toEqual(mine)
  })

  it('makes the plain "Zone" where the pick names no concept', () => {
    putIn({ concept: null })
    expect(zones()[0]).toMatchObject({ kind: 'zone', label: 'Zone' })
    expect(zones()[0].concept).toBeUndefined()
    expect(said()).toBe('Put “Agent” in a new “Zone”. It stays on this drawing.')
  })

  it('draws ONE zone round several shapes and says how many', () => {
    select([AGENT, TOOL, STORE])
    putIn({ concept: 'factory-stage' })

    expect(zones()).toHaveLength(1)
    for (const id of [AGENT, TOOL, STORE]) expect(zoneOfNode(doc(), node(id))?.label).toBe('Stage')
    expect(said()).toBe('Put 3 shapes in a new “Stage”. They stay on this drawing.')
    expect(ui().selection.nodeIds).toEqual([AGENT, TOOL, STORE])
  })

  it('makes the zone the shape stood in grow, in the same undo step, and says so', () => {
    putIn({ concept: 'agent-runtime' })
    const runtime = footprintBounds(zoneNamed('Agent runtime'))
    const stepsBefore = steps()

    putIn({ concept: 'sandbox' })

    const sandbox = footprintBounds(zoneNamed('Sandbox'))
    const grown = footprintBounds(zoneNamed('Agent runtime'))
    expect(sandbox).toEqual(runtime)
    // 20 clear on three sides, and above the room of the runtime's own title.
    expect([sandbox.minX - grown.minX, grown.maxX - sandbox.maxX, grown.maxZ - sandbox.maxZ]).toEqual([20, 20, 20])
    expect(sandbox.minZ - grown.minZ).toBe(39.5)
    expect(said()).toBe('Put “Agent” in a new “Sandbox”. It stays on this drawing. “Agent runtime” grew to hold it.')
    expect(steps()).toBe(stepsBefore + 1)
    useDoc.getState().undo()
    expect(zones().map((zone) => zone.label)).toEqual(['Agent runtime'])
    expect(footprintBounds(zones()[0])).toEqual(runtime)
  })

  it('names a shape that happens to stand where the new zone is drawn, and counts several', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes[TOOL].position = { x: 60, z: 0 }
    })
    putIn({ concept: 'sandbox' })
    expect(said()).toBe('Put “Agent” in a new “Sandbox”. It stays on this drawing. “Tools” stands in it too.')

    useDoc.getState().undo()
    useDoc.getState().apply((draft) => {
      draft.nodes[STORE].position = { x: -60, z: 0 }
    })
    select([AGENT])
    putIn({ concept: 'sandbox' })
    expect(said()).toBe('Put “Agent” in a new “Sandbox”. It stays on this drawing. 2 more shapes stand in it too.')
  })

  it('says which zone the new edge crosses', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes.tilted = createNode({ id: 'tilted', kind: 'zone', label: 'Old town', layerId: draft.layers[0].id, x: 0, z: 0, size: { width: 200, depth: 260 }, rotation: 30 })
    })
    putIn({ concept: 'sandbox' })
    expect(said()).toBe('Put “Agent” in a new “Sandbox”. It stays on this drawing. It crosses “Old town”.')
  })

  it('makes a zone that is here grow to take the shape: no shape moves, no zone is made, one undo step', () => {
    putIn({ concept: 'sandbox' })
    useDoc.getState().apply((draft) => {
      draft.nodes[TOOL].position = { x: 250, z: 0 }
    })
    const before = doc()
    const stepsBefore = steps()
    select([TOOL])

    putIn({ zone: zoneNamed('Sandbox').id })

    expect(zones()).toHaveLength(1)
    expect(node(TOOL)).toEqual(before.nodes[TOOL])
    expect(node(AGENT)).toEqual(before.nodes[AGENT])
    expect(zoneOfNode(doc(), node(TOOL))?.label).toBe('Sandbox')
    expect(zoneOfNode(doc(), node(AGENT))?.label).toBe('Sandbox')
    expect(said()).toBe('Put “Tools” in “Sandbox”: the zone grew to take it.')
    expect(steps()).toBe(stepsBefore + 1)
    expect(ui().selection.nodeIds).toEqual([TOOL])
  })

  it('surrounds a locked shape: a zone round it changes nothing of it', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes[AGENT].locked = true
    })
    const before = node(AGENT)
    useUI.setState({ selection: { nodeIds: [AGENT], edgeIds: [] } })
    putIn({ concept: 'boundary' })
    expect(zoneOfNode(doc(), node(AGENT))?.label).toBe('Boundary')
    expect(node(AGENT)).toEqual(before)
  })

  it('puts a shape of a diagram inside in a zone of that diagram: the diagram above gains nothing', () => {
    useDoc.getState().createSubDiagram(TOOL)
    useDoc.getState().enterDiagram(TOOL)
    useDoc.getState().apply((draft) => {
      draft.nodes.inner = createNode({ id: 'inner', concept: 'agent', label: 'Helper', layerId: draft.layers[0].id, x: 0, z: 0 })
    })
    select(['inner'])

    putIn({ concept: 'sandbox' })

    expect(zoneOfNode(doc(), node('inner'))?.label).toBe('Sandbox')
    expect(said()).toBe('Put “Helper” in a new “Sandbox”. It stays on this drawing.')
    useDoc.getState().exitDiagram()
    expect(zones()).toEqual([])
  })

  it('changes nothing and says nothing where the selection cannot be put in a zone', () => {
    const before = doc()
    select([])
    putIn({ concept: 'sandbox' })
    useDoc.getState().updateLayer(doc().layers[0].id, { locked: true })
    const locked = doc()
    useUI.setState({ selection: { nodeIds: [AGENT], edgeIds: [] } })
    putIn({ concept: 'sandbox' })

    expect(before.nodes).toBe(locked.nodes)
    expect(doc().nodes).toBe(locked.nodes)
    expect(toasts()).toEqual([])
  })

  it('keeps the message clear of the zone and the shape, as the message of an offer is kept', () => {
    putIn({ concept: 'sandbox' })
    expect(useOffers.getState().said).toEqual({ nodeId: zones()[0].id, hostId: AGENT, message: said() })
  })
})

describe('what a budget limits in a run, after a pick', () => {
  const CAP = 'cap-1'

  /** Lays a Budget on the drawing with its middle at (x, z). */
  function budgetAt(x: number, z: number): void {
    useDoc.getState().apply((draft) => {
      draft.nodes[CAP] = createNode({ id: CAP, concept: 'budget', layerId: draft.layers[0].id, x, z })
    })
  }

  /** Whether a run counts the shape's spending against the Budget, as the engine reads the drawing now. */
  function limits(id: string): boolean {
    const graph = readFactory(doc())
    return budgetWatches(graph, graph.stations.get(CAP)!, id)
  }

  it('says that a Budget limits a shape that was put in the Budget’s zone: the run limits it from then on and did not before', () => {
    budgetAt(-260, 0)
    useDoc.getState().apply((draft) => {
      draft.nodes.pen = createNode({ id: 'pen', concept: 'sandbox', kind: 'zone', layerId: draft.layers[0].id, x: -260, z: 0, size: { width: 280, depth: 200 } })
    })
    expect(limits(AGENT)).toBe(false)

    putIn({ zone: 'pen' })

    expect(limits(AGENT)).toBe(true)
    expect(said()).toBe('Put “Agent” in “Sandbox”: the zone grew to take it. “Budget” now limits what stands in it.')
  })

  it('names the shape, and the budget that limits it, as the stage draws them', () => {
    budgetAt(0, 200)
    select([AGENT, CAP])
    showLaterNames({ [AGENT]: 'Night agent', [CAP]: 'Night budget' })
    putIn({ concept: 'factory-stage' })
    expect(said()).toContain('“Night budget” now limits only what stands in “Stage”.')
    select([AGENT])
    putIn({ concept: 'sandbox' })
    expect(said()).toContain('Put “Night agent” in a new “Sandbox”.')
  })

  it('says that a Budget of the whole diagram, put in a new zone with an agent, limits only that zone: a shape outside is no longer limited', () => {
    budgetAt(0, 200)
    expect([limits(AGENT), limits(TOOL)]).toEqual([true, true])
    select([AGENT, CAP])

    putIn({ concept: 'factory-stage' })

    expect([limits(AGENT), limits(TOOL)]).toEqual([true, false])
    expect(said()).toBe('Put 2 shapes in a new “Stage”. They stay on this drawing. “Budget” now limits only what stands in “Stage”.')
  })

  it('says nothing of a Budget that limits what it limited: the whole diagram, with the agent in a new zone', () => {
    budgetAt(0, 400)

    putIn({ concept: 'sandbox' })

    expect(limits(AGENT)).toBe(true)
    expect(said()).toBe('Put “Agent” in a new “Sandbox”. It stays on this drawing.')
  })
})

describe('a zone made in a drawing with phases', () => {
  const inThreePhases = (): string[] => {
    const made = useDoc.getState().setPhases([{ name: 'Today' }, { name: 'Pilot' }, { name: 'Scale' }])
    return made.ok ? made.ids : []
  }
  const comesInWith = (shape: string, phase: string) => useDoc.getState().setPhaseOf({ nodes: [shape], edges: [] }, { phase })

  it('comes in with the earliest phase of the shapes it is drawn round', () => {
    const [, pilot, scale] = inThreePhases()
    comesInWith(AGENT, scale)
    comesInWith(TOOL, pilot)
    select([AGENT, TOOL])
    putIn({ concept: null })

    expect(zones().map((zone) => zone.phase)).toEqual([pilot])
  })

  it('is there from the first when one of its shapes is', () => {
    const [, pilot] = inThreePhases()
    comesInWith(TOOL, pilot)
    select([AGENT, TOOL])
    putIn({ concept: null })

    expect(zones()).toHaveLength(1)
    expect(zones()[0]).not.toHaveProperty('phase')
  })
})
