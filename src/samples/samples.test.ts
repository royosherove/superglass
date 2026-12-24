import { freeze } from 'immer'
import { describe, expect, it } from 'vitest'
import { artworkFor, CLASSIC_THEME, defaultShapeTheme, packPictureId, shapeThemes, themeArtId } from '../art/registry'
import robot from '../art/testing/robot.svg?raw'
import { getRoutes } from '../geometry/routing'
import { isHexColor } from '../model/colors'
import { BACKGROUNDS, BASIC_KINDS, conceptById, conceptLook, KINDS, resolveEdgeFlow, resolveNodeSim } from '../model/defaults'
import { allNodes, canEnter, countLinks, flattenToRoot, subDiagramsOf } from '../model/diagrams'
import { contentBounds, nodeStandingHeight, sheetRect } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { layerElevation } from '../model/layers'
import { isLoop, loopLogicOf } from '../model/loopLogic'
import { connectorTextSize } from '../model/textSize'
import { applyShapeTheme } from '../model/themes'
import type { ArchDocument, CameraPose, EdgeItem, NodeItem } from '../model/types'
import { DOCUMENT_FORMAT, parseDocument, serializeDocument } from '../model/validate'
import { EDGE_LABEL, estimateLabel } from '../scene/edges/look'
import { conceptsOf, FACTORY_SECTIONS } from './factoryPack'
import { KEEPS_ITS_IDS } from './idsTestkit'
import { FIRST_RUN_SAMPLE, loadSample, SAMPLES } from './index'
import {
  captionCrossings,
  captionRect,
  everyDiagram,
  explodingProblems,
  flowShape,
  missedBends,
  obstructedConnectors,
  occupiedRect,
  overlappingShapes,
  placedBySankey,
  plannedRoute,
  routingShare,
  slantedConnectors,
} from './quality'
import type { DiagramView, PlanRoute } from './quality'
import { MIXED_THEME, themesUnderTest, TOKEN_SIZE, TOKENS_THEME } from './testThemes'

const THEMES = themesUnderTest()
const ARTWORK_THEMES = THEMES.filter((id) => id !== CLASSIC_THEME)

const ALL = SAMPLES.map((s) => s.id)
/** The diagrams people are meant to see; the rest exist for tests. */
const EXAMPLES = SAMPLES.filter((s) => !s.testing).map((s) => s.id)
/** The one example that is a catalogue rather than a diagram: shapes on a sheet, no connectors, no data flow. */
const CATALOGUE = 'factory-pack'
/** Samples made with the builder: the same ids on every load, so two loads can be compared (tiny and kitchen get a new layer id each time). */
const BUILT = ALL.filter((id) => id !== 'tiny' && id !== 'kitchen')

/**
 * A sample in a shape theme. What an example contains is described below in the classic basic shapes, whatever
 * theme new diagrams happen to start in; the tests about themes say which theme they mean.
 */
function load(id: string, theme: string = CLASSIC_THEME): ArchDocument {
  const doc = loadSample(id, theme)
  if (!doc) throw new Error(`Sample "${id}" did not load`)
  return doc
}

/**
 * Every diagram of the given samples: the root of each, then the sub-diagrams its shapes explode into.
 * A sub-diagram is held to the same standard as the diagram it sits in, so each one is a test case of its own.
 */
function diagramsOf(sampleIds: string[]): Array<{ title: string; sample: string; diagramId: string | null }> {
  return sampleIds.flatMap((sample) =>
    everyDiagram(load(sample)).map(({ diagramId, name }) => ({
      title: diagramId ? `${sample}, inside: ${name}` : sample,
      sample,
      diagramId,
    })),
  )
}

/** One diagram of a sample as a stand-alone document: the root when `diagramId` is null. Built anew unless the sample's diagrams are handed in. */
function loadDiagram(sample: string, diagramId: string | null, theme: string = CLASSIC_THEME, diagrams: DiagramView[] = everyDiagram(load(sample, theme))): ArchDocument {
  const found = diagrams.find((d) => d.diagramId === diagramId)
  if (!found) throw new Error(`Sample "${sample}" has no diagram "${diagramId}"`)
  return found.doc
}

/** Where the router actually draws a connector, seen from above. */
const drawnPath: PlanRoute = (doc, edge) => getRoutes(doc).get(edge.id)?.samples

/**
 * Pairs of connectors that look different (colour, dash or weight) and are drawn along one line: their straight
 * runs lie within `within` units of each other for more than `longerThan` units in all. A dashed line on top of
 * a solid one cannot be followed; two that look alike may share a line until one turns off.
 */
function unlikeOnOneLine(doc: ArchDocument, { within, longerThan }: { within: number; longerThan: number }): string[] {
  const routes = getRoutes(doc)
  const look = (e: EdgeItem) => `${e.style.color} ${e.style.dash} ${e.style.width}`
  const runs = (edge: EdgeItem) => {
    const points = routes.get(edge.id)?.points ?? []
    return points.slice(1).map((b, i) => [points[i], b] as const).filter(([a, b]) => Math.hypot(b.x - a.x, b.z - a.z) > 0.01)
  }
  const overlap = (a1: number, a2: number, b1: number, b2: number) =>
    Math.max(0, Math.min(Math.max(a1, a2), Math.max(b1, b2)) - Math.max(Math.min(a1, a2), Math.min(b1, b2)))
  const out: string[] = []
  const edges = Object.values(doc.edges)
  for (const a of edges) {
    for (const b of edges) {
      if (a.id >= b.id || look(a) === look(b)) continue
      let together = 0
      for (const [p, q] of runs(a)) {
        for (const [u, v] of runs(b)) {
          if (Math.abs(p.z - q.z) < 0.01 && Math.abs(u.z - v.z) < 0.01 && Math.abs(p.z - u.z) < within) together += overlap(p.x, q.x, u.x, v.x)
          else if (Math.abs(p.x - q.x) < 0.01 && Math.abs(u.x - v.x) < 0.01 && Math.abs(p.x - u.x) < within) together += overlap(p.z, q.z, u.z, v.z)
        }
      }
      if (together > longerThan) out.push(`${a.id} and ${b.id}: ${Math.round(together)} units`)
    }
  }
  return out
}
/** The corners of that route, before they are rounded. */
const drawnCorners: PlanRoute = (doc, edge) => getRoutes(doc).get(edge.id)?.points

type Spot = { x: number; z: number }

/**
 * Where a connector's label stands, seen from above: the place the router gives it (`labelAt`), which the stage
 * and the exporters both draw it at. For an orthogonal connector that is the middle of its longest stretch, not
 * the point half way along the line.
 */
function labelSpot(doc: ArchDocument, edge: EdgeItem): Spot | null {
  const at = getRoutes(doc).get(edge.id)?.labelAt
  return at ? { x: at.x, z: at.z } : null
}

/**
 * The plate a connector's label is drawn on, seen from above: the stage's own size for the words before it has
 * measured them, and its own margins (scene/edges/look.ts). Null for a connector that has no label.
 */
function labelPlate(doc: ArchDocument, edge: EdgeItem): Rect2 | null {
  const at = edge.label ? labelSpot(doc, edge) : null
  if (!at) return null
  const { width, height } = estimateLabel(edge.label, connectorTextSize(edge, doc.settings))
  const [halfWidth, halfDepth] = [width / 2 + EDGE_LABEL.padX, height / 2 + EDGE_LABEL.padY]
  return { minX: at.x - halfWidth, maxX: at.x + halfWidth, minZ: at.z - halfDepth, maxZ: at.z + halfDepth }
}

/** How far a point is from a rectangle seen from above (0 inside it). */
function awayFromRect(p: Spot, r: { minX: number; maxX: number; minZ: number; maxZ: number }): number {
  return Math.hypot(Math.max(r.minX - p.x, 0, p.x - r.maxX), Math.max(r.minZ - p.z, 0, p.z - r.maxZ))
}

/** The least distance between a route and a rectangle, 0 where the route runs through it: walked in steps of half a unit at most. */
function routeToRect(route: readonly Spot[], r: Rect2): number {
  let least = Infinity
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1], route[i]]
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 2))
    for (let step = 0; step <= steps; step++) least = Math.min(least, awayFromRect({ x: a.x + ((b.x - a.x) * step) / steps, z: a.z + ((b.z - a.z) * step) / steps }, r))
  }
  return least
}

/** How far a point is from the nearest stretch of a route. */
function awayFromLine(p: Spot, route: readonly Spot[]): number {
  let nearest = Infinity
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1], route[i]]
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const along = dx === 0 && dz === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)))
    nearest = Math.min(nearest, Math.hypot(p.x - (a.x + along * dx), p.z - (a.z + along * dz)))
  }
  return nearest
}

/** The least distance between two routes: the first is walked in steps of two units at most, each set against the second. */
function apart(a: readonly Spot[], b: readonly Spot[]): number {
  let least = Infinity
  for (let i = 1; i < a.length; i++) {
    const steps = Math.max(1, Math.ceil(Math.hypot(a[i].x - a[i - 1].x, a[i].z - a[i - 1].z) / 2))
    for (let step = 0; step <= steps; step++) {
      const at = { x: a[i - 1].x + ((a[i].x - a[i - 1].x) * step) / steps, z: a[i - 1].z + ((a[i].z - a[i - 1].z) * step) / steps }
      least = Math.min(least, awayFromLine(at, b))
    }
  }
  return least
}

/** How far a coordinate is from the nearest lower multiple of `step` (0 when it is on the grid). */
const offGrid = (value: number, step: number) => Math.abs(value % step)
const nodesOf = (doc: ArchDocument): NodeItem[] => Object.values(doc.nodes)
/** The shapes that the example itself places: all but the bars of its Sankeys. */
const placedByTheExample = (doc: ArchDocument): ((node: NodeItem) => boolean) => {
  const bar = placedBySankey(doc)
  return (node) => !bar(node)
}
const edgesOf = (doc: ArchDocument): EdgeItem[] => Object.values(doc.edges)
/** True for a connector Basic's data flow sends packets along: every one but those whose data flow was turned off. */
const carriesPackets = (edge: EdgeItem): boolean => edge.flow?.enabled !== false
/**
 * The two connectors each delivery workflow has for a run of the AI factory views and did not have as a drawing
 * (docs/design/ai-factory-spec.md, 7.4, G): the way back for a build that failed, and the way out for what the
 * agent that writes code gave up on. "the ways back a run needs", below, says what each is.
 */
const RUN_WAYS: readonly string[] = ['e_ci_to_agent_coding', 'e_agent_coding_to_person_writing_code']
const backgroundColor = (id: string) => BACKGROUNDS.find((b) => b.id === id)?.color
const labelOf = (node: NodeItem) => node.label.replace(/\n/g, ' ')
const onLayer = (doc: ArchDocument, layerName: string) => {
  const layer = doc.layers.find((l) => l.name === layerName)
  return nodesOf(doc).filter((n) => n.layerId === layer?.id)
}

describe('sample registry', () => {
  it('lists the examples first and the diagrams for testing last', () => {
    expect(ALL).toEqual([
      'agent-platform-2027',
      'ticket-to-pull-request',
      'review-bottleneck',
      'emails-filtered',
      'alarm-at-night',
      'agentcore-on-aws',
      'ticket-in-three-phases',
      'built-the-old-way',
      'built-the-fast-lane',
      'workflow-3d',
      'dev-workflow',
      'factory-pack',
      'ai-software-factory',
      'abstract-one-station',
      'abstract-factory',
      'open-factory-ticket-line',
      'open-factory-page-line',
      'whiteboard-workflow',
      'layered-system',
      'bike-share-at-night',
      'event-pipeline',
      'when-an-event-fails',
      'recordings-to-tables',
      'release-in-steps',
      'threats-and-fixes',
      'threats-in-layers',
      'threats-by-trust',
      'attack-tree',
      'data-flows',
      'ride-request',
      'stolen-access-key',
      'ransomware-in-a-cloud-account',
      'data-leaves-through-a-staff-account',
      'six-threats-and-responses',
      'c4-three-levels',
      'c4-deployment',
      'c4-in-layers',
      'one-server-to-two-regions',
      'moving-to-the-cloud',
      'booking-site-in-layers',
      'stations-on-the-network',
      'office-network-in-layers',
      'five-loops',
      'inner-loop',
      'failed-run',
      'review-by-risk',
      'from-production',
      'household-budget',
      'energy-balance',
      'shop-funnel',
      'agent-run-tokens',
      'line-to-finish',
      'tiny',
      'kitchen',
      'art-test',
      'loops',
      'loops-nested',
      'loops-play',
      'loops-two-flows',
      'loops-through',
    ])
    expect(SAMPLES.filter((s) => s.testing).map((s) => s.id)).toEqual(['tiny', 'kitchen', 'art-test', 'loops', 'loops-nested', 'loops-play', 'loops-two-flows', 'loops-through'])
  })

  it('lists the showcase of the pack as "Shape pack", and keeps the diagrams for testing out of the examples browser', () => {
    expect(SAMPLES.find((s) => s.id === 'factory-pack')).toMatchObject({ name: 'Shape pack' })
    expect(SAMPLES.filter((s) => s.unlisted).map((s) => s.id)).toEqual(['tiny', 'kitchen', 'art-test', 'loops', 'loops-nested', 'loops-play', 'loops-two-flows', 'loops-through'])
    // Exactly the diagrams for testing are left out: an example nobody can find is no example, and a fixture is
    // not something to offer a person. They still open by id, which is how tests and screenshots ask for them.
    for (const sample of SAMPLES) expect(sample.unlisted === true, sample.id).toBe(sample.testing === true)
    for (const sample of SAMPLES.filter((s) => s.unlisted)) expect(loadSample(sample.id), sample.id).not.toBeNull()
  })

  it('describes every sample with a name and one sentence, and the one to finish with two', () => {
    for (const sample of SAMPLES) {
      expect(sample.name.trim()).toBe(sample.name)
      expect(sample.name.length).toBeGreaterThan(3)
      expect(sample.description).toMatch(/^[A-Z][^\n]*\.$/)
      // One sentence: no full stop before the last one. An example to finish says what it is, then what to do with it.
      expect(sample.description.slice(0, -1).split(/\.\s/), sample.id).toHaveLength(sample.toFinish ? 2 : 1)
    }
  })

  it('puts the nine AI factories first, then both delivery workflows and the shape pack, where they are easy to find', () => {
    expect(SAMPLES.filter((s) => s.factory).map((s) => s.id)).toEqual(EXAMPLES.slice(0, 9))
    expect(EXAMPLES.slice(9, 12)).toEqual(['workflow-3d', 'dev-workflow', 'factory-pack'])
    // The drawing the workflow started as is kept as an example of its own.
    expect(SAMPLES.find((s) => s.id === 'whiteboard-workflow')?.name).toBe('Delivery workflow, as drawn on the whiteboard')
  })

  it('starts first-time visitors on the first AI factory: the reference, a whole agent platform', () => {
    expect(FIRST_RUN_SAMPLE).toBe('agent-platform-2027')
    expect(FIRST_RUN_SAMPLE).toBe(EXAMPLES[0])
    expect(loadSample(FIRST_RUN_SAMPLE)).not.toBeNull()
  })

  it('says how an example opens where the stage it finds would say little: the reference, the delivery workflow in layers, the one station, the failed event, the threats in layers, the bike share in layers, the booking site in layers, the office network in layers and what production sends back in 3D, each on its saved view of the whole, and the ten flat bike share drawings and the four examples of loop engineering in the flat view; the attack tree opens in 3D on its saved view Standing, where its layers stand one over the other; the flat delivery workflow opens in the flat view too, and so do the stolen access key and the ransomware; the ticket line and the page line, each the drawing of a factory folder, open in 3D, where the stage frames their four sheets; the trust levels on storeys open in 3D from above; of the four Sankeys, the budget, the heat plant and the funnel open in the flat view and the tokens of an agent run in 3D on its saved view of the whole', () => {
    for (const id of [FIRST_RUN_SAMPLE, 'workflow-3d', 'abstract-one-station', 'when-an-event-fails', 'threats-in-layers', 'c4-in-layers', 'booking-site-in-layers', 'office-network-in-layers', 'from-production', 'agent-run-tokens']) expect(SAMPLES.find((s) => s.id === id)?.opens, id).toEqual({ mode: '3d', view: 'Overview' })
    for (const id of ['dev-workflow', 'bike-share-at-night', 'release-in-steps', 'threats-and-fixes', 'data-flows', 'ride-request', 'stolen-access-key', 'ransomware-in-a-cloud-account', 'data-leaves-through-a-staff-account', 'six-threats-and-responses', 'c4-three-levels', 'c4-deployment', 'one-server-to-two-regions', 'moving-to-the-cloud', 'stations-on-the-network', 'five-loops', 'inner-loop', 'failed-run', 'review-by-risk', 'household-budget', 'energy-balance', 'shop-funnel']) expect(SAMPLES.find((s) => s.id === id)?.opens, id).toEqual({ mode: '2d' })
    expect(SAMPLES.find((s) => s.id === 'attack-tree')?.opens).toEqual({ mode: '3d', view: 'Standing' })
    expect(SAMPLES.find((s) => s.id === 'threats-by-trust')?.opens).toEqual({ mode: '3d', view: 'From above' })
    // The drawing of a factory folder is its reader's and has no saved view: the stage frames it.
    for (const id of ['open-factory-ticket-line', 'open-factory-page-line']) expect(SAMPLES.find((s) => s.id === id)?.opens, id).toEqual({ mode: '3d' })
    expect(SAMPLES.filter((s) => s.opens).map((s) => s.id)).toEqual(['agent-platform-2027', 'workflow-3d', 'dev-workflow', 'abstract-one-station', 'open-factory-ticket-line', 'open-factory-page-line', 'bike-share-at-night', 'when-an-event-fails', 'release-in-steps', 'threats-and-fixes', 'threats-in-layers', 'threats-by-trust', 'attack-tree', 'data-flows', 'ride-request', 'stolen-access-key', 'ransomware-in-a-cloud-account', 'data-leaves-through-a-staff-account', 'six-threats-and-responses', 'c4-three-levels', 'c4-deployment', 'c4-in-layers', 'one-server-to-two-regions', 'moving-to-the-cloud', 'booking-site-in-layers', 'stations-on-the-network', 'office-network-in-layers', 'five-loops', 'inner-loop', 'failed-run', 'review-by-risk', 'from-production', 'household-budget', 'energy-balance', 'shop-funnel', 'agent-run-tokens'])
    // A view an example opens on is one its document has, by that name.
    for (const sample of SAMPLES) {
      if (sample.opens?.view === undefined) continue
      expect(load(sample.id).views.map((v) => v.name), sample.id).toContain(sample.opens.view)
    }
  })

  it('lists the example made with gaps last of the examples, as the one to finish', () => {
    expect(SAMPLES.filter((s) => s.toFinish).map((s) => s.id)).toEqual(['line-to-finish'])
    expect(EXAMPLES[EXAMPLES.length - 1]).toBe('line-to-finish')
    const sample = SAMPLES.find((s) => s.id === 'line-to-finish')
    expect(sample).toMatchObject({ name: 'A line to finish', description: 'A ticket line with three things left to fix. Open the panel under the drawing and fix them.' })
    // It is not one of the finished factories: it has no scenario of its own, and something to fix.
    expect(sample?.factory).toBeUndefined()
    expect(sample?.unlisted).toBeUndefined()
  })

  it('returns null for an id it does not know', () => {
    expect(loadSample('no-such-sample')).toBeNull()
    expect(loadSample('')).toBeNull()
    expect(loadSample('no-such-sample', CLASSIC_THEME)).toBeNull()
  })

  it.each(EXAMPLES)('names the %s document like its entry in the list', (id) => {
    expect(load(id).name).toBe(SAMPLES.find((s) => s.id === id)?.name)
  })

  it('names every layer of every example, and of every diagram inside one, for what it holds: none keeps the name that a new layer starts with, the word Layer and a number', () => {
    const asNew = diagramsOf(EXAMPLES).flatMap(({ title, sample, diagramId }) =>
      loadDiagram(sample, diagramId)
        .layers.filter((layer) => /^Layer \d+$/.test(layer.name))
        .map((layer) => `${title}: ${layer.name}`),
    )
    expect(asNew).toEqual([])
  })
})

describe.each(ALL)('sample %s', (id) => {
  it('is built fresh on every load', () => {
    const first = load(id)
    const second = load(id)
    expect(second).not.toBe(first)
    expect(second.id).not.toBe(first.id)
    const anyNode = nodesOf(first)[0]
    anyNode.label = 'changed'
    anyNode.position.x += 1000
    first.layers[0].name = 'changed'
    for (const sub of Object.values(subDiagramsOf(first))) {
      sub.name = 'changed'
      Object.values(sub.nodes)[0].label = 'changed'
    }
    const third = load(id)
    expect(third.nodes[anyNode.id].label).toBe(second.nodes[anyNode.id].label)
    expect(third.nodes[anyNode.id].position).toEqual(second.nodes[anyNode.id].position)
    expect(third.layers[0].name).toBe(second.layers[0].name)
    expect(third.diagrams).toEqual(second.diagrams)
  })

  it('keeps the same shape and connector ids from one load to the next', () => {
    const first = load(id)
    const second = load(id)
    expect(Object.keys(second.nodes)).toEqual(Object.keys(first.nodes))
    expect(Object.keys(second.edges)).toEqual(Object.keys(first.edges))
    expect(second.edges).toEqual(first.edges)
    expect(second.views).toEqual(first.views)
    expect(Object.keys(subDiagramsOf(second))).toEqual(Object.keys(subDiagramsOf(first)))
    expect(second.diagrams).toEqual(first.diagrams)
  })

  it('opens on its root diagram', () => {
    const doc = load(id)
    expect(doc.openDiagramId ?? null).toBeNull()
    expect(doc.trail ?? []).toEqual([])
    expect(flattenToRoot(doc)).toBe(doc)
    // No empty leftovers: a document without sub-diagrams has no `diagrams` at all.
    if (doc.diagrams) expect(Object.keys(doc.diagrams).length).toBeGreaterThan(0)
  })

  it('explodes shapes only into diagrams that exist and can be opened', () => {
    const doc = load(id)
    expect(explodingProblems(doc)).toEqual([])
    for (const sub of Object.values(subDiagramsOf(doc))) {
      expect(sub.id).toMatch(/^g_[a-zA-Z0-9_]+$/)
      expect(sub.name.trim()).toBe(sub.name)
      expect(countLinks(doc, sub.id), `${sub.id} is used`).toBeGreaterThan(0)
    }
    for (const node of nodesOf(doc)) {
      if (node.explodesTo) expect(canEnter(doc, node.id), `${node.id} can be exploded`).toBe(true)
    }
  })

  it('uses every id once in the whole document', () => {
    const doc = load(id)
    const ids = [
      ...Object.keys(subDiagramsOf(doc)),
      ...everyDiagram(doc).flatMap(({ doc: d }) => [
        ...d.layers.map((l) => l.id),
        ...Object.keys(d.nodes),
        ...Object.keys(d.edges),
        ...d.views.map((v) => v.id),
      ]),
    ]
    expect(new Set(ids).size).toBe(ids.length)
    expect(allNodes(doc)).toHaveLength(everyDiagram(doc).reduce((n, { doc: d }) => n + Object.keys(d.nodes).length, 0))
  })

  it('survives being saved as JSON', () => {
    const doc = load(id)
    expect(JSON.parse(JSON.stringify(doc))).toEqual(doc)
  })

  it('opens from a saved file without needing a single repair', () => {
    const doc = load(id)
    const parsed = parseDocument(serializeDocument(doc))
    expect(parsed.warnings).toEqual([])
    expect(parsed.repairs).toBe(0)
    expect(parsed.doc).toEqual(doc)
  })
})

describe.each(EXAMPLES)('example %s', (id) => {
  it('is identical from one load to the next, apart from the document id', () => {
    const first = load(id)
    const second = load(id)
    expect({ ...second, id: '' }).toEqual({ ...first, id: '' })
  })
})

describe.each(diagramsOf(ALL))('diagram $title', ({ sample, diagramId }) => {
  const get = () => loadDiagram(sample, diagramId)

  it('is well formed', () => {
    const doc = get()
    expect(doc.format).toBe(DOCUMENT_FORMAT)
    expect(doc.version).toBe(1)
    expect(doc.name.length).toBeGreaterThan(0)
    expect(doc.layers.length).toBeGreaterThan(0)
    expect(doc.layers.some((l) => l.id === doc.groundLayerId)).toBe(true)
    expect(nodesOf(doc).length).toBeGreaterThan(0)
    const layerIds = new Set(doc.layers.map((l) => l.id))
    for (const node of nodesOf(doc)) {
      expect(layerIds.has(node.layerId), `${node.id} is on a layer that exists`).toBe(true)
      expect(KINDS[node.kind], `${node.id} has a known kind`).toBeDefined()
      if (node.concept) expect(conceptById(node.concept), `${node.id} has a known concept`).toBeDefined()
      expect(node.size.width).toBeGreaterThan(0)
      expect(node.size.depth).toBeGreaterThan(0)
      expect(node.size.height).toBeGreaterThanOrEqual(0)
    }
    for (const layer of doc.layers) {
      expect(layer.visible).toBe(true)
      expect(layer.locked).toBe(false)
      expect(layer.name.length).toBeGreaterThan(0)
    }
    expect(new Set(doc.layers.map((l) => l.name)).size).toBe(doc.layers.length)
  })

  it('names a shape of AWS as the catalogue does or by a name of its own, never by the catalogue’s label without its “AWS”', () => {
    const shortened = nodesOf(get()).filter((node) => {
      const concept = conceptById(node.concept)
      return concept?.aws !== undefined && `AWS ${node.label}` === concept.label
    })
    expect(shortened.map((node) => `${node.id}: ${node.label}`)).toEqual([])
  })

  // A drawing that keeps the ids of its reader is let off here; "uses every id once in the whole document" holds it as every other.
  it.skipIf(sample in KEEPS_ITS_IDS)('uses unique, readable ids', () => {
    const doc = get()
    const seen = new Set<string>()
    // Everything inside a sub-diagram carries that diagram's key: "g_inside_ci" holds "n_inside_ci_lint".
    const scope = diagramId ? `${diagramId.replace(/^g_/, '')}_` : ''
    const claim = (itemId: string, prefix: string) => {
      expect(itemId).toMatch(new RegExp(`^${prefix}_${scope}[a-zA-Z0-9_]+$`))
      expect(seen.has(itemId), `${itemId} is used once`).toBe(false)
      seen.add(itemId)
    }
    for (const layer of doc.layers) claim(layer.id, 'l')
    for (const [key, node] of Object.entries(doc.nodes)) {
      expect(node.id).toBe(key)
      claim(node.id, 'n')
    }
    for (const [key, edge] of Object.entries(doc.edges)) {
      expect(edge.id).toBe(key)
      claim(edge.id, 'e')
    }
    for (const view of doc.views) claim(view.id, 'v')
  })

  it('joins every connector to shapes that exist: to two different ones, or to one where it is a loop that says its logic', () => {
    const doc = get()
    const sides = ['auto', 'n', 's', 'e', 'w', 'up', 'down']
    for (const edge of edgesOf(doc)) {
      expect(doc.nodes[edge.source.nodeId], `${edge.id} starts at a shape`).toBeDefined()
      expect(doc.nodes[edge.target.nodeId], `${edge.id} ends at a shape`).toBeDefined()
      // A connector from a shape back to itself is drawn on purpose: such a loop says what it stands for.
      expect(isLoop(edge), `${edge.id} is a loop only where it says its logic`).toBe(loopLogicOf(edge) !== undefined)
      expect(sides).toContain(edge.source.side)
      expect(sides).toContain(edge.target.side)
      expect(['straight', 'orthogonal', 'curved']).toContain(edge.routing)
    }
  })

  it('puts every shape and bend point on multiples of 10, but for a bar of a Sankey, which stands where its Sankey lays it', () => {
    const doc = get()
    for (const node of nodesOf(doc).filter(placedByTheExample(doc))) {
      expect(offGrid(node.position.x, 10), `${node.id} x`).toBe(0)
      expect(offGrid(node.position.z, 10), `${node.id} z`).toBe(0)
    }
    for (const edge of edgesOf(doc)) {
      for (const p of edge.waypoints ?? []) {
        expect(offGrid(p.x, 10), `${edge.id} bend x`).toBe(0)
        expect(offGrid(p.z, 10), `${edge.id} bend z`).toBe(0)
      }
    }
  })

  it('uses only real colours', () => {
    const doc = get()
    const auto = (c: string) => c === 'auto' || isHexColor(c)
    expect(isHexColor(doc.settings.background)).toBe(true)
    for (const layer of doc.layers) expect(isHexColor(layer.color)).toBe(true)
    for (const node of nodesOf(doc)) {
      expect(isHexColor(node.style.fill), `${node.id} fill`).toBe(true)
      expect(auto(node.style.stroke), `${node.id} stroke`).toBe(true)
      expect(auto(node.style.textColor), `${node.id} text colour`).toBe(true)
    }
    for (const edge of edgesOf(doc)) {
      expect(auto(edge.style.color), `${edge.id} colour`).toBe(true)
      expect(auto(resolveEdgeFlow(edge).color), `${edge.id} packet colour`).toBe(true)
    }
  })

  it('has well-formed saved views', () => {
    const doc = get()
    for (const view of doc.views) {
      expect(view.name.trim().length).toBeGreaterThan(0)
      const { position, target, projection, zoom } = view.pose
      expect(position).toHaveLength(3)
      expect(target).toHaveLength(3)
      for (const v of [...position, ...target]) expect(Number.isFinite(v)).toBe(true)
      expect(['perspective', 'orthographic']).toContain(projection)
      expect(zoom).toBeGreaterThan(0)
      const distance = Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2])
      expect(distance, `${view.id} keeps its distance`).toBeGreaterThan(200)
      // A camera at or below its target would look up through the sheets.
      expect(position[1]).toBeGreaterThan(target[1])
      // It looks at the diagram, not past it.
      const box = contentBounds(doc)
      expect(target[0], `${view.id} target x`).toBeGreaterThanOrEqual(box.min.x)
      expect(target[0], `${view.id} target x`).toBeLessThanOrEqual(box.max.x)
      expect(target[1], `${view.id} target y`).toBeGreaterThanOrEqual(box.min.y)
      expect(target[1], `${view.id} target y`).toBeLessThanOrEqual(box.max.y)
      expect(target[2], `${view.id} target z`).toBeGreaterThanOrEqual(box.min.z)
      expect(target[2], `${view.id} target z`).toBeLessThanOrEqual(box.max.z)
    }
    expect(new Set(doc.views.map((v) => v.name)).size).toBe(doc.views.length)
    // Alt+1…9 recall saved views: an example never has more than there are keys for.
    expect(doc.views.length).toBeLessThanOrEqual(9)
  })
})

/** The two C4 examples that open diagrams of the C4 model: the very same diagrams, so each is walked once, in the model. */
const C4_TWINS = ['c4-deployment', 'c4-in-layers']
const IN_C4_MODEL = new Set(everyDiagram(load('c4-three-levels')).map(({ diagramId }) => diagramId))
const walkedInC4Model = ({ sample, diagramId }: { sample: string; diagramId: string | null }): boolean => C4_TWINS.includes(sample) && diagramId !== null && IN_C4_MODEL.has(diagramId)

describe('the C4 examples of the bike share', () => {
  it('is the same inside every C4 example that opens these diagrams', () => {
    for (const theme of THEMES) {
      const model = load('c4-three-levels', theme)
      /** A diagram inside as a person meets it: what is drawn, and what each shape and line of it says when asked. */
      const inside = (doc: ArchDocument, id: string) => {
        const drawn = doc.diagrams?.[id]
        return { drawn, says: [...Object.values(drawn?.nodes ?? {}), ...Object.values(drawn?.edges ?? {})].map((item) => doc.explanations?.[item.explainedBy ?? '']) }
      }
      // The containers open eight of the model's diagrams. The example in layers also draws the people and the systems of others,
      // so it opens every diagram of the model but the one of the containers, which are a layer there.
      const ofContainers = Object.values(model.diagrams?.g_containers.nodes ?? {}).filter((node) => node.explodesTo).length
      const opens: Record<string, number> = { 'c4-deployment': ofContainers, 'c4-in-layers': Object.keys(model.diagrams ?? {}).length - 1 }
      for (const id of C4_TWINS) {
        const twin = load(id, theme)
        const opened = Object.keys(twin.diagrams ?? {}).filter((diagram) => IN_C4_MODEL.has(diagram))
        expect(opened, id).toHaveLength(opens[id])
        for (const diagram of opened) expect(inside(twin, diagram), `${id}, ${diagram}, in the ${theme} theme`).toEqual(inside(model, diagram))
      }
    }
  })
})

/**
 * Every diagram of every example, in every shape theme: a layout has to survive the theme it is drawn in.
 * In a theme with artwork a concept shape is a picture, usually smaller or wider than its basic shape, with
 * its name as a caption underneath instead of lettering on it.
 */
const TIDY = THEMES.flatMap((theme) =>
  diagramsOf(EXAMPLES)
    .filter((diagram) => !walkedInC4Model(diagram))
    .map(({ title, sample, diagramId }) => ({ title: `${title}, in the ${theme} theme`, sample, diagramId, theme })),
)

/** The diagrams of each example in each theme, built at the first ask. Frozen: a case that writes into what the others read fails at its own line. */
const builtForTidy = new Map<string, DiagramView[]>()

describe.each(TIDY)('diagram $title, is tidy', ({ sample, diagramId, theme }) => {
  const get = (): ArchDocument => {
    const key = JSON.stringify([sample, theme])
    const built = builtForTidy.get(key) ?? freeze(everyDiagram(load(sample, theme)), true)
    builtForTidy.set(key, built)
    return loadDiagram(sample, diagramId, theme, built)
  }

  it('places shapes on the 20-unit grid, centred on the origin', () => {
    const doc = get()
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    const byTheExample = placedByTheExample(doc)
    for (const node of nodesOf(doc)) {
      // A bar of a Sankey stands where its Sankey lays it: it is asked for no grid, and counts for the middle.
      expect(byTheExample(node) ? [offGrid(node.position.x, 20), offGrid(node.position.z, 20)] : [0, 0], `${node.id} x and z`).toEqual([0, 0])
      // A boundary drawn as a line may lie across, by a quarter turn; nothing else is turned.
      expect(node.concept === 'threat-trust-line' ? [0, 90] : [0], `${node.id} turned`).toContain(node.rotation)
      expect(node.lift).toBe(0)
      minX = Math.min(minX, node.position.x - node.size.width / 2)
      maxX = Math.max(maxX, node.position.x + node.size.width / 2)
      minZ = Math.min(minZ, node.position.z - node.size.depth / 2)
      maxZ = Math.max(maxZ, node.position.z + node.size.depth / 2)
    }
    // The middle of the drawing is within a tenth of its size of the origin.
    expect(Math.abs(minX + maxX) / 2).toBeLessThanOrEqual((maxX - minX) * 0.1)
    expect(Math.abs(minZ + maxZ) / 2).toBeLessThanOrEqual((maxZ - minZ) * 0.1)
  })

  it('has no overlapping shapes on any layer (zones may hold shapes)', () => {
    expect(overlappingShapes(get(), { sameLayerOnly: true })).toEqual([])
  })

  it('has no overlapping shapes across layers, so the 2D view reads cleanly', () => {
    expect(overlappingShapes(get())).toEqual([])
  })

  it('labels every shape', () => {
    for (const node of nodesOf(get())) {
      expect(node.label.trim().length, `${node.id} has a label`).toBeGreaterThan(0)
      expect(node.label.split('\n').length, `${node.id} label lines`).toBeLessThanOrEqual(2)
    }
  })

  it('says which side every connector leaves and arrives by', () => {
    const doc = get()
    for (const edge of edgesOf(doc)) {
      expect(plannedRoute(doc, edge), `${edge.id} has explicit sides`).not.toBeNull()
    }
  })

  it('gives orthogonal connectors every bend they need', () => {
    expect(slantedConnectors(get())).toEqual([])
  })

  it('routes no connector through a shape', () => {
    expect(obstructedConnectors(get())).toEqual([])
  })

  it('is drawn by the router with every connector clear of the shapes', () => {
    const doc = get()
    expect(getRoutes(doc).size).toBe(edgesOf(doc).length)
    expect(obstructedConnectors(doc, drawnPath)).toEqual([])
  })

  it('is drawn by the router through every bend point it asks for', () => {
    expect(missedBends(get(), drawnCorners)).toEqual([])
  })

  it('runs no connector through the caption under a shape, not even under the shapes it joins', () => {
    expect(captionCrossings(get())).toEqual([])
    expect(captionCrossings(get(), drawnPath)).toEqual([])
  })

  it.skipIf(sample === CATALOGUE)('has a data flow that starts, ends and never strands a packet', () => {
    const doc = get()
    const flow = flowShape(doc)
    expect(flow.sources.length).toBeGreaterThan(0)
    expect(flow.sinks.length).toBeGreaterThan(0)
    for (const source of flow.sources) {
      expect(resolveNodeSim(source).rate, `${source.id} emits`).toBeGreaterThan(0)
      expect(flow.outgoing.get(source.id)?.length ?? 0, `${source.id} has somewhere to send`).toBeGreaterThan(0)
    }
    for (const sink of flow.sinks) expect(flow.reachable.has(sink.id), `${sink.id} receives`).toBe(true)
    const sinkIds = new Set(flow.sinks.map((n) => n.id))
    for (const reached of flow.reachable) {
      if (sinkIds.has(reached)) continue
      expect(flow.outgoing.get(reached)?.length ?? 0, `${reached} passes packets on`).toBeGreaterThan(0)
    }
    for (const edge of edgesOf(doc)) {
      const f = resolveEdgeFlow(edge)
      if (!f.enabled) continue
      expect(flow.reachable.has(edge.source.nodeId), `${edge.id} carries packets`).toBe(true)
      expect(f.weight).toBeGreaterThan(0)
      expect(f.speed).toBeGreaterThan(0)
    }
    for (const node of nodesOf(doc)) expect(resolveNodeSim(node).delay).toBeGreaterThanOrEqual(0)
  })
})

/** A box on the picture plane of a camera: what a picture or a name covers when seen from a pose. */
interface Seen {
  id: string
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/**
 * A diagram as a perspective camera pose shows it: every shape's standing box and every name under a picture,
 * each as the box it covers on the picture plane. The focal length is 1: only how the boxes overlap matters
 * here, and that does not depend on the lens.
 */
function seenFrom(doc: ArchDocument, pose: CameraPose) {
  type V3 = [number, number, number]
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const unit = (a: V3): V3 => {
    const length = Math.hypot(...a)
    return [a[0] / length, a[1] / length, a[2] / length]
  }
  const eye: V3 = [pose.position[0], pose.position[1], pose.position[2]]
  const forward = unit([pose.target[0] - eye[0], pose.target[1] - eye[1], pose.target[2] - eye[2]])
  const right = unit(cross(forward, [0, 1, 0]))
  const up = cross(right, forward)
  const project = (x: number, y: number, z: number) => {
    const d: V3 = [x - eye[0], y - eye[1], z - eye[2]]
    const depth = dot(d, forward)
    return { x: dot(d, right) / depth, y: -dot(d, up) / depth }
  }
  const box = (id: string, points: Array<{ x: number; y: number }>): Seen => ({
    id,
    minX: Math.min(...points.map((p) => p.x)),
    maxX: Math.max(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxY: Math.max(...points.map((p) => p.y)),
  })
  const pictures: Seen[] = []
  const names: Seen[] = []
  for (const node of nodesOf(doc)) {
    const base = layerElevation(doc, node.layerId) + (node.lift ?? 0)
    const corners: Array<{ x: number; y: number }> = []
    for (const dx of [-0.5, 0.5]) {
      for (const dz of [-0.5, 0.5]) {
        for (const y of [base, base + nodeStandingHeight(node)]) {
          corners.push(project(node.position.x + dx * node.size.width, y, node.position.z + dz * node.size.depth))
        }
      }
    }
    pictures.push(box(node.id, corners))
    const caption = captionRect(node)
    if (caption) {
      names.push(
        box(node.id, [
          project(caption.minX, base, caption.minZ),
          project(caption.maxX, base, caption.minZ),
          project(caption.maxX, base, caption.maxZ),
          project(caption.minX, base, caption.maxZ),
        ]),
      )
    }
  }
  return { project, pictures, names }
}

/** How much of `a` lies inside `b`, 0 … 1. */
function shareCovered(a: Seen, b: Seen): number {
  const wide = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)
  const high = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY)
  if (wide <= 0 || high <= 0) return 0
  return (wide * high) / ((a.maxX - a.minX) * (a.maxY - a.minY))
}

/** Distance in plan (x, z) from a point to a stretch of a route. */
function planDistanceToSegment(p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }): number {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length = dx * dx + dz * dz
  const t = length > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / length)) : 0
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t))
}

describe('workflow-3d', () => {
  const doc = load('workflow-3d')
  const byLabel = (text: string) => nodesOf(doc).filter((n) => labelOf(n) === text)
  const ofConcept = (concept: string) => nodesOf(doc).filter((n) => n.concept === concept)
  const PEOPLE = ['on-call', 'product-person', 'developer', 'reviewer', 'human-in-the-loop']

  it('stacks agents, workflow and people from bottom to top, with the workflow on the ground', () => {
    expect(doc.layers.map((l) => l.name)).toEqual(['Agents', 'Workflow', 'People'])
    expect(doc.groundLayerId).toBe('l_workflow')
    expect(doc.layers.map((l) => Math.sign(layerElevation(doc, l.id)))).toEqual([-1, 0, 1])
    expect(doc.settings.background).toBe(backgroundColor('paper'))
  })

  it('contains every step of the original drawing, under the names it had there', () => {
    const expected: Record<string, number> = {
      'PRODUCTION ISSUE': 1,
      'CUSTOMER NEED': 1,
      'DECISION MODEL': 4,
      'ON CALL PERSON (DECISION)': 1,
      'TRIAGE BY PEOPLE': 1,
      'PERSON WRITING CODE': 1,
      'DEV CODE REVIEW': 1,
      'PERSON UI FEEDBACK': 1,
      AGENT: 4,
      'JIRA ITEM': 1,
      'NEW PR': 1,
      'LINT/CI BUILD/TEST': 1,
      'PROD PIPELINE': 1,
      'PROD FEATURE DEPLOYED': 1,
    }
    for (const [label, count] of Object.entries(expected)) expect(byLabel(label), label).toHaveLength(count)
    expect(nodesOf(doc)).toHaveLength(Object.values(expected).reduce((a, b) => a + b, 0))
  })

  it('makes every step the concept of the software-factory pack that matches it best', () => {
    const conceptOf = (label: string) => [...new Set(byLabel(label).map((n) => n.concept))]
    expect(conceptOf('PRODUCTION ISSUE')).toEqual(['production-issue'])
    expect(conceptOf('CUSTOMER NEED')).toEqual(['customer-need'])
    expect(conceptOf('DECISION MODEL')).toEqual(['decision-model'])
    expect(conceptOf('ON CALL PERSON (DECISION)')).toEqual(['on-call'])
    expect(conceptOf('TRIAGE BY PEOPLE')).toEqual(['product-person'])
    expect(conceptOf('PERSON WRITING CODE')).toEqual(['developer'])
    expect(conceptOf('DEV CODE REVIEW')).toEqual(['reviewer'])
    expect(conceptOf('PERSON UI FEEDBACK')).toEqual(['human-in-the-loop'])
    expect(conceptOf('AGENT')).toEqual(['always-on-agent'])
    expect(conceptOf('JIRA ITEM')).toEqual(['task-item'])
    expect(conceptOf('NEW PR')).toEqual(['pull-request'])
    expect(conceptOf('LINT/CI BUILD/TEST')).toEqual(['ci-pipeline'])
    expect(conceptOf('PROD PIPELINE')).toEqual(['cd-pipeline'])
    expect(conceptOf('PROD FEATURE DEPLOYED')).toEqual(['production'])
    // Nothing is left of the generic Flow shapes, which no theme draws as pictures.
    for (const node of nodesOf(doc)) expect(conceptById(node.concept)?.group, node.id).not.toBe('Flow')
  })

  it.each(ARTWORK_THEMES.filter((theme) => theme !== MIXED_THEME))('is all pictures in the %s theme', (theme) => {
    for (const node of nodesOf(load('workflow-3d', theme))) expect(node.kind, node.id).toBe('art')
  })

  it('has no separate person icons: the human steps are pictures of people', () => {
    expect(nodesOf(doc).filter((n) => n.label === 'person')).toEqual([])
    expect(Object.keys(doc.nodes).filter((id) => id.endsWith('_person') && id !== 'n_on_call_person')).toEqual([])
    for (const concept of PEOPLE) expect(ofConcept(concept), concept).toHaveLength(1)
  })

  it('draws every shape one and a half times the size of its concept, lettering included', () => {
    for (const theme of THEMES) {
      for (const node of nodesOf(load('workflow-3d', theme))) {
        const own = conceptLook(conceptById(node.concept)!, theme)
        expect(node.size.width / own.size.width, `${node.id} in ${theme}`).toBeCloseTo(1.5, 2)
        expect(node.size.depth / own.size.depth, `${node.id} in ${theme}`).toBeCloseTo(1.5, 2)
        expect(node.style.fontSize / own.style.fontSize, `${node.id} in ${theme}`).toBeCloseTo(1.5, 2)
      }
    }
    // Under a picture that is 25.5 units, against the 17 of a name at its own size.
    for (const node of nodesOf(load('workflow-3d', 'tiles'))) expect(node.style.fontSize, node.id).toBe(25.5)
  })

  it('puts each shape on the layer of who does the work', () => {
    expect(onLayer(doc, 'Agents').map(labelOf)).toEqual(['AGENT', 'AGENT', 'AGENT', 'AGENT'])
    expect(onLayer(doc, 'People').map((n) => n.concept).sort()).toEqual([...PEOPLE].sort())
    const workflow = onLayer(doc, 'Workflow')
    expect(workflow.filter((n) => n.concept === 'decision-model')).toHaveLength(4)
    expect(workflow).toHaveLength(11)
  })

  it('runs the workflow west to east along one row, a shape every 320 and the last a little further', () => {
    const main = nodesOf(doc)
      .filter((n) => n.position.z === doc.nodes.n_new_pr.position.z)
      .sort((a, b) => a.position.x - b.position.x)
    expect(main.map(labelOf)).toEqual([
      'CUSTOMER NEED',
      'DECISION MODEL',
      'JIRA ITEM',
      'DECISION MODEL',
      'NEW PR',
      'LINT/CI BUILD/TEST',
      'DECISION MODEL',
      'PROD PIPELINE',
      'PROD FEATURE DEPLOYED',
    ])
    const gaps = main.slice(1).map((n, i) => n.position.x - main[i].position.x)
    expect(gaps).toEqual([320, 320, 320, 320, 320, 320, 320, 360])
    // Nothing is south of the workflow row, and it is the row everything else stands on.
    for (const node of nodesOf(doc)) expect(node.position.z, node.id).toBeLessThanOrEqual(main[0].position.z)
  })

  it('stands a ladder on every decision: a rung for the person and a rung for the agent, half way to the artefact', () => {
    const stages: Array<[decision: string, rungs: string[], artefact: string]> = [
      ['n_decide_triage', ['n_triage_by_people', 'n_agent_triage'], 'n_jira_item'],
      ['n_decide_coding', ['n_person_writing_code', 'n_agent_coding'], 'n_new_pr'],
      ['n_decide_review', ['n_dev_code_review', 'n_agent_review', 'n_person_ui_feedback'], 'n_prod_pipeline'],
    ]
    for (const [decisionId, rungs, artefactId] of stages) {
      const decision = doc.nodes[decisionId]
      const artefact = doc.nodes[artefactId]
      expect(artefact.position.z).toBe(decision.position.z)
      for (const id of rungs) {
        const rung = doc.nodes[id]
        expect(rung.position.x, id).toBe((decision.position.x + artefact.position.x) / 2)
        expect(rung.position.z, id).toBeLessThan(decision.position.z)
        const up = edgesOf(doc).find((e) => e.source.nodeId === decisionId && e.target.nodeId === id)!
        const down = edgesOf(doc).find((e) => e.source.nodeId === id && e.target.nodeId === artefactId)!
        expect([up.source.side, up.target.side], up.id).toEqual(['n', 'w'])
        expect([down.source.side, down.target.side], down.id).toEqual(['e', 'n'])
        if (rung.concept === 'always-on-agent') {
          // An agent's line has a lane beside the people's: it leaves west of the decision's tip and lands east
          // of the artefact's middle, and carries no bend point (the corner is under the end, in any theme).
          expect([up.source.offset, up.target.offset, up.waypoints], up.id).toEqual([-0.5, undefined, undefined])
          expect([down.source.offset, down.target.offset, down.waypoints], down.id).toEqual([undefined, artefactId === 'n_prod_pipeline' ? 0.3 : 0.5, undefined])
          continue
        }
        // A person's line uses the middle of both sides.
        expect([up.source.offset, up.target.offset, down.source.offset, down.target.offset], id).toEqual([undefined, undefined, undefined, undefined])
        expect(up.waypoints).toEqual([{ x: decision.position.x, z: rung.position.z }])
        // "approve" comes down a lane of its own (see below); every other rung comes straight down into the artefact.
        if (down.label !== 'approve') expect(down.waypoints).toEqual([{ x: artefact.position.x, z: rung.position.z }])
      }
      // People stand nearer the workflow than agents do.
      expect(doc.nodes[rungs[0]].position.z).toBeGreaterThan(doc.nodes[rungs[1]].position.z)
    }
  })

  it.each(['workflow-3d', 'dev-workflow'])('never draws a dashed line on a solid one in %s: connectors that look different have lanes of their own, in every theme', (id) => {
    // Side by side closer than 12 units, two lines of this weight read as one at the zoom the drawing opens at.
    for (const theme of THEMES) expect(unlikeOnOneLine(load(id, theme), { within: 12, longerThan: 10 }), theme).toEqual([])
  })

  it('keeps every connector off the south side of a shape, where its name is', () => {
    for (const d of everyDiagram(doc).slice(0, 1)) {
      for (const edge of edgesOf(d.doc)) {
        expect(edge.source.side, edge.id).not.toBe('s')
        expect(edge.target.side, edge.id).not.toBe('s')
      }
    }
  })

  it('gives every picture and its name room: 40 units clear of the next, in every theme the app ships', () => {
    for (const theme of shapeThemes().map((t) => t.id).filter((id) => id !== TOKENS_THEME && id !== MIXED_THEME)) {
      expect(overlappingShapes(load('workflow-3d', theme), { clearance: 40 }), theme).toEqual([])
    }
  })

  it('draws every connector one and a half times its usual weight, like the shapes it joins', () => {
    for (const id of ['workflow-3d', 'dev-workflow']) {
      const edges = edgesOf(load(id))
      // The 26 of the drawing, and the two ways a run needs (see "the ways back a run needs", below).
      expect(edges).toHaveLength(26 + RUN_WAYS.length)
      for (const edge of edges) expect(edge.style.width, `${edge.id} in ${id}`).toBe(3.75)
    }
    // The diagrams inside its shapes are at their own size, and so are their connectors.
    for (const { diagramId, doc: inside } of everyDiagram(doc)) {
      if (diagramId) for (const edge of edgesOf(inside)) expect(edge.style.width, edge.id).toBe(2.5)
    }
  })

  it('draws the human path solid and the agent path dashed blue', () => {
    for (const edge of edgesOf(doc)) {
      const touchesAgent = [edge.source.nodeId, edge.target.nodeId].some((n) => doc.nodes[n].concept === 'always-on-agent')
      if (edge.label === 'reject' || RUN_WAYS.includes(edge.id)) {
        // The two ways a run needs are drawn like "reject", whose lane one of them shares.
        expect(edge.style, edge.id).toMatchObject({ color: '#e5383b', dash: 'solid' })
      } else if (touchesAgent) {
        // The palette's blue: it reads on Paper and on Blueprint alike (the whiteboard's darker blue does not).
        expect(edge.style, edge.id).toMatchObject({ color: '#3d6dff', dash: 'dashed' })
      } else {
        expect(edge.style, edge.id).toMatchObject({ color: 'auto', dash: 'solid' })
      }
      expect(edge.routing).toBe('orthogonal')
      // A picture has no outline to run a bare line into: every connector says which way it goes.
      expect(edge.style.arrowEnd, edge.id).not.toBe('none')
    }
    expect(edgesOf(doc).map((e) => e.label).filter(Boolean).sort()).toEqual(['approve', 'failed', 'gave up', 'reject'])
    expect(edgesOf(doc)).toHaveLength(26 + RUN_WAYS.length)
  })

  it('connects the layers: decisions hand work up to people or down to agents', () => {
    const layerName = (nodeId: string) => doc.layers.find((l) => l.id === doc.nodes[nodeId].layerId)?.name
    const crossings = edgesOf(doc).filter((e) => layerName(e.source.nodeId) !== layerName(e.target.nodeId))
    expect(crossings.length).toBeGreaterThanOrEqual(18)
    for (const decision of ofConcept('decision-model')) {
      const targets = edgesOf(doc)
        .filter((e) => e.source.nodeId === decision.id)
        .map((e) => layerName(e.target.nodeId))
      expect(targets).toContain('People')
      expect(targets).toContain('Agents')
    }
    const reject = edgesOf(doc).find((e) => e.label === 'reject')!
    expect(layerName(reject.source.nodeId)).toBe('People')
    expect(layerName(reject.target.nodeId)).toBe('Agents')
  })

  it('makes the two inputs the sources and the deployed feature the sink', () => {
    const flow = flowShape(doc)
    expect(flow.sources.map(labelOf).sort()).toEqual(['CUSTOMER NEED', 'PRODUCTION ISSUE'])
    expect(flow.sinks.map(labelOf)).toEqual(['PROD FEATURE DEPLOYED'])
    // Every shape takes part: there is no decoration left in the drawing.
    for (const node of nodesOf(doc)) expect(flow.reachable.has(node.id), node.id).toBe(true)
  })

  it('sends about 60% of the work at each decision to an agent', () => {
    for (const decision of ofConcept('decision-model')) {
      expect(resolveNodeSim(decision).routing).toBe('random')
      const out = edgesOf(doc).filter((e) => e.source.nodeId === decision.id)
      const toAgents = out.filter((e) => doc.nodes[e.target.nodeId].concept === 'always-on-agent')
      expect(toAgents).toHaveLength(1)
      expect(routingShare(doc, decision.id, toAgents[0].id)).toBeCloseTo(0.6, 5)
    }
  })

  it('lets UI feedback approve 70% and reject 30%', () => {
    const feedback = byLabel('PERSON UI FEEDBACK')[0]
    const approve = edgesOf(doc).find((e) => e.label === 'approve')!
    const reject = edgesOf(doc).find((e) => e.label === 'reject')!
    expect(routingShare(doc, feedback.id, approve.id)).toBeCloseTo(0.7, 5)
    expect(routingShare(doc, feedback.id, reject.id)).toBeCloseTo(0.3, 5)
    expect(labelOf(doc.nodes[approve.target.nodeId])).toBe('PROD PIPELINE')
    expect(labelOf(doc.nodes[reject.target.nodeId])).toBe('AGENT')
    // The rejected work goes to the agent that writes code, which feeds the next pull request.
    expect(reject.target.nodeId).toBe('n_agent_coding')
    const next = edgesOf(doc).filter((e) => e.source.nodeId === reject.target.nodeId)
    expect(next.filter(carriesPackets).map((e) => labelOf(doc.nodes[e.target.nodeId]))).toEqual(['NEW PR'])
    // Its other connector is the way out for what it gave up on in a run: no packet travels it.
    expect(next.filter((e) => !carriesPackets(e)).map((e) => [e.id, labelOf(doc.nodes[e.target.nodeId])])).toEqual([
      ['e_agent_coding_to_person_writing_code', 'PERSON WRITING CODE'],
    ])
  })

  it('aims each saved view at what its name promises', () => {
    const view = (name: string) => doc.views.find((v) => v.name === name)!.pose
    const reach = (pose: CameraPose) =>
      Math.hypot(pose.position[0] - pose.target[0], pose.position[1] - pose.target[1], pose.position[2] - pose.target[2])
    const fromTarget = (pose: CameraPose, id: string) =>
      Math.hypot(doc.nodes[id].position.x - pose.target[0], doc.nodes[id].position.z - pose.target[2])
    expect(doc.views.map((v) => v.name)).toEqual(['Overview', 'From the start', 'Who writes the code'])
    // "Who writes the code": close on one decision, with the developer, the agent and the pull request round it.
    const close = view('Who writes the code')
    for (const id of ['n_decide_coding', 'n_person_writing_code', 'n_agent_coding', 'n_new_pr']) {
      expect(fromTarget(close, id), id).toBeLessThan(420)
    }
    expect(reach(close)).toBeLessThan(reach(view('Overview')) / 2)
    // "From the start": from beyond the west end, where the work comes in, looking east along the workflow,
    // and lower than the overview so the three layers are seen apart.
    const start = view('From the start')
    expect(start.position[0]).toBeLessThan(doc.nodes.n_production_issue.position.x)
    expect(start.target[0]).toBeGreaterThan(start.position[0])
    expect(start.position[1] / reach(start)).toBeLessThan(view('Overview').position[1] / reach(view('Overview')))
  })

  it('lets the subjects of each saved view stand clear of each other, in the theme the example opens in', () => {
    const themed = load('workflow-3d', defaultShapeTheme())
    /** What stands in front of what in a view: among `subjects` and whatever is near them, or everywhere. */
    const inTheWay = (viewName: string, subjects: string[] | null): string[] => {
      const { pictures, names } = seenFrom(themed, themed.views.find((v) => v.name === viewName)!.pose)
      const about = (a: Seen, b: Seen) => a.id !== b.id && (!subjects || subjects.includes(a.id) || subjects.includes(b.id))
      const found: string[] = []
      for (const name of names) {
        for (const picture of pictures) {
          if (about(name, picture) && shareCovered(name, picture) > 0.1) found.push(`the name of ${name.id} lies on ${picture.id}`)
        }
      }
      pictures.forEach((a, i) => {
        for (const b of pictures.slice(i + 1)) {
          if (about(a, b) && Math.max(shareCovered(a, b), shareCovered(b, a)) > 0.15) found.push(`${a.id} and ${b.id} overlap`)
        }
      })
      return found
    }
    // Everything is in this one: where the work comes in, and the whole workflow behind it.
    expect(inTheWay('From the start', null)).toEqual([])
    expect(inTheWay('Who writes the code', ['n_decide_coding', 'n_person_writing_code', 'n_agent_coding', 'n_new_pr'])).toEqual([])
  })

  it('keeps "approve" on a line of its own, with no picture behind its label in the overview', () => {
    const themed = load('workflow-3d', defaultShapeTheme())
    const routes = getRoutes(themed)
    const approve = edgesOf(themed).find((e) => e.label === 'approve')!
    const at = routes.get(approve.id)!.labelAt
    // No other connector comes near the label, so it can only be read as this line's. On the lane the two
    // reviews share it sat where the code review's rung comes in, and read as that line's label.
    for (const edge of edgesOf(themed)) {
      if (edge.id === approve.id) continue
      const points = routes.get(edge.id)!.points
      const nearest = Math.min(...points.slice(1).map((b, i) => planDistanceToSegment(at, points[i], b)))
      expect(nearest, edge.id).toBeGreaterThan(100)
    }
    // The label hangs in the air between the layers, so what is behind it depends on where it is seen from.
    // From the overview (and from the 3D view the diagram opens to, which looks from nearly the same side)
    // it used to lie over the review agent, one layer down.
    const { project, pictures } = seenFrom(themed, themed.views.find((v) => v.name === 'Overview')!.pose)
    const spot = project(at.x, at.y, at.z)
    const behind = pictures.filter((b) => spot.x > b.minX && spot.x < b.maxX && spot.y > b.minY && spot.y < b.maxY)
    expect(behind.map((b) => b.id)).toEqual([])
    // The flat variant has the same lane.
    expect(edgesOf(load('dev-workflow')).find((e) => e.label === 'approve')!.waypoints).toEqual(approve.waypoints)
  })

  it('makes people slower than agents', () => {
    const delays = (nodes: NodeItem[]) => nodes.map((n) => resolveNodeSim(n).delay)
    const people = delays(nodesOf(doc).filter((n) => PEOPLE.includes(n.concept ?? '')))
    const agents = delays(ofConcept('always-on-agent'))
    expect(people).toHaveLength(5)
    expect(Math.min(...people)).toBeGreaterThan(Math.max(...agents))
  })
})

describe('whiteboard-workflow', () => {
  const doc = load('whiteboard-workflow')
  const byLabel = (text: string) => nodesOf(doc).filter((n) => labelOf(n) === text)

  it('stacks agents, workflow and people from bottom to top, with the workflow on the ground', () => {
    expect(doc.layers.map((l) => l.name)).toEqual(['Agents', 'Workflow', 'People'])
    expect(doc.groundLayerId).toBe('l_workflow')
    expect(doc.layers.map((l) => Math.sign(layerElevation(doc, l.id)))).toEqual([-1, 0, 1])
    expect(doc.settings.background).toBe(backgroundColor('paper'))
  })

  it('keeps its dashed lines off its solid ones where they run together for any length', () => {
    // The drawing is kept as it was made, short stubs out of a shared corner included; but an agent's line
    // that ran all the way down on a person's (into the pull request, and into the production pipeline) now
    // lands beside it.
    expect(unlikeOnOneLine(doc, { within: 2, longerThan: 40 })).toEqual([])
    expect(doc.edges.e_agent_on_call_to_new_pr.target).toMatchObject({ side: 'n', offset: 0.5 })
    expect(doc.edges.e_agent_review_to_prod_pipeline.target).toMatchObject({ side: 's', offset: -0.5 })
  })

  it('contains every step of the original drawing', () => {
    const expected: Record<string, number> = {
      'PRODUCTION ISSUE': 1,
      'CUSTOMER NEED': 1,
      'DECISION MODEL': 4,
      'ON CALL PERSON (DECISION)': 1,
      'TRIAGE BY PEOPLE': 1,
      'PERSON WRITING CODE': 1,
      'DEV CODE REVIEW': 1,
      'PERSON UI FEEDBACK': 1,
      AGENT: 4,
      'JIRA ITEM': 1,
      'NEW PR': 1,
      'LINT/CI BUILD/TEST': 1,
      'PROD PIPELINE': 1,
      'PROD FEATURE DEPLOYED': 1,
      person: 5,
    }
    for (const [label, count] of Object.entries(expected)) expect(byLabel(label), label).toHaveLength(count)
    expect(nodesOf(doc)).toHaveLength(Object.values(expected).reduce((a, b) => a + b, 0))
  })

  it('puts each shape on the layer of who does the work', () => {
    expect(onLayer(doc, 'Agents').map(labelOf)).toEqual(['AGENT', 'AGENT', 'AGENT', 'AGENT'])
    expect(onLayer(doc, 'Agents').every((n) => n.kind === 'cloud')).toBe(true)
    const people = onLayer(doc, 'People')
    expect(people.filter((n) => n.kind === 'person')).toHaveLength(5)
    expect(people.filter((n) => n.kind === 'roundedBox').map(labelOf).sort()).toEqual([
      'DEV CODE REVIEW',
      'ON CALL PERSON (DECISION)',
      'PERSON UI FEEDBACK',
      'PERSON WRITING CODE',
      'TRIAGE BY PEOPLE',
    ])
    const workflow = onLayer(doc, 'Workflow')
    expect(workflow.filter((n) => n.kind === 'diamond')).toHaveLength(4)
    expect(workflow.find((n) => n.kind === 'parallelogram')?.label).toBe('PROD FEATURE\nDEPLOYED')
    expect(workflow).toHaveLength(11)
  })

  it('is made of basic shapes, so it looks like the whiteboard in every shape theme', () => {
    for (const node of nodesOf(doc)) {
      expect(node.concept, node.id).toBeUndefined()
      expect(node.art ?? node.artSvg, node.id).toBeUndefined()
      expect(BASIC_KINDS, node.id).toContain(node.kind)
    }
    const content = (d: ArchDocument) => ({ nodes: d.nodes, edges: d.edges, layers: d.layers, views: d.views })
    for (const theme of ARTWORK_THEMES) expect(content(load('whiteboard-workflow', theme)), theme).toEqual(content(doc))
    // Not for want of pictures: the theme made up for these tests draws every kind of step of this drawing.
    for (const concept of ['step', 'human-step', 'system-step', 'automation', 'decision', 'agent', 'result', 'person']) {
      expect(themeArtId(TOKENS_THEME, concept), concept).not.toBeNull()
    }
  })

  it('opens in the classic shapes whatever theme new diagrams start in, the diagrams inside its shapes included', () => {
    // The theme new diagrams start in has artwork here: the two made-up themes are registered, and so are the built-in ones.
    expect(defaultShapeTheme()).not.toBe(CLASSIC_THEME)
    const opened = loadSample('whiteboard-workflow')!
    expect(opened.settings.shapeTheme).toBe(CLASSIC_THEME)
    expect({ ...opened, id: '' }).toEqual({ ...doc, id: '' })
    for (const { name, doc: diagram } of everyDiagram(opened)) {
      for (const node of nodesOf(diagram)) expect(node.kind, `${node.id} in ${name}`).not.toBe('art')
    }
  })

  it('stays the drawing it is when the open diagram is switched to a picture theme', () => {
    for (const theme of ARTWORK_THEMES) {
      const switched = applyShapeTheme(loadSample('whiteboard-workflow')!, theme)
      expect(switched.settings.shapeTheme, theme).toBe(theme)
      expect(switched.nodes, theme).toEqual(doc.nodes)
      expect(switched.edges, theme).toEqual(doc.edges)
    }
    // The diagrams inside its shapes are the shared ones, made of concepts: those do follow the theme.
    expect(Object.keys(subDiagramsOf(doc))).toEqual(['g_inside_agent', 'g_inside_ci', 'g_inside_pipeline'])
    expect(nodesOf(loadDiagram('whiteboard-workflow', 'g_inside_agent', TOKENS_THEME)).every((n) => n.kind === 'art')).toBe(true)
  })

  it('letters the drawing in its hand-drawn capitals, large enough for a drawing this wide', () => {
    const lettered = nodesOf(doc).filter((n) => KINDS[n.kind].labelPlacement === 'face')
    expect(lettered).toHaveLength(20)
    for (const node of lettered) expect(node.style, node.id).toMatchObject({ bold: true, italic: true, fontSize: 22 })
  })

  it('draws a person icon under each human step', () => {
    for (const step of onLayer(doc, 'People').filter((n) => n.kind === 'roundedBox')) {
      const icon = doc.nodes[`${step.id}_person`]
      expect(icon?.kind).toBe('person')
      expect(icon.position.x).toBe(step.position.x)
      expect(icon.position.z).toBeGreaterThan(step.position.z)
      expect(icon.layerId).toBe(step.layerId)
    }
  })

  it('uses the colours of the drawing', () => {
    const fills = (kind: string, label?: string) =>
      new Set(nodesOf(doc).filter((n) => n.kind === kind && (!label || labelOf(n) === label)).map((n) => n.style.fill))
    expect([...fills('cloud')]).toEqual(['#2fc55e'])
    expect([...fills('diamond')]).toEqual(['#2fc55e'])
    expect([...fills('roundedBox', 'TRIAGE BY PEOPLE')]).toEqual(['#ff6b63'])
    expect([...fills('roundedBox', 'JIRA ITEM')]).toEqual(['#1d1f24'])
    expect([...fills('roundedBox', 'PROD PIPELINE')]).toEqual(['#8f7df2'])
    expect([...fills('roundedBox', 'CUSTOMER NEED')]).toEqual(['#ffffff'])
    expect([...fills('parallelogram')]).toEqual(['#1d1f24'])
    // Agents and decisions are outlined in red.
    for (const n of nodesOf(doc).filter((x) => x.kind === 'cloud' || x.kind === 'diamond')) expect(n.style.stroke).toBe('#e5383b')
  })

  it('draws the human path solid and the agent path dashed blue', () => {
    for (const edge of edgesOf(doc)) {
      const touchesAgent = [edge.source.nodeId, edge.target.nodeId].some((n) => doc.nodes[n].kind === 'cloud')
      if (edge.label === 'reject' || RUN_WAYS.includes(edge.id)) {
        // The two ways a run needs are drawn like "reject", whose lane one of them shares.
        expect(edge.style, edge.id).toMatchObject({ color: '#e5383b', dash: 'solid' })
      } else if (touchesAgent) {
        expect(edge.style, edge.id).toMatchObject({ color: '#2f5fd0', dash: 'dashed' })
      } else {
        expect(edge.style, edge.id).toMatchObject({ color: 'auto', dash: 'solid' })
      }
      expect(edge.routing).toBe('orthogonal')
    }
    expect(edgesOf(doc).map((e) => e.label).filter(Boolean).sort()).toEqual(['approve', 'failed', 'gave up', 'reject'])
    // The 26 of the drawing, and the two ways a run needs (see "the ways back a run needs", below).
    expect(edgesOf(doc)).toHaveLength(26 + RUN_WAYS.length)
  })

  it('connects the layers: decisions hand work up to people or down to agents', () => {
    const layerName = (nodeId: string) => doc.layers.find((l) => l.id === doc.nodes[nodeId].layerId)?.name
    const crossings = edgesOf(doc).filter((e) => layerName(e.source.nodeId) !== layerName(e.target.nodeId))
    expect(crossings.length).toBeGreaterThanOrEqual(18)
    for (const decision of nodesOf(doc).filter((n) => n.kind === 'diamond')) {
      const targets = edgesOf(doc)
        .filter((e) => e.source.nodeId === decision.id)
        .map((e) => layerName(e.target.nodeId))
      expect(targets).toContain('People')
      expect(targets).toContain('Agents')
    }
    const reject = edgesOf(doc).find((e) => e.label === 'reject')!
    expect(layerName(reject.source.nodeId)).toBe('People')
    expect(layerName(reject.target.nodeId)).toBe('Agents')
  })

  it('makes the two inputs the sources and the deployed feature the sink', () => {
    const flow = flowShape(doc)
    expect(flow.sources.map(labelOf).sort()).toEqual(['CUSTOMER NEED', 'PRODUCTION ISSUE'])
    expect(flow.sinks.map(labelOf)).toEqual(['PROD FEATURE DEPLOYED'])
    // The person icons are decoration: they take no part in the flow.
    for (const icon of nodesOf(doc).filter((n) => n.kind === 'person')) expect(flow.reachable.has(icon.id)).toBe(false)
  })

  it('sends about 60% of the work at each decision to an agent', () => {
    for (const decision of nodesOf(doc).filter((n) => n.kind === 'diamond')) {
      expect(resolveNodeSim(decision).routing).toBe('random')
      const out = edgesOf(doc).filter((e) => e.source.nodeId === decision.id)
      const toAgents = out.filter((e) => doc.nodes[e.target.nodeId].kind === 'cloud')
      expect(toAgents).toHaveLength(1)
      expect(routingShare(doc, decision.id, toAgents[0].id)).toBeCloseTo(0.6, 5)
    }
  })

  it('lets UI feedback approve 70% and reject 30%', () => {
    const feedback = byLabel('PERSON UI FEEDBACK')[0]
    const approve = edgesOf(doc).find((e) => e.label === 'approve')!
    const reject = edgesOf(doc).find((e) => e.label === 'reject')!
    expect(routingShare(doc, feedback.id, approve.id)).toBeCloseTo(0.7, 5)
    expect(routingShare(doc, feedback.id, reject.id)).toBeCloseTo(0.3, 5)
    expect(labelOf(doc.nodes[approve.target.nodeId])).toBe('PROD PIPELINE')
    expect(labelOf(doc.nodes[reject.target.nodeId])).toBe('AGENT')
    // The rejected work goes to the agent that writes code, which feeds the next pull request.
    const next = edgesOf(doc).filter((e) => e.source.nodeId === reject.target.nodeId)
    expect(next.filter(carriesPackets).map((e) => labelOf(doc.nodes[e.target.nodeId]))).toEqual(['NEW PR'])
    // Its other connector is the way out for what it gave up on in a run: no packet travels it.
    expect(next.filter((e) => !carriesPackets(e)).map((e) => [e.id, labelOf(doc.nodes[e.target.nodeId])])).toEqual([
      ['e_agent_coding_to_person_writing_code', 'PERSON WRITING CODE'],
    ])
  })

  it('makes people slower than agents', () => {
    const delays = (kind: string, fill: string) =>
      nodesOf(doc)
        .filter((n) => n.kind === kind && n.style.fill === fill)
        .map((n) => resolveNodeSim(n).delay)
    const people = delays('roundedBox', '#ff6b63')
    const agents = delays('cloud', '#2fc55e')
    expect(Math.min(...people)).toBeGreaterThan(Math.max(...agents))
  })

  it('keeps its viewpoints and the diagrams inside its shapes', () => {
    expect(doc.views.map((v) => v.name)).toEqual(['Overview', 'From the start', 'Who writes the code'])
    expect(nodesOf(doc).filter((n) => n.explodesTo)).toHaveLength(6)
  })
})

describe('workflow-3d: the diagrams inside its shapes', () => {
  const doc = load('workflow-3d')
  const byLabel = (text: string) => nodesOf(doc).filter((n) => labelOf(n) === text)
  const inside = (diagramId: string) => loadDiagram('workflow-3d', diagramId)
  const concepts = (d: ArchDocument) => nodesOf(d).map((n) => n.concept)

  it('explodes every agent into one shared diagram, and the two pipelines into their own', () => {
    const agents = byLabel('AGENT')
    expect(agents).toHaveLength(4)
    expect(new Set(agents.map((n) => n.explodesTo))).toEqual(new Set(['g_inside_agent']))
    expect(countLinks(doc, 'g_inside_agent')).toBe(4)
    expect(byLabel('LINT/CI BUILD/TEST')[0].explodesTo).toBe('g_inside_ci')
    expect(byLabel('PROD PIPELINE')[0].explodesTo).toBe('g_inside_pipeline')
    expect(nodesOf(doc).filter((n) => n.explodesTo)).toHaveLength(6)
    expect(Object.values(subDiagramsOf(doc)).map((sub) => [sub.id, sub.name])).toEqual([
      ['g_inside_agent', 'Inside an agent'],
      ['g_inside_ci', 'Inside CI'],
      ['g_inside_pipeline', 'Inside the production pipeline'],
    ])
  })

  it('builds the inside of an agent from the software-factory concepts, on two layers', () => {
    const agent = inside('g_inside_agent')
    expect(agent.layers.map((l) => l.name)).toEqual(['Models and context', 'Agent'])
    for (const node of nodesOf(agent)) expect(node.concept, node.id).toBeDefined()
    expect(onLayer(agent, 'Agent').map((n) => n.concept).sort()).toEqual([
      'agent-loop',
      'artifact',
      'chat-message',
      'evaluator',
      'guardrail',
      'handoff',
      'planning',
      'tool-call',
      'trigger',
    ])
    expect(onLayer(agent, 'Models and context').map((n) => n.concept).sort()).toEqual([
      'bedrock',
      'llm-gateway',
      'long-term-memory',
      'mcp-server',
      'openrouter',
      'rag-db',
      'short-term-memory',
      'skill',
    ])
    expect(agent.views.map((v) => v.name)).toEqual(['Overview', 'Plan, act, check'])
  })

  it('runs the agent as a loop: plan, act, check, and round again three times in ten', () => {
    const agent = inside('g_inside_agent')
    const id = (key: string) => `n_inside_agent_${key}`
    const next = (key: string) => edgesOf(agent).filter((e) => e.source.nodeId === id(key)).map((e) => e.target.nodeId)
    const flow = flowShape(agent)
    expect(flow.sources.map((n) => n.concept).sort()).toEqual(['chat-message', 'trigger'])
    expect(flow.sinks.map((n) => n.concept)).toContain('artifact')
    // Both inputs pass the guardrail first.
    expect(next('trigger')).toEqual([id('guardrail')])
    expect(next('chat_message')).toEqual([id('guardrail')])
    // The guardrail's second connector is the way out for what it denied in a run: no packet travels it.
    expect(next('guardrail')).toEqual([id('loop'), id('handoff')])
    expect(carriesPackets(agent.edges.e_inside_agent_guardrail_to_handoff)).toBe(false)
    // The square of the loop.
    expect(next('loop')).toContain(id('planning'))
    expect(next('planning')).toEqual([id('tool_call')])
    expect(next('tool_call')).toContain(id('evaluator'))
    expect(next('evaluator').sort()).toEqual([id('handoff'), id('loop')].sort())
    expect(routingShare(agent, id('evaluator'), 'e_inside_agent_evaluator_to_loop')).toBeCloseTo(0.3, 5)
    expect(next('handoff')).toEqual([id('artifact')])
    // On every turn the loop reaches for its models, its memory and its knowledge; a tool call uses its tools.
    expect(resolveNodeSim(agent.nodes[id('loop')]).routing).toBe('all')
    expect(next('loop')).toEqual(expect.arrayContaining(['llm_gateway', 'short_term', 'long_term', 'rag_db'].map(id)))
    expect(next('llm_gateway').sort()).toEqual([id('bedrock'), id('openrouter')])
    expect(resolveNodeSim(agent.nodes[id('tool_call')]).routing).toBe('all')
    expect(next('tool_call')).toEqual(expect.arrayContaining([id('mcp_server'), id('skill')]))
    // Everything the agent reaches for is one layer down.
    const crossing = edgesOf(agent).filter((e) => agent.nodes[e.source.nodeId].layerId !== agent.nodes[e.target.nodeId].layerId)
    expect(crossing).toHaveLength(6)
  })

  it('takes a change through the production pipeline, with a way back', () => {
    const pipeline = inside('g_inside_pipeline')
    expect(pipeline.layers.map((l) => l.name)).toEqual(['Environments', 'Pipeline'])
    expect(onLayer(pipeline, 'Environments').map((n) => n.concept)).toEqual(['staging', 'production'])
    // Follow the one way through, from the build to production.
    const flow = flowShape(pipeline)
    expect(flow.sources.map((n) => n.concept)).toEqual(['build'])
    expect(flow.sinks.map((n) => n.concept)).toEqual(['production'])
    const path: string[] = []
    for (let at: NodeItem | undefined = flow.sources[0]; at && path.length < 20; ) {
      path.push(labelOf(at))
      // Where the path forks, the heavier branch is the way forward.
      const [forward] = [...(flow.outgoing.get(at.id) ?? [])].sort((a, b) => resolveEdgeFlow(b).weight - resolveEdgeFlow(a).weight)
      at = forward ? pipeline.nodes[forward.target.nodeId] : undefined
    }
    expect(path).toEqual([
      'Build',
      'Unit tests',
      'Integration tests',
      'Security scan',
      'Package',
      'Deploy to staging',
      'Staging',
      'Smoke tests',
      'Approval',
      'Deploy to production',
      'Production',
    ])
    // The rollback path: a deployment that fails is rolled back, and production gets its last good release.
    const deploy = nodesOf(pipeline).find((n) => labelOf(n) === 'Deploy to production')!
    const rollback = nodesOf(pipeline).find((n) => n.concept === 'rollback')!
    const toRollback = edgesOf(pipeline).find((e) => e.source.nodeId === deploy.id && e.target.nodeId === rollback.id)!
    expect(routingShare(pipeline, deploy.id, toRollback.id)).toBeCloseTo(0.15, 5)
    expect(toRollback.style.color).toBe('#e5383b')
    expect(edgesOf(pipeline).filter((e) => e.source.nodeId === rollback.id).map((e) => pipeline.nodes[e.target.nodeId].concept)).toEqual([
      'production',
    ])
  })

  it('runs the three jobs of CI side by side on one flat layer', () => {
    const ci = inside('g_inside_ci')
    expect(ci.layers.map((l) => l.name)).toEqual(['Checks'])
    expect(ci.views).toEqual([])
    expect(concepts(ci).sort()).toEqual([
      'build',
      'evaluator',
      'failed-build',
      'integration-tests',
      'lint',
      'pr-event',
      'result',
      'security-scan',
      'unit-tests',
    ])
    const flow = flowShape(ci)
    expect(flow.sources.map((n) => n.concept)).toEqual(['pr-event'])
    expect(resolveNodeSim(flow.sources[0]).routing).toBe('all')
    expect((flow.outgoing.get(flow.sources[0].id) ?? []).map((e) => ci.nodes[e.target.nodeId].concept).sort()).toEqual([
      'build',
      'lint',
      'security-scan',
    ])
    expect(flow.sinks.map(labelOf).sort()).toEqual(['Failed build', 'Ready for review'])
    expect(routingShare(ci, 'n_inside_ci_verdict', 'e_inside_ci_verdict_to_failed_build')).toBeCloseTo(0.15, 5)
  })
})

describe('the ways back a run needs (7.4, F and G)', () => {
  // What the AI factory views needed of the drawings that were there before them, and nothing else: a way on
  // for what a check sends back, an end to going round, and no bad outcome that is not the drawing's story.
  // An existing connector gained only what it is in a run (`factory`): never a look, never its data flow. A new
  // connector carries no packets, so the Basic interface plays as it did (older.test.ts holds what a run gives).
  const WORKFLOWS = ['workflow-3d', 'dev-workflow', 'whiteboard-workflow']
  const inRun = (d: ArchDocument, of: 'nodes' | 'edges') =>
    Object.fromEntries(
      Object.values(d[of])
        .filter((item) => item.factory !== undefined)
        .map((item) => [item.id, item.factory]),
    )

  it.each(WORKFLOWS)('%s: a failed build goes back to the agent that writes code, along the lane of "reject" and looking like it', (id) => {
    const doc = load(id)
    const back = doc.edges.e_ci_to_agent_coding
    const reject = doc.edges.e_person_ui_feedback_to_agent_coding
    expect([labelOf(doc.nodes[back.source.nodeId]), labelOf(doc.nodes[back.target.nodeId]), back.label]).toEqual(['LINT/CI BUILD/TEST', 'AGENT', 'failed'])
    expect(back.style).toEqual(reject.style)
    // It arrives where "reject" arrives, by the last bend of "reject": one lane, one way into the agent.
    expect(back.target).toEqual(reject.target)
    expect(back.waypoints?.slice(-1)).toEqual(reject.waypoints?.slice(-1))
    expect(back.waypoints?.[0].z).toBe(reject.waypoints?.slice(-1)[0].z)
  })

  it.each(WORKFLOWS)('%s: "failed" turns into the lane of "reject" west of that word and clear of it, so that the junction shows', (id) => {
    // "reject" is the owner's label and stands where the router puts it, on its lane: straight above the middle
    // of CI in the drawing on one layer, twelve units east of it on the whiteboard (and well east of it in the
    // drawing in layers, where the line changes layer). A line out of the middle of CI turned into the lane
    // under the word and read as a line that ends at it. So "failed" leaves CI beside the middle of its side and
    // keeps this far from the plate the word is drawn on.
    const CLEAR = 30
    const whiteboard = id === 'whiteboard-workflow'
    for (const theme of THEMES) {
      const doc = load(id, theme)
      const back = doc.edges.e_ci_to_agent_coding
      const reject = doc.edges.e_person_ui_feedback_to_agent_coding
      expect(back.source, theme).toEqual({ nodeId: 'n_ci', side: whiteboard ? 's' : 'n', offset: whiteboard ? -0.6 : -0.8 })
      // One bend point, the last of "reject": the corner into the lane is over the end, wherever the theme's
      // picture puts that.
      expect(back.waypoints, theme).toEqual(reject.waypoints?.slice(-1))
      const plate = labelPlate(doc, reject)
      const route = drawnCorners(doc, back) ?? []
      expect(plate, theme).not.toBeNull()
      expect(routeToRect(route, plate!), theme).toBeGreaterThanOrEqual(CLEAR)
      // The junction is the first corner of "failed" on the lane, straight over (or under) its end at CI. It is
      // west of the word, so the word stands on a stretch of the lane that is only "reject".
      const lane = reject.waypoints?.slice(-1)[0].z ?? NaN
      const junction = route.find((point) => Math.abs(point.z - lane) < 0.5)
      expect(junction, theme).toBeDefined()
      expect(Math.abs(junction!.x - route[0].x), theme).toBeLessThan(0.5)
      expect(junction!.x, theme).toBeLessThanOrEqual(plate!.minX - CLEAR)
    }
  })

  it.each(WORKFLOWS)('%s: no line runs through the label of another line, and no label of a way a run needs lies on a shape, a name or another label', (id) => {
    // Read where the ROUTER puts each label, on the plate the stage draws it on, in every theme and in every
    // diagram of the drawing, the ones inside its shapes included. A line through the plate of another line's
    // label reads as a line that ends at that word.
    const NEW = [...RUN_WAYS, 'e_inside_agent_loop_to_handoff', 'e_inside_agent_guardrail_to_handoff']
    const overlap = (a: Rect2, b: Rect2) => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ
    for (const theme of THEMES) {
      for (const { doc, diagramId } of everyDiagram(load(id, theme))) {
        const labelled = edgesOf(doc).flatMap((edge) => {
          const plate = labelPlate(doc, edge)
          return plate ? [{ edge, plate }] : []
        })
        const found: string[] = []
        for (const { edge, plate } of labelled) {
          for (const other of edgesOf(doc)) {
            if (other.id !== edge.id && routeToRect(drawnCorners(doc, other) ?? [], plate) === 0) found.push(`${other.id} runs through "${edge.label}" of ${edge.id}`)
          }
          if (!NEW.includes(edge.id)) continue
          for (const node of nodesOf(doc)) {
            // A boundary is a sheet that shapes and lines stand on.
            if (node.kind !== 'zone' && overlap(plate, occupiedRect(node))) found.push(`"${edge.label}" of ${edge.id} lies on ${node.id} or its name`)
          }
          for (const other of labelled) {
            if (other.edge.id !== edge.id && overlap(plate, other.plate)) found.push(`"${edge.label}" of ${edge.id} lies on "${other.edge.label}" of ${other.edge.id}`)
          }
        }
        expect(found, `${theme}, ${diagramId ?? 'the main diagram'}`).toEqual([])
      }
    }
    // The four are there to be read: two in the main diagram, two inside an agent.
    const labels = everyDiagram(load(id)).flatMap(({ doc }) => edgesOf(doc).filter((edge) => NEW.includes(edge.id)).map((edge) => edge.label))
    expect(labels.sort()).toEqual(['denied', 'failed', 'gave up', 'gave up'])
  })

  it.each(WORKFLOWS)('%s: the agent that writes code gives up after three laps, and what it gave up on goes to the person who writes code', (id) => {
    const doc = load(id)
    const out = doc.edges.e_agent_coding_to_person_writing_code
    expect([labelOf(doc.nodes[out.source.nodeId]), labelOf(doc.nodes[out.target.nodeId]), out.label]).toEqual(['AGENT', 'PERSON WRITING CODE', 'gave up'])
    expect(out.style).toEqual(doc.edges.e_person_ui_feedback_to_agent_coding.style)
    expect(doc.nodes.n_agent_coding.factory).toEqual({ laps: 3 })
  })

  it.each(WORKFLOWS)('%s: stores for a run only what it needs, and every new connector has its data flow off and its role kept', (id) => {
    const doc = load(id)
    expect(inRun(doc, 'edges')).toEqual({
      e_person_ui_feedback_to_agent_coding: { on: 'rejected' },
      // With its data flow off a connector would be read as a relation: the role is stored.
      e_ci_to_agent_coding: { role: 'flow', on: 'failed' },
      e_agent_coding_to_person_writing_code: { role: 'flow', on: 'gaveUp' },
    })
    const off = edgesOf(doc).filter((e) => !carriesPackets(e)).map((e) => e.id)
    expect(off.sort()).toEqual([...RUN_WAYS].sort())
    // "reject" itself is as it was: its look, its packets and its share.
    expect(doc.edges.e_person_ui_feedback_to_agent_coding.flow).toMatchObject({ weight: 0.3, speed: 400 })
    // Basic's data flow knows nothing of the two: where its packets start, end and branch is as it was.
    const flow = flowShape(doc)
    for (const edge of [...flow.outgoing.values()].flat()) expect(RUN_WAYS, edge.id).not.toContain(edge.id)
    expect((flow.outgoing.get('n_ci') ?? []).map((e) => e.target.nodeId)).toEqual(['n_decide_review'])
    expect((flow.outgoing.get('n_agent_coding') ?? []).map((e) => e.target.nodeId)).toEqual(['n_new_pr'])
  })

  it.each(WORKFLOWS)('%s: the labels "failed" and "gave up" stand in open ground, where they can be read', (id) => {
    // A label stands where the router puts it, and the model has no other place for it: on these lines, the
    // middle of the longest stretch. Two short words in a connector's lettering are some forty units wide, so
    // that place keeps this far from every shape, the name under it included, and from every other line.
    const ROOM = 30
    for (const theme of THEMES) {
      const doc = load(id, theme)
      for (const way of RUN_WAYS.map((key) => doc.edges[key])) {
        const at = labelSpot(doc, way)
        expect(at, `${theme}: ${way.id}`).not.toBeNull()
        for (const node of nodesOf(doc)) expect(awayFromRect(at!, occupiedRect(node)), `${theme}: "${way.label}" and ${labelOf(node)}`).toBeGreaterThanOrEqual(ROOM)
        for (const other of edgesOf(doc)) {
          if (other.id !== way.id) expect(awayFromLine(at!, drawnCorners(doc, other) ?? []), `${theme}: "${way.label}" and ${other.id}`).toBeGreaterThanOrEqual(ROOM)
        }
      }
    }
  })

  it('whiteboard-workflow: "gave up" is one straight line up into the person, by a side of each shape that no other line uses', () => {
    const doc = load('whiteboard-workflow')
    const out = doc.edges.e_agent_coding_to_person_writing_code
    expect([out.source.side, out.target.side, out.waypoints ?? []]).toEqual(['n', 's', []])
    // Drawn without a bend anyone could see: the two ends are put along their sides so that one stands straight
    // above the other. (The router puts an end on the outline of the cloud, which stops a hair short of its box:
    // the ends are within a twentieth of a unit of one line, a tenth of what the tidy tests allow a bend point.)
    const corners = drawnCorners(doc, out) ?? []
    expect(corners.length).toBeGreaterThanOrEqual(2)
    const across = corners.map((p) => p.x)
    expect(Math.max(...across) - Math.min(...across)).toBeLessThan(0.1)
    expect(plannedRoute(doc, out)).toHaveLength(2)
    // West of the small person who stands between the two, and clear of the name under it.
    const small = occupiedRect(doc.nodes.n_person_writing_code_person)
    expect(corners[0].x).toBeLessThan(small.minX)
    // Nothing else leaves or reaches the agent by its north side, nor the person by the south side.
    const usesSide = (e: EdgeItem, nodeId: string, side: string) =>
      (e.source.nodeId === nodeId && e.source.side === side) || (e.target.nodeId === nodeId && e.target.side === side)
    const others = edgesOf(doc).filter((e) => e.id !== out.id)
    expect(others.filter((e) => usesSide(e, out.source.nodeId, 'n') || usesSide(e, out.target.nodeId, 's')).map((e) => e.id)).toEqual([])
  })

  it.each(['workflow-3d', 'dev-workflow'])('%s: "gave up" leaves the agent by a stub of its own, clear of where "reject" and "failed" arrive', (id) => {
    for (const theme of THEMES) {
      const doc = load(id, theme)
      const out = doc.edges.e_agent_coding_to_person_writing_code
      const back = [doc.edges.e_person_ui_feedback_to_agent_coding, doc.edges.e_ci_to_agent_coding]
      // All three use the top of the agent: the two that arrive its middle, the one that leaves a place west of it.
      expect(out.source, theme).toEqual({ nodeId: 'n_agent_coding', side: 'n', offset: -0.6 })
      for (const way of back) expect([way.target.nodeId, way.target.side, way.target.offset ?? 0], `${theme}: ${way.id}`).toEqual(['n_agent_coding', 'n', 0])
      // No bend point over the agent: the corner is over the end, wherever the theme's picture puts that. Then
      // round the west of the agent and in to the person who stands below it.
      expect(out.waypoints, theme).toEqual([
        { x: -500, z: -160 },
        { x: -500, z: 160 },
        { x: doc.nodes.n_person_writing_code.position.x, z: 160 },
      ])
      // As drawn it keeps its distance from both ways back along its whole length (42 to 70 units, by the theme),
      // so it reads as a line of its own and not as a fork of the red way back.
      const route = drawnCorners(doc, out) ?? []
      expect(route.length, theme).toBeGreaterThanOrEqual(2)
      for (const way of back) expect(apart(route, drawnCorners(doc, way) ?? []), `${theme}: ${way.id}`).toBeGreaterThanOrEqual(40)
    }
  })

  it('the drawing made of pictures stores nothing else on a shape; the whiteboard says what its plain boxes cannot', () => {
    for (const id of ['workflow-3d', 'dev-workflow']) expect(inRun(load(id), 'nodes'), id).toEqual({ n_agent_coding: { laps: 3 } })
    // A plain box has no outcomes and no pace of its own: UI feedback rejects the share its connectors say, and
    // the two inputs send what the same two send in the drawing made of pictures.
    expect(inRun(load('whiteboard-workflow'), 'nodes')).toEqual({
      n_agent_coding: { laps: 3 },
      n_person_ui_feedback: { outcomes: { approved: 0.7, rejected: 0.3 } },
      n_production_issue: { every: 4 * 3600, makes: 'incident' },
      n_customer_need: { every: 3600, makes: 'request' },
    })
  })

  it('inside an agent: the evaluator asks for passed and for failed, the loop gives up after three laps, and two ways out lead to the handoff', () => {
    const agent = loadDiagram('workflow-3d', 'g_inside_agent')
    expect(inRun(agent, 'nodes')).toEqual({ n_inside_agent_loop: { laps: 3 } })
    expect(inRun(agent, 'edges')).toEqual({
      e_inside_agent_evaluator_to_loop: { on: 'failed' },
      e_inside_agent_evaluator_to_handoff: { on: 'passed' },
      e_inside_agent_loop_to_handoff: { role: 'flow', on: 'gaveUp' },
      e_inside_agent_guardrail_to_handoff: { role: 'flow', on: 'denied' },
    })
    const ways = [agent.edges.e_inside_agent_loop_to_handoff, agent.edges.e_inside_agent_guardrail_to_handoff]
    expect(ways.map((e) => e.label)).toEqual(['gave up', 'denied'])
    for (const way of ways) {
      expect(carriesPackets(way), way.id).toBe(false)
      expect(way.target, way.id).toEqual({ nodeId: 'n_inside_agent_handoff', side: 'n' })
      // Drawn as a way out, in one colour, and not in the red of "try again".
      expect(way.style.color, way.id).toBe(ways[0].style.color)
      expect(way.style.color, way.id).not.toBe(agent.edges.e_inside_agent_evaluator_to_loop.style.color)
    }
    expect(edgesOf(agent).filter((e) => !carriesPackets(e))).toHaveLength(2)
    // Each has a lane of its own over the top, outside "try again".
    const lane = (e: EdgeItem) => Math.min(...(e.waypoints ?? []).map((point) => point.z))
    expect(lane(agent.edges.e_inside_agent_evaluator_to_loop)).toBeGreaterThan(lane(ways[0]))
    expect(lane(ways[0])).toBeGreaterThan(lane(ways[1]))
  })

  it('inside CI: every event starts all three jobs, "All green?" waits for them and gives the verdict as often as the drawing says, and a failed build ends as failed', () => {
    const ci = loadDiagram('workflow-3d', 'g_inside_ci')
    expect(inRun(ci, 'edges')).toEqual({ e_inside_ci_verdict_to_ready: { on: 'passed' }, e_inside_ci_verdict_to_failed_build: { on: 'failed' } })
    // Nothing in here is marked as intended: what ends at "Failed build" leaves the CI step as failed, and every
    // shape that opens this diagram hands that back (older.test.ts holds it), so no finding is said in here.
    expect(inRun(ci, 'nodes')).toEqual({
      // What Basic's routing says of the event, said for a run: a copy down each way…
      n_inside_ci_pr_event: { sends: 'all' },
      n_inside_ci_unit_tests: { outcomes: { passed: 1 } },
      n_inside_ci_integration_tests: { outcomes: { passed: 1 } },
      // …and the verdict waits for every part.
      n_inside_ci_verdict: { joins: true, outcomes: { passed: 0.85, failed: 0.15 } },
      n_inside_ci_failed_build: { outcomes: { failed: 1 } },
    })
    // In Basic the event already sent a packet down each of its three connectors.
    expect(resolveNodeSim(ci.nodes.n_inside_ci_pr_event).routing).toBe('all')
    // The share that fails in a run is the share of the packets that go the red way in Basic.
    expect(routingShare(ci, 'n_inside_ci_verdict', 'e_inside_ci_verdict_to_failed_build')).toBeCloseTo(ci.nodes.n_inside_ci_verdict.factory?.outcomes?.failed ?? 0, 5)
    expect(edgesOf(ci).every(carriesPackets)).toBe(true)
  })

  it('inside the production pipeline: the test steps and the gate pass what they are given, and no connector changed', () => {
    const pipeline = loadDiagram('workflow-3d', 'g_inside_pipeline')
    expect(inRun(pipeline, 'edges')).toEqual({})
    expect(inRun(pipeline, 'nodes')).toEqual({
      n_inside_pipeline_unit_tests: { outcomes: { passed: 1 } },
      n_inside_pipeline_integration_tests: { outcomes: { passed: 1 } },
      n_inside_pipeline_smoke_tests: { outcomes: { passed: 1 } },
      n_inside_pipeline_approval: { outcomes: { approved: 1 }, takes: 180 },
    })
    expect(edgesOf(pipeline).every(carriesPackets)).toBe(true)
  })

  it('is the same inside every example that opens these three diagrams', () => {
    const insides = (id: string) => everyDiagram(load(id)).filter((d) => d.diagramId !== null).map((d) => ({ nodes: inRun(d.doc, 'nodes'), edges: inRun(d.doc, 'edges') }))
    for (const id of ['dev-workflow', 'whiteboard-workflow', 'ai-software-factory']) expect(insides(id), id).toEqual(insides('workflow-3d'))
  })
})

describe('dev-workflow', () => {
  const flat = load('dev-workflow')
  const layered = load('workflow-3d')

  it('is the same drawing on a single layer', () => {
    expect(flat.layers.map((l) => l.name)).toEqual(['Workflow'])
    expect(Object.keys(flat.nodes)).toEqual(Object.keys(layered.nodes))
    expect(Object.keys(flat.edges)).toEqual(Object.keys(layered.edges))
    for (const node of nodesOf(flat)) {
      const twin = layered.nodes[node.id]
      expect({ ...node, layerId: '' }).toEqual({ ...twin, layerId: '' })
      expect(node.layerId).toBe(flat.layers[0].id)
    }
    expect(flat.edges).toEqual(layered.edges)
    expect(flat.settings).toEqual(layered.settings)
  })

  it('has the same diagrams inside the same shapes', () => {
    expect(flat.diagrams).toEqual(layered.diagrams)
    expect(nodesOf(flat).filter((n) => n.explodesTo)).toHaveLength(6)
    // A flat drawing can still open into a layered one.
    expect(loadDiagram('dev-workflow', 'g_inside_agent').layers).toHaveLength(2)
  })

  it('saves viewpoints only where there are layers to look between', () => {
    expect(layered.views.map((v) => v.name)).toEqual(['Overview', 'From the start', 'Who writes the code'])
    expect(flat.views).toEqual([])
  })
})

describe('ai-software-factory', () => {
  const doc = load('ai-software-factory')
  const layerOf = (nodeId: string) => doc.layers.find((l) => l.id === doc.nodes[nodeId].layerId)!.name
  const conceptsOn = (layer: string) => onLayer(doc, layer).map((n) => n.concept)
  const flowing = edgesOf(doc).filter((e) => resolveEdgeFlow(e).enabled)

  it('stacks delivery, models and context, agents, and people and channels on the blueprint background', () => {
    expect(doc.layers.map((l) => l.name)).toEqual(['Delivery', 'Models and context', 'Agents', 'People and channels'])
    expect(doc.groundLayerId).toBe('l_delivery')
    expect(doc.settings.background).toBe(backgroundColor('blueprint'))
  })

  it('builds every shape from a concept of the software-factory pack, but for the frame round what agents load on demand, which is a plain zone', () => {
    const general = new Set(['Flow', 'Architecture'])
    for (const node of nodesOf(doc)) {
      if (node.id === 'n_extensions') {
        expect([node.kind, node.concept]).toEqual(['zone', undefined])
        continue
      }
      const concept = conceptById(node.concept)
      expect(concept, node.id).toBeDefined()
      expect(general.has(concept!.group), `${node.id} is from the factory pack`).toBe(false)
    }
  })

  it('has people, their channels and their harnesses on top', () => {
    expect(conceptsOn('People and channels').sort()).toEqual([
      'chat-message',
      'claude-code',
      'developer',
      'email',
      'kiro-ide',
      'product-person',
      'slack',
      'teams',
    ])
  })

  it('has the agents, their triggers and their processes below that, with the ephemeral agents in a sandbox', () => {
    expect(conceptsOn('Agents').sort()).toEqual([
      'always-on-agent',
      'chief-of-staff',
      'dreaming',
      'ephemeral-agent',
      'ephemeral-agent',
      'ephemeral-agent',
      'orchestrator',
      'planning',
      'sandbox',
      'schedule',
      'self-learning-loop',
      'webhook',
    ])
    const sandbox = doc.nodes.n_sandbox
    expect(sandbox.kind).toBe('zone')
    for (const agent of nodesOf(doc).filter((n) => n.concept === 'ephemeral-agent')) {
      expect(Math.abs(agent.position.x - sandbox.position.x) + agent.size.width / 2).toBeLessThan(sandbox.size.width / 2)
      expect(Math.abs(agent.position.z - sandbox.position.z) + agent.size.depth / 2).toBeLessThan(sandbox.size.depth / 2)
    }
  })

  it('has models behind a gateway, memory, knowledge and what agents load on the third layer, in a frame that is a plain zone', () => {
    expect(onLayer(doc, 'Models and context').filter((n) => n.concept === undefined).map((n) => [n.kind, n.label])).toEqual([['zone', 'Loaded on demand']])
    expect(conceptsOn('Models and context').filter((concept) => concept !== undefined).sort()).toEqual([
      'aws-context',
      'bedrock',
      'file-context',
      'inference-endpoint',
      'kiro-power',
      'llm-gateway',
      'long-term-memory',
      'openrouter',
      'rag-db',
      'short-term-memory',
      'skill',
    ])
  })

  it('has the change and its way to production at the bottom', () => {
    expect(onLayer(doc, 'Delivery').map((n) => n.concept)).toEqual([
      'task-item',
      'pull-request',
      'source-control',
      'ci-pipeline',
      'unit-tests',
      'evals',
      'cd-pipeline',
      'dev-environment',
      'staging',
      'production',
    ])
  })

  it('keeps the layers in separate bands from north to south', () => {
    const band = (layer: string) => {
      const zs = onLayer(doc, layer).flatMap((n) => [n.position.z - n.size.depth / 2, n.position.z + n.size.depth / 2])
      return [Math.min(...zs), Math.max(...zs)]
    }
    expect(band('People and channels')[1]).toBeLessThan(band('Agents')[0])
    expect(band('Agents')[1]).toBeLessThan(band('Models and context')[0])
    expect(band('Models and context')[1]).toBeLessThan(band('Delivery')[0])
  })

  it('starts the flow at the three triggers and ends it in production, nowhere else', () => {
    const flow = flowShape(doc)
    expect(flow.sources.map((n) => n.concept).sort()).toEqual(['chat-message', 'schedule', 'webhook'])
    expect(flow.sinks.map((n) => n.concept)).toEqual(['production'])
    // Channels start a flow of their own as concepts; here they only carry the chat message on.
    for (const channel of ['n_slack', 'n_teams', 'n_email']) {
      expect(resolveNodeSim(doc.nodes[channel]).role).toBe('process')
      expect(flow.reachable.has(channel)).toBe(true)
    }
  })

  it('sends packets through every layer, and across the layers', () => {
    for (const layer of doc.layers) {
      const busy = flowing.some((e) => layerOf(e.source.nodeId) === layer.name || layerOf(e.target.nodeId) === layer.name)
      expect(busy, `${layer.name} carries packets`).toBe(true)
    }
    const crossing = flowing.filter((e) => layerOf(e.source.nodeId) !== layerOf(e.target.nodeId))
    expect(crossing.length).toBeGreaterThanOrEqual(12)
    // Every neighbouring pair of layers is joined, and the schedule's task skips straight to the bottom.
    const pairs = new Set(crossing.map((e) => `${layerOf(e.source.nodeId)} > ${layerOf(e.target.nodeId)}`))
    expect([...pairs].sort()).toEqual([
      'Agents > Delivery',
      'Agents > Models and context',
      'Models and context > Agents',
      'Models and context > Delivery',
      'People and channels > Agents',
    ])
  })

  it('draws "who uses what" dotted, and sends no packets along it', () => {
    const still = edgesOf(doc).filter((e) => !resolveEdgeFlow(e).enabled)
    const dotted = edgesOf(doc).filter((e) => e.style.dash === 'dotted')
    expect(dotted).toHaveLength(7)
    for (const edge of dotted) expect(resolveEdgeFlow(edge).enabled, edge.id).toBe(false)
    // The only other connectors that carry no packets are the five hand-offs a run of the AI factory views needs
    // (7.4, F; softwareFactory.ts draws them, and its engineer named them): the hand-off the first story tells
    // from Coding agent to Pull request, the three ways back for what a check failed, and the way out for what
    // Coding agent gave up on. Each has its role kept, because with its data flow off the model would read it as
    // a relation. A sixth is named here by whoever draws it.
    const forARun = still.filter((e) => e.style.dash !== 'dotted')
    expect(forARun.map((e) => e.id).sort()).toEqual([
      'e_ci_pipeline_to_coding_agent',
      'e_coding_agent_to_developer',
      'e_coding_agent_to_pull_request',
      'e_evals_to_coding_agent',
      'e_unit_tests_to_coding_agent',
    ])
    for (const edge of forARun) expect(edge.factory, edge.id).toMatchObject({ role: 'flow' })
    const flow = flowShape(doc)
    // People and harnesses are not part of the data flow.
    for (const id of ['n_developer', 'n_product', 'n_kiro_ide', 'n_claude_code']) expect(flow.reachable.has(id)).toBe(false)
  })

  it('puts the chief of staff where everything comes in: it runs the other agents', () => {
    const chief = doc.nodes.n_chief_of_staff
    expect(chief).toMatchObject({ concept: 'chief-of-staff', label: 'Chief of staff' })
    expect(layerOf(chief.id)).toBe('Agents')
    const into = edgesOf(doc).filter((e) => e.target.nodeId === chief.id).map((e) => e.source.nodeId)
    const out = edgesOf(doc).filter((e) => e.source.nodeId === chief.id).map((e) => e.target.nodeId)
    // People reach it through their channels, events through the always-on agent; it hands the work to the orchestrator.
    expect(into.sort()).toEqual(['n_always_on', 'n_email', 'n_slack', 'n_teams'])
    expect(out).toEqual(['n_orchestrator'])
    for (const edge of edgesOf(doc).filter((e) => e.target.nodeId === chief.id || e.source.nodeId === chief.id)) {
      expect(resolveEdgeFlow(edge).enabled, edge.id).toBe(true)
    }
    // It stands in the agents' row, between the always-on agent and the orchestrator.
    expect(chief.position.z).toBe(doc.nodes.n_orchestrator.position.z)
    expect(chief.position.x).toBeGreaterThan(doc.nodes.n_always_on.position.x)
    expect(chief.position.x).toBeLessThan(doc.nodes.n_orchestrator.position.x)
    // Nothing reaches the orchestrator any more without passing it.
    expect(edgesOf(doc).filter((e) => e.target.nodeId === 'n_orchestrator').map((e) => e.source.nodeId)).toEqual(['n_chief_of_staff'])
  })

  it('takes one piece of work in five the long way round, through the learning loop', () => {
    expect(routingShare(doc, 'n_orchestrator', 'e_orchestrator_to_dreaming')).toBeCloseTo(0.2, 5)
    const loop = ['n_orchestrator', 'n_dreaming', 'n_short_term', 'n_long_term', 'n_self_learning', 'n_planning']
    for (let i = 1; i < loop.length; i++) {
      const step = edgesOf(doc).find((e) => e.source.nodeId === loop[i - 1] && e.target.nodeId === loop[i])
      expect(step, `${loop[i - 1]} leads to ${loop[i]}`).toBeDefined()
      expect(step!.style.dash).toBe('dashed')
    }
  })

  it('hands each piece of work to an ephemeral agent in turn, which calls a model through the gateway', () => {
    expect(resolveNodeSim(doc.nodes.n_planning).routing).toBe('roundRobin')
    const flow = flowShape(doc)
    const spawned = (flow.outgoing.get('n_planning') ?? []).map((e) => e.target.nodeId)
    expect(spawned).toEqual(['n_coding_agent', 'n_review_agent', 'n_infra_agent'])
    const reaches = (from: string, to: string, seen = new Set<string>()): boolean =>
      from === to ||
      (flow.outgoing.get(from) ?? []).some((e) => !seen.has(e.target.nodeId) && reaches(e.target.nodeId, to, seen.add(e.target.nodeId)))
    for (const agent of spawned) expect(reaches(agent, 'n_llm_gateway'), `${agent} reaches the gateway`).toBe(true)
    const models = (flow.outgoing.get('n_llm_gateway') ?? []).map((e) => doc.nodes[e.target.nodeId])
    expect(models.map((n) => n.concept)).toEqual(['bedrock', 'openrouter', 'inference-endpoint'])
    // Whatever a model writes becomes a pull request.
    for (const model of models) {
      expect((flow.outgoing.get(model.id) ?? []).map((e) => e.target.nodeId)).toEqual(['n_pull_request'])
    }
  })

  it('explodes every agent into "Inside an agent", and the two pipelines into their own diagrams', () => {
    const agents = nodesOf(doc).filter((n) => n.kind === 'cloud' && n.concept !== 'aws-context')
    expect(agents.map((n) => n.concept).sort()).toEqual([
      'always-on-agent',
      'chief-of-staff',
      'ephemeral-agent',
      'ephemeral-agent',
      'ephemeral-agent',
      'orchestrator',
    ])
    for (const agent of agents) expect(agent.explodesTo, agent.id).toBe('g_inside_agent')
    expect(doc.nodes.n_ci_pipeline.explodesTo).toBe('g_inside_ci')
    expect(doc.nodes.n_cd_pipeline.explodesTo).toBe('g_inside_pipeline')
    expect(nodesOf(doc).filter((n) => n.explodesTo)).toHaveLength(8)
    // The same three diagrams as in the delivery workflow: they are written once and shared.
    const workflow = load('workflow-3d')
    expect(doc.diagrams).toEqual(workflow.diagrams)
  })

  it('comes with saved views', () => {
    expect(doc.views.map((v) => v.name)).toEqual(['Overview', 'Agents and their models', 'The way to production'])
  })
})

describe('layered-system', () => {
  const doc = load('layered-system')

  it('stacks data, services and experience on the blueprint background', () => {
    expect(doc.layers.map((l) => l.name)).toEqual(['Data', 'Services', 'Experience'])
    expect(doc.settings.background).toBe(backgroundColor('blueprint'))
  })

  it('builds every shape from a concept preset', () => {
    for (const node of nodesOf(doc)) expect(node.concept, node.id).toBeDefined()
  })

  it('has people and their apps on top, services in the middle and stores at the bottom', () => {
    const kinds = (layer: string) => onLayer(doc, layer).map((n) => n.kind)
    expect(kinds('Experience').filter((k) => k === 'actor')).toHaveLength(2)
    expect(onLayer(doc, 'Experience').map((n) => n.label)).toEqual(expect.arrayContaining(['Web app', 'Mobile app']))
    expect(kinds('Services')).toEqual(expect.arrayContaining(['hexagon', 'pipe', 'cloud', 'zone', 'roundedBox']))
    expect(onLayer(doc, 'Services').filter((n) => n.concept === 'service').length).toBeGreaterThanOrEqual(3)
    expect(onLayer(doc, 'Services').map((n) => n.concept)).toEqual(expect.arrayContaining(['agent', 'model']))
    expect(onLayer(doc, 'Data').map((n) => n.concept)).toEqual(expect.arrayContaining(['database', 'cache', 'storage']))
  })

  it('keeps the layers in separate bands from north to south', () => {
    const band = (layer: string) => {
      const zs = onLayer(doc, layer).flatMap((n) => [n.position.z - n.size.depth / 2, n.position.z + n.size.depth / 2])
      return [Math.min(...zs), Math.max(...zs)]
    }
    expect(band('Experience')[1]).toBeLessThan(band('Services')[0])
    expect(band('Services')[1]).toBeLessThan(band('Data')[0])
  })

  it('draws a payments boundary on two layers, each holding its part in every theme', () => {
    const zones = nodesOf(doc).filter((n) => n.kind === 'zone')
    expect(zones.map((z) => z.label)).toEqual(['Payments', 'Payments'])
    expect(new Set(zones.map((z) => z.layerId)).size).toBe(2)
    expect(new Set(zones.map((z) => z.position.x)).size).toBe(1)
    expect(new Set(zones.map((z) => `${z.size.width} x ${z.size.depth}`)).size).toBe(1)
    const within = (inner: { minX: number; maxX: number; minZ: number; maxZ: number }, zone: NodeItem) =>
      inner.minX >= zone.position.x - zone.size.width / 2 &&
      inner.maxX <= zone.position.x + zone.size.width / 2 &&
      inner.minZ >= zone.position.z - zone.size.depth / 2 &&
      inner.maxZ <= zone.position.z + zone.size.depth / 2
    for (const theme of THEMES) {
      const themed = load('layered-system', theme)
      // The service and its ledger, each with the name under it when it is a picture.
      expect(within(occupiedRect(themed.nodes.n_payments), themed.nodes.n_payments_boundary), theme).toBe(true)
      expect(within(occupiedRect(themed.nodes.n_ledger), themed.nodes.n_payments_data_boundary), theme).toBe(true)
    }
  })

  it('stands every shape on half columns, never straight below the shape that feeds it, so a connector turns once and lands from the north', () => {
    const shapes = nodesOf(doc).filter((n) => n.kind !== 'zone')
    const rows = [...new Set(shapes.map((n) => n.position.z))].sort((a, b) => a - b)
    expect(rows).toHaveLength(4)
    const gatewayX = doc.nodes.n_api_gateway.position.x
    for (const node of shapes) expect(Math.abs(node.position.x - gatewayX) % 120, node.id).toBe(0)
    // In a row, shapes stand a whole column (240) apart or more: room for the widest picture and a lane beside it.
    for (const z of rows) {
      const xs = shapes.filter((n) => n.position.z === z).map((n) => n.position.x).sort((a, b) => a - b)
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1], `row ${z}`).toBeGreaterThanOrEqual(240)
    }
    for (const edge of edgesOf(doc)) {
      const source = doc.nodes[edge.source.nodeId]
      const target = doc.nodes[edge.target.nodeId]
      if (source.position.z === target.position.z) {
        // Along a row: straight from one side to the side facing it.
        expect([edge.source.side, edge.target.side].sort(), edge.id).toEqual(['e', 'w'])
        expect(edge.waypoints ?? [], edge.id).toEqual([])
      } else {
        // Down a row: out of a side, one bend above the target, in from the north.
        expect(['e', 'w'], edge.id).toContain(edge.source.side)
        expect(edge.target.side, edge.id).toBe('n')
        expect(edge.waypoints, edge.id).toEqual([{ x: target.position.x, z: source.position.z }])
        expect(target.position.z, edge.id).toBeGreaterThan(source.position.z)
        // Half a column to the side at least, on the side the connector leaves by.
        const across = target.position.x - source.position.x
        expect(Math.abs(across), edge.id).toBeGreaterThanOrEqual(120)
        expect(Math.sign(across), edge.id).toBe(edge.source.side === 'e' ? 1 : -1)
      }
    }
  })

  it('lets connectors that leave by the same side share a line only when they look alike', () => {
    const look = (e: EdgeItem) => `${e.style.color} ${e.style.dash} ${e.style.width}`
    for (const a of edgesOf(doc)) {
      for (const b of edgesOf(doc)) {
        if (a.id >= b.id || a.source.nodeId !== b.source.nodeId || a.source.side !== b.source.side) continue
        expect(look(a), `${a.id} and ${b.id}`).toBe(look(b))
      }
    }
    // The assistant's dashed line has the gateway's east side to itself.
    const chat = edgesOf(doc).filter((e) => e.style.dash === 'dashed')
    expect(chat.map((e) => e.id)).toEqual(['e_api_gateway_to_assistant', 'e_assistant_to_model'])
  })

  it('has users as sources and every store as a sink', () => {
    const flow = flowShape(doc)
    expect(flow.sources.map((n) => n.kind)).toEqual(['actor', 'actor'])
    const stores = onLayer(doc, 'Data').filter((n) => n.kind !== 'zone')
    expect(stores.length).toBeGreaterThanOrEqual(4)
    const sinkIds = new Set(flow.sinks.map((n) => n.id))
    for (const store of stores) expect(sinkIds.has(store.id), store.id).toBe(true)
  })

  it('connects the layers', () => {
    const crossing = edgesOf(doc).filter((e) => doc.nodes[e.source.nodeId].layerId !== doc.nodes[e.target.nodeId].layerId)
    expect(crossing.length).toBeGreaterThanOrEqual(6)
  })

  it('comes with saved views', () => {
    expect(doc.views.map((v) => v.name)).toEqual(['Overview', 'Services close-up', 'From above'])
  })

  it('is narrow enough to read in a small window', () => {
    // Its width decides how large it opens. At 1448 units across it opened at 57% in a 1280 x 800 window and
    // the lettering on its shapes (15 units) was 8.6 px tall; at this width it opens at 67%, which is 10 px.
    for (const theme of [CLASSIC_THEME, defaultShapeTheme()]) {
      const box = contentBounds(load('layered-system', theme))
      expect(box.max.x - box.min.x, theme).toBeLessThanOrEqual(1240)
    }
  })

  it('aims every saved view so that the edge of the Services sheet falls south of the stores, not across them', () => {
    // Every sheet is the same rectangle, so the south edge of the Services sheet is seen over the Data layer:
    // along the line where a ray from the camera through that edge meets the layer. The stores are the row
    // nearest to it, and from a lower camera the edge (the bright one, Services being the active layer when
    // the diagram opens) lies across all five of them.
    for (const theme of [CLASSIC_THEME, TOKENS_THEME]) {
      const themed = load('layered-system', theme)
      const sheet = sheetRect(themed)
      const services = layerElevation(themed, themed.groundLayerId)
      const stores = onLayer(themed, 'Data').filter((n) => n.kind !== 'zone')
      expect(stores).toHaveLength(5)
      for (const view of themed.views) {
        const [, cameraY, cameraZ] = view.pose.position
        for (const store of stores) {
          const data = layerElevation(themed, store.layerId)
          const seenAt = cameraZ + ((data - cameraY) / (services - cameraY)) * (sheet.maxZ - cameraZ)
          // South of the shape, and of the name under it when it is a picture, with air between.
          expect(seenAt - occupiedRect(store).maxZ, `${view.name}, ${store.id}, ${theme}`).toBeGreaterThan(25)
        }
      }
    }
  })
})

describe('event-pipeline', () => {
  const doc = load('event-pipeline')
  const stream = nodesOf(doc).find((n) => n.kind === 'pipe')!

  it('has producers and the stream above consumers and stores', () => {
    expect(doc.layers).toHaveLength(2)
    const [lower, upper] = doc.layers
    const names = (layerId: string) => nodesOf(doc).filter((n) => n.layerId === layerId).map((n) => n.label)
    expect(names(upper.id)).toEqual(expect.arrayContaining(['Event stream', 'Checkout', 'Web clicks', 'Devices']))
    expect(names(lower.id)).toEqual(expect.arrayContaining(['Analytics', 'Warehouse', 'Search index', 'Alert history']))
  })

  it('fans every event out to all consumers', () => {
    expect(resolveNodeSim(stream).routing).toBe('all')
    const out = edgesOf(doc).filter((e) => e.source.nodeId === stream.id)
    expect(out).toHaveLength(3)
    for (const edge of out) expect(doc.nodes[edge.target.nodeId].layerId).not.toBe(stream.layerId)
    const flow = flowShape(doc)
    expect(flow.sources).toHaveLength(3)
    expect(flow.sinks).toHaveLength(3)
  })

  it('comes with saved views', () => {
    expect(doc.views.map((v) => v.name)).toEqual(['Overview', 'Down the stream'])
  })

  it('uses curved connectors and one packet colour per branch', () => {
    for (const edge of edgesOf(doc)) expect(edge.routing).toBe('curved')
    const packetColor = (e: EdgeItem) => {
      const c = resolveEdgeFlow(e).color
      return c === 'auto' ? e.style.color : c
    }
    const fanOut = edgesOf(doc).filter((e) => e.source.nodeId === stream.id)
    expect(new Set(fanOut.map(packetColor)).size).toBe(3)
    // Each branch keeps its colour all the way to its store.
    for (const edge of fanOut) {
      const onward = edgesOf(doc).filter((e) => e.source.nodeId === edge.target.nodeId)
      expect(onward).toHaveLength(1)
      expect(packetColor(onward[0])).toBe(packetColor(edge))
      expect(doc.nodes[onward[0].target.nodeId].style.fill).toBe(packetColor(edge))
    }
  })
})

/**
 * The two examples built from the general-purpose vocabularies (Flow and Architecture). Artists are drawing
 * pictures for those too, so both are laid out for pictures with their names underneath, and checked here in
 * the themes made up for these tests, which already draw every concept: as large tokens, and as a mix of small
 * tokens and basic shapes. (The "is tidy" checks above run in those themes as well.)
 */
describe.each(['layered-system', 'event-pipeline'])('%s, as pictures with their names underneath', (id) => {
  it('turns every shape but a zone into a picture with its name under it, in a theme that draws the vocabularies', () => {
    const themed = load(id, TOKENS_THEME)
    for (const node of nodesOf(themed)) {
      if (node.kind === 'zone') continue
      expect(node.kind, node.id).toBe('art')
      expect(captionRect(node), node.id).not.toBeNull()
    }
    // In the classic shapes the same diagram is lettered boxes (people aside, whose names are always underneath).
    expect(nodesOf(load(id)).filter((n) => n.kind === 'art')).toEqual([])
    // And the mix has both in it.
    const mixed = nodesOf(load(id, MIXED_THEME)).filter((n) => n.kind !== 'zone')
    expect(mixed.some((n) => n.kind === 'art')).toBe(true)
    expect(mixed.some((n) => n.kind !== 'art')).toBe(true)
  })

  it('keeps every connector off the south side of a shape, where its name would be', () => {
    for (const edge of edgesOf(load(id))) {
      expect(edge.source.side, edge.id).not.toBe('s')
      expect(edge.target.side, edge.id).not.toBe('s')
    }
  })

  it.each([CLASSIC_THEME, TOKENS_THEME, MIXED_THEME])('runs no connector through a shape or a name in the %s theme, as planned and as drawn', (theme) => {
    const themed = load(id, theme)
    expect(obstructedConnectors(themed)).toEqual([])
    expect(obstructedConnectors(themed, drawnPath)).toEqual([])
    expect(captionCrossings(themed)).toEqual([])
    expect(captionCrossings(themed, drawnPath)).toEqual([])
    expect(missedBends(themed, drawnCorners)).toEqual([])
  })

  it.each([CLASSIC_THEME, TOKENS_THEME, MIXED_THEME])('crowds nothing in the %s theme: 30 units clear between a shape, or the name under it, and the next', (theme) => {
    expect(overlappingShapes(load(id, theme), { clearance: 30 })).toEqual([])
  })

  it.each([CLASSIC_THEME, TOKENS_THEME, MIXED_THEME])('keeps every connector 15 units or more from the shapes and names it passes in the %s theme', (theme) => {
    const themed = load(id, theme)
    const routes = getRoutes(themed)
    const close: string[] = []
    for (const edge of edgesOf(themed)) {
      const samples = routes.get(edge.id)?.samples ?? []
      for (const node of nodesOf(themed)) {
        if (node.kind === 'zone' || node.id === edge.source.nodeId || node.id === edge.target.nodeId) continue
        const box = occupiedRect(node)
        const near = samples.some((p) => p.x > box.minX - 15 && p.x < box.maxX + 15 && p.z > box.minZ - 15 && p.z < box.maxZ + 15)
        if (near) close.push(`${edge.id} passes ${node.id}`)
      }
    }
    expect(close).toEqual([])
  })
})

describe('diagrams for testing stay as they are', () => {
  it('tiny: three shapes in a row, two connectors', () => {
    const doc = load('tiny')
    expect(doc.name).toBe('Tiny example')
    expect(doc.layers).toHaveLength(1)
    expect(nodesOf(doc).map((n) => [n.id, n.kind, n.label, n.position.x, n.position.z])).toEqual([
      ['n_a', 'roundedBox', 'Client', -200, 0],
      ['n_b', 'diamond', 'Route', 40, 0],
      ['n_c', 'cylinder', 'Database', 280, 0],
    ])
    expect(edgesOf(doc).map((e) => [e.id, e.source.nodeId, e.target.nodeId])).toEqual([
      ['e_ab', 'n_a', 'n_b'],
      ['e_bc', 'n_b', 'n_c'],
    ])
  })

  it('kitchen: every shape kind, every connector style, two layers', () => {
    const doc = load('kitchen')
    expect(doc.name).toBe('Kitchen sink')
    expect(doc.layers.map((l) => l.name)).toEqual(['Shapes', 'Upper'])
    expect(doc.layers[1].id).toBe('l_upper')
    for (const kind of BASIC_KINDS) expect(doc.nodes[`n_${kind}`]?.kind).toBe(kind)
    expect(Object.keys(doc.nodes)).toHaveLength(BASIC_KINDS.length + 3)
    expect(Object.keys(doc.edges)).toEqual(['e_1', 'e_2', 'e_3', 'e_4', 'e_5', 'e_6', 'e_7', 'e_8', 'e_9', 'e_x1', 'e_x2', 'e_x3', 'e_x4'])
    expect(new Set(edgesOf(doc).map((e) => e.routing))).toEqual(new Set(['orthogonal', 'straight', 'curved']))
    expect(new Set(edgesOf(doc).map((e) => e.style.dash))).toEqual(new Set(['solid', 'dashed', 'dotted']))
    expect(doc.nodes.n_up3).toMatchObject({ lift: 60, rotation: 20, layerId: 'l_upper' })
    expect(doc.nodes.n_roundedBox.position).toEqual({ x: -400, z: -150 })
  })
})

describe('shape themes', () => {
  /** Everything about a document except its own id, which is new on every load. */
  const content = (doc: ArchDocument) => ({ ...doc, id: '' })
  const everyNode = (doc: ArchDocument) => everyDiagram(doc).flatMap(({ doc: d }) => nodesOf(d))

  it('checks the examples in the classic shapes, in the two themes made up for it, and in every built-in theme', () => {
    expect(THEMES[0]).toBe(CLASSIC_THEME)
    expect(ARTWORK_THEMES).toEqual(expect.arrayContaining([TOKENS_THEME, MIXED_THEME]))
    expect(new Set(THEMES).size).toBe(THEMES.length)
    // The made-up themes are the awkward cases: artwork as wide as it gets, and artwork next to basic shapes.
    expect(conceptLook(conceptById('slack')!, TOKENS_THEME)).toMatchObject({ kind: 'art', size: TOKEN_SIZE.large })
    const mixed = FACTORY_SECTIONS.flatMap(conceptsOf).filter((c) => c.kind !== 'zone')
    const drawn = mixed.filter((c) => themeArtId(MIXED_THEME, c.id) !== null)
    expect(drawn.length).toBeGreaterThan(mixed.length / 3)
    expect(drawn.length).toBeLessThan((mixed.length * 3) / 4)
    // Zones hold other shapes: no theme here draws one as a picture.
    for (const theme of [TOKENS_THEME, MIXED_THEME]) {
      for (const zone of ['sandbox', 'factory-stage', 'boundary']) expect(themeArtId(theme, zone)).toBeNull()
    }
  })

  it.each(ALL)('opens %s in the theme new diagrams start in, and in any other theme on request', (id) => {
    // The whiteboard drawing is the one example with a theme of its own: the classic shapes.
    expect(loadSample(id)!.settings.shapeTheme).toBe(id === 'whiteboard-workflow' ? CLASSIC_THEME : defaultShapeTheme())
    for (const theme of THEMES) expect(load(id, theme).settings.shapeTheme).toBe(theme)
    // A theme this build of the app does not have: the classic shapes, and the document says so.
    expect(load(id, 'no-such-theme').settings.shapeTheme).toBe(CLASSIC_THEME)
  })

  it.each(BUILT)('draws %s in the classic shapes when asked for a theme that does not exist', (id) => {
    expect(content(load(id, 'no-such-theme'))).toEqual(content(load(id, CLASSIC_THEME)))
  })

  describe.each(ARTWORK_THEMES)('the %s theme', (theme) => {
    it.each(BUILT)('gives the same %s whether it is opened in the theme or switched to it', (id) => {
      const switched = applyShapeTheme(load(id, CLASSIC_THEME), theme)
      expect(content(switched)).toEqual(content(load(id, theme)))
    })

    it.each(BUILT)('gives the classic %s back when the theme is switched off again', (id) => {
      const back = applyShapeTheme(load(id, theme), CLASSIC_THEME)
      expect(content(back)).toEqual(content(load(id, CLASSIC_THEME)))
    })

    it.each(BUILT)('changes nothing in %s but the look of its concept shapes', (id) => {
      const classic = load(id, CLASSIC_THEME)
      const themed = load(id, theme)
      expect(themed.layers).toEqual(classic.layers)
      expect(themed.edges).toEqual(classic.edges)
      expect(themed.views).toEqual(classic.views)
      const before = everyNode(classic)
      const after = everyNode(themed)
      expect(after.map((n) => n.id)).toEqual(before.map((n) => n.id))
      after.forEach((node, i) => {
        const was = before[i]
        expect({ ...node, kind: '', size: null, style: null, art: '' }, node.id).toEqual({ ...was, kind: '', size: null, style: null, art: '' })
        if (!node.concept || themeArtId(theme, node.concept) === null) expect(node, node.id).toEqual(was)
      })
    })

    it.each(EXAMPLES)('draws every concept shape of %s the theme has artwork for as that artwork, never stretched', (id) => {
      for (const node of everyNode(load(id, theme))) {
        // A shape that its own pack draws wears that drawing in every theme.
        const artId = node.concept ? (packPictureId(node.concept) ?? themeArtId(theme, node.concept)) : null
        if (!artId) {
          expect(node.kind, node.id).not.toBe('art')
          continue
        }
        expect(node, node.id).toMatchObject({ kind: 'art', art: artId })
        const artwork = artworkFor(node)!
        expect(artwork, node.id).not.toBeNull()
        // Larger or smaller than drawn is fine; wider or deeper than drawn would distort the picture.
        expect(node.size.width / artwork.width, `${node.id} keeps its proportions`).toBeCloseTo(node.size.depth / artwork.depth, 2)
      }
    })
  })

  it.each(EXAMPLES)('resizes the concept shapes of %s evenly, if at all (zones aside)', (id) => {
    for (const node of everyNode(load(id, CLASSIC_THEME))) {
      const concept = conceptById(node.concept)
      if (!concept || node.kind === 'zone') continue
      const usual = conceptLook(concept, CLASSIC_THEME).size
      expect(node.size.width / usual.width, `${node.id} keeps its proportions`).toBeCloseTo(node.size.depth / usual.depth, 5)
    }
  })

  it('puts a caption under artwork, and leaves room for it', () => {
    const doc = load('ai-software-factory', TOKENS_THEME)
    const slack = doc.nodes.n_slack
    expect(slack).toMatchObject({ kind: 'art', label: 'Slack', size: TOKEN_SIZE.large })
    const caption = captionRect(slack)!
    expect(caption.minZ).toBeGreaterThan(slack.position.z + slack.size.depth / 2)
    // The same shape in the classic theme is lettered on its face.
    expect(captionRect(load('ai-software-factory').nodes.n_slack)).toBeNull()
  })
})

describe('delivery workflow: fitting a window', () => {
  /** The stage of the app in a 1600 by 1000 window, with the panels open: what a first-time visitor sees. */
  const STAGE = { width: 1252, height: 880 }
  /** The share of the stage a fitted drawing fills (the rest is margin). */
  const FILL = 1 / 1.12

  it.each(['workflow-3d', 'dev-workflow'])('keeps %s compact enough that a name is 9 pixels or more when the whole drawing is in view', (id) => {
    for (const theme of shapeThemes().map((t) => t.id).filter((t) => t !== TOKENS_THEME && t !== MIXED_THEME && t !== CLASSIC_THEME)) {
      const doc = load(id, theme)
      let minX = Infinity
      let maxX = -Infinity
      let minZ = Infinity
      let maxZ = -Infinity
      for (const node of nodesOf(doc)) {
        const caption = captionRect(node)
        minX = Math.min(minX, node.position.x - node.size.width / 2, caption?.minX ?? Infinity)
        maxX = Math.max(maxX, node.position.x + node.size.width / 2, caption?.maxX ?? -Infinity)
        minZ = Math.min(minZ, node.position.z - node.size.depth / 2)
        maxZ = Math.max(maxZ, node.position.z + node.size.depth / 2, caption?.maxZ ?? -Infinity)
      }
      const zoom = Math.min((STAGE.width * FILL) / (maxX - minX), (STAGE.height * FILL) / (maxZ - minZ))
      for (const node of nodesOf(doc)) expect(node.style.fontSize * zoom, `${node.id} in ${theme}`).toBeGreaterThanOrEqual(9)
    }
  })
})

describe('factory-pack', () => {
  const doc = load('factory-pack')
  const headings = nodesOf(doc).filter((n) => n.kind === 'text')
  const shapes = nodesOf(doc).filter((n) => n.kind !== 'text')
  const pack = FACTORY_SECTIONS.flatMap(conceptsOf)

  it('is one sheet with no connectors, views or diagrams inside', () => {
    expect(doc.name).toBe('Shape pack')
    expect(doc.layers).toHaveLength(1)
    expect(edgesOf(doc)).toEqual([])
    expect(doc.views).toEqual([])
    expect(doc.diagrams).toBeUndefined()
    expect(doc.settings.background).toBe(backgroundColor('blueprint'))
  })

  it('shows every concept of every section of the software-factory pack, once, in the order of the library', () => {
    expect(FACTORY_SECTIONS).not.toContain('Flow')
    expect(FACTORY_SECTIONS).not.toContain('Architecture')
    expect(FACTORY_SECTIONS.length).toBeGreaterThanOrEqual(15)
    expect(pack.length).toBeGreaterThan(120)
    expect(shapes.map((n) => n.concept)).toEqual(pack.map((c) => c.id))
    // As it comes out of the library: the concept's own name on it, its own colours and size.
    for (const node of shapes) {
      const concept = conceptById(node.concept)!
      expect(node.label, node.id).toBe(concept.label)
      if (node.kind !== 'zone') expect(node, node.id).toMatchObject(conceptLook(concept, CLASSIC_THEME))
    }
  })

  it('heads each section with its name, as a text shape above the first of its concepts', () => {
    expect(headings.map((n) => n.label)).toEqual([...FACTORY_SECTIONS])
    for (const heading of headings) {
      const section = shapes.filter((n) => conceptById(n.concept)!.group === heading.label)
      expect(section.length, heading.label).toBeGreaterThan(0)
      // Above its section, starting at the left edge of the first cell, and larger than the names of the shapes.
      for (const node of section) expect(node.position.z, node.id).toBeGreaterThan(heading.position.z)
      const left = Math.min(...section.map((n) => n.position.x))
      expect(heading.position.x - heading.size.width / 2, heading.label).toBe(left - 110)
      expect(heading.style.fontSize).toBeGreaterThanOrEqual(36)
    }
  })

  it('lays the sections out as a grid: five to a row, in three columns of about the same height', () => {
    const columns = new Map<number, NodeItem[]>()
    for (const heading of headings) {
      const x = heading.position.x - heading.size.width / 2
      columns.set(x, [...(columns.get(x) ?? []), heading])
    }
    expect(columns.size).toBe(3)
    for (const heading of headings) {
      const section = shapes.filter((n) => conceptById(n.concept)!.group === heading.label)
      const rows = new Map<number, number[]>()
      for (const node of section) rows.set(node.position.z, [...(rows.get(node.position.z) ?? []), node.position.x])
      for (const xs of rows.values()) {
        expect(xs.length).toBeLessThanOrEqual(5)
        xs.forEach((x, i) => expect(x - xs[0], heading.label).toBe(i * 220))
      }
      const depths = [...rows.keys()].sort((a, b) => a - b)
      for (let i = 1; i < depths.length; i++) expect(depths[i] - depths[i - 1], heading.label).toBe(200)
    }
    // No column is more than a section of four rows taller than another.
    const bottoms = [...columns.keys()].map((x) => {
      const inColumn = shapes.filter((n) => n.position.x >= x && n.position.x < x + 5 * 220)
      return Math.max(...inColumn.map((n) => n.position.z))
    })
    expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThanOrEqual(800)
  })

  it('re-skins the whole sheet with the shape theme, zones and headings aside', () => {
    const themed = load('factory-pack', TOKENS_THEME)
    const themedShapes = nodesOf(themed).filter((n) => n.kind !== 'text')
    expect(themedShapes.filter((n) => n.kind !== 'art').map((n) => n.kind)).toEqual(pack.filter((c) => c.kind === 'zone').map(() => 'zone'))
    expect(themedShapes.filter((n) => n.kind === 'art')).toHaveLength(pack.filter((c) => c.kind !== 'zone').length)
    expect(nodesOf(themed).filter((n) => n.kind === 'text').map((n) => n.label)).toEqual([...FACTORY_SECTIONS])
    // Same sheet, same places.
    expect(nodesOf(themed).map((n) => [n.id, n.position])).toEqual(nodesOf(doc).map((n) => [n.id, n.position]))
  })
})

describe('diagram for testing artwork', () => {
  const doc = load('art-test')
  const canonical = doc.nodes.n_robot.artSvg!

  it('art-test: shapes made of their own artwork, the robot from src/art/testing', () => {
    expect(doc.name).toBe('Artwork test')
    const own = nodesOf(doc).filter((n) => n.artSvg)
    expect(own.map((n) => n.id)).toEqual(['n_robot', 'n_big_robot', 'n_small_robot', 'n_wide_robot', 'n_blue_robot', 'n_lifted_robot'])
    for (const node of own) {
      expect(node).toMatchObject({ kind: 'art', artSvg: canonical })
      expect(node.art).toBeUndefined()
      expect(node.concept).toBeUndefined()
      expect(artworkFor(node)).not.toBeNull()
    }
    // The same picture as the file, in the form the app writes artwork in (so it survives a save unchanged).
    expect(artworkFor({ artSvg: canonical })).toEqual(artworkFor({ artSvg: robot }))
    expect(doc.nodes.n_plain.kind).toBe('roundedBox')
  })

  it('art-test: different sizes, rotations, a lift and a colour of its own', () => {
    expect(doc.nodes.n_robot).toMatchObject({ size: { width: 96, depth: 96, height: 24 }, rotation: 0, lift: 0 })
    expect(doc.nodes.n_robot.style.fill).toBe('#2fc55e')
    expect(doc.nodes.n_big_robot.size).toEqual({ width: 192, depth: 192, height: 40 })
    expect(doc.nodes.n_small_robot).toMatchObject({ size: { width: 48, depth: 48, height: 12 }, rotation: 45 })
    expect(doc.nodes.n_wide_robot).toMatchObject({ size: { width: 180, depth: 96, height: 24 }, rotation: 90 })
    expect(doc.nodes.n_blue_robot.style.fill).toBe('#45b6ff')
    expect(doc.nodes.n_lifted_robot).toMatchObject({ lift: 60, rotation: -30 })
    expect(new Set(nodesOf(doc).filter((n) => n.artSvg).map((n) => n.rotation)).size).toBeGreaterThanOrEqual(4)
  })

  it('art-test: two layers, connectors of every routing between and across them, one diagram inside', () => {
    expect(doc.layers.map((l) => l.name)).toEqual(['Floor', 'Deck'])
    expect(doc.groundLayerId).toBe('l_floor')
    expect(new Set(edgesOf(doc).map((e) => e.routing))).toEqual(new Set(['orthogonal', 'straight', 'curved']))
    const crossing = edgesOf(doc).filter((e) => doc.nodes[e.source.nodeId].layerId !== doc.nodes[e.target.nodeId].layerId)
    expect(crossing.map((e) => e.id)).toEqual(['e_robot_to_blue_robot', 'e_lifted_robot_to_big_robot'])
    expect(nodesOf(doc).filter((n) => n.explodesTo).map((n) => [n.id, n.explodesTo])).toEqual([['n_big_robot', 'g_inside_robot']])
    const inside = loadDiagram('art-test', 'g_inside_robot')
    expect(inside.name).toBe('Inside the robot')
    expect(nodesOf(inside).map((n) => [n.id, n.kind])).toEqual([
      ['n_inside_robot_battery', 'cylinder'],
      ['n_inside_robot_head', 'art'],
      ['n_inside_robot_arm', 'art'],
    ])
    expect(edgesOf(inside)).toHaveLength(2)
    // The router draws every connector, whatever the outline of the artwork it has to reach.
    expect(getRoutes(doc).size).toBe(edgesOf(doc).length)
    expect(getRoutes(inside).size).toBe(2)
  })

  it('art-test: looks the same in every shape theme, because the artwork travels in the shapes', () => {
    for (const theme of ARTWORK_THEMES) {
      const themed = load('art-test', theme)
      expect(themed.nodes).toEqual(doc.nodes)
      expect(themed.diagrams).toEqual(doc.diagrams)
    }
  })
})
