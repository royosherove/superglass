import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { asPlainConnector, bandsOf, sankeyOf, sankeysOf, withoutSankeys, withSankey } from '../model/sankey'
import { BUDGET, withSankeyOf } from '../model/testing/sankeys'
import type { Link } from '../model/testing/sankeys'
import type { ArchDocument, Sankey } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { checkReport, describeCheck } from './check'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/*
 * What an agent reads back of a Sankey: the outline, the check and the list of changes, each through its own
 * door. The budget is made as an agent makes it, so its ids are the app's: n1 "Salary", n2 "Budget", n3
 * "Other", n4 to n9 the six that take, e1 to e8 in the order of the links, sk1.
 */

const links = BUDGET.map(([from, to, value]) => ({ from, to, value }))

/** The budget in a unit; `null`: in plain numbers. */
function made(unit: string | null = '$'): ArchDocument {
  return applyOps(createDocument('Budget'), [{ op: 'setSankey', ...(unit !== null && { unit }), links }]).doc
}

/** The budget with other amounts or one more link laid onto it. */
const laidOnto = (doc: ArchDocument, ...some: Array<{ from: string; to: string; value: number }>): ArchDocument => applyOps(doc, [{ op: 'setSankey', sankey: 'sk1', links: some }]).doc

const withRecord = (doc: ArchDocument, patch: Partial<Sankey>): ArchDocument => withSankey(doc, { ...(sankeyOf(doc, 'sk1') as Sankey), ...patch })

/** A mark that turns the direction of a text, a quotation mark and a backslash: by their numbers, never typed. */
const TURN = String.fromCodePoint(0x202e)
const QUOTE = String.fromCodePoint(0x22)
const BACK = String.fromCodePoint(0x5c)

const linesOf = (doc: ArchDocument): string[] => describeDocument(doc).split('\n')

describe('the outline of a Sankey', () => {
  it('says the budget in one line at the head of its diagram, before the layers', () => {
    const lines = linesOf(made())
    const at = lines.indexOf('Sankey sk1: 3 columns, 9 bars, 8 bands, $100 in all, style Ribbons')
    expect(at).toBeGreaterThan(-1)
    expect(at).toBeLessThan(lines.findIndex((line) => line.startsWith('Layer ')))
  })

  it('says of a bar its Sankey and its column, and a band under the bar that it leaves with its amount', () => {
    const lines = linesOf(made())
    expect(lines.find((line) => line.startsWith('  n1 '))).toMatch(/^ {2}n1 "Salary" \[box\] at [-\d.,]+, bar of sk1, column 0, /)
    expect(lines.find((line) => line.startsWith('  n2 '))).toMatch(/^ {2}n2 "Budget" \[box\] at [-\d.,]+, bar of sk1, column 1, /)
    expect(lines[lines.findIndex((line) => line.startsWith('  n1 ')) + 1]).toBe('    -> n2 "Budget" (e1, band of sk1, $80, curved)')
    expect(lines.filter((line) => line.includes(', band of sk1, '))).toHaveLength(8)
  })

  it('says a unit that is no sign of money after the number, in quotes, and no unit where there is none', () => {
    expect(describeDocument(made('TWh'))).toContain('8 bands, 100 "TWh" in all, style Ribbons')
    expect(describeDocument(made('TWh'))).toContain('(e1, band of sk1, 80 "TWh", curved)')
    expect(describeDocument(made(null))).toContain('8 bands, 100 in all, style Ribbons')
  })

  it('says the colours and the steps in 3D only where they are not the usual ones, and what is drawn for a style that this build does not draw', () => {
    expect(describeDocument(withRecord(made(), { style: 'outline', theme: 'pastel', fall: 40 }))).toContain('$100 in all, style Outline (drawn as Ribbons), colours Pastel, steps down 40 a column in 3D\n')
    expect(describeDocument(withRecord(made(), { fall: 0 }))).toContain('$100 in all, style Ribbons, lies flat in 3D\n')
    expect(describeDocument(withRecord(made(), { style: 'neon', theme: 'mint' }))).toContain('$100 in all, style "neon" (drawn as Ribbons), colours "mint" (drawn as Drawing colours)\n')
  })

  it('says which band goes back, and counts what it carries once', () => {
    const ring = applyOps(createDocument('Ring'), [{ op: 'setSankey', unit: '$', links: [{ from: 'A', to: 'B', value: 10 }, { from: 'B', to: 'A', value: 3 }] }]).doc
    const text = describeDocument(ring)
    expect(text).toContain('Sankey sk1: 2 columns, 2 bars, 2 bands, $10 in all, style Ribbons')
    expect(text).toContain('band of sk1 that goes back, $3')
  })

  it('says a unit in quotes that it cannot close and an id as JSON writes it, a mark that is not seen by its number', () => {
    const id = `sk${QUOTE}${BACK}`
    const doc = withSankeyOf(createDocument('Hostile'), BUDGET, id)
    const text = describeDocument(withSankey(doc, { ...(sankeyOf(doc, id) as Sankey), unit: `${QUOTE}kg` }))
    expect(text).toContain(`\nSankey ${QUOTE}sk${BACK}${QUOTE}${BACK}${BACK}${QUOTE}: 3 columns, 9 bars, 8 bands, 100 ${QUOTE}${BACK}${QUOTE}kg${QUOTE} in all, style Ribbons, lies flat in 3D\n`)
    expect(text).toContain(`, band of ${QUOTE}sk${BACK}${QUOTE}${BACK}${BACK}${QUOTE}, 80 ${QUOTE}${BACK}${QUOTE}kg${QUOTE})`)
    const unseen = describeDocument(withSankeyOf(createDocument('Hostile'), BUDGET, `sk${TURN}`))
    expect(unseen).not.toContain(TURN)
    expect(unseen).toContain(`\nSankey ${QUOTE}sk${BACK}u202e${QUOTE}: 3 columns, `)
  })

  it('stands under the diagram inside a shape that holds it', () => {
    const boxed = applyOps(createDocument('Outer'), [{ op: 'addShape', label: 'Box', id: 'nBox' }, { op: 'createSubDiagram', shape: 'nBox' }]).doc
    const [inside] = Object.keys(boxed.diagrams ?? {})
    const lines = linesOf(applyOps(boxed, [{ op: 'setSankey', diagram: inside, unit: '$', links }]).doc)
    const heading = lines.findIndex((line) => line.startsWith('Sub-diagram '))
    expect(lines[heading + 1]).toBe('  Sankey sk1: 3 columns, 9 bars, 8 bands, $100 in all, style Ribbons')
  })

  it('walks the connectors of a Sankey of 1,000 bands no more often than those of a Sankey of ten', () => {
    /** How many more times the outline walks the table of connectors for a Sankey than for the same connectors as plain ones. */
    const walksMore = (bands: number): number => {
      const table: Link[] = Array.from({ length: bands }, (_, at) => [`From ${at % 20}`, `To ${at}`, at + 1])
      const walks = (doc: ArchDocument): number => {
        let count = 0
        doc.edges = new Proxy(doc.edges, { ownKeys: (held) => (count++, Reflect.ownKeys(held)) })
        const text = describeDocument(doc)
        const held = sankeysOf(doc).length
        expect(text.split('\n').filter((line) => line.startsWith('Sankey sk1: '))).toHaveLength(held)
        expect(text.split(', band of sk1, ')).toHaveLength(held * bands + 1)
        return count
      }
      const sankey = withSankeyOf(createDocument('Many'), table)
      return walks(sankey) - walks(withoutSankeys(withSankeyOf(createDocument('Many'), table), ['sk1']))
    }
    const ten = walksMore(10)
    expect(ten).toBeGreaterThan(0)
    expect(walksMore(1000)).toBe(ten)
  })

  /** The examples of the kind Sankey hold one each; no other example holds one. */
  const ofTheKind = (sample: (typeof SAMPLES)[number]): boolean => sample.category === 'sankey'

  it.each(SAMPLES.filter((sample) => !ofTheKind(sample)).map((sample) => sample.id))('%s, which holds no Sankey, says no word of one', (id) => {
    const text = describeDocument(loadSample(id) as ArchDocument)
    expect(text).not.toMatch(/^\s*Sankey /m)
    expect(text).not.toMatch(/, band of |, bar of /)
  })

  it.each(SAMPLES.filter(ofTheKind).map((sample) => sample.id))('%s, an example of the kind Sankey, says its one Sankey once and each of its bands', (id) => {
    const doc = loadSample(id) as ArchDocument
    const text = describeDocument(doc)
    expect(sankeysOf(doc).map((sankey) => sankey.id)).toEqual(['sk1'])
    expect(text.split('\n').filter((line) => line.startsWith('Sankey sk1: '))).toHaveLength(1)
    expect(text.split(', band of sk1, ')).toHaveLength(bandsOf(doc, 'sk1').length + 1)
  })
})

describe('the check of a Sankey', () => {
  it('finds nothing to fix in the budget: the name of a bar is not drawn on its face, so it is not measured there', () => {
    const report = checkReport(made())
    expect(report.findings).toEqual([])
    expect(report).not.toHaveProperty('notes')
  })

  it('notes a bar that takes in and sends on unequal amounts, and counts no finding for it', () => {
    const report = checkReport(laidOnto(made(), { from: 'Budget', to: 'Rent', value: 34 }))
    const message = 'Sankey sk1: "Budget" (n2) takes in $100 and sends on $104. A bar may keep or add an amount; where it should not, set the amounts of its bands.'
    expect(report.notes).toEqual([{ kind: 'sankey-uneven', message, shapes: ['n2'] }])
    expect(report.findings).toEqual([])
    expect(describeCheck(report)).toContain(`\nNoted, nothing to fix:\n- ${message}\nChecked 1 diagram:`)
  })

  it('names three uneven bars of a Sankey and counts the rest', () => {
    const chain: Link[] = Array.from({ length: 6 }, (_, at) => [`S${at}`, `S${at + 1}`, 10 + at])
    const [note] = checkReport(withSankeyOf(createDocument('Chain'), chain)).notes ?? []
    expect(note.message).toMatch(/^Sankey sk1: "S1" \(S1\) takes in 10 and sends on 11; "S2" \(S2\) takes in 11 and sends on 12; "S3" \(S3\) takes in 12 and sends on 13, and 2 more\. /)
    expect(note.shapes).toEqual(['S1', 'S2', 'S3', 'S4', 'S5'])
  })

  /** A Sankey of one bar that feeds so many, in a frame of 440 by 240: across 240 there is room for 14 lines of words. */
  const fanned = (parts: number, more: Array<{ from: string; to: string; value: number }> = []): ArchDocument => {
    const many = Array.from({ length: parts }, (_, at) => ({ from: 'All', to: `Part ${at + 1}`, value: 1000 }))
    return applyOps(createDocument('Many'), [{ op: 'setSankey', links: [...many, ...more], size: { width: 440, depth: 240 } }]).doc
  }
  const crowdedIn = (doc: ArchDocument) => checkReport(doc).findings.filter((finding) => finding.kind === 'sankey-crowded')

  it('finds a Sankey crowded from the first bar that its fullest column has no room to name, and says the two counts', () => {
    expect(crowdedIn(fanned(14))).toEqual([])
    const report = checkReport(fanned(15))
    const message =
      'Sankey sk1 is crowded: column 1 holds 15 bars, and its frame has room across the flow for the names of 14; the other names show only when a bar is pointed at. A larger frame gives them room ("size", when a Sankey is made); so does joining small amounts into one bar.'
    expect(report.findings).toEqual([{ kind: 'sankey-crowded', message, shapes: [], connectors: [] }])
    expect(describeCheck(report)).toContain('1 thing to look at: 1 Sankey is crowded.')
  })

  it('says in the same finding how many bands are drawn as a line, and finds nothing in a thin band alone', () => {
    const [crowded] = crowdedIn(fanned(40, [{ from: 'All', to: 'Crumb', value: 1 }]))
    expect(crowded.message).toContain('column 1 holds 41 bars, and its frame has room across the flow for the names of 14; the other names show only when a bar is pointed at, and 1 of its 41 bands is thinner than 1 and drawn as a line. ')
    expect(crowdedIn(fanned(2, [{ from: 'All', to: 'Crumb', value: 1 }]))).toEqual([])
  })
})

describe('the list of changes of a Sankey', () => {
  it('says a turned amount with what it was, and the new places of the bars and bands in one line', () => {
    const before = made()
    const after = laidOnto(before, { from: 'Salary', to: 'Budget', value: 90 })
    expect(describeChanges(before, after)).toEqual(['changed the amount of band e1 (n1 "Salary" to n2 "Budget") from $80 to $90', 'laid out the Sankey sk1 anew: its bars and bands stand where the amounts put them'])
  })

  it('says a band that is new and one that is gone as a band, with its bars, its amount and its Sankey', () => {
    const before = made()
    const after = laidOnto(before, { from: 'Budget', to: 'Pets', value: 4 })
    const added = describeChanges(before, after)
    expect(added).toContain('added band e9 from n2 "Budget" to n10 "Pets", $4, to the Sankey sk1')
    expect(added).toContain('added shape n10 "Pets" (box) on "Layer 1"')
    expect(added.filter((line) => /^(moved|resized|changed where|added connector)/.test(line))).toEqual([])
    // A band between two bars that stay: gone, it is told for itself.
    const more = laidOnto(before, { from: 'Salary', to: 'Rent', value: 4 })
    expect(describeChanges(more, before)).toEqual(['removed band e9 (n1 "Salary" to n4 "Rent") of the Sankey sk1', 'laid out the Sankey sk1 anew: its bars and bands stand where the amounts put them'])
  })

  it('says a band that became a plain connector, and a connector that became a band', () => {
    const before = made()
    const after = structuredClone(before)
    after.edges.e8 = asPlainConnector(after.edges.e8)
    expect(describeChanges(before, after)).toContain('band e8 (n2 "Budget" to n9 "Spending") of the Sankey sk1 is a plain connector now')
    expect(describeChanges(after, before)).toContain('connector e8 (n2 "Budget" to n9 "Spending") is now a band of the Sankey sk1, $5')
  })

  it('says a new Sankey by its line and one that is gone by its id', () => {
    const before = createDocument('Budget')
    const after = applyOps(before, [{ op: 'setSankey', unit: '$', links }]).doc
    const added = describeChanges(before, after)
    expect(added).toContain('added Sankey sk1: 3 columns, 9 bars, 8 bands, $100 in all, style Ribbons')
    expect(added).toContain('added 8 bands')
    expect(added.filter((line) => line.startsWith('laid out'))).toEqual([])
    expect(describeChanges(after, before)).toContain('removed the Sankey sk1')
  })

  it('still says a bar that somebody gave another layer, name or colour', () => {
    const before = made()
    const after = applyOps(before, [{ op: 'updateShape', shape: 'n4', label: 'Home' }]).doc
    expect(describeChanges(before, after)).toEqual(['renamed n4 "Rent" to "Home"'])
  })
})
