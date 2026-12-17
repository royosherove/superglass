import { describe, expect, it } from 'vitest'
import { importer } from './index'
import { fieldsSaid, said, wordsSaid } from './labels'
import { DOT_LIMITS } from './limits'
import { bytesOf, cluster, defaults, digraph, edge, graph, node } from './testing/file'
import { labelsOf, leftOutOf, opened } from './testing/read'

const KEPT = DOT_LIMITS.labelCharacters
const READ = KEPT * DOT_LIMITS.labelRead
/** A word that no label may hold: it stands only in what a file names to be fetched. */
const SECRET = 'Zanzibar'

/** Fills where every escape stands for nothing, and each ask of one is counted. */
class Asked extends Map<string, string> {
  asks = 0
  override get(): string {
    this.asks += 1
    return ''
  }
}

/** A letter of two halves, and as many plain letters as leave room for one half of it in a label. */
const FACE = String.fromCodePoint(0x1f600)
const FULL_BUT_ONE = 'x'.repeat(KEPT - 1)

const labelOfEdge = (text: string): string | undefined => opened(text).drawn.connectors[0].label
const table = (...rows: string[][]): string => `<<table>${rows.map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</table>>`

describe('the words of a record', () => {
  it('lays each field on a line, through the braces that turn the fields, and drops a port', () => {
    const read = opened(digraph(node('r', { shape: 'record', label: '{ head |{ <in> left | right }| <out> foot }' })))
    expect(labelsOf(read)).toEqual(['head\nleft\nright\nfoot'])
  })

  it('takes a sign after a backslash as a word, and breaks a line inside a field', () => {
    const read = opened(digraph(node('r', { shape: 'record', label: '\\{x\\}\\|y\\<z\\>|two\\nlines|a\\ b' })))
    expect(labelsOf(read)).toEqual(['{x}|y<z>\ntwo\nlines\na b'])
  })

  it('writes out the name of the node, and stands under the name where it has no label or no word', () => {
    const read = opened(digraph(node('queue', { shape: 'record', label: '\\N|jobs' }), node('bare', { shape: 'Mrecord' }), node('ports', { shape: 'record', label: '<a>|<b>|' })))
    expect(labelsOf(read)).toEqual(['queue\njobs', 'bare', 'ports'])
    expect(leftOutOf(read, 'tables')).toBe(3)
  })

  it('reads a label between angle brackets of a record as a table, not as fields', () => {
    const read = opened(digraph(node('r', { shape: 'record', label: table(['a|b']) })))
    expect(labelsOf(read)).toEqual(['a|b'])
  })
})

describe('the words of a label between angle brackets', () => {
  it('lays a row of a table on a line with its cells side by side', () => {
    const read = opened(digraph(node('t', { shape: 'plaintext', label: table(['Name', 'Type'], ['id', 'number']) })))
    expect(read.drawn.shapes).toEqual([{ kind: 'box', label: 'Name Type\nid number' }])
    expect(leftOutOf(read, 'tables')).toBe(1)
  })

  it('drops the tags of words, breaks a line at a break, and reads a reference once', () => {
    const read = opened(digraph(node('a', { label: '<<b>Bold</b> and <i>slanted</i><br/>R&amp;D &lt;b&gt;>' })))
    expect(labelsOf(read)).toEqual(['Bold and slanted\nR&D <b>'])
  })

  it('gives an edge and a cluster their words too, and counts neither as not read', () => {
    const read = opened(digraph(cluster('x', '<<b>Team</b> one>', node('a')), edge(['a', 'b'], { label: '<<i>calls</i>>' })))
    expect(read.drawn.zones[0].label).toBe('Team one')
    expect(read.drawn.connectors[0].label).toBe('calls')
    expect(leftOutOf(read, 'notRead')).toBe(0)
  })

  it('fills in no escape: a backslash and a letter are words there', () => {
    expect(labelsOf(opened(digraph(node('a', { label: '<\\N>' }))))).toEqual(['\\N'])
  })

  it('stands a node under its name where the label holds no word, and gives an edge no label', () => {
    const read = opened(digraph(node('logo', { label: '<<table><tr><td><img src="logo.png"/></td></tr></table>>' }), edge(['logo', 'b'], { label: '<<br/>>' })))
    expect(labelsOf(read)).toEqual(['logo', 'b'])
    expect(read.drawn.connectors[0].label).toBeUndefined()
  })
})

describe('the escapes of a label that name a thing', () => {
  it('writes out the edge, its tail and its head on an edge, with the sign of the graph between them', () => {
    expect(labelOfEdge('digraph g { a -> b [label="\\E from \\T to \\H in \\G"] }')).toBe('a->b from a to b in g')
    expect(labelOfEdge('graph { a -- b [label="\\E"] }')).toBe('a--b')
  })

  it('writes out the name of a cluster in its own title, and a quoted name of the graph as it reads', () => {
    const read = opened('digraph "my plan" { subgraph cluster_x { label="\\G"; a [label="\\G"] } }')
    expect(read.drawn.zones[0].label).toBe('cluster_x')
    expect(labelsOf(read)).toEqual(['my plan'])
  })

  it('leaves an escape as it is written where it names nothing: of an edge on a node, of a node on an edge', () => {
    const read = opened(digraph(node('a', { label: '\\E \\T \\H' }), edge(['a', 'b'], { label: '\\N' })))
    expect(labelsOf(read)[0]).toBe('\\E \\T \\H')
    expect(read.drawn.connectors[0].label).toBe('\\N')
  })
})

describe('a label that means harm', () => {
  it('keeps the name of a node written out a thousand times within the bound of a label, and counts the cut', () => {
    const name = 'n'.repeat(100)
    const read = opened(digraph(node(name, { label: '\\N'.repeat(1_000) })))
    expect(labelsOf(read)).toEqual(['n'.repeat(KEPT)])
    expect(leftOutOf(read, 'notRead')).toBe(1)
  })

  it('writes out no more of a name of a megabyte than a label keeps, on a node, in a record and on an edge', () => {
    const long = 'm'.repeat(1_048_576)
    const read = opened(digraph(node(long, { label: 'x\\N\\N' }), node('r', { shape: 'record', label: 'a|\\G' }), edge([long, long], { label: '\\E' })).replace('digraph', `digraph ${long}`))
    expect(labelsOf(read).map((label) => label.length)).toEqual([KEPT, KEPT])
    expect(read.drawn.connectors[0].label).toHaveLength(KEPT)
  })

  it('reads a bounded stretch of a record and of a table: a word past it is not in the label, and the cut is counted', () => {
    const read = opened(digraph(node('r', { shape: 'record', label: `first|${'{'.repeat(READ)}|late` }), node('t', { label: `<<b>first</b>${'<i></i>'.repeat(READ / 7 + 1)}late>` })))
    expect(labelsOf(read)).toEqual(['first', 'first'])
    expect(leftOutOf(read, 'notRead')).toBe(2)
  })

  it('takes no half of a tag for words where the stretch that is read ends inside it', () => {
    const picture = `<IMG SRC="/opt/${SECRET}/c.png"/>`
    const before = `<font color="${'a'.repeat(READ - 40)}">w</font>`
    const read = opened(digraph(node('t', { label: `<${before}${picture}>` })))
    expect(before.length).toBeLessThan(READ)
    expect(before.length + picture.length).toBeGreaterThan(READ)
    expect(labelsOf(read)).toEqual(['w'])
  })

  it('keeps no value of a key, a cell, a picture or a font that names a file or an address, over a record and over a table', async () => {
    const text = digraph(
      node('r', { shape: 'record', label: '{in|<p> out}', image: `/opt/${SECRET}/r.png`, URL: `http://127.0.0.1:9/${SECRET}`, href: `http://127.0.0.1:9/${SECRET}`, fontpath: `/opt/${SECRET}/fonts` }),
      node('t', {
        shape: 'none',
        fontpath: `/opt/${SECRET}/fonts`,
        label: `<<table href="http://127.0.0.1:9/${SECRET}"><tr><td href="http://127.0.0.1:9/${SECRET}" title="${SECRET}"><IMG SRC="/opt/${SECRET}/c.png"/>seen</td><td><font face="/opt/${SECRET}/f.ttf">words</font></td></tr></table>>`,
      }),
      edge(['r', 't'], { label: `<<a href="http://127.0.0.1:9/${SECRET}">goes</a>>`, URL: `http://127.0.0.1:9/${SECRET}` }),
    )
    const read = await importer.read(bytesOf(text), 'plan.gv')
    expect('doc' in read && Object.values(read.doc.nodes).map((one) => one.label)).toEqual(['in\nout', 'seen words'])
    expect('doc' in read && Object.values(read.doc.edges).map((one) => one.label)).toEqual(['goes'])
    expect(JSON.stringify(read)).not.toContain(SECRET)
  })

  it('reads a graph of a thousand nodes that share one long table as their label', () => {
    const rows = Array.from({ length: 2_000 }, (_, at) => [`cell ${at}`])
    const read = opened(graph(`node [label=${table(...rows)}];`, ...Array.from({ length: 1_000 }, (_, at) => node(`n${at}`))))
    expect(read.drawn.shapes).toHaveLength(1_000)
    expect(new Set(labelsOf(read).slice(0, 90)).size).toBe(1)
    expect(labelsOf(read).reduce((sum, label) => sum + label.length, 0)).toBeLessThanOrEqual(1_000_000)
  })

  it('walks a bounded stretch of a plain label: of 8 MB of escapes that stand for nothing it asks for no more than the stretch holds', () => {
    const asked = new Asked()
    expect(said('\\G'.repeat(4_000_000), KEPT, asked)).toEqual({ text: '', cut: true })
    expect(asked.asks).toBe(READ / 2)
    expect(said('\\G'.repeat(READ / 2), KEPT, new Asked())).toEqual({ text: '', cut: false })
  })

  it('takes no first half of an escape for a word where the stretch that is read ends inside it', () => {
    expect(said(`a${'\\G'.repeat(READ)}`, KEPT, new Asked())).toEqual({ text: 'a', cut: true })
  })

  it('leaves the label empty on each node and edge that shares such a label, and counts each as not read', () => {
    const read = opened(digraph(defaults('node', { label: '\\G'.repeat(READ) }), node('a'), node(''), edge(['', ''], { label: '\\T\\H'.repeat(READ) })))
    expect(labelsOf(read)).toEqual(['', ''])
    expect(read.drawn.connectors.map((connector) => connector.label)).toEqual([undefined])
    expect(leftOutOf(read, 'notRead')).toBe(3)
  })
})

describe('a label that is cut at its bound', () => {
  it('ends in a whole letter where it is plain, and where an escape writes the letter out', () => {
    expect(said(`${FULL_BUT_ONE}${FACE}y`, KEPT, new Map())).toEqual({ text: FULL_BUT_ONE, cut: true })
    expect(said(`${FULL_BUT_ONE}\\N`, KEPT, new Map([['N', FACE]]))).toEqual({ text: FULL_BUT_ONE, cut: true })
  })

  it('ends in a whole letter in a record and between angle brackets', () => {
    expect(fieldsSaid(`${FULL_BUT_ONE}${FACE}|y`, KEPT, new Map())).toEqual({ text: FULL_BUT_ONE, cut: true })
    expect(wordsSaid(`<b>${FULL_BUT_ONE}${FACE}y</b>`, KEPT)).toEqual({ text: FULL_BUT_ONE, cut: true })
  })

  it('takes no half of a letter where the stretch that is read ends inside it', () => {
    expect(said(`${'\\G'.repeat(READ / 2 - 1)}x${FACE}`, KEPT, new Asked())).toEqual({ text: 'x', cut: true })
    expect(fieldsSaid(`${'{'.repeat(READ - 2)}x${FACE}`, KEPT, new Map())).toEqual({ text: 'x', cut: true })
  })

  it('writes the name of a node out to a whole letter', () => {
    const read = opened(digraph(node(`${FULL_BUT_ONE}${FACE}z`, { label: '\\N' })))
    expect(labelsOf(read)).toEqual([FULL_BUT_ONE])
  })

  it('lays nothing after the cut: a short word past a letter that found no room is not in the label', () => {
    expect(said(`${FULL_BUT_ONE}\\Ny`, KEPT, new Map([['N', FACE]])).text).toBe(FULL_BUT_ONE)
    expect(fieldsSaid(`${FULL_BUT_ONE}${FACE}y`, KEPT, new Map()).text).toBe(FULL_BUT_ONE)
  })
})
