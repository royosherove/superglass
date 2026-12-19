// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { SANKEY_PICTURE } from '../model/sankeyStyle'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, ID, SankeyHand } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { setBandBow } from '../scene/handles/bandBow'
import { commitAmount } from '../scene/overlay/amountField'
import { useDoc } from '../store/docStore'
import { rawOf, readRaw } from '../ui/sankeySheet/sankeyRaw'
import { applyRaw } from '../ui/sankeySheet/sankeyRawApply'
import { pasteText } from './clipboard'
import { doc, resetApp, select } from './defs/testkit'

/**
 * How tall a hand made a bar of a Sankey, and what keeps it: the budget of the model's tests in the store, with
 * its bar "Rent" made 70 tall as the handle of the height leaves it (a held drag of a hand). Each row then lays
 * the Sankey again through one door, and the bar stands 70 tall after it, as the record says.
 */
vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

const TALL = 70
const TAB = String.fromCodePoint(0x09)

const store = () => useDoc.getState()
const height = (id: ID, of: ArchDocument = doc()): number => of.nodes[id].size.height
const hand = (of: ArchDocument = doc()): Record<ID, SankeyHand> | undefined => of.sankeys!.sk1.hand

/** The bar as tall as a pull of the handle leaves it: steps of a hand in one bracket. */
function pulled(id: ID, to: number): void {
  store().begin()
  for (const at of [to - 9, to]) store().apply((draft) => void (draft.nodes[id].size.height = at), { byHand: true })
  store().commit()
}

/** The sheet of the Sankey laid with the amount of one of its lines changed. */
function sheetLaid(from: string, to: string, amount: number): boolean {
  const of = rawOf(doc(), { of: 'bar', id: 'Budget' })
  if (!of?.own) throw new Error('The Sankey has no sheet.')
  const lines = of.own.text.split('\n')
  const at = lines.findIndex((line) => line.includes(from) && line.includes(to))
  if (at < 0) throw new Error(`The sheet has no line from ${from} to ${to}.`)
  lines[at] = lines[at].replace(/\d+(?!.*\d)/, String(amount))
  const read = readRaw(lines.join('\n'))
  if (read.is !== 'table') throw new Error('The sheet was not read as a table.')
  return applyRaw(of.sankey, of.own.table, read.table) === 'laid'
}

/** The doors through which a Sankey is laid again, each with what must be true of the drawing after it. */
const DOORS: ReadonlyArray<[name: string, lay: () => void, holds: () => boolean]> = [
  ['an amount typed onto a band of the bar', () => void commitAmount('e-Budget-Rent', '45'), () => doc().edges['e-Budget-Rent'].value === 45],
  ['an amount typed onto a band of another bar', () => void commitAmount('e-Budget-Food', '2'), () => doc().edges['e-Budget-Food'].value === 2],
  [
    'a table pasted onto the picked Sankey',
    () => {
      select(['Budget'])
      pasteText([['Salary', 'Budget', 90], ['Budget', 'Rent', 35], ['Budget', 'Pets', 5]].map((row) => row.join(TAB)).join('\n'))
    },
    () => doc().edges['e-Budget-Rent'].value === 35 && Object.values(doc().nodes).some((bar) => bar.label === 'Pets'),
  ],
  ['the bar moved by hand', () => store().apply((draft) => void (draft.nodes.Rent.position.x -= 90), { byHand: true }), () => hand()!.Rent.x === -90],
  ['another bar moved by hand', () => store().apply((draft) => void (draft.nodes.Food.position.x -= 90), { byHand: true }), () => hand()!.Food.x === -90],
  ['a band of the bar bent', () => store().apply((draft) => void setBandBow(draft, 'e-Budget-Rent', 30)), () => doc().edges['e-Budget-Rent'].bow === 30],
  ['the sheet laid with another amount', () => void sheetLaid('Budget', 'Rent', 48), () => doc().edges['e-Budget-Rent'].value === 48],
  ['the unit of the Sankey', () => void store().setSankeyUnit('sk1', 'kg'), () => doc().sankeys!.sk1.unit === 'kg'],
  ['a step that is no hand’s onto the height itself', () => store().apply((draft) => void (draft.nodes.Rent.size.height = 12)), () => true],
  ['Undo of a later step, and Redo', () => (commitAmount('e-Budget-Rent', '45'), store().undo(), store().redo()), () => doc().edges['e-Budget-Rent'].value === 45],
]

beforeEach(() => {
  resetApp(budget())
  pulled('Rent', TALL)
})

describe('a bar of a Sankey that a hand made taller', () => {
  it('stands that tall, the record says so, and every other bar stands as the Sankey lays it', () => {
    expect(height('Rent')).toBe(TALL)
    expect(hand()).toEqual({ Rent: { height: TALL } })
    expect(height('Food')).toBe(SANKEY_PICTURE.barHeight)
    expect(store().past).toHaveLength(1)
  })

  it.each(DOORS)('stays that tall after %s', (_name, lay, holds) => {
    const { width, depth } = doc().nodes.Food.size
    lay()
    expect(holds()).toBe(true)
    expect(height('Rent')).toBe(TALL)
    expect(hand()!.Rent.height).toBe(TALL)
    expect(doc().nodes.Rent.rotation).toBe(0)
    expect(doc().nodes.Food.size.width).toBe(width)
    expect(depth).toBeGreaterThan(0)
  })

  it.each([
    ['its corner and its fall', { at: { x: 40, z: 20 }, fall: 12 }],
    ['its style', { style: 'paper' }],
    ['another bar by hand', { hand: { Food: { z: 40 } } }],
  ])('stays that tall after setSankey of an agent changes %s', (_name, fields) => {
    const { doc: after } = applyOps(doc(), [{ op: 'setSankey', sankey: 'sk1', ...fields }])
    expect(height('Rent', after)).toBe(TALL)
    expect(hand(after)!.Rent).toEqual({ height: TALL })
  })

  it('stays that tall beside a copy of it, and the copy is a bar of a Sankey of its own', () => {
    const { doc: after, results } = applyOps(doc(), [{ op: 'copyShapes', shapes: ['Budget', 'Rent', 'Food'] }])
    expect(height('Rent', after)).toBe(TALL)
    expect(hand(after)).toEqual({ Rent: { height: TALL } })
    expect(results[0].op).toBe('copyShapes')
    expect(Object.keys(after.sankeys!)).toHaveLength(2)
  })

  it('is written to a file and read back to the byte: the reader repairs nothing, and the drawing that is opened is the one that was saved', () => {
    const text = serializeDocument(doc())
    const read = parseDocument(JSON.parse(text))
    expect(read.warnings).toEqual([])
    expect(read.kept).toEqual([])
    expect(serializeDocument(read.doc)).toBe(text)
    store().setDocument(read.doc)
    expect(serializeDocument(doc())).toBe(text)
    expect(height('Rent')).toBe(TALL)
  })

  it('goes back to the height of its Sankey where an agent puts the bar back, and to no other', () => {
    const { doc: after } = applyOps(doc(), [{ op: 'setSankey', sankey: 'sk1', hand: { Rent: null } }])
    expect(height('Rent', after)).toBe(SANKEY_PICTURE.barHeight)
    expect(hand(after)).toBeUndefined()
  })
})
