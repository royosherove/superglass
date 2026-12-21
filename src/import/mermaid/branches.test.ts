import { describe, expect, it } from 'vitest'
import type { ArchDocument, EdgeItem } from '../../model/types'
import type { Imported, Refused } from '../result'
import { keptSays, refusedSays } from '../words'
import { mermaid } from './format'
import { importer } from './index'
import { MERMAID_LIMITS } from './limits'
import { drawnOf } from './read'
import { bytesOf, mindmap, setIn } from './testing/text'

type Opened = Extract<Imported, { doc: ArchDocument }>

/** What a mind map of these lines draws, with the count of each kind that was left out. */
function read(lines: readonly string[]) {
  const out = drawnOf(bytesOf(mindmap(lines)))
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  const { shapes, zones, connectors, direction } = out.drawn
  const label = (end: (typeof connectors)[number]['from']): string => ('shape' in end ? shapes[end.shape].label : 'a zone')
  return {
    shapes: shapes.map(({ kind, label }) => [kind, label]),
    zones,
    direction,
    ties: connectors.map(({ from, to }) => [label(from), label(to)]),
    left: Object.fromEntries([...out.tally]),
  }
}

/** The diagram that the reader opens of a mind map of these lines. */
async function opened(lines: readonly string[]): Promise<Opened> {
  const out = await importer.read(bytesOf(mindmap(lines)), 'voyage.mmd')
  if ('refused' in out) throw new Error(`refused: ${JSON.stringify(out.refused)}`)
  return out
}
const heads = ({ style }: EdgeItem): string[] => [style.arrowStart, style.arrowEnd]

/** A harbour of three levels: a root, two children and one grandchild. */
const HARBOUR = [setIn(2, 'Harbour'), setIn(4, 'Quay'), setIn(6, 'Crane'), setIn(4, 'Ledger')]

describe('a Mermaid mind map', () => {
  it('opens a root with two children and one grandchild as four shapes, each but the root tied to its parent in the order of the file by a line with no head, in no zone', async () => {
    expect(read(HARBOUR)).toEqual({
      shapes: [['roundedBox', 'Harbour'], ['roundedBox', 'Quay'], ['roundedBox', 'Crane'], ['roundedBox', 'Ledger']], // prettier-ignore
      zones: [],
      direction: 'right',
      ties: [['Harbour', 'Quay'], ['Quay', 'Crane'], ['Harbour', 'Ledger']], // prettier-ignore
      left: {},
    })
    const { doc, counts, laidOut, leftOut } = await opened(HARBOUR)
    expect(doc.name).toBe('voyage')
    expect(counts).toEqual({ parts: 1, shapes: 4, connectors: 3 })
    expect(laidOut).toBe(true)
    expect(leftOut).toEqual([])
    expect(Object.keys(doc.layers)).toHaveLength(1)
    const named = (id: string): string => doc.nodes[id].label
    expect(Object.values(doc.edges).map((edge) => [named(edge.source.nodeId), named(edge.target.nodeId), ...heads(edge), edge.label ?? ''])).toEqual([
      ['Harbour', 'Quay', 'none', 'none', ''],
      ['Quay', 'Crane', 'none', 'none', ''],
      ['Harbour', 'Ledger', 'none', 'none', ''],
    ])
  })

  it('reads each of the six bracket forms as its kind, the last of them as a plain box that is counted, and a line of words alone as a rounded box', () => {
    const forms: ReadonlyArray<[open: string, close: string, kind: string]> = [
      ['[', ']', 'box'],
      ['(', ')', 'roundedBox'],
      ['((', '))', 'ellipse'],
      ['{{', '}}', 'hexagon'],
      [')', '(', 'cloud'],
      ['))', '((', 'box'],
    ]
    const { shapes, left } = read([setIn(0, 'Harbour'), ...forms.map(([open, close], at) => setIn(2, `k${at}${open}Berth ${at}${close}`)), setIn(2, 'Berth alone')])
    expect(shapes).toEqual([['roundedBox', 'Harbour'], ...forms.map(([, , kind], at) => [kind, `Berth ${at}`]), ['roundedBox', 'Berth alone']])
    expect(left).toEqual({ otherShapes: 1 })
  })

  it('takes a line whose form does not close at its end, a form with no id before it and an id longer than an id may be for words alone', () => {
    const long = 'q'.repeat(MERMAID_LIMITS.id + 1)
    const lines = ['quay[North', 'quay[North] pier', 'quay{North}', '[North]', `${long}[North]`, 'quay(North (old))']
    const { shapes, left } = read([setIn(0, 'Harbour'), ...lines.map((line) => setIn(2, line))])
    expect(shapes.slice(1)).toEqual([...lines.slice(0, 5).map((line) => ['roundedBox', line]), ['roundedBox', 'North (old)']])
    expect(left).toEqual({})
  })

  it('makes a line that is set in between two levels a child of the nearest node above that is set in less, and counts a tab as one sign', () => {
    expect(read([setIn(2, 'Harbour'), setIn(6, 'Quay'), setIn(10, 'Crane'), setIn(8, 'Winch'), setIn(4, 'Ledger')]).ties).toEqual([['Harbour', 'Quay'], ['Quay', 'Crane'], ['Quay', 'Winch'], ['Harbour', 'Ledger']]) // prettier-ignore
    expect(read(['Harbour', '\tQuay', '\t\tCrane', '  Winch', ' \tHook', ' Ledger']).ties).toEqual([['Harbour', 'Quay'], ['Quay', 'Crane'], ['Quay', 'Winch'], ['Quay', 'Hook'], ['Harbour', 'Ledger']]) // prettier-ignore
  })

  it('keeps a second node that is set in no deeper than the first as a root of its own, with no connector to it', async () => {
    const lines = [setIn(4, 'Harbour'), setIn(6, 'Quay'), setIn(4, 'Depot'), setIn(6, 'Shelf'), setIn(0, 'Office')]
    expect(read(lines)).toMatchObject({ shapes: { length: 5 }, ties: [['Harbour', 'Quay'], ['Depot', 'Shelf']], left: {} }) // prettier-ignore
    expect((await opened(lines)).counts).toEqual({ parts: 1, shapes: 5, connectors: 2 })
  })

  it('counts an icon line and a class line under the node above and keeps no word of them', async () => {
    const lines = [setIn(0, 'Harbour'), setIn(2, '::icon(fa fa-anchor)'), setIn(2, ':::urgent large'), setIn(2, 'Quay'), setIn(2, '::icon(fa fa-ship)'), setIn(4, 'Crane')]
    expect(read(lines)).toMatchObject({ shapes: [['roundedBox', 'Harbour'], ['roundedBox', 'Quay'], ['roundedBox', 'Crane']], ties: [['Harbour', 'Quay'], ['Quay', 'Crane']], left: { nodeIcons: 2, styles: 1 } }) // prettier-ignore
    const { doc, leftOut } = await opened(lines)
    expect(JSON.stringify(doc)).not.toMatch(/anchor|ship|urgent|large|icon/)
    expect(importer.leftOut?.nodeIcons).toMatchObject({ one: 'the icon of 1 node' })
    expect(importer.leftOut?.nodeIcons?.several('3')).toBe('the icons of 3 nodes')
    expect(leftOut).toEqual([{ kind: 'nodeIcons', count: 2 }, { kind: 'styles', count: 1 }]) // prettier-ignore
    // With no node above it such a line decorates nothing: it is not read.
    expect(read([setIn(0, '::icon(fa fa-anchor)'), setIn(0, ':::urgent'), setIn(0, 'Harbour')])).toMatchObject({ shapes: { length: 1 }, left: { notRead: 2 } })
  })

  it('reads a Markdown string over two lines as one label of two lines, and words in quotes over two lines the same', () => {
    const tick = String.fromCodePoint(96)
    const { shapes, ties } = read([setIn(0, `harbour["${tick}**Harbour** north`), `and south${tick}"]`, setIn(2, 'quay("Quay'), 'east")', setIn(2, 'Ledger')])
    expect(shapes).toEqual([['box', 'Harbour north\nand south'], ['roundedBox', 'Quay\neast'], ['roundedBox', 'Ledger']]) // prettier-ignore
    expect(ties).toEqual([['Harbour north\nand south', 'Quay\neast'], ['Harbour north\nand south', 'Ledger']]) // prettier-ignore
  })

  it('draws the same with blank lines, a comment and a directive between two nodes', () => {
    const between = ['', '   ', '%% a note of the writer', '%%{init: {"theme": "dark"}}%%', '\t']
    expect(read(HARBOUR.flatMap((line) => [line, ...between]))).toEqual(read(HARBOUR))
  })

  it('does not read a node that does not begin its line', () => {
    const out = drawnOf(bytesOf(`mindmap Harbour\n  Quay\n%%{init: {}}%% Crane\n`))
    expect(out).toMatchObject({ drawn: { shapes: [{ label: 'Quay' }], connectors: [] } })
    expect('tally' in out && Object.fromEntries([...out.tally])).toEqual({ notRead: 2 })
  })

  it('says of a mind map with no node what such a file needs, where it is opened and where a drop keeps it', async () => {
    const bytes = bytesOf(mindmap(['', '%% nothing yet', '  ']))
    const out = await importer.read(bytes, 'voyage.mmd')
    const refused = ('refused' in out ? out.refused : null) as Refused
    expect(refused).toEqual({ kind: 'own', key: 'mindmapNoNode' })
    const needs = importer.refusals?.mindmapNoNode?.why
    expect(needs).toBe('is a Mermaid mind map that holds no node under its first line')
    expect(refusedSays(mermaid, { name: 'voyage.mmd', bytes: bytes.length }, refused, 'opened', importer)).toBe(`“voyage.mmd” ${needs}, so nothing was opened.`)
    expect(keptSays(mermaid, bytes.length, refused, importer)).toBe(`It ${needs}, so it was kept as a file.`)
  })
})
