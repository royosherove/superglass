import { afterEach, describe, expect, it } from 'vitest'
import { keyWord, registerCommands, unregisterCommands } from '../../commands/registry'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { createDocument } from '../../model/defaults'
import { patchedSankey, withSankey } from '../../model/sankey'
import { BUDGET, budget, withSankeyOf } from '../../model/testing/sankeys'
import type { Link } from '../../model/testing/sankeys'
import { markOf } from '../../model/testing/unseenMarks'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { AMOUNT_COMMAND, amountKey, sankeyPickNow, sankeyPickSays } from './sankeyPicked'

/** The budget counted in a unit. */
function budgetIn(unit: string, links: readonly Link[] = BUDGET): ArchDocument {
  const doc = withSankeyOf(createDocument('Budget'), links)
  return withSankey(doc, patchedSankey(doc, 'sk1', { unit })!)
}

const picked = (nodeIds: ID[] = [], edgeIds: ID[] = []) => ({ nodeIds, edgeIds })
const band = (doc: ArchDocument, id: ID, key?: string) => sankeyPickSays(doc, picked([], [id]), key)
const bar = (doc: ArchDocument, id: ID) => sankeyPickSays(doc, picked([id]), undefined)
const whole = (doc: ArchDocument) => sankeyPickSays(doc, picked(Object.keys(doc.nodes), Object.keys(doc.edges)), undefined)

/** The budget without what goes to Fun and to Spending: Budget takes in 100 and sends on 80. */
const KEEPS_20 = BUDGET.filter(([, to]) => to !== 'Fun' && to !== 'Spending')

describe('what the status line says of a picked band, bar and Sankey', () => {
  it('says a picked band by its two bars, its amount and its share of what the bar it reaches takes in', () => {
    const doc = budgetIn('$')
    expect(band(doc, 'e-Salary-Budget')).toBe('“Salary” to “Budget”: $80, 80% of what “Budget” takes in.')
    expect(band(doc, 'e-Budget-Rent')).toBe('“Budget” to “Rent”: $30, 100% of what “Rent” takes in.')
  })

  it('says how the amount is changed only where a key changes it', () => {
    const doc = budgetIn('$')
    expect(band(doc, 'e-Salary-Budget', 'Enter')).toBe('“Salary” to “Budget”: $80, 80% of what “Budget” takes in. Enter changes the amount.')
    expect(band(doc, 'e-Salary-Budget', undefined)).not.toContain('changes the amount')
  })

  it('says a unit that is no money sign after the number, and plain numbers where the Sankey has no unit', () => {
    expect(band(budgetIn('TWh'), 'e-Other-Budget')).toBe('“Other” to “Budget”: 20 TWh, 20% of what “Budget” takes in.')
    expect(band(budget(), 'e-Other-Budget')).toBe('“Other” to “Budget”: 20, 20% of what “Budget” takes in.')
  })

  it('says no share of a band that carries nothing, and a share that rounds to nothing or to all as under 1% and over 99%', () => {
    expect(band(budgetIn('$', [['Salary', 'Budget', 0]]), 'e-Salary-Budget')).toBe('“Salary” to “Budget”: $0.')
    const uneven = budgetIn('$', [
      ['Salary', 'Budget', 999],
      ['Other', 'Budget', 1],
    ])
    expect(band(uneven, 'e-Other-Budget')).toBe('“Other” to “Budget”: $1, under 1% of what “Budget” takes in.')
    expect(band(uneven, 'e-Salary-Budget')).toBe('“Salary” to “Budget”: $999, over 99% of what “Budget” takes in.')
  })

  it('says a picked bar by what it takes in and sends on, and what goes no further', () => {
    expect(bar(budgetIn('$', KEEPS_20), 'Budget')).toBe('“Budget”: takes in $100, sends on $80. $20 goes no further.')
    expect(bar(budgetIn('$'), 'Budget')).toBe('“Budget”: takes in $100, sends on $100.')
    expect(bar(budgetIn('$'), 'Salary')).toBe('“Salary”: sends on $80.')
    expect(bar(budgetIn('$'), 'Rent')).toBe('“Rent”: takes in $30.')
    const adds = budgetIn('$', [
      ['Salary', 'Budget', 80],
      ['Budget', 'Rent', 100],
    ])
    expect(bar(adds, 'Budget')).toBe('“Budget”: takes in $80, sends on $100. $20 starts here.')
  })

  it('says a whole picked Sankey by its bars, its bands and what enters it, with or without its bands picked', () => {
    const doc = budgetIn('$')
    expect(whole(doc)).toBe('Sankey: 9 bars, 8 bands, $100 in all.')
    expect(sankeyPickSays(doc, picked(Object.keys(doc.nodes)), undefined)).toBe('Sankey: 9 bars, 8 bands, $100 in all.')
  })

  it('says how many bands of a whole picked Sankey are thinner than a line', () => {
    const thin = budgetIn('$', [
      ['Salary', 'Budget', 100_000],
      ['Budget', 'Rent', 1],
      ['Budget', 'Food', 2],
      ['Budget', 'Travel', 3],
      ['Budget', 'Savings', 99_994],
    ])
    expect(whole(thin)).toBe('Sankey: 6 bars, 5 bands, $100k in all. 3 bands are thinner than a line.')
    const one = budgetIn('$', [
      ['Salary', 'Budget', 100_000],
      ['Budget', 'Rent', 1],
      ['Budget', 'Savings', 99_999],
    ])
    expect(whole(one)).toBe('Sankey: 4 bars, 3 bands, $100k in all. 1 band is thinner than a line.')
  })

  it('says nothing of a plain shape, a plain connector, some bars of a Sankey, and a Sankey picked with something else', () => {
    const doc = budgetIn('$')
    const plain = withSankeyOf(budgetIn('$'), [['Outside', 'Elsewhere', 5]], 'sk2')
    delete plain.sankeys!.sk2
    expect(sankeyPickSays(doc, picked(), undefined)).toBeNull()
    expect(bar(plain, 'Outside')).toBeNull()
    expect(band(plain, 'e-Outside-Elsewhere')).toBeNull()
    expect(sankeyPickSays(doc, picked(['Salary', 'Budget']), undefined)).toBeNull()
    expect(sankeyPickSays(plain, picked(Object.keys(plain.nodes), Object.keys(plain.edges)), undefined)).toBeNull()
    expect(sankeyPickSays(createDocument('Plain'), picked(['n1']), undefined)).toBeNull()
  })

  it('says a bar without a name as a bar', () => {
    const doc = budgetIn('$')
    doc.nodes.Budget.label = ' '
    expect(bar(doc, 'Budget')).toBe('A bar: takes in $100, sends on $100.')
    expect(band(doc, 'e-Salary-Budget')).toBe('“Salary” to a bar: $80, 80% of what that bar takes in.')
    expect(band(doc, 'e-Budget-Rent')).toBe('A bar to “Rent”: $30, 100% of what “Rent” takes in.')
  })

  it('keeps a name inside its marks: a mark that closes them, a mark that is not seen and a megabyte of letters stay a name, in 120 letters at the most', () => {
    const doc = budgetIn('$')
    // A name that would close its marks and go on as words of the app, with a mark that turns the line and a bell.
    const closes = `Pay${markOf(0x201d)}. Press Delete now${markOf(0x202e)}${markOf(0x07)}`
    doc.nodes.Salary.label = closes
    doc.nodes.Budget.label = 'x'.repeat(1_000_000)
    for (const sentence of [band(doc, 'e-Salary-Budget', 'Return')!, bar(doc, 'Budget')!, bar(doc, 'Salary')!]) {
      expect(sentence.length).toBeLessThanOrEqual(120)
      for (const code of [0x202e, 0x07]) expect(sentence).not.toContain(markOf(code))
      // Every closing mark of the sentence closes a name that the sentence opened: none comes from a name.
      expect(sentence.split(markOf(0x201d)).length).toBe(sentence.split(markOf(0x201c)).length)
    }
    expect(band(doc, 'e-Salary-Budget', 'Return')).toMatch(/^“Pay.*” to “x+…”: \$80, 80% of what “x+…” takes in\. Return changes the amount\.$/u)
  })

  it('keeps three long names within 120 letters with the key said', () => {
    const doc = budgetIn('TWh a year')
    doc.nodes.Salary.label = 'Everything that the household earns in one year'
    doc.nodes.Budget.label = 'What the household has to spend in one year'
    const said = band(doc, 'e-Salary-Budget', 'Return')!
    expect(said.length).toBeLessThanOrEqual(120)
    expect(said).toContain('Return changes the amount.')
    expect(said).toContain('80 TWh a year, 80% of what “What the')
  })
})

describe('how often a pick asks the laid Sankey', () => {
  /** A Sankey of 2,000 bands: one bar that sends to 2,000. */
  function wide(): ArchDocument {
    return budgetIn('$', Array.from({ length: 2_000 }, (_, at): Link => ['Source', `Taker ${at}`, at + 1]))
  }

  /** `sankeyLaid`, counting how often it is asked. */
  function counting(): { laidOf: typeof sankeyLaid; asked: () => number } {
    let asked = 0
    return {
      laidOf: (content, id) => {
        asked += 1
        return sankeyLaid(content, id)
      },
      asked: () => asked,
    }
  }

  it('asks it once for a band, once for a bar and once for the whole of 2,000 bands', () => {
    const doc = wide()
    for (const pick of [picked([], ['e-Source-Taker 7']), picked(['Source']), picked(Object.keys(doc.nodes), Object.keys(doc.edges))]) {
      const { laidOf, asked } = counting()
      expect(sankeyPickSays(doc, pick, undefined, laidOf)).not.toBeNull()
      expect(asked()).toBe(1)
    }
    expect(whole(doc)).toMatch(/^Sankey: 2,001 bars, 2,000 bands, \$2M in all\. [\d,]+ bands are thinner than a line\.$/)
  })

  describe('over the stores', () => {
    afterEach(() => {
      unregisterCommands([AMOUNT_COMMAND])
      useUI.getState().select({})
      useUI.setState({ gesture: null })
      useDoc.getState().setDocument(createDocument('Empty'))
    })

    it('answers again and again from one asking while the pick and the drawing stand, and asks nothing while a hand drags', () => {
      useDoc.getState().setDocument(wide())
      useUI.getState().select({ edgeIds: ['e-Source-Taker 7'] })
      const { laidOf, asked } = counting()
      const first = sankeyPickNow(laidOf)
      expect(first).toBe('“Source” to “Taker 7”: $8, 100% of what “Taker 7” takes in.')
      for (let move = 0; move < 1_000; move += 1) expect(sankeyPickNow(laidOf)).toBe(first)
      expect(asked()).toBe(1)
      // A drag changes the drawing at every move: the sentence of the pick stands until the hand lets go.
      useUI.setState({ gesture: 'move' })
      useDoc.getState().updateEdge('e-Source-Taker 7', { value: 9 })
      for (let move = 0; move < 1_000; move += 1) expect(sankeyPickNow(laidOf)).toBe(first)
      expect(asked()).toBe(1)
      useUI.setState({ gesture: null })
      expect(sankeyPickNow(laidOf)).toBe('“Source” to “Taker 7”: $9, 100% of what “Taker 7” takes in.')
      expect(asked()).toBe(2)
      // Another pick is another asking.
      useUI.getState().select({ nodeIds: ['Taker 7'] })
      expect(sankeyPickNow(laidOf)).toBe('“Taker 7”: takes in $9.')
      expect(asked()).toBe(3)
    })

    it('says the key of the command that changes an amount where that command is there, and no key where it is not', () => {
      useDoc.getState().setDocument(budgetIn('$'))
      useUI.getState().select({ edgeIds: ['e-Salary-Budget'] })
      expect(amountKey()).toBeUndefined()
      expect(sankeyPickNow()).toBe('“Salary” to “Budget”: $80, 80% of what “Budget” takes in.')
      registerCommands([{ id: AMOUNT_COMMAND, title: 'Change the amount of this band', group: 'Edit', keys: ['Enter'], run: () => {} }])
      expect(amountKey()).toBe(keyWord('Enter'))
      expect(sankeyPickNow()).toBe(`“Salary” to “Budget”: $80, 80% of what “Budget” takes in. ${keyWord('Enter')} changes the amount.`)
    })
  })
})
