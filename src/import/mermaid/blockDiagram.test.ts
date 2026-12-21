import { describe, expect, it } from 'vitest'
import { parseDocument } from '../../model/validate'
import { IMPORT_LIMITS } from '../limits'
import { importer } from './index'
import { BLOCK_WORDS } from './kinds'
import { MERMAID_LIMITS } from './limits'
import { drawnOf } from './read'
import { blockDiagram, blockOf, bytesOf, many } from './testing/text'

const walked = (lines: readonly string[], header?: string) => drawnOf(bytesOf(blockDiagram(lines, header)))

/** What a block diagram of these lines draws, with the count of each kind that was left out. */
function read(lines: readonly string[], header?: string) {
  const out = walked(lines, header)
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  const { shapes, zones, connectors, direction } = out.drawn
  const name = (end: (typeof connectors)[number]['from']): string => ('shape' in end ? shapes[end.shape].label : `zone ${end.zone}`)
  return {
    shapes: shapes.map(({ kind, label, zone }) => (zone === undefined ? [kind, label] : [kind, label, zone])),
    zones,
    direction,
    ties: connectors.map(({ from, to, label, style }) => [name(from), name(to), label ?? '', style?.arrowEnd]),
    left: Object.fromEntries([...out.tally]),
  }
}
const labelsOf = (lines: readonly string[]): unknown[] => read(lines).shapes.map(([, label]) => label)

describe('a Mermaid block diagram', () => {
  it('draws three blocks on a line as three boxes and no connector, on the line of the header word too, and runs to the right', () => {
    const three = { shapes: [['box', 'oven'], ['box', 'dough'], ['box', 'till']], zones: [], direction: 'right', ties: [], left: {} } // prettier-ignore
    expect(read(['oven dough till'])).toEqual(three)
    expect(read([], 'block oven dough till')).toEqual(three)
    expect(read(['oven dough till'], 'block-beta')).toEqual(three)
  })

  it('reads past a semicolon at the end of a line of blocks and of an edge: the line is what it is without it', () => {
    expect(read(['oven dough;', 'oven --> dough ; ', ';'])).toEqual({ shapes: [['box', 'oven'], ['box', 'dough']], zones: [], direction: 'right', ties: [['oven', 'dough', '', 'arrow']], left: {} }) // prettier-ignore
  })

  it('draws each bracket form as the kind that a flowchart draws it as, a block with no words under its id, and a block arrow as a counted plain box with its words', () => {
    const { shapes, left } = read([
      'a["Loaf"] b("Bun") c(["Roll"]) d[["Tray"]] e[("Flour")] f(("Yeast")) g{"Proof"} h{{"Knead"}}',
      'i[/"Salt"/] j>"Rye"] k((("Crust"))) plain l[Seed]',
      'peel<["To the oven"]>(right) lift<["Up"]>(x, down) none<[" "]>(left)',
    ])
    expect(shapes).toEqual([['box', 'Loaf'], ['roundedBox', 'Bun'], ['roundedBox', 'Roll'], ['box', 'Tray'], ['cylinder', 'Flour'], ['ellipse', 'Yeast'], ['diamond', 'Proof'], ['hexagon', 'Knead'], ['parallelogram', 'Salt'], ['box', 'Rye'], ['ellipse', 'Crust'], ['box', 'plain'], ['box', 'Seed'], ['box', 'To the oven'], ['box', 'Up'], ['box', 'none']]) // prettier-ignore
    expect(left).toEqual({ otherShapes: 6 })
  })

  it('does not read a block arrow that says no way, more than two ways or no closing bracket', () => {
    expect(read(['oven', 'peel<["Up"]>', 'peel<["Up"]>()', 'peel<["Up"]>(x, y, down)', 'peel<["Up"]>(right', 'peel<["Up"](right)'])).toMatchObject({ shapes: [['box', 'oven']], left: { notRead: 5 } })
  })

  it('draws a block of blocks as a zone with no words and its blocks in it, one in another, and ends an edge to its id on the zone', () => {
    const out = read([...blockOf(['oven', ...blockOf(['rack'], 'racks:2')], 'bakehouse'), ...blockOf(['till']), 'dough --> bakehouse', 'rack --> racks'])
    expect(out.zones).toEqual([{ label: '' }, { label: '', zone: 0 }, { label: '' }])
    expect(out.shapes).toEqual([['box', 'oven', 0], ['box', 'rack', 1], ['box', 'till', 2], ['box', 'dough']]) // prettier-ignore
    expect(out.ties).toEqual([['dough', 'zone 0', '', 'arrow'], ['rack', 'zone 1', '', 'arrow']]) // prettier-ignore
    expect(out.left).toEqual({ layoutHints: 1 })
  })

  it('takes the word that opens a block of blocks with more on its line, or with a colon and no id, for the id of a block', () => {
    expect(read(['block oven', 'block:', 'block:racks till', 'end'])).toMatchObject({ shapes: [['box', 'block'], ['box', 'oven'], ['box', 'block:'], ['box', 'block:racks'], ['box', 'till']], zones: [], left: { notRead: 1 } }) // prettier-ignore
  })

  it('keeps no zone deeper than a diagram keeps: a deeper block of blocks joins the last zone, its id names that one, and it is counted', () => {
    const deep = IMPORT_LIMITS.zonesDeep
    const out = read([...many(deep, (n) => `block:z${n}`), 'block:under', 'oven', 'end', 'end', 'till', 'dough --> under'])
    expect(out.zones).toHaveLength(deep)
    expect(out.shapes).toEqual([['box', 'oven', deep - 1], ['box', 'till', deep - 2], ['box', 'dough', deep - 2]]) // prettier-ignore
    expect(out.ties).toEqual([['dough', `zone ${deep - 1}`, '', 'arrow']])
    expect(out.left).toEqual({ blocksMerged: 1 })
    expect(importer.leftOut?.blocksMerged?.one).toBe('1 block that holds blocks, merged into the one around it')
  })

  it('counts columns, a width and a space once a statement and draws nothing of them', () => {
    const out = read(['columns 3', 'columns auto', 'oven:2 space dough:3 space:2', 'space', 'till["Till"]:2'])
    expect(out.shapes).toEqual([['box', 'oven'], ['box', 'dough'], ['box', 'Till']]) // prettier-ignore
    expect(out.left).toEqual({ layoutHints: 5 })
  })

  it('takes a colon for a letter of the id wherever no digits alone follow it up to a blank or the end of the line, and no width of nought for a number', () => {
    expect(labelsOf(['oven: :2 dough:2x till:0 rack:2:3 columns wide', 'loaf:2["Loaf"]', 'bun:3-->loaf:2'])).toEqual(['oven:', ':2', 'dough:2x', 'till', 'rack:2', 'columns', 'wide', 'Loaf', 'bun:3', 'loaf'])
    expect(read(['oven: :2 dough:2x till:0 rack:2:3 columns wide']).left).toEqual({ layoutHints: 1 })
    expect(read(['oven', 'dough["Dough"]:2x', 'till["Till"]rack', 'columns 3 wide']).left).toEqual({ notRead: 2 })
  })

  it('keeps the words of an edge without their quotes, draws an edge with no head as a line with none, and reads one edge a line', () => {
    const out = read(['oven -- "bakes" --> loaf', 'oven -->|"cools"| rack', 'loaf --- rack', 'loaf --> rack --> till', 'oven space --> loaf'])
    expect(out.ties).toEqual([['oven', 'loaf', 'bakes', 'arrow'], ['oven', 'rack', 'cools', 'arrow'], ['loaf', 'rack', '', 'none']]) // prettier-ignore
    expect(out.left).toEqual({ notRead: 2 })
  })

  it('declares an end of an edge that is new in the zone that is open, and leaves out and counts an edge from a zone to itself', () => {
    const out = read(blockOf(['oven("Oven") --> loaf', 'bakehouse --> bakehouse'], 'bakehouse'))
    expect(out.shapes).toEqual([['roundedBox', 'Oven', 0], ['box', 'loaf', 0]]) // prettier-ignore
    expect(out.ties).toEqual([['Oven', 'loaf', '', 'arrow']])
    expect(out.left).toEqual({ looseConnectors: 1 })
  })

  it('counts a line that begins with a word of a statement that draws nothing and keeps no word of it, and takes such a word alone or before a link for the id of a block', () => {
    const out = read(['oven dough', 'style oven fill:#963,stroke:#333;', 'classDef warm fill:#fc9;', 'class oven warm', 'style dough till', 'style', 'class --> oven', 'linkStyle 0 stroke:#333', 'click oven call bake()', 'direction LR', 'accTitle: A bakery', 'click'])
    expect(out.shapes.map(([, label]) => label)).toEqual(['oven', 'dough', 'style', 'class', 'click'])
    expect(out.ties).toEqual([['class', 'oven', '', 'arrow']])
    expect(out.left).toEqual({ styles: 5, links: 1, layoutHints: 1 })
  })

  it('reads words in quotes that close on a later line as one label, and ends words in quotes that no quote closes with their line', () => {
    expect(read(['oven["Stone', 'oven"] dough;', 'till']).shapes).toEqual([['box', 'Stone\noven'], ['box', 'dough'], ['box', 'till']]) // prettier-ignore
    expect(read(['oven["Stone oven', 'dough', 'till --> oven'])).toMatchObject({ shapes: [['box', 'Stone oven'], ['box', 'dough'], ['box', 'till']], ties: [['till', 'Stone oven', '', 'arrow']], left: {} }) // prettier-ignore
    expect(read(['peel<["To the oven', 'dough']).left).toEqual({ notRead: 1 })
    expect(read(['oven -->|"bakes| loaf', 'dough']).left).toEqual({ notRead: 1 })
  })

  it('ends a description in braces at its brace on the line of the last quote of the text too: its lines draw no block, and a block after its brace is drawn', () => {
    for (const opens of ['accDescr { warm bread', 'accDescr { say "warm', 'accTitle{ the "bakery']) {
      const out = read(['oven', opens, 'rye wheat', 'spelt', '} till --> oven'])
      expect(out.shapes).toEqual([['box', 'oven'], ['box', 'till']]) // prettier-ignore
      expect(out.ties).toEqual([['till', 'oven', '', 'arrow']])
      expect(out.left).toEqual({})
    }
    expect(read(['oven', 'accDescr { say "warm', 'rye wheat', 'spelt']).shapes).toEqual([['box', 'oven']])
  })

  it('does not read a lone end, an id longer than an id may be or details after an at sign, and ends a block of blocks that never closes with the text', () => {
    const long = MERMAID_LIMITS.id + 1
    const out = read(['end', 'x'.repeat(long), `block:${'y'.repeat(long)}`, 'oven@{ shape: cyl }', 'block:bakehouse', 'oven'])
    expect(out).toMatchObject({ shapes: [['box', 'oven', 0]], zones: [{ label: '' }], left: { notRead: 4 } })
  })

  it('opens under each of its header words, and refuses a block diagram with no block under a key that says what it needs', async () => {
    for (const header of BLOCK_WORDS) {
      const out = await importer.read(bytesOf(blockDiagram(['oven dough', 'oven --> dough'], header)), 'bakery.mmd')
      expect('refused' in out ? out.refused : out.counts).toEqual({ parts: 1, shapes: 2, connectors: 1 })
    }
    expect(walked(['columns 3', ...blockOf([]), 'space'])).toEqual({ refused: { kind: 'own', key: 'blockNoBlock' } })
    expect(importer.refusals?.blockNoBlock?.why).toBe('is a Mermaid block diagram that holds no block')
  })

  it('lays a zone with no words out with its blocks, and the diagram reads back with no repair', async () => {
    const out = await importer.read(bytesOf(blockDiagram([...blockOf(['oven dough'], 'bakehouse'), 'till --> bakehouse'])), 'bakery.mmd')
    if ('refused' in out) throw new Error(`refused: ${JSON.stringify(out.refused)}`)
    expect(Object.values(out.doc.nodes).map(({ kind, label }) => [kind, label])).toEqual([['box', 'oven'], ['box', 'dough'], ['box', 'till'], ['zone', '']]) // prettier-ignore
    expect(out.counts).toEqual({ parts: 1, shapes: 4, connectors: 1 })
    expect(parseDocument(JSON.parse(JSON.stringify(out.doc))).repairs).toBe(0)
  })
})
