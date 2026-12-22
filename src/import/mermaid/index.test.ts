import { describe, expect, it } from 'vitest'
import { footprintBounds } from '../../model/geometry'
import type { ArchDocument, NodeItem } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { NAME } from '../../name.mjs'
import { IMPORT_LIMITS } from '../limits'
import type { Imported, ImportProgress, Refused } from '../result'
import { keptSays, refusedSays } from '../words'
import { mermaid } from './format'
import { importer } from './index'
import { OTHER_KINDS } from './kinds'
import { MERMAID_LIMITS } from './limits'
import { sample } from './testing/sample'
import { address, bytesOf, flowchart, many, stateDiagram, subgraph, tag } from './testing/text'

type Opened = Extract<Imported, { doc: ArchDocument }>

async function opened(text: string, fileName = 'plan.mmd'): Promise<Opened> {
  const out = await importer.read(bytesOf(text), fileName)
  if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
  return out
}
const refusal = async (bytes: Uint8Array): Promise<unknown> => {
  const out = await importer.read(bytes, 'plan.mmd')
  return 'refused' in out ? out.refused : null
}
const named = (doc: ArchDocument, label: string): NodeItem => {
  const found = Object.values(doc.nodes).filter((node) => node.label === label)
  if (found.length !== 1) throw new Error(`${found.length} shapes are named ${label}`)
  return found[0]
}
const within = (doc: ArchDocument, inner: string, outer: string): boolean => {
  const [a, b] = [footprintBounds(named(doc, inner)), footprintBounds(named(doc, outer))]
  return a.minX >= b.minX && a.maxX <= b.maxX && a.minZ >= b.minZ && a.maxZ <= b.maxZ
}
/** The connectors of a diagram, each as the labels of the two shapes that it joins. */
const ends = (doc: ArchDocument): string[] => Object.values(doc.edges).map((edge) => `${doc.nodes[edge.source.nodeId].label} > ${doc.nodes[edge.target.nodeId].label}`)
/** The diagram without the one thing that is new at every reading: its id. */
const withoutId = ({ doc, ...rest }: Opened): unknown => ({ ...rest, doc: { ...doc, id: '' } })

describe('a Mermaid file, opened as a diagram', () => {
  it('opens its sample: three boxes in a row under the name of the file, laid out here, with nothing left out', async () => {
    const out = await importer.read(sample.bytes, sample.name)
    if ('refused' in out) throw new Error(out.refused.kind)
    expect(out.counts).toEqual({ parts: 1, shapes: sample.shapes, connectors: sample.connectors })
    expect(out).toMatchObject({ laidOut: true, leftOut: [] })
    expect(out.part).toBeUndefined()
    expect(out.doc.name).toBe('plan')
    expect(Object.values(out.doc.nodes).map((node) => [node.kind, node.label])).toEqual([['box', 'Intake'], ['box', sample.word], ['box', 'Outlet']]) // prettier-ignore
    expect(ends(out.doc)).toEqual([`Intake > ${sample.word}`, `${sample.word} > Outlet`])
    expect(parseDocument(JSON.parse(JSON.stringify(out.doc)))).toMatchObject({ doc: out.doc, warnings: [] })
  })

  it('opens every shape that the details of a node may name as a shape of the app, each under its words', async () => {
    const shapes = ['rect', 'rounded', 'stadium', 'diamond', 'circle', 'hex', 'lean-r', 'lean-l', 'cyl', 'h-cyl', 'cloud', 'person', 'text']
    const out = await opened(flowchart(shapes.map((shape, at) => `n${at}@{ shape: ${shape}, label: "is ${shape}" }`)))
    expect(Object.values(out.doc.nodes).map((node) => [node.kind, node.label])).toEqual([
      ['box', 'is rect'],
      ['roundedBox', 'is rounded'],
      ['roundedBox', 'is stadium'],
      ['diamond', 'is diamond'],
      ['ellipse', 'is circle'],
      ['hexagon', 'is hex'],
      ['parallelogram', 'is lean-r'],
      ['parallelogram', 'is lean-l'],
      ['cylinder', 'is cyl'],
      ['pipe', 'is h-cyl'],
      ['cloud', 'is cloud'],
      ['person', 'is person'],
      ['text', 'is text'],
    ])
    expect(out.leftOut).toEqual([])
    expect(parseDocument(JSON.parse(JSON.stringify(out.doc)))).toMatchObject({ doc: out.doc, warnings: [] })
  })

  it('runs right for LR and down for TD: each shape after the one that points to it', async () => {
    const right = (await opened(flowchart(['A --> B'], 'flowchart LR'))).doc
    expect(footprintBounds(named(right, 'B')).minX).toBeGreaterThan(footprintBounds(named(right, 'A')).maxX)
    const down = (await opened(flowchart(['A --> B'], 'flowchart TD'))).doc
    expect(footprintBounds(named(down, 'B')).minZ).toBeGreaterThan(footprintBounds(named(down, 'A')).maxZ)
  })

  it('makes a subgraph a zone that holds its shapes after the layout, one zone in another, and ends a connector on a zone', async () => {
    const inner = subgraph('in', ['C[Deep]'], 'Inner room')
    const { doc, counts, leftOut } = await opened(flowchart(['A[Outside] --> B[Inside]', ...subgraph('out', ['B', ...inner], 'Outer room'), 'A --> in']))
    expect(counts).toEqual({ parts: 1, shapes: 5, connectors: 2 })
    expect(leftOut).toEqual([])
    expect([named(doc, 'Outer room').kind, named(doc, 'Inner room').kind]).toEqual(['zone', 'zone'])
    expect(within(doc, 'Inside', 'Outer room')).toBe(true)
    expect(within(doc, 'Inner room', 'Outer room')).toBe(true)
    expect(within(doc, 'Deep', 'Inner room')).toBe(true)
    expect(within(doc, 'Outside', 'Outer room')).toBe(false)
    expect(ends(doc)).toEqual(['Outside > Inside', 'Outside > Inner room'])
  })

  it('reads the same file twice into the same diagram', async () => {
    const text = flowchart(['A[one] --> B{two}', ...subgraph('s', ['C & D --> A'], 'Room'), 'B -.-> s', 'style A fill:#f00'], 'graph RL')
    expect(withoutId(await opened(text))).toEqual(withoutId(await opened(text)))
  })

  it('says what was left out, the larger count first, and keeps no address, no style and no name of a function in the diagram', async () => {
    const picture = tag(`img src='${address('pic.png')}'`)
    const { doc, leftOut } = await opened(
      flowchart([`A["${picture} Seen"]:::loud --> B`, `click A href "${address('page')}"`, 'click B call runThis()', 'style A fill:#f9f,stroke:#333', 'B ~~~ C', 'mermaid other {', 'pie', '}'], 'flowchart BT'),
    )
    expect(leftOut).toEqual([{ kind: 'styles', count: 2 }, { kind: 'links', count: 2 }, { kind: 'layoutHints', count: 2 }, { kind: 'pictures', count: 1 }, { kind: 'inside', count: 1 }]) // prettier-ignore
    expect(Object.values(doc.nodes).map((node) => node.label)).toEqual(['Seen', 'B', 'C', 'other'])
    const whole = JSON.stringify(doc)
    for (const never of ['https', 'example', 'pic.png', 'runThis', 'href', 'f9f', '#333', 'loud']) expect(whole).not.toContain(never)
  })

  it('opens a thousand shapes, and a subgraph with no name', async () => {
    const most = IMPORT_LIMITS.laidOfEach
    expect((await opened(flowchart(many(most, (n) => `n${n}`)))).counts).toEqual({ parts: 1, shapes: most, connectors: 0 })
    expect((await opened(flowchart(['subgraph', 'A', 'end']))).counts).toEqual({ parts: 1, shapes: 2, connectors: 0 })
  })

  it('tells a listener before the first byte, when the text is read and when the diagram stands', async () => {
    const heard: ImportProgress[] = []
    await importer.read(sample.bytes, sample.name, { progress: (at) => void heard.push(at) })
    const of = sample.bytes.length
    expect(heard).toEqual([
      { read: 0, of, shapes: 0, connectors: 0 },
      { read: of, of, shapes: sample.shapes, connectors: sample.connectors },
      { read: of, of, shapes: sample.shapes, connectors: sample.connectors },
    ])
  })
})

describe('a file that the Mermaid reader does not open', () => {
  it('refuses a file over its bound, bytes that are no text, a text that is no flowchart and a flowchart that draws nothing', async () => {
    expect(await refusal(new Uint8Array(MERMAID_LIMITS.fileBytes + 1))).toEqual({ kind: 'tooLarge' })
    expect(await refusal(Uint8Array.of(0x67, 0x72, 0x61, 0x70, 0x68, 0xff))).toEqual({ kind: 'notText' })
    expect(await refusal(bytesOf('graph G {\n A -- B\n}\n'))).toEqual({ kind: 'notThis' })
    expect(await refusal(bytesOf('flowchart TD\n'))).toEqual({ kind: 'nothingDrawn' })
    const most = IMPORT_LIMITS.laidOfEach
    expect(await refusal(bytesOf(flowchart(many(most + 1, (n) => `n${n}`))))).toEqual({ kind: 'tooMany', shapes: most + 1, connectors: 0, most })
  })

  it('refuses every other kind of Mermaid diagram that it knows by a key that has its sentence', async () => {
    for (const kind of OTHER_KINDS)
      for (const word of kind.words) {
        expect(await refusal(bytesOf(`${word}\n  A\n`))).toEqual({ kind: 'own', key: kind.key })
        expect(importer.refusals?.[kind.key]?.why).toBe(`is ${kind.phrase}, which ${NAME.display} does not open${kind.yet ? ' yet' : ''}`)
      }
    expect(Object.keys(importer.refusals ?? {})).toHaveLength(OTHER_KINDS.length + 10)
  })

  it('says each refusal of its own word for word', () => {
    const said = Object.fromEntries(Object.entries(importer.refusals ?? {}).map(([key, { why, advice }]) => [key, advice === undefined ? why : `${why}: ${advice}`]))
    const name = NAME.display
    expect(said).toEqual({
      gitGraph: `is a Mermaid git graph, which ${name} does not open`,
      gantt: `is a Mermaid Gantt chart, which ${name} does not open`,
      pie: `is a Mermaid pie chart, which ${name} does not open`,
      sankeyCharacters: 'is too long for a Sankey (100,000 characters at the most)',
      sankeyRows: 'is too long for a Sankey (2,000 rows at the most)',
      stateNoStatement: 'is a Mermaid state diagram that holds no transition between two states and no state with a description',
      entityNoStatement: 'is a Mermaid entity relationship diagram that holds no relationship between two entities and no entity with its attributes',
      classNoStatement: 'is a Mermaid class diagram that holds no class, no relation between two classes and no member of a class',
      architectureNoStatement: 'is a Mermaid architecture diagram that holds no service, no group and no junction',
      mindmapNoNode: 'is a Mermaid mind map that holds no node under its first line',
      blockNoBlock: 'is a Mermaid block diagram that holds no block',
      c4NoShape: 'is a Mermaid C4 diagram that holds no person, system, container, component, boundary or relation',
      sequenceNoMessage: 'is a Mermaid sequence diagram that holds no message',
    })
  })

  it('says of a state diagram of single words what such a file needs, where it is opened and where a drop keeps it', async () => {
    const bytes = bytesOf(stateDiagram(['Dear', 'reader']))
    const refused = (await refusal(bytes)) as Refused
    expect(refused).toEqual({ kind: 'own', key: 'stateNoStatement' })
    const needs = importer.refusals?.stateNoStatement?.why
    expect(refusedSays(mermaid, { name: 'pier.mmd', bytes: bytes.length }, refused, 'opened', importer)).toBe(`“pier.mmd” ${needs}, so nothing was opened.`)
    expect(keptSays(mermaid, bytes.length, refused, importer)).toBe(`It ${needs}, so it was kept as a file.`)
  })

  it('says each kind of its own that it leaves out word for word, for one and for several', () => {
    const said = Object.fromEntries(Object.entries(importer.leftOut ?? {}).map(([kind, { one, several }]) => [kind, [one, several('3')]]))
    expect(said).toEqual({
      merged: ['1 subgraph, merged into the one around it', '3 subgraphs, merged into the one around them'],
      layoutHints: ['1 hint for the layout', '3 hints for the layout'],
      notes: ['1 note', '3 notes'],
      statesMerged: ['1 state that holds states, merged into the one around it', '3 states that hold states, merged into the one around them'],
      inside: ['1 diagram inside the diagram, now a plain box', '3 diagrams inside the diagram, now plain boxes'],
      boxLines: ['the lines of 1 box, cut short', 'the lines of 3 boxes, cut short'],
      endFigures: ['the numbers at the ends of 1 relation', 'the numbers at the ends of 3 relations'],
      groupIcons: ['the icon of 1 group', 'the icons of 3 groups'],
      groupsMerged: ['1 group, merged into the one around it', '3 groups, merged into the one around them'],
      nodeIcons: ['the icon of 1 node', 'the icons of 3 nodes'],
      blocksMerged: ['1 block that holds blocks, merged into the one around it', '3 blocks that hold blocks, merged into the one around them'],
      boundariesMerged: ['1 boundary, merged into the one around it', '3 boundaries, merged into the one around them'],
      rows: ['1 row that could not be read', '3 rows that could not be read'],
      untold: ['1 message after the 400th step, not in the story', '3 messages after the 400th step, not in the story'],
      activations: ['1 activation', '3 activations'],
      blocks: ['1 block, read as one run of messages', '3 blocks, read as one run of messages'],
      numbering: ['the numbers of the messages', 'the numbers of the messages'],
      arrowKinds: ['the kind of 1 arrowhead', 'the kinds of 3 arrowheads'],
      created: ['1 participant that is created on the way, drawn from the start', '3 participants that are created on the way, drawn from the start'],
      destroyed: ['1 participant that is destroyed on the way, drawn to the end', '3 participants that are destroyed on the way, drawn to the end'],
      groups: ['1 group of participants', '3 groups of participants'],
      dividers: ['1 divider', '3 dividers'],
      settings: ['the settings in braces of 1 participant', 'the settings in braces of 3 participants'],
    })
  })
})
