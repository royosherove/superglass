import { describe, expect, it } from 'vitest'
import { zoneOfNode } from '../../model/factory'
import type { ArchDocument, NodeItem } from '../../model/types'
import { parseDocument } from '../../model/validate'
import type { Drawn } from '../laid'
import { IMPORT_LIMITS } from '../limits'
import { C4_MACRO_NAMES, c4Macro } from '../plantuml/c4Macros'
import { importer as plantuml } from '../plantuml'
import { importer } from './index'
import { C4_WORDS } from './kinds'
import { MERMAID_LIMITS } from './limits'
import { drawnOf } from './read'
import { braced, bytesOf, c4Diagram, called, many } from './testing/text'

const walked = (lines: readonly string[], header?: string) => drawnOf(bytesOf(c4Diagram(lines, header)))

type Head = NonNullable<Drawn['connectors'][number]['style']>['arrowEnd']

/** What a C4 diagram of these lines draws: each shape by its concept, or by its kind where it has none, and the count of each kind that was left out. */
function read(lines: readonly string[], header?: string) {
  const out = walked(lines, header)
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  const { shapes, zones, connectors, direction } = out.drawn
  const name = (end: (typeof connectors)[number]['from']): string => ('shape' in end ? shapes[end.shape].label : `zone ${end.zone}`)
  return {
    shapes: shapes.map(({ kind, concept, label, zone }) => (zone === undefined ? [concept ?? kind, label] : [concept ?? kind, label, zone])),
    zones,
    direction,
    ties: connectors.map(({ from, to, label, style }): [string, string, string, Head, Head] => [name(from), name(to), label ?? '', style?.arrowStart, style?.arrowEnd]),
    left: Object.fromEntries([...out.tally]),
  }
}

/** A made-up orchard: a person, a boundary with a container, a database and a queue, and two relations. */
const ORCHARD = [
  called('Person', 'picker', '"Picker"', '"Picks the fruit"'),
  ...braced(called('System_Boundary', 'farm', '"Orchard"'), [
    called('Container', 'press', '"Press"', '"Steel"', '"Presses the fruit"'),
    called('ContainerDb', 'cellar', '"Cellar"', '"Oak"'),
    called('ContainerQueue', 'crates', '"Crates"'),
  ]),
  called('Rel', 'picker', 'press', '"fills"', '"by hand"'),
  called('BiRel', 'press', 'cellar', '"stores"'),
]
const ORCHARD_DRAWN = {
  shapes: [
    ['c4-person', 'Picker\n[Person]\nPicks the fruit'],
    ['c4-container', 'Press\n[Container: Steel]\nPresses the fruit', 0],
    ['c4-database', 'Cellar\n[Container: Oak]', 0],
    ['c4-queue', 'Crates\n[Container]', 0],
  ],
  zones: [{ label: 'Orchard\n[Software system]', concept: 'c4-boundary' }],
  direction: 'down',
  ties: [['Picker\n[Person]\nPicks the fruit', 'Press\n[Container: Steel]\nPresses the fruit', 'fills\n[by hand]', 'none', 'arrow'], ['Press\n[Container: Steel]\nPresses the fruit', 'Cellar\n[Container: Oak]', 'stores', 'arrow', 'arrow']], // prettier-ignore
  left: {},
}

const firstLine = ({ label }: NodeItem): string => label.split('\n')[0]

/** The first line of each zone that a node stands in, the nearest first. */
function zonesAround(doc: ArchDocument, node: NodeItem): string[] {
  const zone = zoneOfNode(doc, node)
  return zone === null ? [] : [firstLine(zone), ...zonesAround(doc, zone)]
}

/** The nodes of what a reader opens: each by its concept, or its kind, with its words; and its connectors by the words of their ends, with their heads. */
async function opened(reader: typeof importer, text: string, fileName: string) {
  const out = await reader.read(bytesOf(text), fileName)
  if ('refused' in out) throw new Error(`refused: ${JSON.stringify(out.refused)}`)
  const { nodes, edges } = out.doc
  return {
    out,
    nodes: Object.values(nodes).map(({ concept, kind, label }) => [concept ?? kind, label]),
    concepts: Object.values(nodes).map(({ concept }) => concept),
    edges: Object.values(edges).map(({ source, target, style }) => [firstLine(nodes[source.nodeId]), firstLine(nodes[target.nodeId]), style.arrowStart, style.arrowEnd]),
    /** For each shape and zone the first line of each zone around it, the nearest first. */
    around: Object.values(nodes).map((node) => [firstLine(node), zonesAround(out.doc, node)]),
  }
}

describe('a Mermaid C4 diagram', () => {
  it.each(C4_WORDS)('draws under %s a person, a container, a database and a queue in a boundary as the shapes of the C4 model, with their words and two relations in the order of the file', (header) => {
    expect(read(ORCHARD, header)).toEqual(ORCHARD_DRAWN)
  })

  it.each(C4_WORDS)('opens under %s by the reader, as a diagram that reads back with no repair', async (header) => {
    const { out, concepts } = await opened(importer, c4Diagram(ORCHARD, header), 'orchard.mmd')
    expect(out.counts).toEqual({ parts: 1, shapes: 5, connectors: 2 })
    expect(out).toMatchObject({ leftOut: [], laidOut: true })
    expect(concepts).toEqual(['c4-person', 'c4-container', 'c4-database', 'c4-queue', 'c4-boundary'])
    expect(parseDocument(JSON.parse(JSON.stringify(out.doc))).repairs).toBe(0)
  })

  it.each(C4_MACRO_NAMES)('makes of a line of %s what the table of C4 names says of it', async (name) => {
    const macro = c4Macro(name)
    if (macro === undefined) throw new Error(`no macro: ${name}`)
    const keeper = called('Person', 'keeper', '"Keeper"')
    const kept = ['c4-person', 'Keeper\n[Person]']
    const none = { shapes: [kept], zones: [], ties: [] }
    switch (macro.makes) {
      case 'shape': {
        expect(read([keeper, called(name, 'hive', '"Hive"')])).toMatchObject({ shapes: [kept, [macro.concept, `Hive\n[${macro.kind}]`]], left: {} })
        expect((await opened(importer, c4Diagram([called(name, 'hive', '"Hive"')]), 'hives.mmd')).concepts).toEqual([macro.concept])
        break
      }
      case 'zone': {
        const words = macro.kind === undefined ? 'Hive' : `Hive\n[${macro.kind}]`
        expect(read([...braced(called(name, 'hive', '"Hive"'), [keeper])])).toMatchObject({ shapes: [[...kept, 0]], zones: [{ label: words, concept: macro.concept }], left: {} })
        expect((await opened(importer, c4Diagram(braced(called(name, 'hive', '"Hive"'), [keeper])), 'hives.mmd')).concepts).toEqual(['c4-person', macro.concept])
        break
      }
      case 'relation': {
        const ends = macro.places[0] === 'step' ? ['7', 'keeper', 'hive'] : ['keeper', 'hive']
        const heads = { second: ['none', 'arrow'], first: ['arrow', 'none'], both: ['arrow', 'arrow'] }[macro.head]
        expect(read([keeper, called(name, ...ends, '"tends"')])).toMatchObject({ shapes: [kept, ['box', 'hive']], ties: [['Keeper\n[Person]', 'hive', 'tends', ...heads]], left: {} })
        break
      }
      case 'look':
        expect(read([keeper, called(name, 'keeper', '$bgColor="grey"')])).toMatchObject({ ...none, left: { styles: 1 } })
        break
      case 'nothing':
        expect(read([keeper, called(name, 'keeper', 'hive')])).toMatchObject({ ...none, left: {} })
        break
      default:
        expect(read([keeper, called(name, 'keeper', '"Keeper"')])).toMatchObject({ ...none, left: { notRead: 1 } })
    }
  })

  it('draws of the same lines of calls what the reader of PlantUML draws of them: the same concepts, zones around the same shapes, ends and heads; the words are the same too', async () => {
    const lines = [
      ...ORCHARD,
      ...braced(called('Deployment_Node', 'shed', '"Shed"', '"Timber"'), braced(called('Boundary', 'loft', '"Loft"', '"dry"'), [called('Component_Ext', 'rack', '"Rack"', '$techn="Ash"')])),
      called('Rel_Back', 'rack', 'crates', '"dries"'),
      called('RelIndex', '3', 'cellar', 'cart', '"loads"'),
      called('System_Ext', 'market', '"Market"', '$descr="Buys the cider"'),
    ]
    const mermaid = await opened(importer, c4Diagram(lines, 'C4Container'), 'orchard.mmd')
    const other = await opened(plantuml, ['@startuml', ...lines, '@enduml', ''].join('\n'), 'orchard.puml')
    expect(mermaid.nodes).toEqual(other.nodes)
    expect(mermaid.edges).toEqual(other.edges)
    expect(mermaid.around).toEqual(other.around)
    expect(mermaid.around).toContainEqual(['Rack', ['Loft', 'Shed']])
    expect(mermaid.concepts).toEqual(['c4-person', 'c4-container', 'c4-database', 'c4-queue', 'c4-component', undefined, 'c4-external-system', 'c4-boundary', 'c4-deployment-node', 'c4-boundary'])
  })

  it('draws a boundary in a boundary in a deployment node as three zones in one another, and a shape after a closing brace in the zone around', () => {
    const out = read(braced(called('Deployment_Node', 'shed', '"Shed"', '"Timber"'), [...braced(called('Enterprise_Boundary', 'guild', '"Guild"'), [...braced(called('Boundary', 'loft', '"Loft"', '"dry"'), [called('Container', 'rack', '"Rack"')]), called('Container', 'ladder', '"Ladder"')]), called('Container', 'door', '"Door"')]))
    expect(out.zones).toEqual([{ label: 'Shed\n[Deployment node: Timber]', concept: 'c4-deployment-node' }, { label: 'Guild\n[Enterprise]', concept: 'c4-boundary', zone: 0 }, { label: 'Loft\n[dry]', concept: 'c4-boundary', zone: 1 }])
    expect(out.shapes).toEqual([['c4-container', 'Rack\n[Container]', 2], ['c4-container', 'Ladder\n[Container]', 1], ['c4-container', 'Door\n[Container]', 0]]) // prettier-ignore
    expect(out.left).toEqual({})
  })

  it('draws a boundary with no brace as a zone that holds nothing, and ends a relation that names a boundary on its zone', () => {
    const out = read([called('System_Boundary', 'farm', '"Orchard"'), called('Person', 'picker', '"Picker"'), called('Rel', 'picker', 'farm', '"walks"')])
    expect(out.shapes).toEqual([['c4-person', 'Picker\n[Person]']])
    expect(out.ties).toEqual([['Picker\n[Person]', 'zone 0', 'walks', 'none', 'arrow']])
  })

  it('points a relation back at its first end and a relation both ways at both, carries no number of a step, and gives an end that a later line declares the shape of that line', () => {
    const out = read([called('Rel_Back', 'press', 'cellar', '"draws"'), called('BiRel_R', 'press', 'cart', '"trades"'), called('RelIndex', '12', 'cart', 'cellar', '"loads"', '"crane"'), called('ContainerDb', 'cellar', '"Cellar"'), called('Person', 'press')])
    expect(out.shapes).toEqual([['c4-person', 'press\n[Person]'], ['c4-database', 'Cellar\n[Container]'], ['box', 'cart']]) // prettier-ignore
    expect(out.ties.map(([, , label, ...heads]) => [label, ...heads])).toEqual([['draws', 'arrow', 'none'], ['trades', 'arrow', 'arrow'], ['loads\n[crane]', 'none', 'arrow']]) // prettier-ignore
    expect(JSON.stringify(out)).not.toContain('12')
    expect(out.left).toEqual({})
  })

  it('makes the same alias written again the same shape with the words of its last line, where its first line stands', () => {
    const out = read([...braced(called('Boundary', 'loft', '"Loft"'), [called('Container', 'rack', '"Rack"')]), called('ContainerDb', 'rack', '"Dry rack"', '"Ash"'), called('Boundary', 'loft', '"Attic"')])
    expect(out).toMatchObject({ shapes: [['c4-database', 'Dry rack\n[Container: Ash]', 0]], zones: [{ label: 'Loft', concept: 'c4-boundary' }], left: {} })
  })

  it('counts a sprite and tags under styles and a link under links once a line, a look line under styles, the layout configuration as a hint, and keeps no word of them or of a title', () => {
    const out = read([
      'title The orchard in autumn',
      called('Person', 'picker', '"Picker"', '"Picks"', '"basket"', '"seasonal"'),
      called('Container', 'press', '"Press"', '$sprite="cog"', '$tags="steel"'),
      called('Container', 'cart', '"Cart"', '$tags="oak"', '$link="lane"'),
      called('Rel', 'picker', 'press', '"fills"', '"by hand"', '"each morning"'),
      called('UpdateElementStyle', 'picker', '$fontColor="red"'),
      called('UpdateRelStyle', 'picker', 'press', '$offsetY="-40"'),
      called('AddElementTag', '"seasonal"', '$bgColor="green"'),
      called('UpdateLayoutConfig', '$c4ShapeInRow="3"', '$c4BoundaryInRow="1"'),
    ])
    expect(out.shapes).toEqual([['c4-person', 'Picker\n[Person]\nPicks'], ['c4-container', 'Press\n[Container]'], ['c4-container', 'Cart\n[Container]']]) // prettier-ignore
    expect(out.ties).toEqual([['Picker\n[Person]\nPicks', 'Press\n[Container]', 'fills\n[by hand]', 'none', 'arrow']])
    expect(out.left).toEqual({ styles: 6, links: 1, layoutHints: 1 })
    for (const word of ['autumn', 'basket', 'seasonal', 'cog', 'steel', 'oak', 'lane', 'morning', 'red', '40', 'green']) expect(JSON.stringify([out.shapes, out.zones, out.ties])).not.toContain(word)
  })

  it('reads a bare argument and one in quotes the same, and parts nothing at a comma or a parenthesis inside quotes', () => {
    expect(read([called('Person', 'picker', 'Picker', 'Picks the fruit')]).shapes).toEqual(read([called('Person', '"picker"', '"Picker"', '"Picks the fruit"')]).shapes)
    expect(read([called('Container', 'press', '"Press, old (1 of 2)"', '"Steel), oiled"')]).shapes).toEqual([['c4-container', 'Press, old (1 of 2)\n[Container: Steel), oiled]']])
  })

  it('cleans each place by itself: a tag is taken off, a written line break breaks the line, and the alias is the name where the line says none', () => {
    const out = read([called('Container', 'press', '"<b>Press"', '"Steel<br/>oiled"', '"Presses</b>"'), called('Component', 'sieve')])
    expect(out.shapes).toEqual([['c4-container', 'Press\n[Container: Steel\noiled]\nPresses'], ['c4-component', 'sieve\n[Component]']])
  })

  it('changes nothing for blank lines, a comment and a directive between two calls, and reads past a description of the chart', () => {
    const spaced = ['', '%% the people', ORCHARD[0], '', '  %%{init: {"theme": "dark"}}%%', 'accTitle: The orchard', 'accDescr {', 'Who presses', 'what', '}', ...ORCHARD.slice(1).map((line) => `\t  ${line}  `), '']
    expect(read(spaced)).toEqual(ORCHARD_DRAWN)
    expect(read(ORCHARD.map((line) => `${line}\r`))).toEqual(ORCHARD_DRAWN)
  })

  it('reads a line with a colour after its call and counts it under styles, and reads past a semicolon and a comment after its call', () => {
    const out = read([`${called('Person', 'picker', '"Picker"')} #red`, `${called('Container', 'press', '"Press"')};`, `${called('Container', 'cart', '"Cart"')} ' with two wheels`, `${called('Container', 'sieve', '"Sieve"')} /' fine '/`])
    expect(out.shapes.map(([, label]) => label)).toEqual(['Picker\n[Person]', 'Press\n[Container]', 'Cart\n[Container]', 'Sieve\n[Container]'])
    expect(out.left).toEqual({ styles: 1 })
  })

  it('does not read a name that the table does not hold, a line of PlantUML alone, a call that is written otherwise, a shape with a brace, a lone closing brace or words alone, and keeps nothing of them', () => {
    const lines = [
      called('Orchard', 'plum', '"Plum"'),
      called('Boundary_End'),
      called('AddProperty', '"Owner"', '"Guild"'),
      called('LAYOUT_LEFT_RIGHT'),
      called('Person', 'plum', '"Plum'),
      called('Person', ...many(17, (n) => `p${n}`)),
      `${called('Person', 'plum', '"Plum"')} and more`,
      `${called('Person', 'plum', '"Plum"')} /' runs on`,
      `Person (plum, "Plum")`,
      called('Person', '', '"Plum"'),
      called('Rel', 'plum', '', '"falls"'),
      called('Person', 'x'.repeat(MERMAID_LIMITS.id + 1), '"Plum"'),
      called('Rel', 'picker', 'y'.repeat(MERMAID_LIMITS.id + 1)),
      '}',
      'plum pear',
      '@startuml',
    ]
    const out = read([called('Person', 'picker', '"Picker"'), ...lines, called('Person', 'x'.repeat(MERMAID_LIMITS.id)), called('Rel', 'picker', 'y'.repeat(MERMAID_LIMITS.id))])
    expect(out.shapes.map(([concept]) => concept)).toEqual(['c4-person', 'c4-person', 'box'])
    expect(out.zones).toEqual([])
    expect(out.left).toEqual({ notRead: lines.length })
    expect(JSON.stringify(out)).not.toContain('lum')
  })

  it('opens a group that draws nothing at a line that is not read and ends with a brace: its closing brace closes that group and no zone', () => {
    const out = read([...braced(called('Boundary', 'loft', '"Loft"'), [...braced(called('Orchard', 'plum'), [called('Container', 'rack', '"Rack"')]), ...braced(called('Person', 'plum', '"Plum"'), []), ...braced(called('UpdateElementStyle', 'rack'), []), called('Container', 'ladder', '"Ladder"')]), called('Container', 'door', '"Door"')])
    expect(out.shapes).toEqual([['c4-container', 'Rack\n[Container]', 0], ['c4-container', 'Ladder\n[Container]', 0], ['c4-container', 'Door\n[Container]']]) // prettier-ignore
    expect(out.left).toEqual({ notRead: 2, styles: 1 })
  })

  it('keeps no zone deeper than a diagram keeps: a deeper boundary joins the one around it, its alias names that one, and it is counted', () => {
    const deep = IMPORT_LIMITS.zonesDeep
    const out = read([...many(deep, (n) => `${called('Boundary', `z${n}`, `"Row ${n}"`)} {`), `${called('Boundary', 'under', '"Under"')} {`, called('Container', 'rack', '"Rack"'), '}', '}', called('Container', 'door', '"Door"'), called('Rel', 'door', 'under')])
    expect(out.zones).toHaveLength(deep)
    expect(out.shapes).toEqual([['c4-container', 'Rack\n[Container]', deep - 1], ['c4-container', 'Door\n[Container]', deep - 2]]) // prettier-ignore
    expect(out.ties).toEqual([['Door\n[Container]', `zone ${deep - 1}`, '', 'none', 'arrow']])
    expect(out.left).toEqual({ boundariesMerged: 1 })
    expect(importer.leftOut?.boundariesMerged?.one).toBe('1 boundary, merged into the one around it')
    expect(importer.leftOut?.boundariesMerged?.several('3')).toBe('3 boundaries, merged into the one around them')
  })

  it('refuses a C4 diagram with no shape and no boundary under a key that says what it needs', () => {
    expect(walked(['title The orchard', called('UpdateLayoutConfig', '$c4ShapeInRow="3"'), called('SHOW_LEGEND'), 'plum pear'])).toEqual({ refused: { kind: 'own', key: 'c4NoShape' } })
    expect(importer.refusals?.c4NoShape?.why).toBe('is a Mermaid C4 diagram that holds no person, system, container, component, boundary or relation')
    expect(walked([called('System_Boundary', 'farm', '"Orchard"')])).toMatchObject({ drawn: { zones: [{ label: 'Orchard\n[Software system]' }] } })
  })
})
