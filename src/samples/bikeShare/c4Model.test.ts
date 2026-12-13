import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { conceptById, conceptLook } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { explanationOf, wordsOf } from '../../model/explanation'
import { footprintBounds } from '../../model/geometry'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, DiagramContent, NodeItem } from '../../model/types'
import { layerTint } from '../palette'
import { flowShape } from '../quality'
import { themesUnderTest } from '../testThemes'
import { c4Model } from './c4Model'
import { CAST, standingFree } from './cast'
import type { ContainerKey } from './cast'
import { INSIDES } from './insides'
import { threatsAndFixes } from './threats'

const THEMES = themesUnderTest()
const KEYS = Object.keys(CAST) as ContainerKey[]

const doc = (theme: string = CLASSIC_THEME): ArchDocument => c4Model(theme)

/** The three levels by the name a row calls them: the main diagram, and the two diagrams inside a shape by their ids. */
const LEVELS = { context: null, containers: 'g_containers', components: 'g_components' } as const
type Level = keyof typeof LEVELS

const level = (drawing: ArchDocument, which: Level): DiagramContent => (LEVELS[which] === null ? drawing : (drawing.diagrams?.[LEVELS[which]] as DiagramContent))
const shapes = (drawing: ArchDocument, which: Level): NodeItem[] => Object.values(level(drawing, which).nodes)
/** The diagram that holds a shape: the main one, or one inside a shape. */
const sheetOf = (drawing: ArchDocument, id: string): DiagramContent => [drawing, ...(Object.values(drawing.diagrams ?? {}) as DiagramContent[])].find((sheet) => id in sheet.nodes) as DiagramContent
/** The first line of a shape's name: what the thing is called. */
const called = (node: NodeItem): string => node.label.split('\n')[0]
/** A level's shapes as a row says them: each name with the C4 shape it is drawn with. */
const drawn = (drawing: ArchDocument, which: Level): string[][] => shapes(drawing, which).map((node) => [called(node), node.concept ?? ''])
/** A level's lines as a row says them: from, to, and the words on the line as one line. */
const lines = (drawing: ArchDocument, which: Level): string[][] => {
  const { nodes, edges } = level(drawing, which)
  return Object.values(edges).map((edge) => [called(nodes[edge.source.nodeId]), called(nodes[edge.target.nodeId]), (edge.label ?? '').replace('\n', ' ')])
}
/** What a person reads who asks about a shape. */
const said = (drawing: ArchDocument, node: NodeItem): string => wordsOf(explanationOf(drawing, node.explainedBy)?.blocks ?? [])
/** A level as its own drawing, as the checks of a flow read one. */
const alone = (drawing: ArchDocument, which: Level): ArchDocument => ({ ...drawing, ...level(drawing, which) })

/** The C4 shape that says how a box is worded: the shape it is drawn with, or for a container the C4 shape that the cast has for it. */
const c4ShapeOf = (node: NodeItem): string => Object.values(CAST).find((container) => container.label === node.label)?.concept ?? node.concept ?? ''
/** How a shape is drawn: its words, its outline or its picture, and its size. */
const look = (node: NodeItem): unknown[] => [node.label, node.kind, node.art, node.size]

/** What the second line of a box says, by the C4 shape that says how the box is worded. */
const SECOND_LINE: Readonly<Record<string, RegExp>> = {
  'c4-person': /^\[Person\]$/,
  'c4-software-system': /^\[Software system\]$/,
  'c4-external-system': /^\[Software system\]$/,
  'c4-container': /^\[Container: [^\]]+\]$/,
  'c4-database': /^\[Container: [^\]]+\]$/,
  'c4-queue': /^\[Container: [^\]]+\]$/,
  'c4-component': /^\[Component: [^\]]+\]$/,
}

describe('a bike share in three levels', () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    const drawing = doc()
    expect(drawing.name).toBe('A bike share in three levels')
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('draws the system context on the main diagram: two people, the bike share as one software system and two systems outside it', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['System context'])
    expect(drawn(drawing, 'context')).toEqual([
      ['Rider', 'c4-person'],
      ['Mechanic', 'c4-person'],
      ['Bike share', 'c4-software-system'],
      ['Payment provider', 'c4-external-system'],
      ['Map service', 'c4-external-system'],
    ])
    expect(lines(drawing, 'context')).toEqual([
      ['Rider', 'Bike share', 'Rents and returns bikes'],
      ['Mechanic', 'Bike share', 'Finds bikes to repair'],
      ['Bike share', 'Payment provider', 'Charges each ride'],
      ['Bike share', 'Map service', 'Gets the street map'],
    ])
  })

  it('stands the containers on two layers: on the ground, blue, "In the cloud" with the five that run in the cloud region, and over it, green, "On devices" with the three that run on a device', () => {
    const { layers, nodes, groundLayerId } = level(doc(), 'containers')
    const on = (layer: string) => Object.values(nodes).filter((node) => node.layerId === layer).map(called)
    expect(layers.map((layer) => [layer.name, layer.color, layer.id === groundLayerId, on(layer.id)])).toEqual([
      ['In the cloud', layerTint('blue'), true, ['Gateway', 'Dock events', 'Rentals', 'Payments', 'Rentals database']],
      ['On devices', layerTint('green'), false, ["Rider's app", 'Workshop page', 'Dock']],
    ])
  })

  it('opens the bike share into its eight containers in the diagram inside it, on two layers: seven as the shape of their kind, the dock as a C4 container', () => {
    const drawing = doc()
    const system = shapes(drawing, 'context').find((node) => called(node) === 'Bike share')
    expect(system?.explodesTo).toBe(LEVELS.containers)
    expect(drawing.diagrams?.[LEVELS.containers].name).toBe('Containers of the bike share')
    expect(level(drawing, 'containers').layers.map((layer) => layer.name)).toEqual(['In the cloud', 'On devices'])
    expect(drawn(drawing, 'containers')).toEqual([
      ["Rider's app", 'client'],
      ['Workshop page', 'client'],
      ['Dock', 'c4-container'],
      ['Gateway', 'gateway'],
      ['Dock events', 'queue'],
      ['Rentals', 'service'],
      ['Payments', 'service'],
      ['Rentals database', 'database'],
    ])
    expect(lines(drawing, 'containers')).toEqual([
      ["Rider's app", 'Gateway', 'Asks for a bike [JSON/HTTPS]'],
      ['Workshop page', 'Gateway', 'Gets broken bikes [JSON/HTTPS]'],
      ['Dock', 'Gateway', 'Sends each report [JSON/HTTPS]'],
      ['Gateway', 'Rentals', 'Passes on each request [JSON/HTTPS]'],
      ['Gateway', 'Dock events', 'Queues each report [AMQP]'],
      ['Dock events', 'Rentals', 'Delivers each report [AMQP]'],
      ['Rentals', 'Rentals database', 'Reads and writes [SQL]'],
      ['Rentals', 'Payments', 'Asks for each charge [JSON/HTTPS]'],
    ])
  })

  it('names what each container is made with on its second line: Flutter, React, C, Go, RabbitMQ, Java, Java and MySQL', () => {
    expect(shapes(doc(), 'containers').map((node) => node.label.split('\n')[1])).toEqual([
      '[Container: Flutter]',
      '[Container: React]',
      '[Container: C]',
      '[Container: Go]',
      '[Container: RabbitMQ]',
      '[Container: Java]',
      '[Container: Java]',
      '[Container: MySQL]',
    ])
  })

  it('draws every container as the cast of the bike share has it: the shape of its kind, its words and what it does', () => {
    const drawing = doc()
    const does = (node: NodeItem): string => said(drawing, node).replace(/ Open it to see [^.]+\.$/, '')
    expect(shapes(drawing, 'containers').map((node) => [node.concept, node.label, does(node)])).toEqual(KEYS.map((key) => [standingFree(key).concept, CAST[key].label, CAST[key].says]))
  })

  it('opens the rentals container into its five components, in the diagram inside it', () => {
    const drawing = doc()
    const rentals = shapes(drawing, 'containers').find((node) => called(node) === 'Rentals')
    expect(rentals?.explodesTo).toBe(LEVELS.components)
    expect(drawing.diagrams?.[LEVELS.components].name).toBe('Components of Rentals')
    expect(level(drawing, 'components').layers.map((layer) => layer.name)).toEqual(['Components'])
    expect(drawn(drawing, 'components')).toEqual([
      ['Unlocking', 'c4-component'],
      ['Dock reports', 'c4-component'],
      ['Rides', 'c4-component'],
      ['Fares', 'c4-component'],
      ['Fleet', 'c4-component'],
    ])
    expect(lines(drawing, 'components')).toEqual([
      ['Unlocking', 'Rides', 'Starts a ride'],
      ['Dock reports', 'Rides', 'Ends a ride'],
      ['Rides', 'Fares', 'Asks for the fare'],
      ['Dock reports', 'Fleet', 'Updates bikes and docks'],
    ])
    expect(Object.values(level(drawing, 'components').edges).flatMap((edge) => [edge.source.side, edge.target.side])).not.toContain('s')
  })

  it('opens each diagram of the list by the shapes that its row names, under the name of its row, and no other shape opens', () => {
    const drawing = doc()
    const inside = Object.entries(drawing.diagrams ?? {})
    expect(inside.map(([id, diagram]) => [id, diagram.name])).toEqual(INSIDES.map((row) => [`g_${row.key}`, row.name]))
    /** Every sheet with what the ids of its shapes begin with before their keys: the main diagram, then each diagram inside. */
    const sheets: Array<[string, DiagramContent]> = [['n_', drawing], ...inside.map(([id, diagram]): [string, DiagramContent] => [`n_${id.slice('g_'.length)}_`, diagram])]
    const opening = sheets.flatMap(([prefix, sheet]) => Object.values(sheet.nodes).flatMap((node) => (node.explodesTo ? [[node.id.slice(prefix.length), node.explodesTo]] : [])))
    expect(opening.sort()).toEqual(INSIDES.flatMap((row) => row.opens.map((shape) => [shape, `g_${row.key}`])).sort())
  })

  it('ends each line of the context at its container one level down, and each line between two containers that says a component at that component', () => {
    const drawing = doc()
    /** Each end that says a shape one level down: the two shapes of its line, and the shape inside that it goes in at or comes out of. */
    const ways = (which: Level): string[][] => {
      const { nodes, edges } = level(drawing, which)
      return Object.values(edges).flatMap((edge) =>
        [edge.source, edge.target].flatMap((end) => (end.inside ? [[called(nodes[edge.source.nodeId]), called(nodes[edge.target.nodeId]), end === edge.target ? 'goes in at' : 'comes out of', called(sheetOf(drawing, end.inside).nodes[end.inside])]] : [])),
      )
    }
    expect(ways('context')).toEqual([
      ['Rider', 'Bike share', 'goes in at', "Rider's app"],
      ['Mechanic', 'Bike share', 'goes in at', 'Workshop page'],
      ['Bike share', 'Payment provider', 'comes out of', 'Payments'],
      ['Bike share', 'Payment provider', 'goes in at', 'Payments'],
      ['Bike share', 'Map service', 'comes out of', "Rider's app"],
    ])
    expect(ways('containers')).toEqual([
      ['Dock', 'Gateway', 'comes out of', 'Report sender'],
      ['Gateway', 'Rentals', 'goes in at', 'Unlocking'],
      ['Dock events', 'Rentals', 'goes in at', 'Dock reports'],
      ['Rentals', 'Rentals database', 'comes out of', 'Rides'],
      ['Rentals', 'Rentals database', 'goes in at', 'Rides'],
      ['Rentals', 'Payments', 'comes out of', 'Rides'],
      ['Rentals', 'Payments', 'goes in at', 'Charges'],
    ])
  })

  it('leaves each of those shapes free on the side its line comes by, as the line has it one level up: no other shape of its diagram stands there', () => {
    const drawing = doc()
    const blocked: string[] = []
    for (const which of ['context', 'containers'] as const) {
      for (const edge of Object.values(level(drawing, which).edges)) {
        for (const end of [edge.source, edge.target]) {
          if (!end.inside) continue
          expect(['n', 's', 'e', 'w'], edge.id).toContain(end.side)
          const within = sheetOf(drawing, end.inside).nodes
          const [at, mine] = [within[end.inside], footprintBounds(within[end.inside])]
          const across = end.side === 'n' || end.side === 's'
          for (const other of Object.values(within)) {
            const theirs = footprintBounds(other)
            const beside = across ? theirs.minX < mine.maxX && theirs.maxX > mine.minX : theirs.minZ < mine.maxZ && theirs.maxZ > mine.minZ
            const beyond = { n: other.position.z < at.position.z, s: other.position.z > at.position.z, w: other.position.x < at.position.x, e: other.position.x > at.position.x }[end.side as 'n' | 's' | 'e' | 'w']
            if (beside && beyond) blocked.push(`${called(other)} stands ${end.side} of ${called(at)}`)
          }
        }
      }
    }
    expect(blocked).toEqual([])
  })

  it('words every box as C4 does: the name on the first line, and on the second its kind in square brackets, with the technology after a colon on a container; every shape is one of the pack “C4 model” but a container that wears the shape of its kind', () => {
    const drawing = doc()
    for (const which of Object.keys(LEVELS) as Level[]) {
      for (const node of shapes(drawing, which)) {
        expect(conceptById(c4ShapeOf(node))?.name, node.label).toMatch(/^C4 /)
        const [first, second, ...more] = node.label.split('\n')
        expect(first, node.label).toMatch(/^[A-Z][A-Za-z' ]+$/)
        expect(second, node.label).toMatch(SECOND_LINE[c4ShapeOf(node)])
        expect(more, node.label).toEqual([])
      }
    }
  })

  it('says on every line what goes over it in a few words that begin with a verb, and between two containers how, on a second line in square brackets', () => {
    const drawing = doc()
    for (const which of Object.keys(LEVELS) as Level[]) {
      for (const edge of Object.values(level(drawing, which).edges)) {
        const [what, how, ...more] = (edge.label ?? '').split('\n')
        expect(what, edge.id).toMatch(/^[A-Z][a-z]+s( [a-z]+){1,3}$/)
        expect(how, edge.id).toEqual(which === 'containers' ? expect.stringMatching(/^\[[A-Z/]+\]$/) : undefined)
        expect(more, edge.id).toEqual([])
        expect([edge.style.dash, edge.phase, edge.until], edge.id).toEqual(['solid', undefined, undefined])
      }
    }
  })

  it('explains every shape in one or two sentences, and ends the explanation of each shape that opens with the sentence of its row in the list: the bike share its containers, the rentals service its components', () => {
    const drawing = doc()
    for (const which of Object.keys(LEVELS) as Level[]) {
      for (const node of shapes(drawing, which)) expect(said(drawing, node), node.label).toMatch(/^[A-Z][^.]+\.( [A-Z][^.]+\.)?$/)
    }
    for (const sheet of [drawing, ...Object.values(drawing.diagrams ?? {})]) {
      for (const node of Object.values(sheet.nodes)) {
        const row = INSIDES.find((one) => `g_${one.key}` === node.explodesTo)
        expect(said(drawing, node).match(/ (Open it to see [^.]+\.)$/)?.[1], node.label).toBe(row?.opensWith)
      }
    }
    const opens = (which: Level, name: string): string => said(drawing, shapes(drawing, which).find((node) => called(node) === name) as NodeItem)
    expect(opens('context', 'Bike share')).toMatch(/ Open it to see its containers\.$/)
    expect(opens('containers', 'Rentals')).toMatch(/ Open it to see its components\.$/)
  })

  it('keeps the names of the older bike share example where the same thing is meant: Rider, Rider’s app, Dock, Gateway, Rentals and Rentals database', () => {
    const drawing = doc()
    const mine = (Object.keys(LEVELS) as Level[]).flatMap((which) => shapes(drawing, which).map(called))
    const older = Object.values(threatsAndFixes().nodes).map((node) => node.label)
    const shared = ['Rider', "Rider's app", 'Dock', 'Gateway', 'Rentals', 'Rentals database']
    expect(shared.filter((name) => mine.includes(name) && older.includes(name))).toEqual(shared)
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('a bike share in three levels, in the %s theme', (theme) => {
  it('leaves the check of a drawing nothing to say: no two lines read as one, and no label is hidden', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('draws the context and the components as their plain C4 outline, the dock too, and each other container as the set draws the shape of its kind', () => {
    const plain = doc(CLASSIC_THEME)
    const themed = doc(theme)
    for (const which of ['context', 'components'] as const) {
      expect(shapes(themed, which).map(look), which).toEqual(shapes(plain, which).map((node) => [node.label, node.kind, undefined, node.size]))
    }
    const inTheSet = KEYS.map((key) => conceptLook(conceptById(standingFree(key).concept) as ConceptSpec, theme))
    expect(shapes(themed, 'containers').map((node) => [node.label, node.kind, node.art])).toEqual(KEYS.map((key, at) => [CAST[key].label, inTheSet[at].kind, inTheSet[at].art]))
  })

  it('draws a container the same on every sheet on which it stands free of a machine: the containers, the two tasks, the messages and the two systems that others build', () => {
    const drawing = doc(theme)
    const amongContainers = new Map(shapes(drawing, 'containers').map((node) => [node.label, look(node)]))
    for (const sheet of ['g_p_rider', 'g_p_mechanic', 'g_m_dock_events', 'g_x_payments', 'g_x_maps']) {
      const ours = Object.values(drawing.diagrams?.[sheet]?.nodes ?? {}).filter((node) => amongContainers.has(node.label))
      expect(ours.length, sheet).toBeGreaterThan(0)
      expect(ours.map(look), sheet).toEqual(ours.map((node) => amongContainers.get(node.label)))
    }
  })

  it.each([
    { which: 'context', sources: ['Rider', 'Mechanic'], sinks: ['Payment provider', 'Map service'] },
    { which: 'containers', sources: ["Rider's app", 'Workshop page', 'Dock'], sinks: ['Payments', 'Rentals database'] },
    { which: 'components', sources: ['Unlocking', 'Dock reports'], sinks: ['Fares', 'Fleet'] },
  ] as const)('has a data flow on the level of the $which that starts at $sources, ends at $sinks and strands nothing on the way', ({ which, sources, sinks }) => {
    const drawing = doc(theme)
    const flow = flowShape(alone(drawing, which))
    expect(flow.sources.map(called)).toEqual(sources)
    expect(flow.sinks.map(called)).toEqual(sinks)
    const ends = new Set(flow.sinks.map((node) => node.id))
    for (const reached of flow.reachable) {
      if (!ends.has(reached)) expect(flow.outgoing.get(reached)?.length ?? 0, `${reached} passes packets on`).toBeGreaterThan(0)
    }
    expect(flow.reachable.size).toBe(shapes(drawing, which).length)
  })
})
