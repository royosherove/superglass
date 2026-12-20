import { describe, expect, it } from 'vitest'
import { KINDS } from '../../model/defaults'
import { footprintBounds } from '../../model/geometry'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { IMPORT_LIMITS } from '../limits'
import type { Imported, Refused } from '../result'
import { keptSays, refusedSays } from '../words'
import { mermaid } from './format'
import { importer } from './index'
import { MERMAID_LIMITS } from './limits'
import { address, architecture, bytesOf, many, tag, thing } from './testing/text'

type Opened = Extract<Imported, { doc: ArchDocument }>

/** The diagram of an architecture diagram of these statements, with the count of each kind that was left out. */
async function opened(statements: readonly string[], header?: string): Promise<Opened & { left: Record<string, number> }> {
  const out = await importer.read(bytesOf(architecture(statements, header)), 'harbour.mmd')
  if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
  return { ...out, left: Object.fromEntries(out.leftOut.map(({ kind, count }) => [kind, count])) }
}
const refusal = async (statements: readonly string[]): Promise<unknown> => {
  const out = await importer.read(bytesOf(architecture(statements)), 'harbour.mmd')
  return 'refused' in out ? out.refused : null
}
const named = (doc: ArchDocument, label: string): NodeItem => {
  const found = Object.values(doc.nodes).filter((node) => node.label === label)
  if (found.length !== 1) throw new Error(`${found.length} shapes are named ${label}`)
  return found[0]
}
const inside = (inner: NodeItem, outer: NodeItem): boolean => {
  const [a, b] = [footprintBounds(inner), footprintBounds(outer)]
  return a.minX >= b.minX && a.maxX <= b.maxX && a.minZ >= b.minZ && a.maxZ <= b.maxZ
}
const middle = (node: NodeItem): { x: number; z: number } => {
  const { minX, maxX, minZ, maxZ } = footprintBounds(node)
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 }
}
const drawnOf = (doc: ArchDocument): string[][] => Object.values(doc.nodes).map(({ id, kind, label }) => [id, kind, label])
const between = ({ source, target }: EdgeItem): string[] => [source.nodeId, target.nodeId]
const sides = ({ source, target }: EdgeItem): string[] => [source.side, target.side]
const heads = ({ style }: EdgeItem): string[] => [style.arrowStart, style.arrowEnd]
const edgesOf = <T>(doc: ArchDocument, read: (edge: EdgeItem) => T): T[] => Object.values(doc.edges).map(read)

const FOUR = ['a', 'b', 'c', 'd'].map((id) => thing('service', id))

describe('a Mermaid architecture diagram', () => {
  it('opens each group as a zone, each service as a shape under its title, a junction as a small dot with no words and each edge as a connector', async () => {
    const { doc, counts, laidOut, left } = await opened([
      thing('group', 'yard', { icon: 'cloud', title: 'Harbour yard' }),
      thing('group', 'shed', { title: 'Shed', around: 'yard' }),
      thing('service', 'quay', { icon: 'server', title: 'Quay', around: 'yard' }),
      thing('service', 'ledger', { icon: 'database', title: 'Ledger', around: 'shed' }),
      thing('service', 'gate'),
      thing('junction', 'fork', { around: 'yard' }),
      'quay:R --> L:ledger',
      'gate:R -- L:fork',
    ])
    expect(doc.name).toBe('harbour')
    expect(counts).toEqual({ parts: 1, shapes: 6, connectors: 2 })
    expect(laidOut).toBe(true)
    expect(drawnOf(doc)).toEqual([['n1', 'box', 'Quay'], ['n2', 'cylinder', 'Ledger'], ['n3', 'box', 'gate'], ['n4', 'ellipse', ''], ['z1', 'zone', 'Harbour yard'], ['z2', 'zone', 'Shed']]) // prettier-ignore
    const { n1, n2, n3, n4, z1, z2 } = doc.nodes
    expect([inside(z2, z1), inside(n1, z1), inside(n2, z2), inside(n4, z1), inside(n3, z1)]).toEqual([true, true, true, true, false])
    expect(n4.size).toMatchObject(KINDS.ellipse.minSize)
    expect(n4.style.strokeWidth).toBe(0)
    expect(Object.values(doc.nodes).every((node) => node.concept === undefined)).toBe(true)
    expect(edgesOf(doc, between)).toEqual([['n1', 'n2'], ['n3', 'n4']]) // prettier-ignore
    expect(edgesOf(doc, heads)).toEqual([['none', 'arrow'], ['none', 'none']]) // prettier-ignore
    expect(edgesOf(doc, (edge) => edge.label)).toEqual(['', ''])
    expect(left.groupIcons).toBe(1)
  })

  it('reads the same statements under either header word', async () => {
    for (const header of ['architecture', 'architecture-beta']) expect((await opened([...FOUR, 'a:R -- L:b'], header)).counts).toEqual({ parts: 1, shapes: 4, connectors: 1 })
  })

  it('draws a service by the closed table of the five icon words, and any other word as a plain box that is counted', async () => {
    const table = [['cloud', 'cloud'], ['database', 'cylinder'], ['disk', 'cylinder'], ['internet', 'cloud'], ['server', 'box']] // prettier-ignore
    const known = await opened([...table.map(([word]) => thing('service', `of-${word}`, { icon: word })), thing('service', 'plain')])
    expect(drawnOf(known.doc).map(([, kind, label]) => [label, kind])).toEqual([...table.map(([word, kind]) => [`of-${word}`, kind]), ['plain', 'box']])
    expect(known.left).toEqual({})
    const others = ['anchor', 'logos:anchor', 'Database', 'constructor', '']
    const other = await opened(others.map((word, nth) => thing('service', `other${nth}`, { icon: word })))
    expect(drawnOf(other.doc).map(([, kind]) => kind)).toEqual(others.map(() => 'box'))
    expect(other.left).toEqual({ icons: others.length })
  })

  it('counts the icon of a group and draws none', async () => {
    const { doc, left } = await opened([thing('group', 'yard', { icon: 'database', title: 'Yard' }), thing('group', 'pier', { icon: 'anchor' }), thing('group', 'shed')])
    expect(drawnOf(doc)).toEqual([['z1', 'zone', 'Yard'], ['z2', 'zone', 'pier'], ['z3', 'zone', 'shed']]) // prettier-ignore
    expect(left).toEqual({ groupIcons: 2 })
  })

  it('names a thing only after it is declared: a second thing of an id, a longer id and an edge to what is no service above it are left out and counted', async () => {
    const long = 'a'.repeat(MERMAID_LIMITS.id)
    const { doc, counts, left } = await opened([
      thing('service', 'quay', { around: 'yard' }),
      thing('group', 'yard'),
      thing('service', 'quay', { title: 'Second' }),
      thing('group', 'quay'),
      thing('service', long, { title: 'Long' }),
      thing('service', `${long}a`, { title: 'Longer' }),
      thing('service', 'crane', { around: 'quay' }),
      'quay:R -- L:yard',
      'quay:R -- L:nobody',
      'yard:R -- L:quay',
      'quay:R -- L:late',
      thing('service', 'late'),
      `quay:R -- L:${long}`,
    ])
    expect(drawnOf(doc)).toEqual([['n1', 'box', 'quay'], ['n2', 'box', 'Long'], ['n3', 'box', 'crane'], ['n4', 'box', 'late'], ['z1', 'zone', 'yard']]) // prettier-ignore
    expect(counts).toEqual({ parts: 1, shapes: 5, connectors: 1 })
    expect(edgesOf(doc, between)).toEqual([['n1', 'n2']])
    expect(left).toMatchObject({ notRead: 5, looseConnectors: 4 })
    expect(inside(named(doc, 'quay'), named(doc, 'yard'))).toBe(false)
  })

  it('begins an edge at the end that its sides set first, keeps a head at the end where it is written, and keeps the sides that the laid drawing agrees with', async () => {
    const { doc, left } = await opened([...FOUR, 'a:R --> L:b', 'c:L <-- R:b', 'a:B -- T:d'])
    expect(edgesOf(doc, between)).toEqual([['n1', 'n2'], ['n2', 'n3'], ['n1', 'n4']]) // prettier-ignore
    expect(edgesOf(doc, heads)).toEqual([['none', 'arrow'], ['none', 'arrow'], ['none', 'none']]) // prettier-ignore
    expect(edgesOf(doc, sides)).toEqual([['e', 'w'], ['e', 'w'], ['auto', 'auto']]) // prettier-ignore
    expect(left).toEqual({ layoutHints: 1 })
    const [a, b, c] = ['a', 'b', 'c'].map((label) => middle(named(doc, label)))
    expect(a.x).toBeLessThan(b.x)
    expect(b.x).toBeLessThan(c.x)
  })

  it('runs downwards where more edges set one thing under another than beside it', async () => {
    const { doc, left } = await opened([...FOUR, 'a:B --> T:b', 'c:T -- B:b', 'a:R <-- L:d'])
    expect(edgesOf(doc, between)).toEqual([['n1', 'n2'], ['n2', 'n3'], ['n1', 'n4']]) // prettier-ignore
    expect(edgesOf(doc, heads)).toEqual([['none', 'arrow'], ['none', 'none'], ['arrow', 'none']]) // prettier-ignore
    expect(edgesOf(doc, sides)).toEqual([['s', 'n'], ['s', 'n'], ['auto', 'auto']]) // prettier-ignore
    expect(left).toEqual({ layoutHints: 1 })
    const [a, b, c] = ['a', 'b', 'c'].map((label) => middle(named(doc, label)))
    expect(a.z).toBeLessThan(b.z)
    expect(b.z).toBeLessThan(c.z)
  })

  it('ends an edge that is written out of a group on the zone of that group, and leaves out an edge from a zone to itself', async () => {
    const { doc, left } = await opened([
      thing('group', 'yard'),
      thing('service', 'quay', { around: 'yard' }),
      thing('service', 'crane', { around: 'yard' }),
      thing('service', 'gate'),
      'gate:R --> L:quay{group}',
      'gate{group}:R -- L:crane',
      'quay{group}:R -- L:crane{group}',
      'quay { group } :B -- T: gate',
    ])
    expect(edgesOf(doc, between)).toEqual([['n3', 'z1'], ['n3', 'n2'], ['z1', 'n3']]) // prettier-ignore
    expect(left.looseConnectors).toBe(1)
  })

  it('keeps groups as deep in one another as a diagram keeps zones, and merges a deeper one into the zone around it', async () => {
    const deep = IMPORT_LIMITS.zonesDeep
    const groups = many(deep + 3, (n) => thing('group', `g${n}`, n > 1 ? { around: `g${n - 1}` } : {}))
    const { doc, counts, left } = await opened([...groups, thing('service', 'quay', { around: `g${deep + 3}` })])
    expect(counts.shapes).toBe(deep + 1)
    expect(left).toEqual({ groupsMerged: 3 })
    expect(inside(named(doc, 'quay'), named(doc, `g${deep}`))).toBe(true)
  })

  it('opens a file of as many things and of as many edges as a diagram keeps, and refuses one more of either with both counts', async () => {
    const most = IMPORT_LIMITS.laidOfEach
    const services = (count: number): string[] => many(count, (n) => thing('service', `s${n}`))
    expect((await opened(services(most))).counts).toEqual({ parts: 1, shapes: most, connectors: 0 })
    expect(await refusal(services(most + 1))).toEqual({ kind: 'tooMany', shapes: most + 1, connectors: 0, most })
    const edges = (count: number): string[] => [...services(2), ...many(count, () => 's1:R -- L:s2')]
    expect((await opened(edges(most))).counts.connectors).toBe(most)
    expect(await refusal(edges(most + 5))).toEqual({ kind: 'tooMany', shapes: 2, connectors: most + 1, most })
  })

  it('refuses a text under the header that declares no service, no group and no junction, in a sentence that says what such a file needs', async () => {
    const refused: Refused = { kind: 'own', key: 'architectureNoStatement' }
    for (const statements of [['Dear', 'reader'], ['quay:R -- L:ledger'], ['align row quay ledger'], []]) expect(await refusal(statements)).toEqual(refused)
    const bytes = bytesOf(architecture(['Dear', 'reader']))
    const needs = 'is a Mermaid architecture diagram that holds no service, no group and no junction'
    expect(refusedSays(mermaid, { name: 'pier.mmd', bytes: bytes.length }, refused, 'opened', importer)).toBe(`“pier.mmd” ${needs}, so nothing was opened.`)
    expect(keptSays(mermaid, bytes.length, refused, importer)).toBe(`It ${needs}, so it was kept as a file.`)
  })

  it('reads a line that has the form of an edge as an edge whatever its first id, and reads past what describes or styles the chart', async () => {
    const ids = ['style', 'class', 'click', 'direction', 'accTitle', 'align', 'group', 'service']
    const { counts, left } = await opened([
      ...ids.map((id) => thing('service', id)),
      'style:R -- L:class',
      'accTitle:R -- L:click',
      'accTitle: R -- L: direction',
      'align{group}:R -- L:group',
      'service:R -- L:style',
      'accTitle: A harbour',
      'accDescr: What a harbour holds',
      'style quay fill:#fff',
      'title Harbour',
    ])
    expect(counts).toEqual({ parts: 1, shapes: ids.length, connectors: 5 })
    expect(left).toMatchObject({ styles: 1, notRead: 1 })
    expect((await opened([...FOUR, 'align row a b', 'align column c d'])).left).toEqual({ layoutHints: 2 })
  })

  it('keeps a title as text and keeps no icon word and no address of the file', async () => {
    const { doc, left } = await opened([
      thing('service', 'quay', { icon: address('icon.svg'), title: `${tag('b')}Deep${tag('/b')} quay` }),
      thing('group', 'yard', { title: `Yard${tag('br')}north` }),
      thing('service', 'crane', { title: 'architecture-beta' }),
      thing('service', 'gate', { title: 'service ledger(database)' }),
    ])
    expect(drawnOf(doc)).toEqual([['n1', 'box', 'Deep quay'], ['n2', 'box', 'architecture-beta'], ['n3', 'box', 'service ledger(database)'], ['z1', 'zone', 'Yard\nnorth']]) // prettier-ignore
    expect(left.icons).toBe(1)
    const kept = JSON.stringify(doc)
    for (const word of ['example.com', 'icon.svg', 'https']) expect(kept).not.toContain(word)
  })
})
