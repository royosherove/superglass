// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { bandsOf, barsOf, SANKEY_LIMITS, sankeysOf } from '../model/sankey'
import { budget, sankeyRecord, withSankeyOf } from '../model/testing/sankeys'
import type { ArchDocument, Sankey } from '../model/types'
import { useDoc } from '../store/docStore'
import { quick } from '../ui/inspector/quickActions'
import { full } from '../api/testing/sankeysInAll'
import { copySelection, duplicateSelection, pasteText } from './clipboard'
import { doc, resetApp, select, toasts, ui } from './defs/testkit'

vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

/**
 * Copied bars with the bands between them paste and duplicate as a second Sankey: a record of its own under a
 * new id with the style of the first, its own bars and bands, and nothing of the first changed.
 */

const BARS = ['Salary', 'Budget', 'Other', 'Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending']
const steps = (): number => useDoc.getState().past.length
const second = (): Sankey => sankeysOf(doc())[1]
const labels = (sankey: string): string[] => barsOf(doc(), sankey).map((bar) => bar.label)
const amounts = (sankey: string): number[] => bandsOf(doc(), sankey).map((band) => band.value)
/** The budget with a look of its own: glass, the colours of its bars, steps down, a unit. */
const styled = (): ArchDocument => {
  const drawing = budget()
  drawing.sankeys = { sk1: { ...sankeyRecord(), style: 'glass', theme: 'bars', fall: 40, unit: '$' } }
  return drawing
}

/** What the two ways of a copy share: `copy` lays copies of what is picked. */
function aSecondSankey(copy: () => void): void {
  it('makes a second Sankey of the same style under an id of its own, in one step that Undo takes away', () => {
    const before = doc()
    const had = steps()
    copy()
    expect(sankeysOf(doc()).map((sankey) => sankey.id)).toEqual(['sk1', 'sk2'])
    const { id: _id, at: _at, ...look } = second()
    const { id: _first, at: _corner, ...lookOfFirst } = sankeysOf(before)[0]
    expect(look).toEqual(lookOfFirst)
    expect(labels('sk2')).toEqual(BARS)
    expect(amounts('sk2')).toEqual(amounts('sk1'))
    expect(steps()).toBe(had + 1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('changes nothing of the first: its record, its bars and its bands are the very ones', () => {
    const before = doc()
    copy()
    expect(sankeysOf(doc())[0]).toBe(sankeysOf(before)[0])
    expect(barsOf(doc(), 'sk1')).toEqual(barsOf(before, 'sk1'))
    for (const bar of barsOf(before, 'sk1')) expect(doc().nodes[bar.id]).toBe(bar)
    for (const band of bandsOf(before, 'sk1')) expect(doc().edges[band.id]).toBe(band)
  })

  it('gives the copies ids of their own and selects them: no bar and no band of the second is one of the first', () => {
    copy()
    const first = new Set([...barsOf(doc(), 'sk1'), ...bandsOf(doc(), 'sk1')].map((item) => item.id))
    const copies = [...barsOf(doc(), 'sk2'), ...bandsOf(doc(), 'sk2')].map((item) => item.id)
    expect(copies.filter((id) => first.has(id))).toEqual([])
    expect(ui().selection.nodeIds).toEqual(barsOf(doc(), 'sk2').map((bar) => bar.id))
  })

  it('moves the frame as the copies are moved: each bar stands in the second frame where its original stands in the first', () => {
    copy()
    const [one, two] = sankeysOf(doc())
    const shift = { x: two.at.x - one.at.x, z: two.at.z - one.at.z }
    expect(shift).not.toEqual({ x: 0, z: 0 })
    const places = (sankey: string, by: { x: number; z: number }) => barsOf(doc(), sankey).map((bar) => ({ x: bar.position.x - by.x, z: bar.position.z - by.z }))
    expect(places('sk2', shift)).toEqual(places('sk1', { x: 0, z: 0 }))
  })
}

beforeEach(() => {
  resetApp(styled())
  select(BARS)
})

describe('copied bars with the bands between them, pasted', () => {
  aSecondSankey(() => void pasteText(copySelection()!))

  it('keeps a column that somebody set and a bar by hand, by the ids of the copies', () => {
    const drawing = styled()
    drawing.sankeys!.sk1 = { ...drawing.sankeys!.sk1, columns: { Savings: 3 }, hand: { Rent: { x: 20 } } }
    resetApp(drawing)
    select(BARS)
    pasteText(copySelection()!)
    const idOf = (label: string): string => barsOf(doc(), 'sk2').find((bar) => bar.label === label)!.id
    expect(second().columns).toEqual({ [idOf('Savings')]: 3 })
    expect(second().hand).toEqual({ [idOf('Rent')]: { x: 20 } })
    expect(sankeysOf(doc())[0].columns).toEqual({ Savings: 3 })
  })

  it('into another drawing is a Sankey there, with its style and its amounts', () => {
    const copied = copySelection()!
    resetApp(createDocument('Another'))
    expect(pasteText(copied)).toBe(true)
    const [only] = sankeysOf(doc())
    expect(sankeysOf(doc())).toHaveLength(1)
    expect([only.style, only.theme, only.fall, only.unit]).toEqual(['glass', 'bars', 40, '$'])
    expect(labels(only.id)).toEqual(BARS)
    expect(amounts(only.id)).toEqual([80, 20, 30, 10, 15, 25, 15, 5])
  })

  it('of some bars is a Sankey of those bars and the bands between them, in a frame round them', () => {
    select(['Budget', 'Rent', 'Food'])
    pasteText(copySelection()!)
    expect(labels('sk2')).toEqual(['Budget', 'Rent', 'Food'])
    expect(amounts('sk2')).toEqual([30, 10])
    expect(second().along).toBeLessThanOrEqual(sankeysOf(doc())[0].along)
    expect(amounts('sk1')).toEqual([80, 20, 30, 10, 15, 25, 15, 5])
  })

  it('of one bar is a plain shape: no band came, so no Sankey is made', () => {
    select(['Rent'])
    pasteText(copySelection()!)
    expect(sankeysOf(doc())).toHaveLength(1)
    expect(labels('sk1')).toEqual(BARS)
  })

  it('into a drawing that is full of Sankeys leaves the copied bands plain connectors, and a sentence says so', () => {
    const copied = copySelection()!
    const full = createDocument('Full')
    for (let at = 1; at <= SANKEY_LIMITS.sankeys; at++) withSankeyOf(full, [[`From ${at}`, `To ${at}`, 1]], `sk${at}`)
    resetApp(full)
    const records = sankeysOf(doc()).length
    expect(records).toBe(SANKEY_LIMITS.sankeys)
    expect(pasteText(copied)).toBe(true)
    expect(sankeysOf(doc())).toHaveLength(records)
    const pasted = ui().selection.edgeIds.map((id) => doc().edges[id])
    expect(pasted).toHaveLength(8)
    expect(pasted.filter((edge) => edge.sankey !== undefined)).toEqual([])
    expect(toasts()).toEqual([`This drawing holds ${SANKEY_LIMITS.sankeys} Sankeys, the most it can, so the copied bands are plain connectors.`])
  })

  it('of two Sankeys into a drawing with room for one makes one, and the sentence says how many found room', () => {
    resetApp(withSankeyOf(budget(), [['Ore', 'Mill', 3]], 'sk2'))
    select([...BARS, 'Ore', 'Mill'])
    const copied = copySelection()!
    const nearly = createDocument('Nearly full')
    for (let at = 1; at < SANKEY_LIMITS.sankeys; at++) withSankeyOf(nearly, [[`From ${at}`, `To ${at}`, 1]], `sk${at}`)
    resetApp(nearly)
    expect(pasteText(copied)).toBe(true)
    expect(sankeysOf(doc())).toHaveLength(SANKEY_LIMITS.sankeys)
    expect(toasts()).toEqual(['This drawing holds 200 Sankeys, the most it can: 1 of the 2 copied Sankeys found room, and the bands of the other are plain connectors.'])
  })

  it('with more bands of one Sankey than a Sankey keeps says how many came as plain connectors', () => {
    const copy = JSON.parse(copySelection()!) as { edges: Array<Record<string, unknown>> }
    for (let at = 0; copy.edges.length < SANKEY_LIMITS.bands + 9; at++) copy.edges.push({ ...copy.edges[0], id: `more${at}` })
    expect(pasteText(JSON.stringify(copy))).toBe(true)
    expect(bandsOf(doc(), 'sk2')).toHaveLength(SANKEY_LIMITS.bands)
    expect(toasts()).toEqual(['A Sankey holds 2,000 bands at the most, so 9 more copied bands are plain connectors.'])
  })

  it('of a table where a shape of the drawing bears the id that the Sankey would get: the Sankey gets the next', () => {
    const drawing = createDocument('A shape named as a Sankey')
    drawing.nodes.sk1 = { ...budget().nodes.Rent, id: 'sk1', layerId: drawing.layers[0].id, label: 'A shape' }
    resetApp(drawing)
    expect(pasteText(['Ore', 'Mill', 3].join(String.fromCodePoint(9)) + '\n' + ['Mill', 'Shop', 2].join(String.fromCodePoint(9)))).toBe(true)
    expect(sankeysOf(doc()).map((sankey) => sankey.id)).toEqual(['sk2'])
  })

  it('into a diagram with room, in a drawing that holds as many Sankeys in all as it keeps, leaves them plain connectors too', () => {
    const copied = copySelection()!
    const whole = full()
    resetApp(whole.doc)
    const box = Object.values(whole.doc.nodes).find((shape) => shape.explodesTo === whole.inside[9])!
    expect(useDoc.getState().enterDiagram(box.id)).toBe(true)
    expect(sankeysOf(doc())).toHaveLength(0)
    expect(pasteText(copied)).toBe(true)
    expect(sankeysOf(doc())).toHaveLength(0)
    expect(ui().selection.edgeIds.map((id) => doc().edges[id].sankey)).toEqual(Array(8).fill(undefined))
    expect(toasts()).toEqual(['This drawing holds 2,000 Sankeys in all, the most it can, so the copied bands are plain connectors.'])
  })
})

describe('bars with the bands between them, copied by the quick action of the bar over the selection', () => {
  aSecondSankey(() => quick.duplicate())
})

describe('bars with the bands between them, copied by the store as a drag with Alt copies them', () => {
  aSecondSankey(() => {
    const drawing = doc()
    const made = useDoc.getState().insertFragment({ nodes: BARS.map((id) => drawing.nodes[id]), edges: Object.values(drawing.edges) }, { offset: { x: 0, z: 600 }, fallbackLayerId: ui().activeLayerId })
    ui().select({ nodeIds: made.nodeIds, edgeIds: [] })
  })
})

describe('bars with the bands between them, duplicated', () => {
  aSecondSankey(() => void duplicateSelection())

  it('twice makes a third Sankey: the id is the first that is free', () => {
    duplicateSelection()
    duplicateSelection()
    expect(sankeysOf(doc()).map((sankey) => sankey.id)).toEqual(['sk1', 'sk2', 'sk3'])
    expect(amounts('sk3')).toEqual(amounts('sk1'))
  })
})
