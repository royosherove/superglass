import { describe, expect, it } from 'vitest'
import { GROUP_WORDS } from '../../../factory/advice'
import { addDecision } from '../../../model/decisions'
import { marksLeftIn, withMarksThatGo } from '../../../model/testing/unseenMarks'
import type { ArchDocument } from '../../../model/types'
import { nameOf } from '../../../model/unwrap'
import { contentOf } from '../../../model/diagrams'
import { parseDocument, serializeDocument } from '../../../model/validate'
import { loadSample, SAMPLES } from '../../../samples'
import { roomFor } from '../../../testing/time'
import { checkThreatModel, ROWS_BOUND } from '../../../threats/check'
import { NOT_READ, readOrNot } from '../../../threats/bound'
import { chanceFrom, crossedWithIdle, housed, knot, onePlace, oneSquare, overlapped, sideBySide, soup } from '../../../threats/largeDrawings'
import { lineIn } from '../../../threats/linesTesting'
import { made as drawing, storeys } from '../../../threats/testing'
import { threatCheckLines } from '../../../threats/text'
import { designDocument, documentHtml, documentMarkdown, SECTIONS } from '..'
import type { DocBlock, SectionId } from '..'
import { idWritten } from '../testkit'
import { threatsSection } from './threats'

const MADE = '2026-11-27T04:00:00.000Z'
const PART: SectionId = 'threats'
const EVERY_OTHER_PART = SECTIONS.map((section) => section.id).filter((id) => id !== PART)

const sample = (id: string): ArchDocument => {
  const doc = loadSample(id)
  if (!doc) throw new Error(`no example ${id}`)
  return structuredClone(doc)
}

/** The examples in which the check reads a trust boundary, and those in which it reads none. */
const BOUNDED = SAMPLES.map((one) => one.id).filter((id) => checkThreatModel(sample(id)).read.boundaries.length > 0)
const OPEN = SAMPLES.map((one) => one.id).filter((id) => !BOUNDED.includes(id))

/** The part alone, as blocks; empty where the document leaves it out. */
const partOf = (doc: ArchDocument): DocBlock[] => designDocument(doc, { made: MADE, sections: [PART] }).sections.find((section) => section.id === PART)?.blocks ?? []
const written = (doc: ArchDocument): string => documentMarkdown(designDocument(doc, { made: MADE, sections: [PART] }))

type Table = Extract<DocBlock, { block: 'table' }>
const tables = (blocks: readonly DocBlock[]): Table[] => blocks.filter((block): block is Table => block.block === 'table')
const paragraphs = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((block) => (block.block === 'words' ? [block.words] : []))
const headings = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((block) => (block.block === 'heading' ? [block.words] : []))
const lists = (blocks: readonly DocBlock[]): string[][] => blocks.flatMap((block) => (block.block === 'list' ? [block.items] : []))

/** Two trust boundaries, one inside the other, with a shape in each and one outside both; a flow into both and a flow out of the inner one. */
function nested(): ArchDocument {
  const d = drawing()
  d.zone('outer', 'ground', [0, 0, 1000, 1000])
  d.zone('inner', 'ground', [0, 0, 400, 400])
  d.shape('vault', 'ground', 0, 0)
  d.shape('desk', 'ground', 350, 350)
  d.shape('street', 'ground', 2000, 0)
  d.flow('street', 'vault')
  d.flow('vault', 'desk')
  return d.doc
}

describe('a drawing with no trust boundary', () => {
  it.each(OPEN)('of the example %s has no part "Threat model", and its document is the one made with the part not asked', (id) => {
    const doc = sample(id)
    const whole = designDocument(doc, { made: MADE })
    expect(whole.sections.map((section) => section.id)).not.toContain(PART)
    expect(JSON.stringify(whole)).toBe(JSON.stringify(designDocument(doc, { made: MADE, sections: EVERY_OTHER_PART })))
  })

  it('has no part, whatever zones, shapes and flows it holds', () => {
    const d = drawing()
    d.zone('frame', 'ground', [0, 0, 1000, 1000], null)
    d.shape('a', 'ground', 0, 0)
    d.shape('b', 'ground', 2000, 0)
    d.flow('b', 'a')
    expect(partOf(d.doc)).toEqual([])
  })
})

describe('the part "Threat model" of an example that holds a trust boundary', () => {
  it('stands after the diagrams inside and before the scenarios, in the list that a document is written by', () => {
    const ids = SECTIONS.map((section) => section.id)
    expect(ids.slice(ids.indexOf('inside'), ids.indexOf('scenarios') + 1)).toEqual(['inside', PART, 'scenarios'])
    expect(SECTIONS.find((section) => section.id === PART)?.name).toBe('Threat model')
  })

  it('of the trust levels on storeys says what was read, each boundary with what stands in it, and each flow that crosses with its words', () => {
    const blocks = partOf(sample('threats-by-trust'))
    expect(blocks[0]).toEqual({ block: 'heading', level: 2, words: 'Threat model', page: true })
    expect(paragraphs(blocks)[0]).toBe('The drawing shows 3 trust boundaries, 10 shapes and 9 flows. 5 flows cross a boundary. Read from the drawing on 27 November 2026: it says nothing about the system as built.')
    const [boundaries, flows] = tables(blocks)
    expect(boundaries.head).toEqual(['Trust boundary', 'What stands in it', 'Boundaries inside it'])
    expect(boundaries.rows.find(([name]) => name === 'Trust boundary: the data tier')).toEqual(['Trust boundary: the data tier', 'Audit log and Rentals database', 'None'])
    expect(paragraphs(blocks)[1]).toBe('Levels of trust, from the least trusted down: "Outside", "Bike share cloud" and "Data tier".')
    expect(flows.head).toEqual(['From', 'To', 'It says', 'It crosses', 'Level of trust'])
    expect(flows.rows).toContainEqual(['Dock', 'Rentals database', 'Plain SQL', 'out of Trust boundary: outside; into Trust boundary: the data tier', 'falls into more trust'])
    expect(flows.rows.map((row) => row[4])).toEqual(['falls into more trust', 'climbs out', 'falls into more trust', 'falls into more trust', 'falls into more trust'])
    expect(flows.rows).toHaveLength(5)
  })

  it.each(BOUNDED)('of the example %s says the counts and the rows of the list, to the letter', (id) => {
    const check = checkThreatModel(sample(id))
    const blocks = partOf(sample(id))
    const [boundaries, flows] = tables(blocks)
    expect(boundaries.rows).toHaveLength(check.read.boundaries.length)
    expect(flows.rows).toHaveLength(check.read.crossing)
    expect(paragraphs(blocks)[0]).toContain(`${check.read.shapes} shapes and ${check.read.flows} flows`)
    expect(lists(blocks).flat()).toEqual(check.rows.map((row) => `${row.name}: ${row.sentence}`))
    // A drawing in which the list finds nothing (the bike share with its six threats) says so in one sentence, under no heading.
    const groups = (['warning', 'hint'] as const).filter((level) => check.rows.some((row) => row.level === level)).map((level) => GROUP_WORDS[level])
    expect(headings(blocks).slice(3)).toEqual(check.rows.length === 0 ? [] : ['What to look at', ...groups])
    expect(paragraphs(blocks).includes('Nothing to look at.')).toBe(check.rows.length === 0)
  })
})

describe('the levels of trust in the part', () => {
  it('says the line of the levels as the list says it, as its second paragraph, and of each flow that crosses how it moves', () => {
    const d = storeys()
    d.shape('kiosk', 'outside', 12000, 0)
    d.flow('kiosk', 'user')
    const blocks = partOf(d.doc)
    expect(paragraphs(blocks)[1]).toBe(threatCheckLines(checkThreatModel(d.doc))[2])
    expect(paragraphs(blocks)[1]).toMatch(/^Levels of trust, /)
    const [, flows] = tables(blocks)
    expect(flows.head).toEqual(['From', 'To', 'It says', 'It crosses', 'Level of trust'])
    expect(flows.rows.map((row) => [row[0], row[1], row[4]])).toEqual([
      ['user', 'api', 'falls into more trust'],
      ['api', 'store', 'falls into more trust'],
      ['api', 'user', 'climbs out'],
      ['kiosk', 'user', 'stays on its level'],
    ])
  })

  it('says neither of a drawing that shows no levels: one paragraph before the tables and four columns', () => {
    const blocks = partOf(nested())
    expect(blocks.findIndex((block) => block.block === 'words')).toBe(1)
    expect(blocks[2].block).toBe('heading')
    expect(tables(blocks)[1].head).toEqual(['From', 'To', 'It says', 'It crosses'])
    const notes = storeys()
    delete notes.doc.nodes.street
    expect(paragraphs(partOf(notes.doc)).filter((words) => words.startsWith('Levels'))).toEqual([])
    expect(tables(partOf(notes.doc))[1].head).toEqual(['From', 'To', 'It says', 'It crosses'])
  })

  it('has the column and the line of the levels for a diagram inside a shape that shows levels, and says "None" of a flow of a diagram that shows none', () => {
    const doc = nested()
    doc.nodes.vault.explodesTo = 'inside'
    doc.diagrams = { inside: { ...contentOf(storeys().doc), id: 'inside', name: 'Inside vault' } }
    const blocks = partOf(doc)
    expect(paragraphs(blocks).filter((words) => words.startsWith('Levels'))).toEqual([threatCheckLines(checkThreatModel(doc))[2]])
    const [, flows] = tables(blocks)
    expect(flows.head.at(-1)).toBe('Level of trust')
    expect(flows.rows.map((row) => row.at(-1))).toEqual(['None', 'None', 'falls into more trust', 'falls into more trust', 'climbs out'])
  })

  it('keeps the name of a level words in the Markdown and in the HTML: nothing makes an element, a link or a heading', () => {
    const d = storeys()
    const [lineBreak, quote] = [String.fromCodePoint(10), String.fromCodePoint(34)]
    d.doc.layers[2].name = '<script>alert(1)</script>'
    d.doc.layers[1].name = `[a](javascript:1)${lineBreak}# Head${quote}`
    const made = designDocument(d.doc, { made: MADE, sections: [PART] })
    expect(paragraphs(partOf(d.doc))[1]).toContain('alert(1)')
    const markdown = documentMarkdown(made)
    expect(markdown).not.toMatch(/<script|[^\\]\]\(javascript|^#+ Head/m)
    const html = documentHtml(made)
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toMatch(/<script|href="javascript|<h\d[^>]*>Head/)
  })
})

describe('what the two tables say', () => {
  it('a boundary names the shapes that stand in it and in no boundary inside it, and the boundaries next inside it', () => {
    expect(tables(partOf(nested()))[0].rows).toEqual([
      ['outer', 'desk', 'inner'],
      ['inner', 'vault', 'None'],
    ])
  })

  it('a flow says its two ends, its words or "Nothing", and what it leaves and enters, the way it meets them', () => {
    expect(tables(partOf(nested()))[1].rows).toEqual([
      ['street', 'vault', 'Nothing', 'into outer and inner'],
      ['vault', 'desk', 'Nothing', 'out of inner'],
    ])
  })

  it('a drawing whose one trust boundary is drawn as a line has the part: the line says that it has no inside, and a flow over it goes across it', () => {
    const d = drawing()
    d.zone('inner', 'ground', [0, 0, 400, 400])
    d.shape('vault', 'ground', 0, 0)
    d.shape('street', 'ground', 2000, 0)
    lineIn(d, 'edge', 'ground', 1000, 0)
    d.flow('street', 'vault')
    expect(tables(partOf(d.doc)).map((table) => table.rows)).toEqual([
      [
        ['inner', 'vault', 'None'],
        ['edge', 'Nothing: a line has two sides and no inside', 'None'],
      ],
      [['street', 'vault', 'Nothing', 'into inner; across edge']],
    ])
    delete d.doc.nodes.inner
    const alone = partOf(d.doc)
    expect(paragraphs(alone)[0]).toBe('The drawing shows 1 trust boundary, 2 shapes and 1 flow. 1 flow crosses a boundary. Read from the drawing on 27 November 2026: it says nothing about the system as built.')
    expect(tables(alone)[1].rows).toEqual([['street', 'vault', 'Nothing', 'across edge']])
  })

  it('a boundary that holds nothing says so, and a drawing that no flow crosses has no table of flows', () => {
    const d = drawing()
    d.zone('empty', 'ground', [0, 0, 400, 400])
    const blocks = partOf(d.doc)
    expect(tables(blocks).map((table) => table.rows)).toEqual([[['empty', 'Nothing', 'None']]])
    expect(paragraphs(blocks)).toEqual(['The drawing shows 1 trust boundary, 0 shapes and 0 flows. No flow crosses a boundary. Read from the drawing on 27 November 2026: it says nothing about the system as built.', 'Nothing to look at.'])
    expect(headings(blocks)).toEqual(['Threat model', 'Trust boundaries'])
  })

  it('a column of decisions stands only where a flow that crosses has one, by tag and title', () => {
    const doc = nested()
    addDecision(doc, 'dec1', { title: 'Only through the gate', state: 'decided', about: [{ edge: 'street>vault', name: 'street to vault' }] })
    const flows = tables(partOf(doc))[1]
    expect(flows.head).toEqual(['From', 'To', 'It says', 'It crosses', 'Decisions'])
    expect(flows.rows.map((row) => row[4])).toEqual(['D1 Decided: Only through the gate', 'None'])
  })

  it('a column names the diagram only where a shape holds a diagram with a trust boundary', () => {
    const doc = nested()
    const within = nested()
    doc.nodes.desk.explodesTo = 'sub'
    doc.diagrams = { sub: { id: 'sub', name: 'The desk', nodes: within.nodes, edges: within.edges, layers: within.layers, groundLayerId: within.groundLayerId, views: [] } }
    const [boundaries, flows] = tables(partOf(doc))
    expect(boundaries.head[0]).toBe('Diagram')
    expect(boundaries.rows.map((row) => row[0])).toEqual(['The main diagram', 'The main diagram', 'Inside desk', 'Inside desk'])
    expect(flows.rows.map((row) => row[0])).toEqual(['The main diagram', 'The main diagram', 'Inside desk', 'Inside desk'])
  })
})

describe('a name in the part is a person\'s words', () => {
  it('a shape with no text is named by its kind in the tables and in the list\'s sentences, and no id is written', () => {
    const doc = nested()
    for (const id of ['outer', 'vault', 'street']) doc.nodes[id].label = ''
    const text = written(doc)
    expect(tables(partOf(doc))[0].rows[0][0]).toBe(nameOf(doc.nodes.outer))
    expect(text).toContain(`"${nameOf(doc.nodes.street)}" to "${nameOf(doc.nodes.vault)}" crosses`)
    expect(['outer', 'vault', 'street'].filter((id) => idWritten(text, id))).toEqual([])
  })

  it('reads the same boundaries and flows as the list reads of the drawing as it is', () => {
    const doc = nested()
    for (const id of ['outer', 'vault', 'street']) doc.nodes[id].label = ''
    const { read } = checkThreatModel(doc)
    expect(paragraphs(partOf(doc))[0]).toContain(`${read.boundaries.length} trust boundaries, ${read.shapes} shapes and ${read.flows} flows. ${read.crossing} flows cross`)
  })

  it('stays words in the Markdown and in the HTML: a table keeps its columns and nothing makes an element or a link', () => {
    const doc = nested()
    doc.nodes.outer.label = 'A | B'
    doc.nodes.vault.label = '<script>alert(1)</script>'
    doc.nodes.street.label = '[a](javascript:1)\n# Head'
    doc.edges['street>vault'].label = '`x` | *y*'
    const made = designDocument(doc, { made: MADE, sections: [PART] })
    const markdown = documentMarkdown(made)
    expect(markdown).toContain('| "A \\| B" | "desk" | "inner" |')
    expect(markdown).not.toMatch(/<script|[^\\]\]\(javascript|^#+ Head/m)
    const html = documentHtml(made)
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toMatch(/<script|href="javascript|<h\d[^>]*>Head/)
  })

  it('of a file that brings marks that nobody sees is written with none of them', () => {
    const doc = nested()
    doc.nodes.outer.label = withMarksThatGo('Out', 'er')
    doc.nodes.vault.label = withMarksThatGo('Va', 'ult')
    doc.edges['street>vault'].label = withMarksThatGo('HT', 'TP')
    const made = designDocument(parseDocument(serializeDocument(doc)).doc, { made: MADE, sections: [PART] })
    const text = `${documentMarkdown(made)}\n${documentHtml(made)}`
    expect(text).toContain('Outer')
    expect(marksLeftIn(text)).toEqual([])
  })
})

describe('the part of a large drawing', () => {
  it('lists the check\'s most flows and says how many more cross', () => {
    const blocks = partOf(housed(300))
    expect(tables(blocks)[1].rows).toHaveLength(ROWS_BOUND)
    expect(paragraphs(blocks)).toContain(`${300 - ROWS_BOUND} more are not listed.`)
  })

  it('lists as many boundaries and says how many more were read', () => {
    const blocks = partOf(sideBySide(ROWS_BOUND + 1))
    expect(tables(blocks)[0].rows).toHaveLength(ROWS_BOUND)
    expect(paragraphs(blocks)).toContain('1 more is not listed.')
  })

  it('names twelve shapes of a boundary, in the order a document reads shapes, and counts the rest', () => {
    expect(tables(partOf(housed(1500)))[0].rows[0][1]).toBe('s0, s100, s1000, s1100, s1200, s1300, s1400, s200, s300, s400, s500, s600 and 3 more')
  })
})

describe('what the part never holds', () => {
  it('no word of a run, no picture, no address and no link', () => {
    const blocks = partOf(nested())
    expect(blocks.filter((block) => block.block === 'picture' || block.block === 'explanation')).toEqual([])
    expect(written(nested())).not.toMatch(/\b(runs?|ran|scenarios?|simulat\w*|factory|work)\b|https?:|www\.|\]\(|<a\b|<img\b/i)
  })
})

describe('a drawing that the reading of a threat model does not read', () => {
  it('has the part with the one sentence of the reading and nothing half read: no table, no list', () => {
    const blocks = partOf(knot(1_217))
    expect(blocks).toEqual([
      { block: 'heading', level: 2, words: 'Threat model', page: true },
      { block: 'words', words: NOT_READ },
    ])
  })

  /** Whether the part alone reads a drawing, and whether the list does. */
  const partReads = (doc: ArchDocument): boolean => !paragraphs(threatsSection({ doc, made: MADE, inside: [], decisionsAt: () => [] })).includes(NOT_READ)
  const listReads = (doc: ArchDocument): boolean => 'read' in readOrNot(() => checkThreatModel(doc))

  it('reads a drawing that the list reads just under its bound, with 3,000 shapes that no flow ends at: all stand in the last of their boundaries of one outline', () => {
    const doc = crossedWithIdle(3_000)
    expect(listReads(doc)).toBe(true)
    const [boundaries] = tables(partOf(doc))
    expect(boundaries.rows.find(([boundary]) => boundary === 'r0')).toEqual(['r0', 'Nothing', 'None'])
    expect(boundaries.rows.find(([boundary]) => boundary === 'r29')).toEqual(['r29', expect.stringMatching(/ and 2988 more$/), 'None'])
  })

  it.each([
    [336, 19_424, 67, 53],
    [318, 19_325, 0, 102],
    [324, 19_094, 0, 78],
    [318, 19_472, 0, 88],
    [320, 19_128, 0, 102],
    [331, 19_321, 0, 108],
  ])('reads %i boundaries that overlap on one place beside %i shapes that nearly none of them holds, with %i flows, where the list reads them', { timeout: roomFor(10) }, (boundaries, shapes, flows, seed) => {
    const doc = oneSquare(boundaries, shapes, flows, seed)
    expect(listReads(doc)).toBe(true)
    expect(partReads(doc)).toBe(true)
  })

  /** Eighteen drawings near the most a file holds: many sizes, overlaps, one just under the bound, and twelve by chance. Each: boundaries, shapes, flows, the field, turned or not, the largest side as a power of two. */
  const BY_CHANCE: readonly (readonly [number, number, number, number, boolean, number])[] = [
    [300, 5_000, 40_000, 3_000, false, 12], [300, 5_000, 40_000, 3_000, true, 12], [1_000, 15_000, 40_000, 20_000, false, 14], [1_000, 15_000, 40_000, 20_000, true, 14],
    [3_000, 16_000, 40_000, 100_000, true, 16.6], [8_000, 11_000, 40_000, 300_000, false, 16.6], [19_000, 900, 40_000, 1_900_000, true, 16.6], [19_000, 900, 40_000, 1_900_000, false, 10],
    [150, 19_000, 40_000, 2_000, true, 11], [60, 19_900, 40_000, 500, false, 10], [5_000, 14_000, 40_000, 1_900_000, true, 16.6], [2_000, 2_000, 40_000, 1_000_000, false, 16.6],
  ]

  // Measured: 26 s on a machine with three quarters as much work as it has processors.
  it('reads eighteen large drawings of many kinds where the list reads them, and no other', { timeout: roomFor(26) }, () => {
    const chance = chanceFrom(20261218)
    const drawings: (() => ArchDocument)[] = [
      () => onePlace(18, 19_690, 40_000, true),
      () => overlapped(19_700, 40_000),
      () => overlapped(19_700, 40_000, false),
      () => overlapped(19_700, 0),
      () => crossedWithIdle(3_000),
      () => crossedWithIdle(0),
      ...BY_CHANCE.map((kind) => () => soup(chance, ...kind)),
    ]
    const read = drawings.map((drawing) => {
      const doc = drawing()
      return [listReads(doc), partReads(doc)]
    })
    expect(read.filter(([list, part]) => list !== part)).toEqual([])
    // Both answers are among them: the row holds nothing where every drawing is read, or none.
    expect(new Set(read.map(([list]) => list)).size).toBe(2)
  })

  it('counts every trust boundary in its first sentence where the list of the reading is cut at its bound', () => {
    const many = sideBySide(130)
    expect(checkThreatModel(many).read.boundaries).toHaveLength(100)
    const [, sentence] = partOf(many)
    expect(sentence).toMatchObject({ block: 'words' })
    expect((sentence as { words: string }).words).toContain('130 trust boundaries')
  })
})
