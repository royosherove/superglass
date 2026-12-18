import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode, KINDS } from './defaults'
import type { Rect2 } from './geometry'
import { footprintBounds } from './geometry'
import { AIR, applyPutIn, kindsFor, planPutIn, ROOM, whyNot, zonesHere } from './putIn'
import type { Measures, PutInPlan } from './putIn'
import type { ArchDocument, NodeItem } from './types'

/** How far a name reaches under a shape in these cases, and the room a zone's title of one row takes. */
const NAME = 28.5
const TITLE = 39.5

/** What the window would measure: every shape with a name of one size under it, every zone with a title of one row. */
const measures: Measures = {
  reachOf: (shape) => ({ x: shape.size.width / 2, z: shape.size.depth / 2 + NAME }),
  titleRoomOf: () => TITLE,
}

interface Drawing {
  doc: ArchDocument
  layerId: string
  /** Puts a shape of a concept, `width` by `depth`, with its middle at (x, z). */
  put: (concept: string | undefined, x: number, z: number, width?: number, depth?: number) => NodeItem
  /** Puts a zone of a concept (the plain "Zone" for none) that fills `box`. */
  zone: (concept: string | undefined, box: Rect2) => NodeItem
}

function drawing(): Drawing {
  const doc = createDocument()
  const layerId = doc.layers[0].id
  const put: Drawing['put'] = (concept, x, z, width = 104, depth = 110) => {
    const node = createNode({ concept, layerId, x, z, kind: concept === undefined ? 'box' : undefined, size: { width, depth } })
    doc.nodes[node.id] = node
    return node
  }
  const zone: Drawing['zone'] = (concept, box) => {
    const node = createNode({ concept, kind: 'zone', layerId, x: (box.minX + box.maxX) / 2, z: (box.minZ + box.maxZ) / 2, size: { width: box.maxX - box.minX, depth: box.maxZ - box.minZ } })
    doc.nodes[node.id] = node
    return node
  }
  return { doc, layerId, put, zone }
}

const box = (minX: number, maxX: number, minZ: number, maxZ: number): Rect2 => ({ minX, maxX, minZ, maxZ })

/** The plan of a new zone of a kind round the shapes. */
function planned(doc: ArchDocument, shapes: readonly NodeItem[], concept: string | null = 'sandbox'): PutInPlan {
  const plan = planPutIn(doc, shapes.map((shape) => shape.id), { concept }, measures)
  if (!plan) throw new Error('no plan')
  return plan
}

const labels = (rows: ReadonlyArray<{ kind: { label: string } }>): string[] => rows.map((row) => row.kind.label)

describe('what can be put in (rule 1)', () => {
  it('says to select a shape where none is selected', () => {
    expect(whyNot(drawing().doc, [])).toBe('Select a shape first')
  })

  it('refuses shapes of two layers and says how many', () => {
    const { doc, put } = drawing()
    const above = createLayer('Above', 1)
    doc.layers.push(above)
    const one = put('agent', 0, 0)
    const other = put('agent', 200, 0)
    other.layerId = above.id
    expect(whyNot(doc, [one.id, other.id])).toBe('These shapes stand on 2 layers: select shapes of one layer')
    expect(planPutIn(doc, [one.id, other.id], { concept: 'sandbox' }, measures)).toBeNull()
  })

  it('refuses a locked layer and a hidden one, each with the way out', () => {
    const { doc, put } = drawing()
    const agent = put('agent', 0, 0)
    doc.layers[0].locked = true
    expect(whyNot(doc, [agent.id])).toBe(`${doc.layers[0].name} is locked: unlock it to put its shapes in a zone`)
    doc.layers[0].locked = false
    doc.layers[0].visible = false
    expect(whyNot(doc, [agent.id])).toBe(`${doc.layers[0].name} is hidden: show it to put its shapes in a zone`)
  })

  it('takes a locked shape, a text and a zone', () => {
    const { doc, put, zone } = drawing()
    const locked = put('agent', 0, 0)
    locked.locked = true
    const text = createNode({ kind: 'text', layerId: locked.layerId, x: 300, z: 0 })
    doc.nodes[text.id] = text
    const region = zone('sandbox', box(500, 700, -100, 100))
    expect(whyNot(doc, [locked.id, text.id, region.id])).toBeNull()
  })
})

describe('the frame of a new zone (rule 3)', () => {
  it('draws round one agent of 104 by 110 the zone the offer "+ Sandbox" draws: 184 by 247, centred on it', () => {
    const { doc, put } = drawing()
    const agent = put('agent', -80, 100)
    const plan = planned(doc, [agent])
    expect(plan.made).toEqual({ concept: 'sandbox', box: box(-172, 12, -23.5, 223.5) })
    expect(plan).toMatchObject({ into: null, grown: [], alsoInside: [], crossed: [] })
  })

  it('draws one zone round three shapes and their names, with 40 of air', () => {
    const { doc, put } = drawing()
    const shapes = [put('agent', 0, 0), put('mcp-server', 300, 40, 140, 60), put('database', 150, 260, 120, 90)]
    expect(planned(doc, shapes, 'factory-stage').made?.box).toEqual(box(-52 - AIR, 370 + AIR, -55 - NAME - AIR, 305 + NAME + AIR))
  })

  it('lets a selected zone reach as its footprint: no name is under it', () => {
    const { doc, put, zone } = drawing()
    const region = zone('sandbox', box(200, 500, -100, 100))
    const agent = put('agent', 0, 0)
    expect(planned(doc, [agent, region], 'boundary').made?.box).toEqual(box(-52 - AIR, 500 + AIR, -100 - AIR, 100 + AIR))
  })

  it('takes a zone that held one of two selected shapes in whole, with 20 clear of its edge', () => {
    const { doc, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    const runtime = zone('agent-runtime', box(-92, 92, -123.5, 123.5))
    const tool = put('mcp-server', 300, 0, 140, 60)
    const plan = planned(doc, [agent, tool], 'factory-stage')
    expect(plan.made?.box).toEqual(box(-92 - ROOM - AIR, 370 + AIR, -123.5 - ROOM - AIR, 123.5 + ROOM + AIR))
    expect(plan.grown).toEqual([])
    // The runtime stands in the Stage from now on, and the plan names it.
    expect(plan.alsoInside).toEqual([runtime.id])
  })

  it('draws that same zone where the selection took the zone in too', () => {
    const { doc, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    const runtime = zone('agent-runtime', box(-92, 92, -123.5, 123.5))
    const tool = put('mcp-server', 300, 0, 140, 60)
    const plan = planned(doc, [agent, tool, runtime], 'factory-stage')
    expect(plan.made?.box).toEqual(planned(doc, [agent, tool], 'factory-stage').made?.box)
    expect(plan.alsoInside).toEqual([])
  })

  it('lets a selected zone that holds every other selected shape reach as its footprint: it is the selection’s own outline', () => {
    const { doc, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    const runtime = zone('agent-runtime', box(-92, 92, -123.5, 123.5))
    expect(planned(doc, [agent, runtime], 'boundary').made?.box).toEqual(planned(doc, [runtime], 'boundary').made?.box)
  })

  it('never draws a zone under the least size of a zone, and keeps it centred', () => {
    const { doc, put } = drawing()
    const dot = put(undefined, 0, 0, 10, 10)
    const least = { reachOf: () => ({ x: 5, z: 5 }), titleRoomOf: () => TITLE }
    const made = planPutIn(doc, [dot.id], { concept: null }, least)?.made
    expect(made).toEqual({ concept: null, box: box(-KINDS.zone.minSize.width / 2, KINDS.zone.minSize.width / 2, -45, 45) })
  })
})

describe('what else is caught (rule 5)', () => {
  it('names a neighbour whose middle lies in the new zone, and no shape further off', () => {
    const { doc, put } = drawing()
    const agent = put('agent', 0, 0)
    const near = put('long-term-memory', 80, 0, 40, 40)
    put('long-term-memory', 400, 0, 40, 40)
    expect(planned(doc, [agent]).alsoInside).toEqual([near.id])
  })
})

describe('a zone the selection stood in makes room (rule 4)', () => {
  it('moves the edges out on the two sides that need it and on no other', () => {
    const { doc, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    // Wide to the west and the north already, too near on the east and the south.
    const runtime = zone('agent-runtime', box(-400, 100, -400, 130))
    const plan = planned(doc, [agent])
    expect(plan.made?.box).toEqual(box(-92, 92, -123.5, 123.5))
    expect(plan.grown).toEqual([{ id: runtime.id, was: box(-400, 100, -400, 130), box: box(-400, 92 + ROOM, -400, 123.5 + ROOM) }])
  })

  it('keeps the room of the outer zone’s own title above the new zone, and 20 on the other three sides', () => {
    const { doc, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    const runtime = zone('agent-runtime', box(-92, 92, -123.5, 123.5))
    const plan = planned(doc, [agent])
    expect(plan.made?.box).toEqual(box(-92, 92, -123.5, 123.5))
    expect(plan.grown).toEqual([{ id: runtime.id, was: box(-92, 92, -123.5, 123.5), box: box(-92 - ROOM, 92 + ROOM, -123.5 - TITLE, 123.5 + ROOM) }])
  })

  it('goes on outward through two nested zones, the smallest first', () => {
    const { doc, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    const inner = zone('agent-runtime', box(-92, 92, -123.5, 123.5))
    const outer = zone('boundary', box(-100, 100, -170, 130))
    const plan = planned(doc, [agent])
    expect(plan.grown.map((one) => one.id)).toEqual([inner.id, outer.id])
    expect(plan.grown[1].box).toEqual(box(-92 - 2 * ROOM, 92 + 2 * ROOM, -123.5 - 2 * TITLE, 123.5 + 2 * ROOM))
  })

  it('leaves a zone alone that holds the new zone with room to spare', () => {
    const { doc, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    zone('boundary', box(-500, 500, -500, 500))
    expect(planned(doc, [agent]).grown).toEqual([])
  })

  it('leaves a turned zone as it is and says that the new edge crosses it', () => {
    const { doc, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    const tilted = zone('boundary', box(-100, 100, -130, 130))
    tilted.rotation = 30
    const plan = planned(doc, [agent])
    expect(plan.grown).toEqual([])
    expect(plan.crossed).toEqual([tilted.id])
  })
})

describe('the zone that is here (rule 6)', () => {
  /** An agent in a Sandbox at the origin, and a tool whose reach begins `air` units east of the Sandbox. */
  function beside(air: number) {
    const made = drawing()
    const agent = made.put('agent', 0, 0)
    const sandbox = made.zone('sandbox', box(-92, 92, -123.5, 123.5))
    const tool = made.put('mcp-server', 92 + air + 70, 0, 140, 60)
    return { ...made, agent, sandbox, tool }
  }

  it('offers a zone 100 away and not one 200 away', () => {
    const near = beside(100)
    expect(zonesHere(near.doc, [near.tool.id], measures)).toEqual([near.sandbox])
    const far = beside(200)
    expect(zonesHere(far.doc, [far.tool.id], measures)).toEqual([])
  })

  it('offers the nearest first, three at the most, and never a turned zone or one the shape stands in', () => {
    const { doc, put, zone } = drawing()
    const tool = put('mcp-server', 0, 0, 140, 60)
    zone('boundary', box(-500, 500, -500, 500))
    const tilted = zone('tenant', box(100, 200, -50, 50))
    tilted.rotation = 45
    const fourth = zone('warm-pool', box(170, 300, -50, 50))
    const second = zone('sandbox', box(130, 300, -200, -100))
    const first = zone('factory-stage', box(-300, -90, -50, 50))
    const third = zone(undefined, box(-60, 60, 150, 300))
    expect(zonesHere(doc, [tool.id], measures).map((one) => one.id)).toEqual([first.id, second.id, third.id])
    expect(zonesHere(doc, [tool.id], measures)).not.toContain(fourth)
  })

  it('moves the zone’s edge out round the shape with 40 of air; no shape moves and no zone is made', () => {
    const { doc, agent, sandbox, tool } = beside(60)
    const before = structuredClone(doc.nodes)
    const plan = planPutIn(doc, [tool.id], { zone: sandbox.id }, measures)
    expect(plan).toMatchObject({ made: null, grown: [], alsoInside: [], crossed: [] })
    expect(plan?.into).toEqual({ id: sandbox.id, was: box(-92, 92, -123.5, 123.5), box: box(-92, 292 + AIR, -123.5, 123.5) })

    applyPutIn(doc, plan as PutInPlan, null)
    expect(Object.keys(doc.nodes)).toEqual(Object.keys(before))
    expect(doc.nodes[agent.id]).toEqual(before[agent.id])
    expect(doc.nodes[tool.id]).toEqual(before[tool.id])
    expect(footprintBounds(doc.nodes[sandbox.id])).toEqual(box(-92, 332, -123.5, 123.5))
  })

  it('keeps the room of the zone’s own title above a shape it takes at its north', () => {
    const { doc, put, zone } = drawing()
    const sandbox = zone('sandbox', box(-100, 100, 0, 200))
    const tool = put('mcp-server', 0, -100, 140, 60)
    const tall: Measures = { ...measures, titleRoomOf: () => 59 }
    expect(planPutIn(doc, [tool.id], { zone: sandbox.id }, tall)?.into?.box).toEqual(box(-70 - AIR, 70 + AIR, -130 - NAME - 59, 200))
  })

  it('makes the zone that holds it grow too, and names a shape the grown part catches', () => {
    const { doc, sandbox, tool, put, zone } = beside(60)
    const outer = zone('boundary', box(-120, 300, -170, 150))
    const caught = put('long-term-memory', 240, 100, 40, 40)
    const plan = planPutIn(doc, [tool.id], { zone: sandbox.id }, measures)
    expect(plan?.grown).toEqual([{ id: outer.id, was: box(-120, 300, -170, 150), box: box(-120, 332 + ROOM, -170, 150) }])
    expect(plan?.alsoInside).toEqual([caught.id])
  })

  it('says of a zone whose edge the grown edge crosses that it is crossed, and not that it stands in the zone', () => {
    const { doc, sandbox, tool, zone } = beside(60)
    const own = zone('boundary', box(tool.position.x - 95, tool.position.x + 95, -125, 125))
    const plan = planPutIn(doc, [tool.id], { zone: sandbox.id }, measures)
    expect(plan?.crossed).toEqual([own.id])
    expect(plan?.alsoInside).toEqual([])
  })

  it('refuses a zone that is not here', () => {
    const { doc, sandbox, tool } = beside(200)
    expect(planPutIn(doc, [tool.id], { zone: sandbox.id }, measures)).toBeNull()
  })
})

describe('the kinds and their order (rule 2)', () => {
  /** The seven zones of the pack "Cloud", in the catalogue's order: where they stand under "more", they stand after the two of the C4 model. */
  const NETWORK = ['Site', 'Rack', 'VLAN']
  /** The zone of the pack "Data platforms", which came after them: it stands under "more" after theirs. */
  const DATA_LAKE = ['Data lake']
  /** The two zones of the pack "Threat modelling", the last that came: the frame of a trust boundary and the legend. */
  const THREAT = ['Trust boundary', 'Legend']
  const CLOUD = ['Cloud account', 'Region', 'Virtual network', 'Availability zone', 'Public subnet', 'Private subnet', 'Security group']

  /** The first rows for one shape of a concept (a plain box for none). */
  function firstFor(...concepts: Array<string | undefined>): string[] {
    const { doc, put } = drawing()
    const shapes = concepts.map((concept, i) => put(concept, i * 300, 0))
    return labels(kindsFor(doc, shapes.map((shape) => shape.id)).first)
  }

  it('offers an agent what usually goes round it first, then the two that fit anything, and the other twenty-two under "more"', () => {
    const { doc, put } = drawing()
    const kinds = kindsFor(doc, [put('agent', 0, 0).id])
    expect(labels(kinds.first)).toEqual(['Sandbox', 'Agent runtime', 'Stage', 'Boundary'])
    expect(labels(kinds.more)).toEqual(['App container', 'Durable workflow', 'Shared filesystem', 'Warm pool', 'Strands Box', 'Tenant', 'System boundary', 'Deployment node', ...CLOUD, ...NETWORK, ...DATA_LAKE, ...THREAT, 'Zone'])
    expect(kinds.first[0].kind).toEqual({ concept: 'sandbox', label: 'Sandbox', hint: 'An isolated workspace where an agent runs code' })
    expect(kinds.more.at(-1)?.kind).toEqual({ concept: null, label: 'Zone', hint: KINDS.zone.hint })
  })

  it('offers each shape the surrounding kinds of the family it runs as', () => {
    expect(firstFor('traces')).toEqual(['Sandbox', 'Strands Box', 'Stage', 'Boundary'])
    expect(firstFor('long-term-memory')).toEqual(['Shared filesystem', 'Stage', 'Boundary'])
    expect(firstFor('person')).toEqual(['Stage', 'Boundary'])
    expect(firstFor('code-step')).toEqual(['Durable workflow', 'Stage', 'Boundary'])
    expect(firstFor('computer')).toEqual(['Warm pool', 'Stage', 'Boundary'])
    expect(firstFor('slack')).toEqual(['App container', 'Stage', 'Boundary'])
    expect(firstFor('database')).toEqual(['Boundary', 'Tenant', 'Stage'])
  })

  it('offers the two zones of the C4 model first only where a shape of that pack is selected, before Boundary and Tenant: alone or with a shape of the app', () => {
    const { doc, put } = drawing()
    const alone = kindsFor(doc, [put('c4-container', 0, 0).id])
    expect(labels(alone.first)).toEqual(['System boundary', 'Deployment node', 'Boundary', 'Tenant'])
    expect(labels(alone.more)).toEqual(['Agent runtime', 'App container', 'Durable workflow', 'Shared filesystem', 'Warm pool', 'Sandbox', 'Strands Box', 'Stage', ...CLOUD, ...NETWORK, ...DATA_LAKE, ...THREAT, 'Zone'])
    expect(firstFor('c4-container', 'database')).toEqual(['System boundary', 'Deployment node', 'Boundary', 'Tenant'])
    expect(firstFor('c4-deployment-node')).toEqual(['System boundary', 'Deployment node', 'Boundary', 'Tenant'])
  })

  it('offers a C4 person, whose own family has no zone, and three C4 shapes the same four in that order', () => {
    expect(firstFor('c4-person')).toEqual(['System boundary', 'Deployment node', 'Boundary', 'Tenant'])
    expect(firstFor('c4-container', 'c4-database', 'c4-queue')).toEqual(['System boundary', 'Deployment node', 'Boundary', 'Tenant'])
  })

  it('offers two agents with one C4 container the kind of the agents first, then the two zones of the C4 model before Boundary, and Tenant under "more"', () => {
    const { doc, put } = drawing()
    const kinds = kindsFor(doc, ['agent', 'agent', 'c4-container'].map((concept, i) => put(concept, i * 300, 0).id))
    expect(labels(kinds.first)).toEqual(['Agent runtime', 'System boundary', 'Deployment node', 'Boundary'])
    expect(labels(kinds.more)).toEqual(['App container', 'Durable workflow', 'Shared filesystem', 'Warm pool', 'Sandbox', 'Strands Box', 'Stage', 'Tenant', ...CLOUD, ...NETWORK, ...DATA_LAKE, ...THREAT, 'Zone'])
  })

  it('leaves a zone of the pack "Cloud" after Boundary and Tenant, and puts the two of the C4 model before them where a shape of each pack is selected', () => {
    expect(firstFor('cloud-private-subnet', 'c4-container')).toEqual(['System boundary', 'Deployment node', 'Boundary', 'Tenant'])
  })

  it('offers a selection with no shape of the C4 model what it was offered before that pack came, and its two zones under "more", before the plain "Zone"', () => {
    const { doc, put } = drawing()
    const kinds = kindsFor(doc, ['agent', 'mcp-server', 'database'].map((concept, i) => put(concept, i * 300, 0).id))
    expect(labels(kinds.first)).toEqual(['Agent runtime', 'Boundary', 'Tenant', 'Stage'])
    expect(labels(kinds.more)).toEqual(['App container', 'Durable workflow', 'Shared filesystem', 'Warm pool', 'Sandbox', 'Strands Box', 'System boundary', 'Deployment node', ...CLOUD, ...NETWORK, ...DATA_LAKE, ...THREAT, 'Zone'])
    expect(labels(kindsFor(doc, [put('database', 900, 0).id]).more)).toEqual(['Agent runtime', 'App container', 'Durable workflow', 'Shared filesystem', 'Warm pool', 'Sandbox', 'Strands Box', 'System boundary', 'Deployment node', ...CLOUD, ...NETWORK, ...DATA_LAKE, ...THREAT, 'Zone'])
  })

  it('offers the zones of the pack "Cloud" first only where a zone of that pack is selected: alone or with a shape of the app, before the two that fit anything', () => {
    const { doc, put } = drawing()
    const alone = kindsFor(doc, [put('cloud-private-subnet', 0, 0).id])
    expect(labels(alone.first)).toEqual(['Boundary', 'Tenant', 'Cloud account', 'Region'])
    expect(labels(alone.more)).toEqual(['Agent runtime', 'App container', 'Durable workflow', 'Shared filesystem', 'Warm pool', 'Sandbox', 'Strands Box', 'Stage', 'System boundary', 'Deployment node', ...CLOUD.slice(2), ...NETWORK, ...DATA_LAKE, ...THREAT, 'Zone'])
    expect(firstFor('cloud-private-subnet', 'database')).toEqual(['Boundary', 'Tenant', 'Cloud account', 'Region'])
  })

  it('offers a selection with no zone of the pack "Cloud" what it was offered before that pack came, and its seven zones under "more", in the catalogue’s order', () => {
    expect(firstFor('service', 'database', 'gateway')).toEqual(['Boundary', 'Tenant', 'Stage'])
    expect(firstFor('agent', 'mcp-server', 'database')).toEqual(['Agent runtime', 'Boundary', 'Tenant', 'Stage'])
    const { doc, put } = drawing()
    expect(labels(kindsFor(doc, [put('service', 0, 0).id]).more).slice(-14)).toEqual([...CLOUD, ...NETWORK, ...DATA_LAKE, ...THREAT, 'Zone'])
  })

  it('offers a shape whose family is not its group of the catalogue the kinds of both, the family’s first', () => {
    // "AI model" runs as Models and is listed with Architecture; "Custom agent" runs as an agent and is listed with Extensions.
    expect(firstFor('model')).toEqual(['Boundary', 'Tenant', 'Stage'])
    expect(firstFor('custom-agent')).toEqual(['Agent runtime', 'Stage', 'Boundary'])
  })

  it('offers several shapes the kinds of the family most of them run as first: four at the most', () => {
    expect(firstFor('code-step', 'long-term-memory', 'code-step')).toEqual(['Durable workflow', 'Shared filesystem', 'Stage', 'Boundary'])
    // Several shapes are offered no row of the table of what goes with ONE shape: two agents get their family's kind.
    expect(firstFor('agent', 'agent')).toEqual(['Agent runtime', 'Stage', 'Boundary'])
    expect(firstFor('traces', 'code-step', 'long-term-memory')).toEqual(['Sandbox', 'Strands Box', 'Stage', 'Durable workflow'])
  })

  it('offers a zone the kinds of its own family, and a shape made from no concept the two that fit anything', () => {
    const { doc, zone } = drawing()
    expect(labels(kindsFor(doc, [zone('sandbox', box(0, 200, 0, 200)).id]).first)).toEqual(['Sandbox', 'Strands Box', 'Stage', 'Boundary'])
    expect(firstFor(undefined)).toEqual(['Stage', 'Boundary'])
  })
})

describe('the greyed rows (rule 2)', () => {
  const greyed = (doc: ArchDocument, shape: NodeItem): string[] => {
    const kinds = kindsFor(doc, [shape.id])
    return labels([...kinds.first, ...kinds.more].filter((row) => row.has !== null))
  }

  it('greys "Agent runtime" for an agent in a runtime and names the zone, and not "Sandbox"', () => {
    const { doc, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    const runtime = zone('agent-runtime', box(-200, 200, -200, 200))
    expect(greyed(doc, agent)).toEqual(['Agent runtime'])
    expect(kindsFor(doc, [agent.id]).first[1].has).toBe(runtime)
  })

  it('greys both for an agent in a Sandbox in a runtime: every zone it stands in, not the innermost alone', () => {
    const { doc, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    zone('sandbox', box(-100, 100, -100, 100))
    zone('agent-runtime', box(-200, 200, -200, 200))
    expect(greyed(doc, agent)).toEqual(['Sandbox', 'Agent runtime'])
  })

  it('greys the plain "Zone" for a shape in a zone made from no concept', () => {
    const { doc, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    zone(undefined, box(-200, 200, -200, 200))
    expect(greyed(doc, agent)).toEqual(['Zone'])
  })

  it('greys nothing for a zone that holds one of two selected shapes', () => {
    const { doc, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    const tool = put('traces', 600, 0)
    zone('sandbox', box(-100, 100, -100, 100))
    const kinds = kindsFor(doc, [agent.id, tool.id])
    expect([...kinds.first, ...kinds.more].every((row) => row.has === null)).toBe(true)
  })
})

describe('carrying a plan out', () => {
  it('lays the new zone over the plan’s box and moves the edges of the zone that grows; the selected shape stays', () => {
    const { doc, layerId, put, zone } = drawing()
    const agent = put('agent', 0, 0)
    const runtime = zone('agent-runtime', box(-92, 92, -123.5, 123.5))
    const before = structuredClone(doc.nodes[agent.id])
    const made = createNode({ concept: 'sandbox', layerId })

    applyPutIn(doc, planned(doc, [agent]), made)

    expect(doc.nodes[made.id]).toMatchObject({ kind: 'zone', concept: 'sandbox', label: 'Sandbox', layerId, rotation: 0 })
    expect(footprintBounds(doc.nodes[made.id])).toEqual(box(-92, 92, -123.5, 123.5))
    expect(footprintBounds(doc.nodes[runtime.id])).toEqual(box(-112, 112, -163, 143.5))
    expect(doc.nodes[agent.id]).toEqual(before)
  })

  it('makes the plain "Zone" where the pick names no concept', () => {
    const { doc, layerId, put } = drawing()
    const agent = put('agent', 0, 0)
    const made = createNode({ kind: 'zone', layerId })
    const plan = planned(doc, [agent], null)
    applyPutIn(doc, plan, made)
    expect(plan.made?.concept).toBeNull()
    expect(doc.nodes[made.id]).toMatchObject({ kind: 'zone', label: 'Zone' })
    expect(doc.nodes[made.id].concept).toBeUndefined()
  })
})
