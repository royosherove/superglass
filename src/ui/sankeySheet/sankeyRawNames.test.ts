import { describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { createDocument } from '../../model/defaults'
import { readSankeys } from '../../model/sankey'
import { barKey } from '../../model/sankeyMade'
import type { SankeyTableRow } from '../../model/sankeyTable'
import type { ArchDocument, ID } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { random } from '../../persistence/testing/documents'
import { useDoc } from '../../store/docStore'
import { changes, rawOf, rawPlan, readRaw } from './sankeyRaw'
import type { RawPlan, RawTable } from './sankeyRaw'
import { applyRaw } from './sankeyRawApply'
import { rawSaid } from './words'

/*
 * A typed table is laid by the names of its rows alone, on Sankeys whose bars have the ids that the operation
 * deals (n1, n2 ...): a name that is the id of a bar is a name like any other. Every name and amount is made up.
 */

/** A Sankey of five bars made by the operation: n1 Quarry, n2 Kiln, n3 Forge, n4 Depot, n5 Wharf. */
const YARD: readonly SankeyTableRow[] = [
  { from: 'Quarry', to: 'Kiln', value: 40 },
  { from: 'Quarry', to: 'Forge', value: 25 },
  { from: 'Kiln', to: 'Depot', value: 30 },
  { from: 'Forge', to: 'Depot', value: 20 },
  { from: 'Wharf', to: 'Kiln', value: 7 },
]
const HEAD = 'From, To, Amount'
const OWN = YARD.map((row) => `${row.from}, ${row.to}, ${row.value}`)

const throughFile = (doc: ArchDocument) => parseDocument(JSON.parse(serializeDocument(doc)))

/** A drawing whose one Sankey the operation made of rows, as its file reads. */
const made = (rows: readonly SankeyTableRow[] = YARD): ArchDocument => throughFile(applyOps(createDocument('Yard'), [{ op: 'setSankey', links: rows }]).doc).doc

const idsOf = (items: readonly { id: ID }[]): Set<ID> => new Set(items.map((item) => item.id))
const besides = (of: ReadonlySet<ID>, others: ReadonlySet<ID>): number => [...of].filter((id) => !others.has(id)).length

/** Whether the Sankey holds the rows of a table and nothing more: a bar for each name, and a band with its amount for each row. */
function holdsRows(doc: ArchDocument, table: RawTable): boolean {
  const read = readSankeys(doc)
  const want = new Map(table.rows.map((row) => [`${barKey(row.from)}\n${barKey(row.to)}`, row.value]))
  const names = new Set(table.rows.flatMap((row) => [barKey(row.from), barKey(row.to)]))
  const bands = read.bandsOf('sk1')
  if (bands.length !== want.size || read.barsOf('sk1').length !== names.size) return false
  return bands.every((band) => want.get(`${barKey(doc.nodes[band.source.nodeId].label)}\n${barKey(doc.nodes[band.target.nodeId].label)}`) === band.value)
}

/** Whether what happened between two drawings is what a plan counts, told by the ids of the bars and the bands. */
function isAsPlanned(before: ArchDocument, after: ArchDocument, plan: RawPlan): boolean {
  const [was, now] = [readSankeys(before), readSankeys(after)]
  const [barsWas, barsNow, bandsWas, bandsNow] = [idsOf(was.barsOf('sk1')), idsOf(now.barsOf('sk1')), idsOf(was.bandsOf('sk1')), idsOf(now.bandsOf('sk1'))]
  const amounts = was.bandsOf('sk1').filter((band) => bandsNow.has(band.id) && now.bandsOf('sk1').find((one) => one.id === band.id)?.value !== band.value).length
  const renamed = [...barsWas].filter((id) => barsNow.has(id) && before.nodes[id].label !== after.nodes[id].label).length
  return (
    besides(barsNow, barsWas) === plan.added.bars &&
    besides(barsWas, barsNow) === plan.gone.bars &&
    besides(bandsNow, bandsWas) === plan.added.bands &&
    besides(bandsWas, bandsNow) === plan.gone.bands &&
    amounts === plan.amounts &&
    renamed === plan.names.size
  )
}

/** What became of a text at Apply: the line that stood under it, and whether the Sankey was left as the line and the rows say. */
interface Tried {
  said: string
  laid: boolean
  rows: boolean
  planned: boolean
  /** A bar whose name stands in the table is the shape it was, in its colour. */
  kept: boolean
  steps: number
  repairs: number
  /** One Undo gives the bytes of the drawing before. */
  undone: boolean
}

/** Lays a text onto the Sankey of a drawing as the raw view does; null where Apply is dark. */
function tried(drawing: ArchDocument, text: string): Tried | null {
  useDoc.getState().setDocument(drawing)
  const before = useDoc.getState().doc
  const bytes = serializeDocument(before)
  const bars = readSankeys(before).barsOf('sk1')
  const own = rawOf(before, { of: 'bar', id: bars[0].id })?.own
  const read = readRaw(text)
  if (!own || read.is !== 'table') return null
  const plan = rawPlan(own.table, read.table)
  if (!changes(plan)) return null
  const laid = applyRaw('sk1', own.table, read.table) === 'laid'
  const after = useDoc.getState().doc
  const now = new Map(readSankeys(after).barsOf('sk1').map((bar) => [barKey(bar.label), bar]))
  const typed = new Set(read.table.rows.flatMap((row) => [barKey(row.from), barKey(row.to)]))
  const kept = bars.every((bar) => !typed.has(barKey(bar.label)) || (now.get(barKey(bar.label))?.id === bar.id && now.get(barKey(bar.label))?.style.fill === bar.style.fill))
  const steps = useDoc.getState().past.length
  const repairs = throughFile(after).repairs
  if (laid) useDoc.getState().undo()
  return { said: rawSaid(read, plan), laid, rows: holdsRows(after, read.table), planned: isAsPlanned(before, after, plan), kept, steps, repairs, undone: serializeDocument(useDoc.getState().doc) === bytes }
}

const AS_SAID = { laid: true, rows: true, planned: true, kept: true, steps: 1, repairs: 0, undone: true }

describe('a typed table whose names are ids of bars', () => {
  it('adds the bars and the band of a row that names two ids: no amount of another band turns', () => {
    expect(tried(made(), [HEAD, ...OWN, 'n1, n2, 999'].join('\n'))).toEqual({ ...AS_SAID, said: 'Reads as 6 rows. Apply adds 2 bars and 1 band.' })
  })

  it('lays three rows of such names as the Sankey that the line says: the record and the bars of the table stand', () => {
    expect(tried(made(), [HEAD, 'n1, n2, 5', 'n2, n3, 4', 'n3, n4, 3'].join('\n'))).toEqual({ ...AS_SAID, said: 'Reads as 3 rows. Apply adds 3 bars and 3 bands, renames 1 bar and takes away 4 bars and 5 bands.' })
  })

  it('adds a bar under the name that is the id of a bar, beside that bar', () => {
    expect(tried(made(), [HEAD, ...OWN, 'n5, Pond, 3'].join('\n'))).toEqual({ ...AS_SAID, said: 'Reads as 6 rows. Apply adds 2 bars and 1 band.' })
  })

  it('turns one amount of a Sankey whose bars are named by the ids of one another', () => {
    // The operation makes the bar n1 for the name n2, and the bar n2 for the name n1.
    const crossed = made([{ from: 'n2', to: 'n1', value: 5 }, { from: 'n1', to: 'n3', value: 4 }])
    expect(tried(crossed, [HEAD, 'n2, n1, 6', 'n1, n3, 4'].join('\n'))).toEqual({ ...AS_SAID, said: 'Reads as 2 rows. Apply changes 1 amount.' })
  })

  it('lays every text that lights Apply as its rows read and as the line counts: 600 seeded drawings made by the operation', () => {
    const dice = random(20261219)
    const WORDS = ['Quarry', 'Kiln', 'Forge', 'Depot', 'Wharf', 'Silo', 'Pier', 'Loom']
    const NAMES = [...WORDS, 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9', 'Pond', 'Reed']
    /** So many rows between names of a list, each from an earlier name to a later one: no ring, no pair twice. */
    const rowsOf = (count: number, names: readonly string[]): SankeyTableRow[] => {
      const rows = new Map<string, SankeyTableRow>()
      for (let tries = 0; rows.size < count && tries < 400; tries++) {
        const [from, to] = [dice.int(names.length), dice.int(names.length)]
        if (from < to) rows.set(`${from} ${to}`, { from: names[from], to: names[to], value: dice.int(90) + 1 })
      }
      return [...rows.values()]
    }
    let lit = 0
    const failed: string[] = []
    for (let at = 0; at < 600; at++) {
      // Every third drawing has bars that are named as ids are.
      const drawing = made(rowsOf(3 + dice.int(7), at % 3 === 0 ? NAMES : WORDS))
      const own = rawOf(drawing, { of: 'bar', id: readSankeys(drawing).barsOf('sk1')[0].id })?.own
      if (!own) continue
      const stay = own.text
        .split('\n')
        .slice(1)
        .filter(() => dice.next() < 0.75)
        .map((line) => (dice.next() < 0.2 ? line.replace(/\d+$/, String(dice.int(500) + 1)) : line))
      const fresh = rowsOf(dice.int(4), NAMES).map((row) => `${row.from}, ${row.to}, ${row.value}`)
      const done = tried(drawing, [HEAD, ...stay, ...fresh].join('\n'))
      if (!done) continue
      lit += 1
      const { said: _said, ...outcome } = done
      if (JSON.stringify(outcome) !== JSON.stringify(AS_SAID)) failed.push(`${at}: ${JSON.stringify(outcome)}`)
    }
    expect(lit).toBeGreaterThan(500)
    expect(failed).toEqual([])
  })
})
