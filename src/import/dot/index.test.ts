import { describe, expect, it } from 'vitest'
import { SHARED_KINDS } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Imported, ImportProgress } from '../result'
import { parseDocument } from '../../model/validate'
import { importer } from './index'
import { DOT_LIMITS } from './limits'
import { bytesOf, cluster, defaults, digraph, edge, graph, node, set } from './testing/file'

type Opened = Extract<Imported, { doc: unknown }>

async function opened(text: string, name = 'deps.gv'): Promise<Opened> {
  const read = await importer.read(bytesOf(text), name)
  if ('refused' in read) throw new Error(`refused: ${read.refused.kind}`)
  return read
}

const refusalOf = async (bytes: Uint8Array): Promise<unknown> => {
  const read = await importer.read(bytes, 'deps.gv')
  return 'refused' in read ? read.refused : null
}

/** A graph with every kind of thing that the reader makes: clusters in one another, each kind of shape, heads, dashes, a loop. */
const EVERYTHING = digraph(
  'rankdir=LR;',
  cluster('outer', 'Outer', node('a', { shape: 'box', style: 'rounded' }), cluster('inner', 'Inner', node('b', { shape: 'cylinder' }), node('c', { shape: 'plaintext', label: 'Just words' }))),
  'subgraph cluster_empty { }',
  node('d', { shape: 'diamond', label: 'one\\ntwo' }),
  node('e', { shape: 'note' }),
  node('f', { shape: 'hexagon' }),
  node('g', { shape: 'parallelogram' }),
  node('h', { shape: 'record', label: 'x|y' }),
  edge(['a', 'b', 'c', 'd'], { label: 'next' }),
  edge(['d', 'd'], { style: 'dashed', dir: 'both', arrowtail: 'dot' }),
  edge([set('e', 'f'), set('g', 'h')], { style: 'dotted', arrowhead: 'tee' }),
)

describe('the reader of DOT files', () => {
  it('opens a digraph of two nodes and one edge as two ellipses and one connector with an arrow at its end, named as the file', async () => {
    const read = await opened(digraph(node('a'), node('b'), edge(['a', 'b'])), '/srv/graphs/deps.final.gv')
    expect(read.doc.name).toBe('deps.final')
    expect(Object.values(read.doc.nodes).map((shape) => `${shape.kind}:${shape.label}`)).toEqual(['ellipse:a', 'ellipse:b'])
    expect(Object.values(read.doc.edges).map((line) => [line.source.nodeId, line.target.nodeId, line.style.arrowStart, line.style.arrowEnd])).toEqual([['n1', 'n2', 'none', 'arrow']])
    expect(read).toMatchObject({ counts: { parts: 1, shapes: 2, connectors: 1 }, leftOut: [], laidOut: true })
    expect(read.part).toBeUndefined()
  })

  it('opens a graph with no heads on its connectors', async () => {
    const read = await opened(graph(edge(['a', 'b'], undefined, '--')))
    expect(Object.values(read.doc.edges).map((line) => [line.style.arrowStart, line.style.arrowEnd])).toEqual([['none', 'none']])
  })

  it('stands the nodes of a cluster inside its zone, and a cluster inside the cluster around it', async () => {
    const { doc } = await opened(EVERYTHING)
    const inside = (inner: string, outer: string): boolean => {
      const [a, b] = [doc.nodes[inner], doc.nodes[outer]]
      return Math.abs(a.position.x - b.position.x) <= (b.size.width - a.size.width) / 2 && Math.abs(a.position.z - b.position.z) <= (b.size.depth - a.size.depth) / 2
    }
    expect(Object.values(doc.nodes).filter((shape) => shape.kind === 'zone').map((zone) => `${zone.id}:${zone.label}`)).toEqual(['z1:Outer', 'z2:Inner', 'z3:'])
    expect([inside('n1', 'z1'), inside('z2', 'z1'), inside('n2', 'z2'), inside('n3', 'z2'), inside('n4', 'z1'), inside('n4', 'z3')]).toEqual([true, true, true, true, false, false])
  })

  it('makes a document that is read back with no repair', async () => {
    const { doc } = await opened(EVERYTHING)
    const written = JSON.parse(JSON.stringify(doc))
    const read = parseDocument(written)
    expect([read.repairs, read.warnings, read.kept]).toEqual([0, [], []])
    expect(JSON.parse(JSON.stringify(read.doc))).toEqual(written)
  })

  it('makes the same diagram of the same file read twice, but for its id', async () => {
    const [first, second] = [await opened(EVERYTHING), await opened(EVERYTHING)]
    expect({ ...second, doc: { ...second.doc, id: first.doc.id } }).toEqual(first)
  })

  it('says how many graphs the file holds, and counts shapes and zones together', async () => {
    const read = await opened(`${EVERYTHING} graph { x } digraph { y }`)
    expect(read.counts).toEqual({ parts: 3, shapes: 11, connectors: 8 })
    expect(read.leftOut).toEqual([{ kind: 'tables', count: 1 }])
  })

  it('has words for every kind of its own under which it leaves something out', async () => {
    const read = await opened(digraph(node('a', { shape: 'record', pos: '1,2' }), node('b', { style: 'invis' }), node('c', { shape: 'star' })))
    const own = read.leftOut.map((one) => one.kind).filter((kind) => !(SHARED_KINDS as readonly string[]).includes(kind))
    expect(own.sort()).toEqual(['hidden', 'places', 'tables'])
    expect(Object.keys(importer.leftOut ?? {}).sort()).toEqual(own)
    expect(importer.leftOut?.tables.several('2')).toBe('2 records and tables, now plain boxes under their names')
    expect(importer.refusals).toBeUndefined()
  })

  it.each([
    [new Uint8Array(DOT_LIMITS.fileBytes + 1), { kind: 'tooLarge' }],
    [Uint8Array.from([0xff, 0xfe, 0x64, 0x00]), { kind: 'notText' }],
    [bytesOf('graph TD\n A-->B'), { kind: 'notThis' }],
    [bytesOf('digraph { a -> '), { kind: 'damaged' }],
    [bytesOf('digraph { }'), { kind: 'nothingDrawn' }],
    [bytesOf(`digraph ${'{'.repeat(65)}`), { kind: 'tooDeep' }],
    [bytesOf(digraph(edge([set(...Array.from({ length: 40 }, (_, at) => `a${at}`)), set(...Array.from({ length: 40 }, (_, at) => `b${at}`))]))), { kind: 'tooMany', shapes: 80, connectors: 1_600, most: IMPORT_LIMITS.laidOfEach }],
  ])('refuses a file of %# with the reason alone', async (bytes, refused) => {
    expect(await refusalOf(bytes)).toEqual(refused)
  })

  it('tells a listener before the first byte, part by part, and once more when the diagram stands', async () => {
    const text = digraph(...Array.from({ length: 900 }, (_, at) => node(`n${at}`, { label: 'x'.repeat(200) })), defaults('node', { shape: 'box' }))
    const bytes = bytesOf(text)
    const told: ImportProgress[] = []
    const read = await importer.read(bytes, 'deps.gv', { progress: (at) => void told.push(at) })
    expect('doc' in read).toBe(true)
    expect(told[0]).toEqual({ read: 0, of: bytes.byteLength, shapes: 0, connectors: 0 })
    expect(told.at(-1)).toEqual({ read: bytes.byteLength, of: bytes.byteLength, shapes: 900, connectors: 0 })
    expect(told).toHaveLength(IMPORT_LIMITS.parts + 1)
    expect(told.map((at) => at.read)).toEqual([...told.map((at) => at.read)].sort((a, b) => a - b))
    expect(told.map((at) => at.shapes)).toEqual([...told.map((at) => at.shapes)].sort((a, b) => a - b))
  })

  it('never tells a listener a count past the most that is opened', async () => {
    const told: ImportProgress[] = []
    const read = await importer.read(bytesOf(digraph(Array.from({ length: 5_000 }, (_, at) => `n${at}`).join(' -> '))), 'deps.gv', { progress: (at) => void told.push(at) })
    expect('refused' in read && read.refused).toMatchObject({ kind: 'tooMany', shapes: 5_000, connectors: 4_999 })
    expect(Math.max(...told.map((at) => Math.max(at.shapes, at.connectors)))).toBe(IMPORT_LIMITS.laidOfEach)
  })

  it('opens the file where its listener throws', async () => {
    const read = await importer.read(bytesOf(digraph(node('a'))), 'deps.gv', {
      progress: () => {
        throw new Error('no listener')
      },
    })
    expect('doc' in read).toBe(true)
  })

  it('keeps no value of a key that names a file or an address anywhere in the diagram', async () => {
    const secret = 'Zanzibar'
    const read = await opened(
      digraph(
        `fontpath="/opt/${secret}/fonts"; URL="http://127.0.0.1:9/${secret}";`,
        node('a', { image: `/opt/${secret}/a.png`, URL: `http://127.0.0.1:9/${secret}`, href: `http://127.0.0.1:9/${secret}` }),
        node('b', { shapefile: `/opt/${secret}/b.ps`, label: `<<table><tr><td><IMG SRC="/opt/${secret}/c.png"/></td></tr></table>>` }),
        edge(['a', 'b'], { headURL: `http://127.0.0.1:9/${secret}`, tooltip: secret }),
      ),
    )
    expect(JSON.stringify(read)).not.toContain(secret)
    expect(read.leftOut).toEqual([
      { kind: 'pictures', count: 2 },
      { kind: 'links', count: 2 },
      { kind: 'tables', count: 1 },
    ])
  })
})
