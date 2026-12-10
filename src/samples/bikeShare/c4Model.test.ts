import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME, shapeThemes } from '../../art/registry'
import { conceptById } from '../../model/defaults'
import { explanationOf, wordsOf } from '../../model/explanation'
import { footprintBounds } from '../../model/geometry'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, DiagramContent, NodeItem } from '../../model/types'
import { flowShape } from '../quality'
import { registerTestThemes } from '../testThemes'
import { c4Model } from './c4Model'
import { threatsAndFixes } from './threats'

/**
 * The shape themes every example is checked in, as samples.test.ts lists them: the classic shapes, the two
 * awkward themes made up for the tests, and every built-in theme. Registered before a drawing is built.
 */
registerTestThemes()
const THEMES = [CLASSIC_THEME, ...shapeThemes().map((theme) => theme.id).filter((id) => id !== CLASSIC_THEME)]

const doc = (theme: string = CLASSIC_THEME): ArchDocument => c4Model(theme)

/** The three levels by the name a row calls them: the main diagram, and the two diagrams inside a shape by their ids. */
const LEVELS = { context: null, containers: 'g_containers', components: 'g_components' } as const
type Level = keyof typeof LEVELS

const level = (drawing: ArchDocument, which: Level): DiagramContent => (LEVELS[which] === null ? drawing : (drawing.diagrams?.[LEVELS[which]] as DiagramContent))
const shapes = (drawing: ArchDocument, which: Level): NodeItem[] => Object.values(level(drawing, which).nodes)
/** The first line of a shape's name: what the thing is called. */
const called = (node: NodeItem): string => node.label.split('\n')[0]
/** A level's shapes as a row says them: each name with the C4 shape it is drawn with. */
const drawn = (drawing: ArchDocument, which: Level): string[][] => shapes(drawing, which).map((node) => [called(node), node.concept ?? ''])
/** A level's lines as a row says them: from, to, and the words on the line as one line. */
const lines = (drawing: ArchDocument, which: Level): string[][] => {
  const { nodes, edges } = level(drawing, which)
  return Object.values(edges).map((edge) => [called(nodes[edge.source.nodeId]), called(nodes[edge.target.nodeId]), (edge.label ?? '').replace('\n', ' ')])
}
/** A level as its own drawing, as the checks of a flow read one. */
const alone = (drawing: ArchDocument, which: Level): ArchDocument => ({ ...drawing, ...level(drawing, which) })

/** What the second line of a box says, by the C4 shape the box is drawn with. */
const SECOND_LINE: Readonly<Record<string, RegExp>> = {
  'c4-person': /^\[Person\]$/,
  'c4-software-system': /^\[Software system\]$/,
  'c4-external-system': /^\[Software system\]$/,
  'c4-container': /^\[Container: [^\]]+\]$/,
  'c4-database': /^\[Container: [^\]]+\]$/,
  'c4-queue': /^\[Container: [^\]]+\]$/,
  'c4-component': /^\[Component\]$/,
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

  it('opens the bike share into its seven containers, a database and a message queue among them, in the diagram inside it', () => {
    const drawing = doc()
    const system = shapes(drawing, 'context').find((node) => called(node) === 'Bike share')
    expect(system?.explodesTo).toBe(LEVELS.containers)
    expect(drawing.diagrams?.[LEVELS.containers].name).toBe('Containers of the bike share')
    expect(level(drawing, 'containers').layers.map((layer) => layer.name)).toEqual(['Containers'])
    expect(drawn(drawing, 'containers')).toEqual([
      ["Rider's app", 'c4-container'],
      ['Workshop page', 'c4-container'],
      ['Dock', 'c4-container'],
      ['Gateway', 'c4-container'],
      ['Dock events', 'c4-queue'],
      ['Rentals', 'c4-container'],
      ['Rentals database', 'c4-database'],
    ])
    expect(lines(drawing, 'containers')).toEqual([
      ["Rider's app", 'Gateway', 'Asks for a bike [JSON/HTTPS]'],
      ['Workshop page', 'Gateway', 'Lists broken bikes [JSON/HTTPS]'],
      ['Dock', 'Gateway', 'Reports each bike [JSON/HTTPS]'],
      ['Gateway', 'Rentals', 'Passes on each request [JSON/HTTPS]'],
      ['Gateway', 'Dock events', 'Queues each report [AMQP]'],
      ['Dock events', 'Rentals', 'Delivers each report [AMQP]'],
      ['Rentals', 'Rentals database', 'Reads and writes [SQL]'],
    ])
  })

  it('opens the rentals container into its four components, in the diagram inside it, and no shape opens any further', () => {
    const drawing = doc()
    const rentals = shapes(drawing, 'containers').find((node) => called(node) === 'Rentals')
    expect(rentals?.explodesTo).toBe(LEVELS.components)
    expect(drawing.diagrams?.[LEVELS.components].name).toBe('Components of Rentals')
    expect(level(drawing, 'components').layers.map((layer) => layer.name)).toEqual(['Components'])
    expect(drawn(drawing, 'components')).toEqual([
      ['Unlocking', 'c4-component'],
      ['Dock reports', 'c4-component'],
      ['Rides', 'c4-component'],
      ['Payments', 'c4-component'],
    ])
    expect(lines(drawing, 'components')).toEqual([
      ['Unlocking', 'Rides', 'Starts a ride'],
      ['Dock reports', 'Rides', 'Ends a ride'],
      ['Rides', 'Payments', 'Charges the ride'],
    ])
    const opening = (Object.keys(LEVELS) as Level[]).flatMap((which) => shapes(drawing, which).filter((node) => node.explodesTo).map(called))
    expect(opening).toEqual(['Bike share', 'Rentals'])
    expect(Object.keys(drawing.diagrams ?? {})).toEqual([LEVELS.containers, LEVELS.components])
  })

  it('ends each line of the context at its container one level down, and each line of the rentals container at its component', () => {
    const drawing = doc()
    /** Each end that says a shape one level down: the two shapes of its line, and the shape inside that it goes in at or comes out of. */
    const ways = (which: Level, inside: Level): string[][] => {
      const { nodes, edges } = level(drawing, which)
      const within = level(drawing, inside).nodes
      return Object.values(edges).flatMap((edge) =>
        [edge.source, edge.target].flatMap((end) => (end.inside ? [[called(nodes[edge.source.nodeId]), called(nodes[edge.target.nodeId]), end === edge.target ? 'goes in at' : 'comes out of', called(within[end.inside])]] : [])),
      )
    }
    expect(ways('context', 'containers')).toEqual([
      ['Rider', 'Bike share', 'goes in at', "Rider's app"],
      ['Mechanic', 'Bike share', 'goes in at', 'Workshop page'],
      ['Bike share', 'Payment provider', 'comes out of', 'Rentals'],
      ['Bike share', 'Map service', 'comes out of', "Rider's app"],
    ])
    expect(ways('containers', 'components')).toEqual([
      ['Gateway', 'Rentals', 'goes in at', 'Unlocking'],
      ['Dock events', 'Rentals', 'goes in at', 'Dock reports'],
      ['Rentals', 'Rentals database', 'comes out of', 'Rides'],
    ])
  })

  it('leaves each of those shapes free on the side its line comes by, north or south, as the line has it one level up: no other shape of its level stands there', () => {
    const drawing = doc()
    const blocked: string[] = []
    for (const [which, inside] of [['context', 'containers'], ['containers', 'components']] as const) {
      const within = level(drawing, inside).nodes
      for (const edge of Object.values(level(drawing, which).edges)) {
        for (const end of [edge.source, edge.target]) {
          if (!end.inside) continue
          expect(['n', 's'], edge.id).toContain(end.side)
          const [at, mine] = [within[end.inside], footprintBounds(within[end.inside])]
          for (const other of Object.values(within)) {
            const theirs = footprintBounds(other)
            const beside = theirs.minX < mine.maxX && theirs.maxX > mine.minX
            const beyond = end.side === 'n' ? other.position.z < at.position.z : other.position.z > at.position.z
            if (beside && beyond) blocked.push(`${called(other)} stands ${end.side} of ${called(at)}`)
          }
        }
      }
    }
    expect(blocked).toEqual([])
  })

  it('words every box as C4 does, with a shape of the pack “C4 model”: the name on the first line, and on the second its kind in square brackets, with the technology after a colon on a container', () => {
    const drawing = doc()
    for (const which of Object.keys(LEVELS) as Level[]) {
      for (const node of shapes(drawing, which)) {
        expect(conceptById(node.concept ?? '')?.name, node.label).toMatch(/^C4 /)
        const [first, second, ...more] = node.label.split('\n')
        expect(first, node.label).toMatch(/^[A-Z][A-Za-z' ]+$/)
        expect(second, node.label).toMatch(SECOND_LINE[node.concept ?? ''])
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

  it('explains every shape in one or two sentences, and says of the two shapes that open what is inside them', () => {
    const drawing = doc()
    const said = (node: NodeItem): string => wordsOf(explanationOf(drawing, node.explainedBy)?.blocks ?? [])
    for (const which of Object.keys(LEVELS) as Level[]) {
      for (const node of shapes(drawing, which)) expect(said(node), node.label).toMatch(/^[A-Z][^.]+\.( [A-Z][^.]+\.)?$/)
    }
    const opens = (which: Level, name: string): string => said(shapes(drawing, which).find((node) => called(node) === name) as NodeItem)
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

  it('stays the plain C4 outline: every shape is drawn as its own kind, with no picture', () => {
    const plain = doc(CLASSIC_THEME)
    const themed = doc(theme)
    for (const which of Object.keys(LEVELS) as Level[]) {
      expect(shapes(themed, which).map((node) => [node.label, node.kind, node.size, node.art]), which).toEqual(shapes(plain, which).map((node) => [node.label, node.kind, node.size, undefined]))
    }
  })

  it.each([
    { which: 'context', sources: ['Rider', 'Mechanic'], sinks: ['Payment provider', 'Map service'] },
    { which: 'containers', sources: ["Rider's app", 'Workshop page', 'Dock'], sinks: ['Rentals database'] },
    { which: 'components', sources: ['Unlocking', 'Dock reports'], sinks: ['Payments'] },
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
