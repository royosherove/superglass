// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AGENT_WAYS } from '../../api/agentWays'
import { createDocument } from '../../model/defaults'
import { bandsOf, barsOf, sankeysOf } from '../../model/sankey'
import { withSankeyOf } from '../../model/testing/sankeys'
import type { Sankey } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { PASTE_AS_TEXT } from '../clipboard'
import { FIRST_ROWS } from '../palette/firstRows'
import { keyWord } from '../registry'
import { addSankey, sankeyAddCommands } from './sankeyAdd'
import { SANKEY_ADD } from './sankeyAddId'
import { noRoomForSankey, SANKEY_STARTER, starterSaid } from './sankeyWords'
import { doc, resetApp, toasts, ui } from './testkit'

vi.mock('../../scene/bridge', async (original) => ({
  ...(await original<typeof import('../../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

/**
 * “Add a Sankey”: the table on the clipboard where it holds one, else the starter of the words file. Whatever
 * the clipboard gives or refuses, a Sankey stands, selected, in one step, and no sentence names a fault.
 */

const TAB = String.fromCodePoint(0x09)
const TABLE = [`Mill${TAB}Flour${TAB}40`, `Mill${TAB}Bran${TAB}8`].join('\n')

const steps = (): number => useDoc.getState().past.length
const records = (): readonly Sankey[] => sankeysOf(doc())
/** The bars and the bands of the one Sankey of the drawing, as a table says them. */
const names = (): string[] => barsOf(doc(), records()[0].id).map((bar) => bar.label)
const amounts = (): Array<number | undefined> => bandsOf(doc(), records()[0].id).map((band) => band.value)

/** The clipboard of the browser, holding a text or refusing to be read. */
function clipboardHolds(text: string | Error): void {
  const readText = vi.fn(async () => (typeof text === 'string' ? text : Promise.reject(text)))
  vi.stubGlobal('navigator', { clipboard: { readText, writeText: vi.fn(async () => {}) } })
}

const STARTER_NAMES = [SANKEY_STARTER.from, ...SANKEY_STARTER.to.map(([name]) => name)]
const STARTER_AMOUNTS = SANKEY_STARTER.to.map(([, amount]) => amount)

/** What the starter says on this keyboard. */
const STARTER = starterSaid(keyWord('Enter'))

beforeEach(() => void resetApp())
afterEach(() => vi.unstubAllGlobals())

describe('Add a Sankey', () => {
  it('lays the starter where the browser refuses the clipboard, and no sentence names a fault', async () => {
    clipboardHolds(new Error('denied'))
    await addSankey()
    expect(names()).toEqual(STARTER_NAMES)
    expect(amounts()).toEqual(STARTER_AMOUNTS)
    expect(toasts()).toEqual([STARTER])
  })

  it('lays the starter where the browser has no clipboard to read', async () => {
    vi.stubGlobal('navigator', {})
    await addSankey()
    expect(names()).toEqual(STARTER_NAMES)
    expect(toasts()).toEqual([STARTER])
  })

  it.each([
    ['nothing', ''],
    ['text that is no table', 'a note to myself, in one line'],
    ['a table past the longest that a Sankey takes', `${TABLE}\n`.repeat(40_000)],
  ])('lays the starter where the clipboard holds %s', async (_what, text) => {
    clipboardHolds(text)
    await addSankey()
    expect(names()).toEqual(STARTER_NAMES)
    expect(toasts()).toEqual([STARTER])
  })

  it('makes the Sankey of the tags on the clipboard where its plain text is no table', async () => {
    const LESS = String.fromCodePoint(0x3c)
    const tag = (name: string, words: string): string => `${LESS}${name}>${words}${LESS}/${name}>`
    const rows = TABLE.split('\n').map((row) => tag('tr', row.split(TAB).map((cell) => tag('td', cell)).join('')))
    const flavours = new Map([['text/plain', `The mill\n${TABLE}`], ['text/html', tag('table', rows.join(''))]])
    const item = { types: [...flavours.keys()], getType: async (flavour: string) => ({ text: async () => flavours.get(flavour) }) }
    vi.stubGlobal('navigator', { clipboard: { read: vi.fn(async () => [item]) } })
    await addSankey()
    expect(names()).toEqual(['Mill', 'Flour', 'Bran'])
    expect(toasts()).toEqual(['Made a Sankey from 2 rows.'])
  })

  it('makes the Sankey of the table on the clipboard, said by its rows, with no offer of text', async () => {
    clipboardHolds(TABLE)
    await addSankey()
    expect(names()).toEqual(['Mill', 'Flour', 'Bran'])
    expect(amounts()).toEqual([40, 8])
    expect(toasts()).toEqual(['Made a Sankey from 2 rows.'])
    expect(ui().toasts.some((one) => one.action === PASTE_AS_TEXT)).toBe(false)
  })

  it('the starter is one bar that splits into three, in the names and numbers of the words file', async () => {
    clipboardHolds('')
    await addSankey()
    const [sankey] = records()
    const bars = barsOf(doc(), sankey.id)
    const bands = bandsOf(doc(), sankey.id)
    expect(bands).toHaveLength(3)
    expect(new Set(bands.map((band) => band.source.nodeId))).toEqual(new Set([bars[0].id]))
    expect(bands.map((band) => band.target.nodeId)).toEqual(bars.slice(1).map((bar) => bar.id))
    expect(STARTER_AMOUNTS.reduce((sum, amount) => sum + amount, 0)).toBe(100)
    expect(new Set(STARTER_NAMES).size).toBe(4)
  })

  it('stands selected and whole in view, and ONE Undo takes the whole Sankey away', async () => {
    const camera = resetApp()
    const before = doc()
    const had = steps()
    clipboardHolds('')
    await addSankey()
    const [sankey] = records()
    expect(ui().selection.nodeIds).toEqual(barsOf(doc(), sankey.id).map((bar) => bar.id))
    expect(ui().selection.edgeIds).toEqual(bandsOf(doc(), sankey.id).map((band) => band.id))
    expect(camera.calls.filter(([name]) => name === 'fit').at(-1)).toEqual(['fit', ui().selection.nodeIds, { least: true }])
    expect(steps()).toBe(had + 1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('a second one stands clear of the first', async () => {
    clipboardHolds('')
    await addSankey()
    await addSankey()
    const [first, second] = records()
    const apart = first.at.x + first.along <= second.at.x || second.at.x + second.along <= first.at.x || first.at.z + first.across <= second.at.z || second.at.z + second.across <= first.at.z
    expect(records()).toHaveLength(2)
    expect(apart).toBe(true)
  })

  it('lays nothing in a drawing that is full of Sankeys, and says so', async () => {
    const full = createDocument('Full')
    for (let at = 0; at < 200; at++) withSankeyOf(full, [[`a${at}`, `b${at}`, 1]], `sk${at + 1}`)
    resetApp(full)
    const before = doc()
    clipboardHolds('')
    await addSankey()
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([noRoomForSankey(200)])
    expect(toasts()[0]).toBe('This drawing holds 200 Sankeys, the most it can, so none was added.')
  })
})

describe('the row of Add a Sankey', () => {
  it('is one command with no key of its own, found by the word sankey', () => {
    const rows = sankeyAddCommands()
    expect(rows.map((row) => [row.id, row.title, row.group, row.keys])).toEqual([[SANKEY_ADD, 'Add a Sankey', 'Insert', undefined]])
    expect(FIRST_ROWS.some((row) => row.typed === 'sankey' && row.first[0] === SANKEY_ADD)).toBe(true)
  })

  it('an agent makes one by the operation setSankey', () => {
    expect(AGENT_WAYS.ways[SANKEY_ADD]).toEqual({ op: 'setSankey' })
  })

  it('the sentence of the starter says the key that changes an amount, as each keyboard names it, and fits the status line', () => {
    expect(STARTER).toBe(`A starter Sankey. Press ${keyWord('Enter')} on a band to change its amount, or paste your own rows of from, to and amount.`)
    for (const platform of ['mac', 'other'] as const) expect(starterSaid(keyWord('Enter', platform)).length).toBeLessThanOrEqual(120)
  })
})
