import { describe, expect, it } from 'vitest'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { chain, settledInto } from '../../geometry/testing/sankeys'
import { createDocument } from '../../model/defaults'
import { nodeTopY } from '../../model/geometry'
import { amountSaid, sankeyOf, withSankey } from '../../model/sankey'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import { budget, withSankeyOf, type Link } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { lineWidth } from '../names/nameRules'
import { barWords, wordsBox, type BarWords } from './labelPlace'

const { size, line, twoLinesFrom, cutAt } = SANKEY_PICTURE.words

/** The budget as it lies, counted in a unit. */
function budgetIn(unit: string): ArchDocument {
  const doc = settledInto(budget())
  return withSankey(doc, { ...sankeyOf(doc, 'sk1')!, unit })
}

/** The words of the bars of `sk1` by the name of each bar. */
function wordsByName(doc: ArchDocument): Map<string, BarWords> {
  return new Map(barWords(doc, 'sk1').map((words) => [doc.nodes[words.id].label, words]))
}

/** The id of the bar of this name. */
const barNamed = (doc: ArchDocument, name: string): ID => Object.values(doc.nodes).find((node) => node.label === name)!.id

/** The texts of the lines of some words. */
const said = (words: BarWords | undefined): string[] => (words?.lines ?? []).map((one) => one.text)

/** One bar that feeds a wide bar and seven slim ones in a frame with little room across. */
function crowded(): ArchDocument {
  const links: Link[] = [['In', 'Wide', 50], ...Array.from({ length: 7 }, (_, n): Link => ['In', `Slim ${n}`, 1])]
  const doc = withSankeyOf(createDocument('Crowded'), links)
  return settledInto(withSankey(doc, { ...sankeyOf(doc, 'sk1')!, across: 120 }))
}

const overlap = (a: BarWords, b: BarWords): boolean => a.box.min.z < b.box.max.z && b.box.min.z < a.box.max.z

describe('the words beside the bars of a Sankey', () => {
  it('stand left of a bar of the first column and right of every other bar, as far away as the picture says', () => {
    const doc = budgetIn('$')
    const { layout, thickness, sankey } = sankeyLaid(doc, 'sk1')!
    const words = wordsByName(doc)
    expect(words.size).toBe(9)
    for (const [name, one] of words) {
      const place = layout.bars.get(one.id)!
      const left = place.column === 0
      expect(one.side, name).toBe(left ? 'left' : 'right')
      if (left) expect(one.box.max.x, name).toBeCloseTo(sankey.at.x + place.x - thickness / 2 - SANKEY_PICTURE.wordsAway)
      else expect(one.box.min.x, name).toBeCloseTo(sankey.at.x + place.x + thickness / 2 + SANKEY_PICTURE.wordsAway)
      expect((one.box.min.z + one.box.max.z) / 2, name).toBeCloseTo(sankey.at.z + place.z)
      for (const text of one.lines) {
        expect(text.x, name).toBeGreaterThanOrEqual(one.box.min.x - 1e-9)
        expect(text.x + text.width, name).toBeLessThanOrEqual(one.box.max.x + 1e-9)
        // A line left of its bar ends at the bar's side of the box; a line right of it begins there.
        expect(left ? text.x + text.width : text.x, name).toBeCloseTo(left ? one.box.max.x : one.box.min.x)
      }
    }
  })

  it('lie on a pale plate only in a column between the first and the last, where bands run under them', () => {
    const words = wordsByName(budgetIn('$'))
    expect([...words].filter(([, one]) => one.plate).map(([name]) => name)).toEqual(['Budget'])
  })

  it('say the name over the amount where the bar is long enough for two lines, else both in one line', () => {
    const doc = budgetIn('$')
    const { layout } = sankeyLaid(doc, 'sk1')!
    const words = wordsByName(doc)
    expect(said(words.get('Rent'))).toEqual(['Rent', '$30'])
    expect(said(words.get('Budget'))).toEqual(['Budget', '$100'])
    expect(said(words.get('Spending'))).toEqual(['Spending $5'])
    for (const [name, one] of words) {
      const long = layout.bars.get(one.id)!.length >= twoLinesFrom * size
      expect(one.lines.length, name).toBe(long ? 2 : 1)
      expect(one.box.max.z - one.box.min.z, name).toBeCloseTo(one.lines.length * size * line)
    }
    expect([...words.values()].map((one) => one.lines.length).sort()).toContain(1)
  })

  it('say the amount of a bar as an amount is said everywhere, with the unit of the Sankey or with none', () => {
    expect(said(wordsByName(budgetIn('$')).get('Salary'))).toEqual(['Salary', amountSaid(80, '$')])
    expect(said(wordsByName(budgetIn('TWh')).get('Salary'))).toEqual(['Salary', amountSaid(80, 'TWh')])
    expect(said(wordsByName(settledInto(budget())).get('Salary'))).toEqual(['Salary', '80'])
  })

  it('name a bar by the first line of its label, and say the amount alone for a bar with no name', () => {
    const doc = budgetIn('$')
    const rent = barNamed(doc, 'Rent')
    const food = barNamed(doc, 'Food')
    const lineBreak = String.fromCodePoint(10)
    const renamed = { ...doc, nodes: { ...doc.nodes, [rent]: { ...doc.nodes[rent], label: `  Rent of the flat ${lineBreak}and the garage` }, [food]: { ...doc.nodes[food], label: '   ' } } }
    const words = new Map(barWords(renamed, 'sk1').map((one) => [one.id, one]))
    expect(said(words.get(rent))).toEqual(['Rent of the flat', '$30'])
    expect(said(words.get(food))).toEqual(['$10'])
  })

  it('cut a name that is longer than the picture allows, and leave a shorter one whole', () => {
    const doc = budgetIn('$')
    const rent = barNamed(doc, 'Rent')
    const long = { ...doc, nodes: { ...doc.nodes, [rent]: { ...doc.nodes[rent], label: 'W'.repeat(300) } } }
    const [name] = barWords(long, 'sk1').find((one) => one.id === rent)!.lines
    expect(name.text.endsWith(String.fromCodePoint(0x2026))).toBe(true)
    expect(name.text.length).toBeLessThan(300)
    expect(name.width).toBeLessThanOrEqual(cutAt)
    expect(name.width).toBeGreaterThan(cutAt - size * 2)
    expect(name.width).toBeCloseTo(lineWidth(name.text, size, 'bold'))
    expect(said(wordsByName(doc).get('Savings'))[0]).toBe('Savings')
  })

  it('give the room of a crowded column to the largest amounts first: what does not fit is said, not drawn over another', () => {
    const doc = crowded()
    const { layout } = sankeyLaid(doc, 'sk1')!
    const words = barWords(doc, 'sk1').filter((one) => layout.bars.get(one.id)!.column === 1)
    const amount = (one: BarWords) => Math.max(layout.bars.get(one.id)!.in, layout.bars.get(one.id)!.out)
    const fitting = words.filter((one) => one.fits)
    const left = words.filter((one) => !one.fits)
    expect(words).toHaveLength(8)
    expect(left.length).toBeGreaterThan(0)
    expect(fitting.find((one) => doc.nodes[one.id].label === 'Wide')).toBeDefined()
    for (const one of fitting) for (const other of fitting) if (one !== other) expect(overlap(one, other), `${one.id} over ${other.id}`).toBe(false)
    // Whatever was left out met words that stand, of a bar through which at least as much flows.
    for (const one of left) expect(fitting.some((other) => overlap(one, other) && amount(other) >= amount(one)), one.id).toBe(true)
    expect([...wordsByName(budgetIn('$')).values()].every((one) => one.fits)).toBe(true)
  })

  it('lie level at the height of the top of their own bar', () => {
    const doc = settledInto(chain(3, 40))
    const words = barWords(doc, 'sk1')
    expect(words).toHaveLength(3)
    for (const one of words) {
      const y = nodeTopY(doc, doc.nodes[one.id])
      expect(one.box.min.y).toBe(y)
      expect(one.box.max.y).toBe(y)
    }
    expect(new Set(words.map((one) => one.box.min.y)).size).toBe(3)
  })

  it('are none for a bar on a layer that is not shown, and none in a drawing with no such Sankey', () => {
    const doc = budgetIn('$')
    const hidden = { ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: false })) }
    expect(barWords(hidden, 'sk1')).toEqual([])
    expect(wordsBox(hidden)).toBeNull()
    expect(barWords(createDocument('Empty'), 'sk1')).toEqual([])
    expect(wordsBox(createDocument('Empty'))).toBeNull()
  })

  it('take one box on the stage: every word that stands is in it, and a word that does not fit is not counted', () => {
    const doc = crowded()
    const box = wordsBox(doc)!
    const words = barWords(doc, 'sk1')
    for (const one of words.filter((each) => each.fits)) {
      expect(one.box.min.x).toBeGreaterThanOrEqual(box.min.x)
      expect(one.box.max.x).toBeLessThanOrEqual(box.max.x)
      expect(one.box.min.z).toBeGreaterThanOrEqual(box.min.z)
      expect(one.box.max.z).toBeLessThanOrEqual(box.max.z)
    }
    const { layout, sankey } = sankeyLaid(doc, 'sk1')!
    const first = [...layout.bars.values()].find((place) => place.column === 0)!
    expect(box.min.x).toBeLessThan(sankey.at.x + first.x)
  })
})
