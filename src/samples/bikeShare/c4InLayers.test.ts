import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { explanationOf, wordsOf } from '../../model/explanation'
import { getRoutes } from '../../geometry/routing'
import { footprintBounds } from '../../model/geometry'
import { saysNoWork } from '../../model/saysNoWork'
import type { ArchDocument, CameraPose, EdgeItem, NodeItem } from '../../model/types'
import { BAR_ROOM } from '../../scene/stage/constants'
import { boxOf, cameraOf } from '../factory/stageTestkit'
import type { Stage } from '../factory/stageTestkit'
import { SAMPLES } from '../index'
import { flowShape, plannedRoute } from '../quality'
import { themesUnderTest } from '../testThemes'
import { c4Deployment } from './c4Deployment'
import { c4InLayers } from './c4InLayers'
import { c4Model } from './c4Model'
import { BALANCER, CALLS, CAST, NODES, RUNS_IN } from './cast'
import type { ContainerKey } from './cast'
import { NODES_INSIDE } from './insides'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => c4InLayers(theme)
/** The first line of a shape's name: what the thing is called. */
const called = (node: NodeItem): string => node.label.split('\n')[0]
const KEYS = Object.keys(CAST) as ContainerKey[]

/** The shapes of a layer, by the layer's name. */
function on(drawing: ArchDocument, layer: string): NodeItem[] {
  const id = drawing.layers.find((one) => one.name === layer)?.id
  return Object.values(drawing.nodes).filter((node) => node.layerId === id)
}

/** The lines that join two layers, and the lines that stay on one. */
const joinsLayers = (drawing: ArchDocument, edge: EdgeItem): boolean => drawing.nodes[edge.source.nodeId].layerId !== drawing.nodes[edge.target.nodeId].layerId
const dotted = (drawing: ArchDocument): EdgeItem[] => Object.values(drawing.edges).filter((edge) => edge.style.dash === 'dotted')
/** A line as a row says it: from, to, and its words as one line. */
const told = (drawing: ArchDocument, edge: EdgeItem): string[] => [called(drawing.nodes[edge.source.nodeId]), called(drawing.nodes[edge.target.nodeId]), (edge.label ?? '').replace('\n', ' ')]

/** True where the shape stands whole inside the node. */
function holds(node: NodeItem, shape: NodeItem): boolean {
  const [outer, inner] = [footprintBounds(node), footprintBounds(shape)]
  return node.id !== shape.id && inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
}

/** The nodes that a shape stands in, the innermost first. */
function standsIn(drawing: ArchDocument, shape: NodeItem): string[] {
  const size = (node: NodeItem): number => node.size.width * node.size.depth
  return Object.values(drawing.nodes).filter((node) => node.kind === 'zone' && holds(node, shape)).sort((a, b) => size(a) - size(b)).map(called)
}

/** The pairs of lines that cross on the plan, as they are planned: a stretch that runs east and one that runs south, each through the inside of the other. */
function crossings(drawing: ArchDocument): string[] {
  const stretches = Object.values(drawing.edges).flatMap((edge) => {
    const route = plannedRoute(drawing, edge) ?? []
    return route.slice(1).map((to, index) => ({ edge: edge.id, from: route[index], to }))
  })
  const between = (value: number, a: number, b: number): boolean => value > Math.min(a, b) && value < Math.max(a, b)
  const found: string[] = []
  for (const east of stretches.filter((one) => one.from.z === one.to.z)) {
    for (const south of stretches.filter((one) => one.from.x === one.to.x && one.edge !== east.edge)) {
      if (between(south.from.x, east.from.x, east.to.x) && between(east.from.z, south.from.z, south.to.z)) found.push(`${east.edge} and ${south.edge}`)
    }
  }
  return found
}

/** The payment provider as this drawing explains it. */
/** The stage of a window of 1280 by 720 with the rail and the side panel open, in px. */
const STAGE: Stage = { width: 932, height: 584 }

/** The shapes that a camera does not show whole on that stage, above the strip that the bars along its bottom take: each by its name. */
function cutOff(drawing: ArchDocument, pose: CameraPose): string[] {
  const camera = cameraOf(pose, STAGE)
  const inSight = (corner: { x: number; y: number }): boolean => corner.x > 0 && corner.x < STAGE.width && corner.y > 0 && corner.y < STAGE.height - BAR_ROOM
  return Object.values(drawing.nodes)
    .filter((node) => !boxOf(drawing, node, camera, STAGE).every(inSight))
    .map(called)
}

const PROVIDER = { label: 'Payment provider\n[Software system]', says: "A service outside the bike share that charges a rider's card." }

/**
 * The two lines of the top layer that say here what their containers do, by the model's words for the same line:
 * the model says them of the whole bike share. The charge leaves Payments here.
 */
const SAID_HERE: Readonly<Record<string, string[]>> = {
  'Rents and returns bikes': ['Rider', "Rider's app", 'Finds and rents bikes'],
  'Charges each ride': ['Payments', 'Payment provider', 'Orders each charge'],
}

describe('a bike share in layers', () => {
  it('is named for what it shows and says nothing of how work runs: it has no scenario of its own', () => {
    const drawing = doc()
    expect(drawing.name).toBe('A bike share in layers')
    expect(saysNoWork(drawing)).toBe(true)
    expect(drawing.factory).toBeUndefined()
  })

  it('has three layers, each named for the one question it answers: where it runs at the bottom with sixteen shapes, what it is made of over it with the eight containers, what is around it on top with the people and the systems of others', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => [layer.name, on(drawing, layer.name).length])).toEqual([
      ['Where it runs', 16],
      ['What it is made of', 8],
      ['What is around it', 4],
    ])
  })

  it('opens each of the eight containers, the two people and the two systems of others into the diagram that it opens in “A bike share in three levels”, and each of the seven machines and the load balancer into the very diagram that it opens in “Where a bike share runs”: twenty shapes open twenty diagrams, and no copy opens', () => {
    const drawing = doc()
    const model = c4Model()
    const sheet = c4Deployment(CLASSIC_THEME)
    const opens = (nodes: Record<string, NodeItem> = {}) => Object.values(nodes).filter((node) => node.explodesTo).map((node) => [node.label, node.explodesTo])
    const ofContainers = opens(model.diagrams?.g_containers.nodes)
    expect(ofContainers).toHaveLength(KEYS.length)
    // The model's box of the whole bike share opens the diagram of the containers: they are the middle layer here.
    const inModel = [...ofContainers, ...opens(model.nodes).filter(([, diagram]) => diagram !== 'g_containers')]
    const ofMachines = NODES_INSIDE.flatMap((row) => row.opens.map((shape) => [sheet.nodes[`n_${shape}`].label, `g_${row.key}`]))
    expect(ofMachines).toHaveLength(Object.keys(NODES).length + 1)
    const machines = on(drawing, 'Where it runs').filter((node) => node.kind === 'zone' || node.concept === BALANCER.concept)
    const opening = Object.values(drawing.nodes).filter((node) => node.explodesTo)
    expect(opening).toEqual([...on(drawing, 'What it is made of'), ...on(drawing, 'What is around it'), ...machines])
    expect(opening).toHaveLength(20)
    expect(opening.map((node) => [node.label, node.explodesTo]).sort()).toEqual([...inModel, ...ofMachines].sort())
    expect(Object.keys(drawing.diagrams ?? {}).sort()).toEqual([...inModel, ...ofMachines].map(([, diagram]) => diagram).sort())
    /** A diagram inside as a person meets it: what is drawn, and what each shape and line of it says when asked. */
    const inside = (from: ArchDocument, id: string) => {
      const drawn = from.diagrams?.[id]
      return { drawn, says: [...Object.values(drawn?.nodes ?? {}), ...Object.values(drawn?.edges ?? {})].map((item) => from.explanations?.[item.explainedBy ?? '']) }
    }
    for (const row of NODES_INSIDE) {
      expect(Object.keys(sheet.diagrams?.[`g_${row.key}`]?.nodes ?? {}).length, row.name).toBeGreaterThan(2)
      expect(inside(drawing, `g_${row.key}`), row.name).toEqual(inside(sheet, `g_${row.key}`))
    }
  })

  it('says of each call between two containers the shape inside that it comes out of and the one that it goes in at, as the model says them; the rider’s line goes in at the Map screen, the line of the charge at the box of the payment provider that the model names, the three lines that reach the load balancer at its web firewall as in “Where a bike share runs”, and no other line says a shape inside', () => {
    const drawing = doc()
    const ends = (edge: EdgeItem | undefined) => [edge?.source.inside, edge?.target.inside]
    const inModel = c4Model().diagrams?.g_containers.edges ?? {}
    const calls = CALLS.map((call) => `${call.from}_to_${call.to}`)
    for (const call of calls) expect(ends(drawing.edges[`e_${call}`]), call).toEqual(ends(inModel[`e_containers_${call}`]))
    const others = Object.values(drawing.edges).filter((edge) => !calls.includes(edge.id.slice('e_'.length)) && (edge.source.inside || edge.target.inside))
    const charge = c4Model().edges.e_bike_share_to_payment_provider.target.inside
    expect(charge).toBe('n_x_payments_payments')
    const firewall = c4Deployment().edges.e_riders_app_to_balancer.target.inside
    expect(firewall).toBe('n_n_balancer_web_firewall')
    expect(others.map((edge) => [edge.id, ...ends(edge)])).toEqual([
      ['e_rider_to_riders_app', undefined, 'n_c_riders_app_map_screen'],
      ['e_payments_to_payment_provider', undefined, charge],
      ['e_riders_app_runs_to_balancer', undefined, firewall],
      ['e_dock_runs_to_balancer', undefined, firewall],
      ['e_workshop_page_runs_to_balancer', undefined, firewall],
    ])
  })

  it('draws the eight containers of the cast on the middle layer, and on the bottom layer a copy of each with the same shape, words and size', () => {
    const drawing = doc()
    const drawn = (node: NodeItem) => [node.label, node.concept, node.size]
    const containers = on(drawing, 'What it is made of')
    expect(containers.map((node) => [node.label, node.concept])).toEqual(KEYS.map((key) => [CAST[key].label, CAST[key].concept]))
    const copies = on(drawing, 'Where it runs').filter((node) => node.kind !== 'zone' && node.concept !== BALANCER.concept)
    expect(copies.map(drawn)).toEqual(containers.map(drawn))
  })

  it('stands each copy and the load balancer in the machines that run it, the innermost first, as the cast says', () => {
    const drawing = doc()
    const runs = on(drawing, 'Where it runs').filter((node) => node.kind !== 'zone')
    const names = (key: keyof typeof RUNS_IN): string => (key === 'balancer' ? BALANCER.label : CAST[key].label).split('\n')[0]
    const said = (Object.keys(RUNS_IN) as Array<keyof typeof RUNS_IN>).map((key) => [names(key), RUNS_IN[key].map((node) => NODES[node].name)])
    expect(runs.map((shape) => [called(shape), standsIn(drawing, shape)]).sort()).toEqual(said.sort())
    expect(on(drawing, 'Where it runs').filter((node) => node.kind === 'zone').map(called).sort()).toEqual(Object.values(NODES).map((node) => node.name).sort())
  })

  it('joins each container to its copy by one dotted line without words that nothing travels over, one straight stretch on the plan', () => {
    const drawing = doc()
    const lines = dotted(drawing)
    expect(lines.map((edge) => [edge.source.nodeId, edge.target.nodeId])).toEqual(expect.arrayContaining(KEYS.map((key) => [`n_${key}`, `n_${key}_runs`])))
    expect(lines).toHaveLength(KEYS.length)
    for (const edge of lines) {
      expect([edge.label, edge.flow?.enabled, joinsLayers(drawing, edge)], edge.id).toEqual(['', false, true])
      const [from, to] = [drawing.nodes[edge.source.nodeId].position, drawing.nodes[edge.target.nodeId].position]
      expect(from.x === to.x || from.z === to.z, edge.id).toBe(true)
      expect(plannedRoute(drawing, edge), edge.id).toHaveLength(2)
      // As the router draws it too: it leaves the middle of a side and bends nowhere on the plan.
      const drawn = getRoutes(drawing).get(edge.id)?.points ?? []
      expect(drawn.length, edge.id).toBeGreaterThan(1)
      expect(drawn.every((point) => point.x === from.x) || drawn.every((point) => point.z === from.z), edge.id).toBe(true)
    }
  })

  it('draws the two people and the two systems of others as the model draws them, but calls the payment provider a service, and ends each of their four lines at the container that the model names for it: two say the model’s words, the Rider “Finds and rents bikes” and Payments “Orders each charge”', () => {
    const drawing = doc()
    const model = c4Model()
    const inside = model.diagrams?.g_containers.nodes ?? {}
    const outline = (from: ArchDocument, node: NodeItem) => [node.label, node.concept, wordsOf(explanationOf(from, node.explainedBy)?.blocks ?? [])]
    const outside = on(drawing, 'What is around it')
    // The payment provider is a service here, as the map service is: the model still calls it a company in its first sentence.
    const asHere = ([label, concept, says]: ReturnType<typeof outline>) => [label, concept, label === PROVIDER.label ? says?.replace(/^[^.]+\./, PROVIDER.says) : says]
    expect(outside.map((node) => outline(drawing, node)).sort()).toEqual(Object.values(model.nodes).filter((node) => node.concept !== 'c4-software-system').map((node) => asHere(outline(model, node))).sort())

    /** A line of the context as it is told where the system is drawn open: the system's end is the container that the line names inside it. */
    const inModel = Object.values(model.edges).map((edge) => {
      const end = (which: EdgeItem['source']): string => called(inside[which.inside ?? ''] ?? model.nodes[which.nodeId])
      return [end(edge.source), end(edge.target), edge.label]
    })
    const here = Object.values(drawing.edges).filter((edge) => outside.some((node) => node.id === edge.source.nodeId || node.id === edge.target.nodeId))
    expect(here.map((edge) => told(drawing, edge))).toEqual(inModel.map((line) => SAID_HERE[line[2] ?? ''] ?? line))
    for (const edge of here) expect([edge.style.dash, joinsLayers(drawing, edge)], edge.id).toEqual(['solid', true])
  })

  it('draws the eight calls of the cast between the containers, solid: what goes over each in a few words that begin with a verb, and how on a second line in square brackets; the dock “Sends each report”', () => {
    const drawing = doc()
    const containers = new Set(on(drawing, 'What it is made of').map((node) => node.id))
    const calls = Object.values(drawing.edges).filter((edge) => containers.has(edge.source.nodeId) && containers.has(edge.target.nodeId))
    expect(calls.map((edge) => [edge.source.nodeId, edge.target.nodeId, edge.label, edge.style.dash])).toEqual(CALLS.map((call) => [`n_${call.from}`, `n_${call.to}`, `${call.what}\n[${call.how}]`, 'solid']))
    expect(CALLS.find((call) => call.from === 'dock')?.what).toBe('Sends each report')
    for (const call of CALLS) {
      expect(call.what).toMatch(/^[A-Z][a-z]+s( [a-z]+){1,3}$/)
      expect(`[${call.how}]`).toMatch(/^\[[A-Z/]+\]$/)
    }
  })

  it('says only how a line between two machines goes: the three devices reach the load balancer, and the load balancer the gateway', () => {
    const drawing = doc()
    const runs = new Set(on(drawing, 'Where it runs').map((node) => node.id))
    const lines = Object.values(drawing.edges).filter((edge) => runs.has(edge.source.nodeId) && runs.has(edge.target.nodeId))
    expect(lines.map((edge) => [...told(drawing, edge), edge.style.dash])).toEqual([
      ["Rider's app", 'Load balancer', '[HTTPS]', 'solid'],
      ['Dock', 'Load balancer', '[HTTPS]', 'solid'],
      ['Workshop page', 'Load balancer', '[HTTPS]', 'solid'],
      ['Load balancer', 'Gateway', '[HTTPS]', 'solid'],
    ])
  })

  it('has twelve lines between two layers and twelve on one, and no two lines cross on the plan', () => {
    const drawing = doc()
    const all = Object.values(drawing.edges)
    expect([all.length, all.filter((edge) => joinsLayers(drawing, edge)).length]).toEqual([24, 12])
    expect(crossings(drawing)).toEqual([])
  })

  it('explains every shape and every line without words in one or two sentences, a container and a machine last with what it opens, and a dotted line says what its copy says; no two boxes do the same thing', () => {
    const drawing = doc()
    const said = (item: NodeItem | EdgeItem): string => wordsOf(explanationOf(drawing, item.explainedBy)?.blocks ?? [])
    for (const node of Object.values(drawing.nodes)) expect(said(node), node.label).toMatch(/^[A-Z][^.]+\.( [A-Z][^.]+\.)?$/)
    const wordless = Object.values(drawing.edges).filter((edge) => !edge.label)
    expect(wordless).toEqual(dotted(drawing))
    for (const edge of wordless) expect(said(edge), edge.id).toBe(said(drawing.nodes[edge.target.nodeId]))
    const says = (id: string): string => said(drawing.nodes[id])
    expect(['n_dock', 'n_rentals', 'n_riders_app', 'n_street', 'n_cluster', 'n_balancer'].map(says)).toEqual([
      'The program in each dock: it checks the code that a rider types, frees the bike and reports when one is taken or back, or when a lock fails. Open it to see its components.',
      'Follows every ride, from the bike taken to the bike back, and works out what it costs. Open it to see its components.',
      'Shows where the bikes are, asks for one to be freed and reports a broken one. Open it to see its components.',
      'The computer of one dock, the stand in the street that holds the bikes. Open it to see the controller board, the keypad, the tag reader, the lock motors and the modem.',
      'A group of machines that runs the gateway, the queue and the rentals service, and starts a new copy when one stops. Open it to see the ingress and how many copies of each service it runs.',
      'Takes every request from the phones, the laptops and the docks and hands it to the gateway. Open it to see the web firewall, the listener and the health check.',
    ])
    // A copy opens nothing, so it says one sentence; each of the twenty shapes that open says two.
    const sentences = (node: NodeItem): number => said(node).split('. ').length
    expect(Object.values(drawing.nodes).map((node) => [node.id, sentences(node)])).toEqual(Object.values(drawing.nodes).map((node) => [node.id, node.explodesTo ? 2 : 1]))
    expect(drawing.nodes.n_dock.label).toBe('Dock\n[Container: C]')
  })

  it('says of each person and each system of others what it is or does and, after it, what a person sees who opens it', () => {
    const drawing = doc()
    const says = (id: string): string => wordsOf(explanationOf(drawing, drawing.nodes[id].explainedBy)?.blocks ?? [])
    expect(['n_rider', 'n_mechanic', 'n_maps', 'n_payment_provider'].map(says)).toEqual([
      'Rents a bike with the app, rides it and leaves it at a dock. Open it to see how a rider takes a bike.',
      'Repairs the bikes that riders report as broken. Open it to see how a mechanic finds broken bikes.',
      'A service outside the bike share that draws the street map in the app. Open it to see the parts that the bike share uses.',
      "A service outside the bike share that charges a rider's card. Open it to see the parts that the bike share uses.",
    ])
  })

  it('keeps three saved views, the view of the whole first, and its card says what it shows and opens it in 3D on that view', () => {
    expect(doc().views.map((view) => view.name)).toEqual(['Overview', 'Who uses it', 'Where Rentals runs'])
    const card = SAMPLES.find((sample) => sample.id === 'c4-in-layers')
    expect(card?.opens).toEqual({ mode: '3d', view: 'Overview' })
    expect(card?.description).toBe("A C4 model of a city's bike share on three layers: who uses it, the containers it is made of, and a dotted line from each to its machine.")
  })

  it('shows every shape of the three sheets whole on "Overview" in a window of 1280 by 720, above the bars along the bottom of the stage', () => {
    const drawing = doc()
    expect(cutOff(drawing, drawing.views[0].pose)).toEqual([])
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('a bike share in layers, in the %s theme', (theme) => {
  it('leaves the check of a drawing nothing to say: no two lines read as one, and no label is hidden', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('stays the plain C4 outline: every shape is drawn as its own kind, with no picture', () => {
    const outline = (drawing: ArchDocument) => Object.values(drawing.nodes).map((node) => [node.label, node.kind, node.size])
    expect(outline(doc(theme))).toEqual(outline(doc(CLASSIC_THEME)))
    expect(Object.values(doc(theme).nodes).filter((node) => node.art)).toEqual([])
  })

  it('has a data flow that starts at the two people, the dock and the copies in the three devices, ends at the two systems of others, the database and the gateway’s copy, and strands nothing on the way', () => {
    const drawing = doc(theme)
    const flow = flowShape(drawing)
    const names = (nodes: readonly NodeItem[]): string[] => nodes.map((node) => `${called(node)}${node.id.endsWith('_runs') ? ', the copy' : ''}`).sort()
    expect(names(flow.sources)).toEqual(['Dock', 'Dock, the copy', 'Mechanic', 'Rider', "Rider's app, the copy", 'Workshop page, the copy'])
    expect(names(flow.sinks)).toEqual(['Gateway, the copy', 'Map service', 'Payment provider', 'Rentals database'])
    const ends = new Set(flow.sinks.map((node) => node.id))
    for (const reached of flow.reachable) {
      if (!ends.has(reached)) expect(flow.outgoing.get(reached)?.length ?? 0, `${reached} passes packets on`).toBeGreaterThan(0)
    }
    // The four other copies in the cloud and the seven machines take no part: a dotted line carries nothing, and a machine only holds.
    expect(flow.reachable.size).toBe(28 - 4 - 7)
  })
})
