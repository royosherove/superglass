import { describe, expect, it } from 'vitest'
import { shapeIntoLook, shapeOutOfLook } from '../look/palette'
import { createDocument, swatch } from '../model/defaults'
import { barsOf } from '../model/sankey'
import { themeDealt } from '../model/sankeyColours'
import { SANKEY_THEMES } from '../model/sankeyStyle'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

/**
 * `setSankey` with `theme`: the bars get the fills that choosing the same colours in the app gives them, and
 * the answer counts the colours set by hand that went.
 */

const TEAL = swatch('teal')
const BY_HAND = '#abcdef'

const LINKS = [{ from: 'A', to: 'X', value: 5 }, { from: 'B', to: 'X', value: 3 }, { from: 'X', to: 'Y', value: 6 }]

/** A drawing with one Sankey of four bars, `sk1`, as the operation makes it: each bar in a hue of the usual colours. */
const drawn = (): ArchDocument => applyOps(createDocument('Drawn'), [{ op: 'setSankey', links: LINKS }]).doc

/** What the answer says after the change where so many colours set by hand went. */
const replaced = (own: number): string => (own === 0 ? '' : ` ${own} colour${own === 1 ? '' : 's'} set by hand ${own === 1 ? 'was' : 'were'} replaced.`)

const change = (doc: ArchDocument, fields: object) => applyOps(doc, [{ op: 'setSankey', sankey: 'sk1', ...fields }])

/** The fills of the bars of a Sankey in the order made, as they are with no look. */
const fills = (doc: ArchDocument, sankey = 'sk1'): string[] => barsOf(doc, sankey).map((bar) => shapeOutOfLook(bar, doc.settings).style.fill)

/** The drawing with the first `count` bars of its Sankey in a colour set by hand. */
function painted(doc: ArchDocument, count: number): ArchDocument {
  const nodes = { ...doc.nodes }
  for (const bar of barsOf(doc, 'sk1').slice(0, count)) nodes[bar.id] = { ...bar, style: { ...bar.style, fill: BY_HAND } }
  return { ...doc, nodes }
}

const THEMES = [...SANKEY_THEMES.keys()]
const PAIRS = THEMES.flatMap((from) => THEMES.filter((to) => to !== from).map((to) => [from, to] as const))

describe('setSankey with a theme deals the fills of the bars', () => {
  it('gives every bar the one colour of a theme that has one, and says the theme alone where no colour set by hand went', () => {
    const start = drawn()
    const { doc, results } = change(start, { theme: 'one' })
    expect(fills(doc)).toEqual(fills(start).map(() => TEAL))
    expect(results[0].say).toBe('Changed the Sankey sk1: theme one.')
  })

  it.each(PAIRS)('deals from %s to %s what the rule of the model deals, with one bar in a colour set by hand', (from, to) => {
    const stood = painted(change(drawn(), { theme: from, fall: 10 }).doc, 1)
    const dealt = themeDealt(from, to, fills(stood))
    const { doc, results } = change(stood, { theme: to })
    expect(fills(doc)).toEqual(dealt.fills)
    expect(results[0].say).toBe(`Changed the Sankey sk1: theme ${to}.${replaced(dealt.own)}`)
  })

  it('counts the colours set by hand that it replaced', () => {
    expect(change(painted(drawn(), 1), { theme: 'one' }).results[0].say).toBe('Changed the Sankey sk1: theme one. 1 colour set by hand was replaced.')
    expect(change(painted(drawn(), 3), { theme: 'meaning', fall: 20 }).results[0].say).toBe('Changed the Sankey sk1: theme meaning, fall 20. 3 colours set by hand were replaced.')
  })

  it('deals the bars that the links of the same operation add', () => {
    const { doc, results } = change(drawn(), { links: [{ from: 'A', to: 'A new bar', value: 3 }], theme: 'one' })
    expect(results[0].ids).toHaveLength(1)
    expect(fills(doc)).toEqual(fills(doc).map(() => TEAL))
    expect(fills(doc)).toHaveLength(fills(drawn()).length + 1)
  })

  it('lays a dealt fill into the look of the drawing as the look lays a shape', () => {
    const dark = applyOps(painted(drawn(), 2), [{ op: 'setSettings', palette: 'dark' }]).doc
    const { doc, results } = change(dark, { theme: 'one' })
    for (const bar of barsOf(doc, 'sk1')) {
      const plain = shapeOutOfLook(dark.nodes[bar.id], dark.settings)
      expect(bar.style).toEqual(shapeIntoLook({ ...plain, style: { ...plain.style, fill: TEAL } }, dark.settings).style)
    }
    expect(results[0].say).toBe('Changed the Sankey sk1: theme one. 2 colours set by hand were replaced.')
  })

  it.each(['dark', 'neon'] as const)('lays each of forty bars into the %s look as the look lays that bar alone, alike or not: painted by hand, with a line of its own, bold, of a concept', (look) => {
    const links = Array.from({ length: 20 }, (_, at) => ({ from: `F${at}`, to: `T${at}`, value: 1 + at }))
    const made = applyOps(createDocument('Forty'), [{ op: 'setSankey', links }]).doc
    const bars = barsOf(made, 'sk1').map((bar) => bar.id)
    const byHand = bars.flatMap((id, at) => [
      ...(at % 3 === 0 ? [{ op: 'updateShape', shape: id, style: { fill: BY_HAND } }] : []),
      ...(at % 4 === 0 ? [{ op: 'updateShape', shape: id, style: { stroke: '#123456' } }] : []),
      ...(at % 5 === 0 ? [{ op: 'updateShape', shape: id, style: { bold: at % 10 === 0 } }] : []),
      ...(at % 7 === 0 ? [{ op: 'updateShape', shape: id, concept: 'database' }] : []),
    ])
    const start = applyOps(made, [...byHand.slice(0, 20), { op: 'setSettings', palette: look }, ...byHand.slice(20)]).doc
    for (const to of THEMES.filter((name) => name !== (start.sankeys?.sk1.theme ?? 'drawing'))) {
      const { doc } = change(start, { theme: to })
      const plain = bars.map((id) => shapeOutOfLook(start.nodes[id], start.settings))
      const dealt = themeDealt(start.sankeys?.sk1.theme, to, plain.map((bar) => bar.style.fill))
      for (const [at, id] of bars.entries()) {
        const alone = dealt.fills[at] === plain[at].style.fill ? start.nodes[id] : shapeIntoLook({ ...plain[at], style: { ...plain[at].style, fill: dealt.fills[at] } }, start.settings)
        expect(doc.nodes[id].style, `${to} ${id}`).toEqual(alone.style)
      }
      expect(new Set(bars.map((id) => doc.nodes[id].style)).size).toBe(bars.length)
    }
  })

  it('leaves every fill where the operation names no theme, the theme that stands, or a theme that deals the colours that stood', () => {
    const start = painted(drawn(), 2)
    expect(fills(change(start, { fall: 40 }).doc)).toEqual(fills(start))
    expect(fills(change(start, { theme: 'drawing', fall: 40 }).doc)).toEqual(fills(start))
    const pastel = change(start, { theme: 'pastel' })
    expect(fills(pastel.doc)).toEqual(fills(start))
    expect(pastel.results[0].say).toBe('Changed the Sankey sk1: theme pastel.')
  })

  it('deals a new Sankey the fills of its theme and says of it what it says of one with the usual colours', () => {
    const { doc, results } = applyOps(createDocument('New'), [{ op: 'setSankey', links: LINKS, theme: 'one' }])
    expect(fills(doc)).toEqual([TEAL, TEAL, TEAL, TEAL])
    expect(results[0].say).toBe(applyOps(createDocument('New'), [{ op: 'setSankey', links: LINKS }]).results[0].say)
  })
})
