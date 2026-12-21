import { describe, expect, it } from 'vitest'
import { footprintBounds } from '../../model/geometry'
import type { ArchDocument, NodeItem } from '../../model/types'
import { NAME } from '../../name.mjs'
import type { ImportProgress, Imported } from '../result'
import { SEQUENCE_SAYS } from '../sequence/sequenceWords'
import { openedSays } from '../words'
import { plantuml } from './format'
import { head } from './head'
import { importer } from './index'
import { PLANTUML_LIMITS } from './limits'
import { sample, TAGGED_C4 } from './testing/sample'
import { diagramOf, fileOf } from './testing/text'

type Opened = Extract<Imported, { doc: ArchDocument }>

/** What the reader makes of a file that it opens. It throws where the file is refused. */
async function opened(bytes: Uint8Array, name = 'plan.puml'): Promise<Opened> {
  const read = await importer.read(bytes, name)
  if ('refused' in read) throw new Error(`refused: ${JSON.stringify(read.refused)}`)
  return read
}

const refused = async (bytes: Uint8Array): Promise<unknown> => {
  const read = await importer.read(bytes, 'plan.puml')
  return 'refused' in read ? read.refused : 'opened'
}

/** Whether the middle of a shape lies inside the outline of another. */
function holds(outer: NodeItem, inner: NodeItem): boolean {
  const around = footprintBounds(outer)
  const within = footprintBounds(inner)
  const x = (within.minX + within.maxX) / 2
  const z = (within.minZ + within.maxZ) / 2
  return x > around.minX && x < around.maxX && z > around.minZ && z < around.maxZ
}

const byLabel = (doc: ArchDocument, label: string): NodeItem => {
  const found = Object.values(doc.nodes).filter((node) => node.label === label)
  if (found.length !== 1) throw new Error(`${found.length} shapes are named ${label}`)
  return found[0]
}

describe('the reader of a PlantUML file', () => {
  it('opens its sample as a diagram that is laid out here, named as the file, with the counts that the sample says', async () => {
    const read = await opened(sample.bytes, sample.name)
    expect(read.counts).toEqual({ parts: 1, shapes: sample.shapes, connectors: sample.connectors })
    expect(read).toMatchObject({ laidOut: true, leftOut: [] })
    expect(read.part).toBeUndefined()
    expect(read.doc.name).toBe('orders')
    expect(Object.keys(read.doc.nodes)).toHaveLength(sample.shapes)
    expect(Object.keys(read.doc.edges)).toHaveLength(sample.connectors)
    expect(byLabel(read.doc, sample.word).kind).toBe('box')
    expect(Object.values(read.doc.nodes).map((node) => node.kind).sort()).toEqual(['box', 'cylinder', 'ellipse', 'person', 'zone'])
  })

  it('makes a zone of a group, three groups deep, with what is in it inside its outline after the layout', async () => {
    const { doc } = await opened(diagramOf('cloud "Region" as region {', '  node Rack {', '    database Disks {', '      component Shard', '    }', '    component Agent', '  }', '}', 'component Outside', 'Outside --> Shard'))
    const [region, rack, disks, shard, agent, outside] = ['Region', 'Rack', 'Disks', 'Shard', 'Agent', 'Outside'].map((label) => byLabel(doc, label))
    expect([region, rack, disks].map((zone) => zone.kind)).toEqual(['zone', 'zone', 'zone'])
    expect([holds(region, rack), holds(rack, disks), holds(disks, shard), holds(rack, agent), holds(region, shard)]).toEqual([true, true, true, true, true])
    expect([holds(disks, agent), holds(region, outside)]).toEqual([false, false])
  })

  it('lays out from the top down by default, and from left to right after `left to right direction`', async () => {
    const chain = ['component First', 'component Second', 'First --> Second']
    const down = (await opened(diagramOf(...chain))).doc
    expect(footprintBounds(byLabel(down, 'Second')).minZ).toBeGreaterThan(footprintBounds(byLabel(down, 'First')).maxZ)
    const right = (await opened(diagramOf('left to right direction', ...chain))).doc
    expect(footprintBounds(byLabel(right, 'Second')).minX).toBeGreaterThan(footprintBounds(byLabel(right, 'First')).maxX)
  })

  it('opens the first of three blocks and says that there are three; a later block says which one it is', async () => {
    const three = await opened(fileOf('@startuml', 'component First', '@enduml', '@startuml', 'component Second', '@enduml', '@startuml', 'component Third', '@enduml'))
    expect(three.counts.parts).toBe(3)
    expect(three.part).toBeUndefined()
    expect(Object.values(three.doc.nodes).map((node) => node.label)).toEqual(['First'])
    const second = await opened(fileOf('@startmindmap', '* x', '@endmindmap', '@startuml', 'component Second'))
    expect(second).toMatchObject({ counts: { parts: 2, shapes: 1, connectors: 0 }, part: 2 })
  })

  it('says what the diagram does not carry, the larger count first, each kind of its own in words of its own', async () => {
    const tooMany = Array.from({ length: PLANTUML_LIMITS.memberLines + 1 }, (_, at) => `m${at}`)
    const read = await opened(diagramOf('!theme plain', '!pragma x', '!define KIT', 'class Order {', '+id', '}', 'class Line {', ...tooMany, '}', 'note left of Order : said', 'Order x-- Line'))
    expect(read.leftOut).toEqual([
      { kind: 'preprocessor', count: 3 },
      { kind: 'styles', count: 1 },
      { kind: 'members', count: 1 },
      { kind: 'notes', count: 1 },
    ])
    expect(Object.keys(importer.leftOut ?? {})).toEqual(['members', 'preprocessor', 'notes', 'descriptions', 'tagLines', ...Object.keys(SEQUENCE_SAYS.leftOut)])
    expect(importer.leftOut?.descriptions.one).toBe('the description of 1 state, cut short')
    expect(importer.leftOut?.descriptions.several('3')).toBe('the descriptions of 3 states, cut short')
    expect(importer.leftOut?.members.one).toBe('the fields and methods of 1 class, cut short')
    expect(importer.leftOut?.members.several('12')).toBe('the fields and methods of 12 classes, cut short')
    expect(importer.leftOut?.preprocessor.one).toBe('1 line of the preprocessor, not run')
    expect(importer.leftOut?.notes.several('2')).toBe('2 notes')
  })

  it('lays a class or an entity out as one box that is as deep as its lines need, with its fields and methods under its name', async () => {
    const read = await opened(diagramOf('entity Depot {', '* depot_id : number', '--', 'town : text', 'opened : date', 'doors : number', '}', 'class Bare', 'Depot --> Bare'))
    const [depot, bare] = Object.values(read.doc.nodes)
    expect(depot).toMatchObject({ kind: 'box', label: 'Depot\n* depot_id : number\ntown : text\nopened : date\ndoors : number' })
    expect(bare).toMatchObject({ kind: 'box', label: 'Bare' })
    expect(depot.size.depth).toBeGreaterThan(bare.size.depth)
    expect(depot.size.width).toBeGreaterThan(bare.size.width)
    expect(read.leftOut).toEqual([])
  })

  it('opens a C4 file with the shapes of the C4 pack, its containers inside their boundary, and says what it left out', async () => {
    const read = await opened(
      diagramOf('!include <C4/C4_Container>', 'Person(rider, "Rider")', 'System_Boundary(share, "Bike share") {', 'Container(app, "Rider app", "Flutter")', 'ContainerDb(rides, "Rides", "MySQL")', '}', 'Rel(rider, app, "opens", "HTTPS")', 'AddProperty("team", "Depot")'),
      'bikes.puml',
    )
    const nodes = Object.values(read.doc.nodes)
    expect(nodes.map((node) => [node.label, node.concept, node.kind])).toEqual([
      ['Rider\n[Person]', 'c4-person', 'person'],
      ['Rider app\n[Container: Flutter]', 'c4-container', 'roundedBox'],
      ['Rides\n[Container: MySQL]', 'c4-database', 'cylinder'],
      ['Bike share\n[Software system]', 'c4-boundary', 'zone'],
    ])
    expect([holds(nodes[3], nodes[1]), holds(nodes[3], nodes[2]), holds(nodes[3], nodes[0])]).toEqual([true, true, false])
    expect(Object.values(read.doc.edges).map((edge) => edge.label)).toEqual(['opens\n[HTTPS]'])
    expect(openedSays(plantuml, 'bikes.puml', read, importer)).toBe(
      `Opened “bikes.puml” as a new diagram, laid out by ${NAME.display} in its own colours. Left out: 1 other thing that was not read; 1 line of the preprocessor, not run. The PlantUML file stays as it is.`,
    )
  })

  it('says the lines of tags and styles of a C4 file as lines, in words of their own, and the styles of the shapes and relations that gave one', async () => {
    const read = await opened(diagramOf(...TAGGED_C4), 'tags.puml')
    expect([Object.keys(read.doc.nodes).length, Object.keys(read.doc.edges).length]).toEqual([6, 5])
    expect(openedSays(plantuml, 'tags.puml', read, importer)).toBe(
      `Opened “tags.puml” as a new diagram, laid out by ${NAME.display} in its own colours. Left out: 13 lines that set tags or styles; styles of 6 shapes and labels. The PlantUML file stays as it is.`,
    )
    expect(importer.leftOut?.tagLines.one).toBe('1 line that sets a tag or a style')
  })

  it('hands on every refusal as it is, and has a sentence for each of its own', async () => {
    const own = (key: string): unknown => ({ kind: 'own', key })
    expect(await refused(new Uint8Array(PLANTUML_LIMITS.fileBytes + 1))).toEqual({ kind: 'tooLarge' })
    expect(await refused(Uint8Array.of(0xff, 0xfe))).toEqual({ kind: 'notText' })
    expect(await refused(fileOf('Dear all,'))).toEqual({ kind: 'notThis' })
    expect(await refused(diagramOf('title Nothing'))).toEqual({ kind: 'nothingDrawn' })
    expect(await refused(diagramOf(...Array.from({ length: 1_001 }, (_, at) => `component c${at}`)))).toEqual({ kind: 'tooMany', shapes: 1_001, connectors: 0, most: 1_000 })
    const files: Record<string, Uint8Array> = {
      sequence: diagramOf('participant Bob'),
      mixed: diagramOf('participant Bob', 'component Shop'),
      activity: diagramOf('start'),
      mindmap: fileOf('@startmindmap', '* root'),
      gantt: fileOf('@startgantt'),
      otherKind: fileOf('@startjson', '{}'),
      macros: diagramOf('!include /opt/parts/all.puml', 'Kit_Box(a, "A")'),
      lines: fileOf(...Array.from({ length: PLANTUML_LIMITS.lines + 1 }, () => '')),
    }
    for (const [key, bytes] of Object.entries(files)) expect(await refused(bytes)).toEqual(own(key))
    expect(Object.keys(importer.refusals ?? {}).sort()).toEqual(Object.keys(files).sort())
    expect(importer.refusals).toMatchObject({
      sequence: { why: 'is a PlantUML sequence diagram that holds no message' },
      activity: { why: `is a PlantUML activity diagram, which ${NAME.display} does not open yet` },
      mindmap: { why: `is a PlantUML mind map, which ${NAME.display} does not open yet` },
      gantt: { why: `is a PlantUML Gantt chart, which ${NAME.display} does not open` },
      otherKind: { why: `is a PlantUML diagram of a kind that ${NAME.display} does not open` },
      macros: { why: `draws with included files or macros, which ${NAME.display} does not read` },
      lines: { why: `holds more than 50,000 lines, which is more than ${NAME.display} reads` },
    })
  })

  it('tells a listener how far it is: before the first line, on the way, and last when the diagram stands, never past the most that is opened', async () => {
    const bytes = diagramOf(...Array.from({ length: 3_000 }, (_, at) => `component c${at % 900}`))
    const told: ImportProgress[] = []
    await importer.read(bytes, 'plan.puml', { progress: (at) => void told.push(at) })
    expect(told.length).toBeGreaterThan(3)
    expect(told[0]).toEqual({ read: 0, of: bytes.byteLength, shapes: 0, connectors: 0 })
    expect(told.at(-1)).toEqual({ read: bytes.byteLength, of: bytes.byteLength, shapes: 900, connectors: 0 })
    expect(told.map((at) => at.read)).toEqual([...told.map((at) => at.read)].sort((a, b) => a - b))
    const over: ImportProgress[] = []
    await importer.read(diagramOf(...Array.from({ length: 3_000 }, (_, at) => `component c${at}`)), 'plan.puml', { progress: (at) => void over.push(at) })
    expect(Math.max(...over.map((at) => at.shapes))).toBe(1_000)
  })

  it('tells a listener how far a state diagram is on the way, never backwards, wherever the line that tells it stands', async () => {
    const lines = Array.from({ length: 3_000 }, (_, at) => `s${at % 900} : step ${at}`)
    for (const bytes of [diagramOf('state s0', ...lines), diagramOf(...lines, 'state s0')]) {
      const told: ImportProgress[] = []
      await importer.read(bytes, 'plan.puml', { progress: (at) => void told.push(at) })
      expect(told.length).toBeGreaterThan(3)
      expect(told.at(-1)).toEqual({ read: bytes.byteLength, of: bytes.byteLength, shapes: 900, connectors: 0 })
      expect(told.map((at) => at.read)).toEqual([...told.map((at) => at.read)].sort((a, b) => a - b))
    }
  })

  it('reads on where a listener throws', async () => {
    const read = await importer.read(sample.bytes, sample.name, {
      progress: () => {
        throw new Error('the bar is gone')
      },
    })
    expect('doc' in read).toBe(true)
  })
})

describe("PlantUML's row of the list of formats", () => {
  it('says the endings, the bound of a file and the reader, which is loaded when it is asked for', async () => {
    expect(plantuml).toMatchObject({ word: 'plantuml', name: 'PlantUML', endings: ['.puml', '.plantuml'], alsoOffered: ['.pu', '.iuml'], nameTells: true, plainText: true, type: 'text/plain' })
    expect(plantuml.fileBytes).toBe(2 * 1024 * 1024)
    expect((await plantuml.load()).importer).toBe(importer)
    expect(sample.name.endsWith(plantuml.endings[0])).toBe(true)
  })

  it('tells a file by the line that begins its first block, after blank lines and comments', () => {
    expect(head('@startuml\ncomponent a')).toBe(true)
    expect(head("\n  \n' a comment\n/' one line '/\n/' several\nlines\n'/\r\n  @startmindmap\n")).toBe(true)
    expect(head(new TextDecoder().decode(sample.bytes))).toBe(true)
  })

  it('tells nothing of a text that begins otherwise, of a comment that never closes, or of a block that begins later', () => {
    expect(head('component a\n@startuml')).toBe(false)
    expect(head("/' never closed\n@startuml")).toBe(false)
    expect(head("' only a comment")).toBe(false)
    expect(head('')).toBe(false)
    expect(head('digraph { a -> b }')).toBe(false)
    expect(head('start @startuml')).toBe(false)
  })
})
