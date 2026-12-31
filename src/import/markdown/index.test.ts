import { describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import type { ImportFormat } from '../format'
import { architecture, blockDiagram, braced, c4Diagram, called, flowchart, link, many, mindmap, node, setIn, thing } from '../mermaid/testing/text'
import type { Imported, Importer, ImportProgress } from '../result'
import { formatRow } from '../testing/rows'
import { openedSays, refusedSays } from '../words'
import { markdown } from './format'
import { importer, readBlocks } from './index'
import { MARKDOWN_LIMITS } from './limits'
import { sample } from './testing/sample'
import { bytesOf, fenced, page } from './testing/text'

const NAME = 'README.md'
const NO_BLOCK = { refused: { kind: 'own', key: 'noBlock' } }
const FLOW = flowchart([link(node('A', 'Intake'), node('B', 'Review'))])
const GIT_GRAPH = 'gitGraph\n  commit\n'

const read = (text: string): Promise<Imported> => importer.read(bytesOf(text), NAME)
const labels = (made: Imported): string[] => ('doc' in made ? Object.values(made.doc.nodes).map((one) => one.label) : [])
const concepts = (made: Imported): unknown[] => ('doc' in made ? Object.values(made.doc.nodes).map((one) => one.concept) : [])
const opened = (made: Imported): string => ('doc' in made ? openedSays(markdown, NAME, made, importer) : '')
const refused = (made: Imported, bytes = 100): string => ('refused' in made ? refusedSays(markdown, { name: NAME, bytes }, made.refused, 'opened', importer) : '')

/** A format of the test's own whose reader opens a block that says "good", and counts what it was asked. */
function counting(word: string, over: Partial<ImportFormat> = {}) {
  const asked: string[] = []
  const reader: Importer = {
    async read(bytes, fileName) {
      const text = new TextDecoder().decode(bytes)
      asked.push(`${fileName}: ${text.trim()}`)
      if (!text.startsWith('good')) return { refused: { kind: 'notThis' } }
      return { doc: createDocument('Made'), counts: { parts: 5, shapes: 2, connectors: 1 }, part: 4, leftOut: [{ kind: 'drawings', count: 2 }, { kind: 'styles', count: 1 }], laidOut: false }
    },
    leftOut: { drawings: { one: '1 drawing by hand', several: (n) => `${n} drawings by hand` } },
  }
  const load = vi.fn(async () => ({ importer: reader }))
  return { row: formatRow(word, { fences: [word], load, ...over }), asked, load }
}

describe('the reader of Markdown files', () => {
  it('opens the one block of its sample as a diagram that is named after the Markdown file, and says so', async () => {
    const made = await importer.read(sample.bytes, sample.name)
    expect(made).toMatchObject({ counts: { parts: 1, shapes: sample.shapes, connectors: sample.connectors }, part: 1, leftOut: [], laidOut: true, doc: { name: 'README' } })
    expect(labels(made)).toEqual(['Intake', 'Turbine', 'Outlet'])
    expect(opened(made)).toBe('Opened “README.md” as a new diagram, laid out by Superglass in its own colours. The Markdown file stays as it is.')
  })

  it('opens the second of three blocks where the first does not open, and says which of how many', async () => {
    const made = await read(page(fenced('mermaid', GIT_GRAPH), fenced('Mermaid', FLOW), fenced('mermaid', FLOW)))
    expect(made).toMatchObject({ counts: { parts: 3, shapes: 2, connectors: 1 }, part: 2 })
    expect(labels(made)).toEqual(['Intake', 'Review'])
    expect(opened(made)).toBe('Opened diagram 2 of 3 of “README.md” as a new diagram, laid out by Superglass in its own colours. The other 2 diagrams were not opened. The Markdown file stays as it is.')
  })

  it('opens a first block that is a sequence diagram, with a shape for each participant and its message as a story', async () => {
    const made = await read(page(fenced('mermaid', 'sequenceDiagram\n  Clerk->>Vault: Fetch\n'), fenced('mermaid', FLOW)))
    expect(made).toMatchObject({ counts: { parts: 2, shapes: 2, connectors: 1 }, part: 1 })
    expect(labels(made)).toEqual(['Clerk', 'Vault'])
    expect(opened(made)).toBe('Opened diagram 1 of 2 of “README.md” as a new diagram, laid out by Superglass in its own colours. Its 1 step is a story: press Play to walk it, and open Story to read its words. The other diagram was not opened. The Markdown file stays as it is.')
  })

  it.each(['plantuml', 'puml'])('opens a first block tagged %s that is a PlantUML sequence diagram, with a shape for each participant and its message as a story', async (tag) => {
    const made = await read(page(fenced(tag, '@startuml\nClerk -> Vault: Fetch\n@enduml\n'), fenced('mermaid', FLOW)))
    expect(made).toMatchObject({ counts: { parts: 2, shapes: 2, connectors: 1 }, part: 1 })
    expect(labels(made)).toEqual(['Clerk', 'Vault'])
    expect(opened(made)).toBe('Opened diagram 1 of 2 of “README.md” as a new diagram, laid out by Superglass in its own colours. Its 1 step is a story: press Play to walk it, and open Story to read its words. The other diagram was not opened. The Markdown file stays as it is.')
  })

  it('says of two blocks that the other was not opened', async () => {
    expect(opened(await read(page(fenced('mermaid', FLOW), fenced('mermaid', FLOW))))).toBe(
      'Opened diagram 1 of 2 of “README.md” as a new diagram, laid out by Superglass in its own colours. The other diagram was not opened. The Markdown file stays as it is.',
    )
  })

  it('opens a first block that is a Mermaid Sankey as a Sankey, and the flowchart after a Sankey block that is refused', async () => {
    const first = await read(page(fenced('mermaid', 'sankey-beta\nOrchard,Press,120\nOrchard,Market,45\n'), fenced('mermaid', FLOW)))
    expect(first).toMatchObject({ counts: { parts: 2, shapes: 3, connectors: 2 }, part: 1 })
    expect(labels(first)).toEqual(['Orchard', 'Press', 'Market'])
    expect('doc' in first ? Object.keys(first.doc.sankeys ?? {}) : []).toHaveLength(1)
    const second = await read(page(fenced('mermaid', 'sankey-beta\nPress,Press,5\n'), fenced('mermaid', FLOW)))
    expect(second).toMatchObject({ counts: { parts: 2, shapes: 2, connectors: 1 }, part: 2 })
    expect(labels(second)).toEqual(['Intake', 'Review'])
  })

  it('opens a first block that is a Mermaid state diagram, and says its note in the words of that reader', async () => {
    const made = await read(page(fenced('mermaid', 'stateDiagram-v2\n  [*] --> Idle\n  Idle --> Busy : work comes\n  note right of Idle : rests\n'), fenced('mermaid', FLOW)))
    expect(made).toMatchObject({ counts: { parts: 2, shapes: 3, connectors: 2 }, part: 1, leftOut: [{ kind: 'mermaid.notes', count: 1 }], laidOut: true })
    expect(labels(made)).toEqual(['', 'Idle', 'Busy'])
    expect(opened(made)).toBe('Opened diagram 1 of 2 of “README.md” as a new diagram, laid out by Superglass in its own colours. The other diagram was not opened. Left out: 1 note. The Markdown file stays as it is.')
  })

  it('opens a first block that is a Mermaid class diagram as boxes with their lines, and says its note in the words of that reader', async () => {
    const made = await read(page(fenced('mermaid', 'classDiagram\n  class Depot {\n    +int doors\n  }\n  Depot <|-- Shed\n  note for Depot "aside"\n'), fenced('mermaid', FLOW)))
    expect(made).toMatchObject({ counts: { parts: 2, shapes: 2, connectors: 1 }, part: 1, leftOut: [{ kind: 'mermaid.notes', count: 1 }], laidOut: true })
    expect(labels(made)).toEqual(['Depot\n+int doors', 'Shed'])
    expect(opened(made)).toBe('Opened diagram 1 of 2 of “README.md” as a new diagram, laid out by Superglass in its own colours. The other diagram was not opened. Left out: 1 note. The Markdown file stays as it is.')
  })

  it('opens a first block that is a Mermaid architecture diagram as zones and shapes, and says what was left out in the words of that reader', async () => {
    const harbour = architecture([thing('group', 'yard', { icon: 'cloud', title: 'Yard' }), thing('service', 'ledger', { icon: 'database', title: 'Ledger', around: 'yard' }), thing('service', 'quay', { title: 'Quay' }), 'quay:R --> L:ledger'])
    const made = await read(page(fenced('mermaid', harbour), fenced('mermaid', FLOW)))
    expect(made).toMatchObject({ counts: { parts: 2, shapes: 3, connectors: 1 }, part: 1, leftOut: [{ kind: 'mermaid.groupIcons', count: 1 }], laidOut: true })
    expect(labels(made)).toEqual(['Ledger', 'Quay', 'Yard'])
    expect(opened(made)).toBe('Opened diagram 1 of 2 of “README.md” as a new diagram, laid out by Superglass in its own colours. The other diagram was not opened. Left out: the icon of 1 group. The Markdown file stays as it is.')
  })

  it('opens a first block that is a Mermaid mind map as shapes that are each tied to their parent, and says what was left out in the words of that reader', async () => {
    const voyage = mindmap([setIn(2, 'Harbour'), setIn(4, 'quay[Quay]'), setIn(4, '::icon(fa fa-anchor)'), setIn(6, 'Crane')])
    const made = await read(page(fenced('mermaid', voyage), fenced('mermaid', FLOW)))
    expect(made).toMatchObject({ counts: { parts: 2, shapes: 3, connectors: 2 }, part: 1, leftOut: [{ kind: 'mermaid.nodeIcons', count: 1 }], laidOut: true })
    expect(labels(made)).toEqual(['Harbour', 'Quay', 'Crane'])
    expect(opened(made)).toBe('Opened diagram 1 of 2 of “README.md” as a new diagram, laid out by Superglass in its own colours. The other diagram was not opened. Left out: the icon of 1 node. The Markdown file stays as it is.')
  })

  it('opens a first block that is a Mermaid block diagram as shapes and a zone, and says what was left out in the words of that reader', async () => {
    const bakery = blockDiagram(['columns 3', 'oven["Oven"] dough', ...many(40, (n) => `block:z${n}`), 'oven --> dough'])
    const made = await read(page(fenced('mermaid', bakery), fenced('mermaid', FLOW)))
    expect(made).toMatchObject({ counts: { parts: 2, shapes: 34, connectors: 1 }, part: 1, leftOut: [{ kind: 'mermaid.blocksMerged', count: 8 }, { kind: 'mermaid.layoutHints', count: 1 }], laidOut: true })
    expect(labels(made).filter((label) => label !== '')).toEqual(['Oven', 'dough'])
    expect(opened(made)).toBe('Opened diagram 1 of 2 of “README.md” as a new diagram, laid out by Superglass in its own colours. The other diagram was not opened. Left out: 8 blocks that hold blocks, merged into the one around them; 1 hint for the layout. The Markdown file stays as it is.')
  })

  it('opens a first block that is a Mermaid C4 diagram with the shapes of the C4 model, and says what was left out in the words of that reader', async () => {
    const share = c4Diagram([called('Person', 'rider', '"Rider"', '$tags="member"'), ...braced(called('System_Boundary', 'share', '"Bike share"'), [called('ContainerDb', 'rides', '"Rides"', '"MySQL"')]), called('Rel', 'rider', 'rides', '"asks"')], 'C4Container')
    const made = await read(page(fenced('mermaid', share), fenced('mermaid', FLOW)))
    expect(made).toMatchObject({ counts: { parts: 2, shapes: 3, connectors: 1 }, part: 1, leftOut: [{ kind: 'styles', count: 1 }], laidOut: true })
    expect(labels(made)).toEqual(['Rider\n[Person]', 'Rides\n[Container: MySQL]', 'Bike share\n[Software system]'])
    expect(concepts(made)).toEqual(['c4-person', 'c4-database', 'c4-boundary'])
    expect(opened(made)).toBe('Opened diagram 1 of 2 of “README.md” as a new diagram, laid out by Superglass in its own colours. The other diagram was not opened. Left out: styles of 1 shape or label. The Markdown file stays as it is.')
  })

  it('says what the reader of the block left out in the words of that reader', async () => {
    const made = await read(page(fenced('mermaid', flowchart([link(node('A', 'Intake'), node('B', 'Review'), '--->')]))))
    expect('doc' in made && made.leftOut).toEqual([{ kind: 'mermaid.layoutHints', count: 1 }])
    expect(opened(made)).toBe('Opened “README.md” as a new diagram, laid out by Superglass in its own colours. Left out: 1 hint for the layout. The Markdown file stays as it is.')
  })

  it.each([
    ['no fence', '# Plan\n\nWords alone.\n'],
    ['nothing', ''],
    ['a block of a tag of no format', page(fenced('js', FLOW))],
    ['a block inside a longer fence', page(fenced('md', fenced('mermaid', FLOW), String.fromCharCode(96).repeat(4)))],
    ['a block of a kind that its reader does not open', page(fenced('mermaid', GIT_GRAPH))],
    ['a block that is no diagram of its format', page(fenced('mermaid', 'Call back on Monday.\n'))],
    ['a block of more shapes than its reader opens', page(fenced('mermaid', flowchart(many(1_001, (number) => node(`N${number}`, 'Step')))))],
  ])('refuses a file that holds %s, in one sentence', async (_what, text) => {
    const made = await read(text)
    expect(made).toEqual(NO_BLOCK)
    expect(refused(made)).toBe('“README.md” holds no diagram in a fenced block that Superglass opens, so nothing was opened.')
  })

  it('opens a PlantUML class in a fenced block with its fields and methods as lines of its box', async () => {
    const made = await read(page(fenced('plantuml', '@startuml\nclass Parcel {\n+weight: int\nsend()\n}\nclass Depot\nParcel --> Depot\n@enduml')))
    expect(labels(made)).toEqual(['Parcel\n+weight: int\nsend()', 'Depot'])
  })

  it('opens a PlantUML C4 file in a fenced block with the shapes of the C4 model', async () => {
    const made = await read(page(fenced('plantuml', '@startuml\n!include <C4/C4_Container>\nPerson(rider, "Rider")\nSystem_Boundary(share, "Bike share") {\nContainerDb(rides, "Rides", "MySQL")\n}\nRel(rider, rides, "asks")\n@enduml')))
    expect(labels(made)).toEqual(['Rider\n[Person]', 'Rides\n[Container: MySQL]', 'Bike share\n[Software system]'])
    expect(concepts(made)).toEqual(['c4-person', 'c4-database', 'c4-boundary'])
  })

  it('opens a PlantUML state diagram in a fenced block with its start, its states and the states of a state inside a zone', async () => {
    const made = await read(page(fenced('plantuml', '@startuml\n[*] --> Idle\nIdle : waits for work\nIdle --> Open\nstate Open {\nstate Reading\n}\n@enduml')))
    expect(labels(made)).toEqual(['', 'Idle\nwaits for work', 'Reading', 'Open'])
    expect(made).toMatchObject({ counts: { shapes: 4, connectors: 2 } })
  })

  it('opens the next block where one holds more shapes than its reader opens', async () => {
    const made = await read(page(fenced('mermaid', flowchart(many(1_001, (number) => node(`N${number}`, 'Step')))), fenced('mermaid', FLOW)))
    expect(made).toMatchObject({ counts: { parts: 2, shapes: 2, connectors: 1 }, part: 2 })
  })

  it('does not search a file of 4 MB and a byte, and searches one of 4 MB', async () => {
    expect(MARKDOWN_LIMITS.fileBytes).toBe(4 * 1024 * 1024)
    const { row, load } = counting('chart')
    const filled = (length: number): Uint8Array => {
      const bytes = new Uint8Array(length).fill(0x0a)
      bytes.set(bytesOf(fenced('chart', 'good')))
      return bytes
    }
    const over = await readBlocks(filled(MARKDOWN_LIMITS.fileBytes + 1), NAME, [row])
    expect(over).toEqual({ refused: { kind: 'tooLarge' } })
    expect(load).not.toHaveBeenCalled()
    expect(refused(over, MARKDOWN_LIMITS.fileBytes + 1)).toBe('“README.md” is too large to open as a diagram (over 4 MB), so nothing was opened.')
    expect(await readBlocks(filled(MARKDOWN_LIMITS.fileBytes), NAME, [row])).toMatchObject({ part: 1 })
  })
})

describe('the blocks that the reader of Markdown files hands to a reader', () => {
  it('are the first eight, in their order, each with the name of the Markdown file; a ninth is counted and not read', async () => {
    expect(MARKDOWN_LIMITS.blocksTried).toBe(8)
    const { row, asked } = counting('chart')
    const blocks = [...many(8, (number) => fenced('chart', `bad ${number}`)), fenced('chart', 'good 9')]
    expect(await readBlocks(bytesOf(page(...blocks)), NAME, [row])).toEqual(NO_BLOCK)
    expect(asked).toEqual(many(8, (number) => `README.md: bad ${number}`))
  })

  it('end at the first that opens: the eighth of nine is the diagram, with the counts of its reader and its own place among the eight that are tried', async () => {
    const { row, asked } = counting('chart')
    const blocks = [...many(7, (number) => fenced('chart', `bad ${number}`)), fenced('chart', 'good 8'), fenced('chart', 'good 9')]
    const made = await readBlocks(bytesOf(page(...blocks)), NAME, [row])
    expect(made).toMatchObject({ counts: { parts: 8, shapes: 2, connectors: 1 }, part: 8, laidOut: false, doc: { name: 'Made' } })
    expect(asked).toHaveLength(8)
    expect(opened(made)).toBe("Opened diagram 8 of 8 of “README.md” as a new diagram, in Superglass's own colours. The other 7 diagrams were not opened. Left out: 2 drawings by hand; styles of 1 shape or label. The Markdown file stays as it is.")
  })

  it('are counted no further than the eight that are tried: a file of 1,000 blocks whose first opens says nothing of 999', async () => {
    const { row, asked } = counting('chart')
    const made = await readBlocks(bytesOf(page(...many(MARKDOWN_LIMITS.blocksCounted, (number) => fenced('chart', `good ${number}`)))), NAME, [row])
    expect(made).toMatchObject({ counts: { parts: MARKDOWN_LIMITS.blocksTried }, part: 1 })
    expect(asked).toEqual(['README.md: good 1'])
    expect(opened(made).startsWith('Opened diagram 1 of 8 of “README.md” as a new diagram')).toBe(true)
    expect(opened(made)).toContain(' The other 7 diagrams were not opened.')
    expect(opened(made)).not.toContain('999')
  })

  it('are read by the reader of their own row, block by block', async () => {
    const chart = counting('chart')
    const plot = counting('plot')
    const made = await readBlocks(bytesOf(page(fenced('plot', 'bad'), fenced('chart', 'bad'), fenced('plot', 'good'))), NAME, [chart.row, plot.row])
    expect(made).toMatchObject({ counts: { parts: 3 }, part: 3 })
    expect([chart.asked, plot.asked]).toEqual([['README.md: bad'], ['README.md: bad', 'README.md: good']])
    expect('doc' in made && made.leftOut).toEqual([{ kind: 'plot.drawings', count: 2 }, { kind: 'styles', count: 1 }])
  })

  it('are not handed over where they hold more bytes than the row of their format reads, and count among the eight', async () => {
    const { row, asked, load } = counting('chart', { fileBytes: 8 })
    expect(await readBlocks(bytesOf(page(fenced('chart', 'good and long'), fenced('chart', 'good'))), NAME, [row])).toMatchObject({ part: 2 })
    expect(asked).toEqual(['README.md: good'])
    expect(await readBlocks(bytesOf(page(...many(8, () => fenced('chart', 'good and long')), fenced('chart', 'good'))), NAME, [row])).toEqual(NO_BLOCK)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('open nothing where their reader cannot be loaded or their row names none, and the next block is tried', async () => {
    const good = counting('chart')
    const lost = formatRow('plot', { fences: ['plot'], load: () => Promise.reject(new Error('not loaded')) })
    const none = formatRow('graph', { fences: ['graph'] })
    expect(await readBlocks(bytesOf(page(fenced('plot', 'good'), fenced('graph', 'good'), fenced('chart', 'good'))), NAME, [lost, none, good.row])).toMatchObject({ part: 3 })
    expect(await readBlocks(bytesOf(page(fenced('plot', 'good'), fenced('graph', 'good'))), NAME, [lost, none, good.row])).toEqual(NO_BLOCK)
  })

  it('tell a listener the start, and the end with the counts of the diagram; a refused file tells the start alone', async () => {
    const { row } = counting('chart')
    const heard: ImportProgress[] = []
    const bytes = bytesOf(page(fenced('chart', 'bad'), fenced('chart', 'good')))
    await readBlocks(bytes, NAME, [row], { progress: (at) => void heard.push(at) })
    expect(heard).toEqual([{ read: 0, of: bytes.length, shapes: 0, connectors: 0 }, { read: bytes.length, of: bytes.length, shapes: 2, connectors: 1 }])
    heard.length = 0
    await readBlocks(bytesOf(page(fenced('chart', 'bad'))), NAME, [row], { progress: (at) => void heard.push(at) })
    expect(heard).toHaveLength(1)
  })
})
