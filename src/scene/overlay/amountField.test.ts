import { beforeEach, describe, expect, it } from 'vitest'
import { createEdge } from '../../model/defaults'
import { sankeysOf, withSankey } from '../../model/sankey'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { amountPlateAt } from '../sankey/amountPlate'
import { amountFrame, amountRefused, amountTyped, amountUnit, commitAmount } from './amountField'

const store = () => useDoc.getState()
const SALARY = 'e-Salary-Budget'

/** The budget with a plain connector beside its bands; its amounts are in dollars where `unit` says so. */
function drawing(unit?: string): ArchDocument {
  const made = budget()
  made.edges.plain = createEdge({ id: 'plain', source: 'Rent', target: 'Food' })
  return unit === undefined ? made : withSankey(made, { ...sankeysOf(made)[0], unit })
}

const amountOf = (id: string): unknown => store().doc.edges[id].value
const depthOf = (id: string): number => store().doc.nodes[id].size.depth

beforeEach(() => store().setDocument(drawing()))

describe('the amount of a band in the field in place', () => {
  it('opens with the whole number and no unit', () => {
    store().setDocument(drawing('$'))
    expect(amountTyped(SALARY)).toBe('80')
    store().updateEdge(SALARY, { value: 1_234_567.5 })
    expect(amountTyped(SALARY)).toBe('1234567.5')
  })

  it('has nothing to open for a plain connector and for none', () => {
    expect(amountTyped('plain')).toBeNull()
    expect(amountTyped('gone')).toBeNull()
  })

  it('names the unit of the Sankey for a band and none for a plain connector', () => {
    expect(amountUnit(store().doc, SALARY)).toBeUndefined()
    store().setDocument(drawing('TWh'))
    expect(amountUnit(store().doc, SALARY)).toBe('TWh')
    expect(amountUnit(store().doc, 'plain')).toBeUndefined()
  })

  it.each([
    ['45', 45],
    ['45.5', 45.5],
    ['1.2M', 1_200_000],
    ['$45', 45],
    [' 40 ', 40],
    ['0', 0],
  ])('reads %j as an amount and writes the number', (typed, value) => {
    expect(amountRefused(SALARY, typed)).toBe(false)
    expect(commitAmount(SALARY, typed)).toBe('changed')
    expect(amountOf(SALARY)).toBe(value)
  })

  it.each(['', 'a lot', '-5', '5pm', '3rd', '1e99', '45 46'])('refuses %j and leaves the amount and the history as they were', (typed) => {
    const steps = store().past.length
    expect(amountRefused(SALARY, typed)).toBe(true)
    expect(commitAmount(SALARY, typed)).toBe('refused')
    expect(amountOf(SALARY)).toBe(80)
    expect(store().past.length).toBe(steps)
  })

  it('lays the bars anew with the amount, and one Undo takes both back', () => {
    const [steps, salary, budgetBar] = [store().past.length, depthOf('Salary'), depthOf('Budget')]
    expect(commitAmount(SALARY, '40')).toBe('changed')
    expect(store().past.length).toBe(steps + 1)
    expect(depthOf('Salary')).not.toBe(salary)
    store().undo()
    expect(amountOf(SALARY)).toBe(80)
    expect([depthOf('Salary'), depthOf('Budget')]).toEqual([salary, budgetBar])
  })

  it('refuses an amount whose number a sign that shows nothing parts, and reads one with the sign behind its multiplier as it shows', () => {
    const noWidth = String.fromCodePoint(0x200b)
    for (const typed of [`1e${noWidth}3`, `4${noWidth}5`, `1.${noWidth}5k`]) {
      expect(amountRefused(SALARY, typed)).toBe(true)
      expect(commitAmount(SALARY, typed)).toBe('refused')
      expect(amountOf(SALARY)).toBe(80)
    }
    expect(commitAmount(SALARY, `5k${noWidth}`)).toBe('changed')
    expect(amountOf(SALARY)).toBe(5000)
    expect(commitAmount(SALARY, `${noWidth}45${noWidth}`)).toBe('changed')
    expect(amountOf(SALARY)).toBe(45)
  })

  it('takes the number it opened with, and the same number written another way, for no change', () => {
    const steps = store().past.length
    expect(commitAmount(SALARY, '80')).toBe('unchanged')
    expect(commitAmount(SALARY, '$80.0')).toBe('unchanged')
    expect(store().past.length).toBe(steps)
  })

  it('takes a number it holds for no change where the reader would not read it back', () => {
    store().updateEdge(SALARY, { value: 1e-7 })
    expect(commitAmount(SALARY, amountTyped(SALARY)!)).toBe('unchanged')
  })

  it('writes nothing to a plain connector', () => {
    expect(commitAmount('plain', '45')).toBe('missing')
    expect(amountRefused('plain', 'a lot')).toBe(false)
    expect(store().doc.edges.plain).not.toHaveProperty('value')
  })

  it('stands on the plate of its band in the size of the plate\'s words', () => {
    const frame = amountFrame(store().doc, SALARY)
    expect(frame?.anchor).toEqual(amountPlateAt(store().doc, SALARY))
    expect(frame?.fontSize).toBe(SANKEY_PICTURE.words.size)
    expect(amountFrame(store().doc, 'plain')).toBeNull()
  })
})
