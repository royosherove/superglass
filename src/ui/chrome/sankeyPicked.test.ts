import type { RootStore } from '@react-three/fiber'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BAND_BENDS_BY_ITS_DOT } from '../../commands/defs/sankeyWords'
import { keyWord, registerCommands, shortcutLabel, unregisterCommands } from '../../commands/registry'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { cascadeOf, fanOf } from '../../geometry/testing/sankeysByHand'
import { createDocument, createNode } from '../../model/defaults'
import { patchedSankey, withSankey } from '../../model/sankey'
import { BUDGET, budget, withSankeyOf } from '../../model/testing/sankeys'
import type { Link } from '../../model/testing/sankeys'
import { markOf } from '../../model/testing/unseenMarks'
import type { ArchDocument, ID } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { useBandDotInSight } from '../../scene/handles/bandBow'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { holdsDiagram, LOCKED_SHAPE } from './hints'
import { AMOUNT_COMMAND, amountKey, barStood, sankeyPickAmountsNow, sankeyPickNow, sankeyPickSays, stopSays } from './sankeyPicked'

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

/** The command that opens the diagram inside a shape. */
const OPEN = 'diagram.open'

describe('what the status line says of a picked band, bar and Sankey', () => {
  it('says a picked band by its two bars, its amount and its share of what the bar it reaches takes in', () => {
    const doc = budgetIn('$')
    expect(band(doc, 'e-Salary-Budget')).toBe('“Salary” to “Budget”: $80, 80% of what “Budget” takes in. Drag its dot to bend it.')
    expect(band(doc, 'e-Budget-Rent')).toBe('“Budget” to “Rent”: $30, 100% of what “Rent” takes in. Drag its dot to bend it.')
  })

  it('says how the amount is changed only where a key changes it', () => {
    const doc = budgetIn('$')
    expect(band(doc, 'e-Salary-Budget', 'Enter')).toBe('“Salary” to “Budget”: $80, 80% of what “Budget” takes in. Enter changes the amount. Drag its dot to bend it.')
    expect(band(doc, 'e-Salary-Budget', undefined)).not.toContain('changes the amount')
  })

  it('says a unit that is no money sign after the number, and plain numbers where the Sankey has no unit', () => {
    expect(band(budgetIn('TWh'), 'e-Other-Budget')).toBe('“Other” to “Budget”: 20 TWh, 20% of what “Budget” takes in. Drag its dot to bend it.')
    expect(band(budget(), 'e-Other-Budget')).toBe('“Other” to “Budget”: 20, 20% of what “Budget” takes in. Drag its dot to bend it.')
  })

  it('says no share of a band that carries nothing, and a share that rounds to nothing or to all as under 1% and over 99%', () => {
    expect(band(budgetIn('$', [['Salary', 'Budget', 0]]), 'e-Salary-Budget')).toBe('“Salary” to “Budget”: $0. Drag its dot to bend it.')
    const uneven = budgetIn('$', [
      ['Salary', 'Budget', 999],
      ['Other', 'Budget', 1],
    ])
    expect(band(uneven, 'e-Other-Budget')).toBe('“Other” to “Budget”: $1, under 1% of what “Budget” takes in. Drag its dot to bend it.')
    expect(band(uneven, 'e-Salary-Budget')).toBe('“Salary” to “Budget”: $999, over 99% of what “Budget” takes in. Drag its dot to bend it.')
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
    expect(band(doc, 'e-Salary-Budget')).toBe('“Salary” to a bar: $80, 80% of what that bar takes in. Drag its dot to bend it.')
    expect(band(doc, 'e-Budget-Rent')).toBe('A bar to “Rent”: $30, 100% of what “Rent” takes in. Drag its dot to bend it.')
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

describe('what the status line says of the bend of a picked band', () => {
  /** The budget with a bend said on a band. */
  const bentBy = (id: ID, bow: number): ArchDocument => {
    const doc = budgetIn('$')
    doc.edges[id] = { ...doc.edges[id], bow }
    return doc
  }

  it('says after the amounts the bend that the connector says, before the key, and teaches no dot on a bent band', () => {
    expect(band(bentBy('e-Budget-Food', 40), 'e-Budget-Food')).toBe('“Budget” to “Food”: $10, 100% of what “Food” takes in. Bend 40.')
    expect(band(bentBy('e-Budget-Food', -40), 'e-Budget-Food', 'Enter')).toBe('“Budget” to “Food”: $10, 100% of what “Food” takes in. Bend -40. Enter changes the amount.')
  })

  it('says of a bend that the picture does not show that it is not drawn now: the band does not keep its width with it', () => {
    expect(band(bentBy('e-Salary-Budget', 300), 'e-Salary-Budget', 'Enter')).toBe('“Salary” to “Budget”: $80, 80% of what “Budget” takes in. Bend 300, not drawn now. Enter changes the amount.')
  })

  it('says last, of a straight band that wears the dot, how it is bent; and nothing of a band that takes no bend', () => {
    expect(band(budgetIn('$'), 'e-Budget-Food', 'Enter')).toBe('“Budget” to “Food”: $10, 100% of what “Food” takes in. Enter changes the amount. Drag its dot to bend it.')
    // The same band on a frame so short that it bends less than one unit: said to the letter as before.
    const short = budgetIn('$', [['Salary', 'Budget', 80]])
    short.sankeys = { sk1: { ...short.sankeys!.sk1, along: 80 } }
    expect(band(short, 'e-Salary-Budget', 'Enter')).toBe('“Salary” to “Budget”: $80, 100% of what “Budget” takes in. Enter changes the amount.')
  })

  it('says nothing of a bend for tables that are no whole drawing', () => {
    const { nodes, edges, sankeys } = bentBy('e-Budget-Food', 40)
    expect(sankeyPickSays({ nodes, edges, sankeys }, picked([], ['e-Budget-Food']), undefined)).toBe('“Budget” to “Food”: $10, 100% of what “Food” takes in.')
  })

  it('keeps the line within 120 letters with three names of 48 letters, the largest amount, the key and a bend of 40,000: what teaches the dot leaves first, then the names are cut, and the amounts and the bend stay', () => {
    const long = (doc: ArchDocument): ArchDocument => {
      doc.nodes.Salary.label = 'S'.repeat(48)
      doc.nodes.Budget.label = 'B'.repeat(48)
      return doc
    }
    const most = budgetIn('$', [['Salary', 'Budget', 1e15]])
    const taught = band(long(budgetIn('$', [['Salary', 'Budget', 1e15], ['Other', 'Budget', 1]])), 'e-Other-Budget', 'Return')!
    expect(taught.length).toBeLessThanOrEqual(120)
    expect(taught).not.toContain('Drag its dot')
    expect(taught).toContain('Return changes the amount.')
    most.edges['e-Salary-Budget'] = { ...most.edges['e-Salary-Budget'], bow: -40_000 }
    const said = band(long(most), 'e-Salary-Budget', 'Return')!
    expect(said.length).toBeLessThanOrEqual(120)
    expect(said).toMatch(/^“S+…” to “B+…”: \$1000000B, 100% of what “B+…” takes in\. Bend -40,000(, not drawn now)?\. Return changes the amount\.$/u)
    // Where all of it finds room, all of it is said: the longest line of the budget.
    const whole = band(budgetIn('$'), 'e-Budget-Spending', 'Return')!
    expect(whole).toBe('“Budget” to “Spending”: $5, 100% of what “Spending” takes in. Return changes the amount. Drag its dot to bend it.')
    expect(whole.length).toBe(113)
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
      expect(first).toBe('“Source” to “Taker 7”: $8, 100% of what “Taker 7” takes in. Drag its dot to bend it.')
      for (let move = 0; move < 1_000; move += 1) expect(sankeyPickNow(laidOf)).toBe(first)
      expect(asked()).toBe(1)
      // A drag changes the drawing at every move: the sentence of the pick stands until the hand lets go.
      useUI.setState({ gesture: 'move' })
      useDoc.getState().updateEdge('e-Source-Taker 7', { value: 9 })
      for (let move = 0; move < 1_000; move += 1) expect(sankeyPickNow(laidOf)).toBe(first)
      expect(asked()).toBe(1)
      useUI.setState({ gesture: null })
      expect(sankeyPickNow(laidOf)).toBe('“Source” to “Taker 7”: $9, 100% of what “Taker 7” takes in. Drag its dot to bend it.')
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
      expect(sankeyPickNow()).toBe('“Salary” to “Budget”: $80, 80% of what “Budget” takes in. Drag its dot to bend it.')
      registerCommands([{ id: AMOUNT_COMMAND, title: 'Change the amount of this band', group: 'Edit', keys: ['Enter'], run: () => {} }])
      expect(amountKey()).toBe(keyWord('Enter'))
      expect(sankeyPickNow()).toBe(`“Salary” to “Budget”: $80, 80% of what “Budget” takes in. ${keyWord('Enter')} changes the amount. Drag its dot to bend it.`)
    })

    it('says after the amounts of a picked bar that it is locked, and says them alone again when it is unlocked', () => {
      useDoc.getState().setDocument(budgetIn('$', KEEPS_20))
      useUI.getState().select({ nodeIds: ['Budget'] })
      expect(sankeyPickNow()).toBe('“Budget”: takes in $100, sends on $80. $20 goes no further.')
      useDoc.getState().updateNodes(['Budget'], { locked: true })
      expect(sankeyPickNow()).toBe('“Budget”: takes in $100, sends on $80. $20 goes no further. This shape is locked: it stays where it is.')
      useDoc.getState().updateNodes(['Budget'], { locked: false })
      expect(sankeyPickNow()).toBe('“Budget”: takes in $100, sends on $80. $20 goes no further.')
    })

    it('says after the amounts of a picked bar the way into the diagram inside it, by the key that opens it now, and of a locked one the lock', () => {
      useDoc.getState().setDocument(budgetIn('$', KEEPS_20))
      useUI.getState().select({ nodeIds: ['Rent'] })
      useDoc.getState().createSubDiagram('Rent')
      expect(sankeyPickNow()).toBe('“Rent”: takes in $30. Open the diagram inside it from the View menu. Drag to move it, press Enter for its options.')
      registerCommands([{ id: OPEN, title: 'Open the diagram inside', group: 'View', keys: ['Mod+Enter'], run: () => {} }])
      try {
        expect(sankeyPickNow()).toBe(`“Rent”: takes in $30. Press ${shortcutLabel(OPEN)} to open the diagram inside it. Drag to move it, press Enter for its options.`)
        useDoc.getState().updateNodes(['Rent'], { locked: true })
        expect(sankeyPickNow()).toBe(`“Rent”: takes in $30. ${LOCKED_SHAPE.join(' ')}`)
      } finally {
        unregisterCommands([OPEN])
      }
    })

    it('says nothing after the amounts of a band whose bars are locked, and nothing new of a locked shape that is no bar', () => {
      useDoc.getState().setDocument(budgetIn('$', KEEPS_20))
      useDoc.getState().updateNodes(['Salary', 'Budget'], { locked: true })
      useUI.getState().select({ edgeIds: ['e-Salary-Budget'] })
      expect(sankeyPickNow()).toBe('“Salary” to “Budget”: $80, 80% of what “Budget” takes in. Drag its dot to bend it.')
      const plain = createDocument('Plain')
      plain.nodes.Plain = { ...createNode({ id: 'Plain', layerId: plain.layers[0].id, x: 0, z: 0, label: 'Plain' }), locked: true }
      useDoc.getState().setDocument(plain)
      useUI.getState().select({ nodeIds: ['Plain'] })
      expect(sankeyPickNow()).toBeNull()
    })
  })
})

describe('what the status line says after the amounts of a picked bar', () => {
  const doc = budgetIn('$', KEEPS_20)
  const after = (drawing: ArchDocument, id: ID, stood: readonly string[]) => sankeyPickSays(drawing, picked([id]), undefined, sankeyLaid, stood)
  /** A bar that takes in 1.2M and sends on 1M of a unit of twelve letters, the most that a unit has. */
  const wordy = budgetIn('megawatt hrs', [
    ['Salary', 'Budget', 1_234_567],
    ['Budget', 'Rent', 1_000_000],
  ])

  it('says what stood, whole where the line has room and else its first sentence', () => {
    expect(after(doc, 'Rent', LOCKED_SHAPE)).toBe('“Rent”: takes in $30. This shape is locked: it stays where it is. Unlock it from the Edit menu to move or resize it.')
    expect(after(doc, 'Budget', LOCKED_SHAPE)).toBe('“Budget”: takes in $100, sends on $80. $20 goes no further. This shape is locked: it stays where it is.')
    expect(after(doc, 'Budget', holdsDiagram('Ctrl+Enter'))).toBe('“Budget”: takes in $100, sends on $80. $20 goes no further. Press Ctrl+Enter to open the diagram inside it.')
    expect(after(doc, 'Budget', [])).toBe(bar(doc, 'Budget'))
  })

  it('says it of one bar alone: a band and a whole Sankey read as without it', () => {
    expect(sankeyPickSays(doc, picked([], ['e-Salary-Budget']), undefined, sankeyLaid, LOCKED_SHAPE)).toBe(band(doc, 'e-Salary-Budget'))
    expect(sankeyPickSays(doc, picked(Object.keys(doc.nodes)), undefined, sankeyLaid, LOCKED_SHAPE)).toBe(whole(doc))
  })

  it('cuts the name of the bar shorter before it leaves anything of the amounts out', () => {
    const long = 'Household budget of the whole year and of the next one'
    const named = budgetIn('$', KEEPS_20.map(([from, to, amount]): Link => [from === 'Budget' ? long : from, to === 'Budget' ? long : to, amount]))
    expect(after(named, long, LOCKED_SHAPE)).toBe('“Household bu…”: takes in $100, sends on $80. $20 goes no further. This shape is locked: it stays where it is.')
  })

  it('then leaves out the last sentence of the amounts, which is the two amounts apart', () => {
    expect(bar(wordy, 'Budget')).toBe('“Budget”: takes in 1.2M megawatt hrs, sends on 1M megawatt hrs. 234.6k megawatt hrs goes no further.')
    expect(after(wordy, 'Budget', LOCKED_SHAPE)).toBe('“Budget”: takes in 1.2M megawatt hrs, sends on 1M megawatt hrs. This shape is locked: it stays where it is.')
  })

  it('says the amounts alone where the first sentence of what stood finds no room at all', () => {
    expect(after(wordy, 'Budget', ['A sentence of sixty letters that no shape of the app says now.'])).toBe(bar(wordy, 'Budget'))
  })

  it('keeps every line within 120 letters', () => {
    for (const stood of [LOCKED_SHAPE, holdsDiagram('Ctrl+Enter'), holdsDiagram(undefined)]) {
      for (const [drawing, id] of [[doc, 'Budget'], [doc, 'Rent'], [wordy, 'Budget'], [wordy, 'Salary']] as const) expect(after(drawing, id, stood)!.length).toBeLessThanOrEqual(120)
    }
  })

  it('reads what stood from the shape: the lock before the diagram, the diagram only where it can be opened, and nothing of a plain bar', () => {
    expect(barStood(doc, 'Budget', 'Ctrl+Enter')).toEqual([])
    const locked: ArchDocument = { ...doc, nodes: { ...doc.nodes, Budget: { ...doc.nodes.Budget, locked: true, explodesTo: 'inner' } } }
    expect(barStood(locked, 'Budget', 'Ctrl+Enter')).toBe(LOCKED_SHAPE)
    // A shape that names a diagram which the drawing does not hold has no way in.
    const stray: ArchDocument = { ...doc, nodes: { ...doc.nodes, Budget: { ...doc.nodes.Budget, explodesTo: 'gone' } } }
    expect(barStood(stray, 'Budget', 'Ctrl+Enter')).toEqual([])
  })
})

describe('what the status line says of a bar that the record says by hand', () => {
  /** The budget in dollars with bars that far from their laid places, as the record says it. */
  const byHand = (hand: Record<ID, { x?: number; z?: number; height?: number }>): ArchDocument => {
    const doc = budgetIn('$')
    return withSankey(doc, { ...patchedSankey(doc, 'sk1', {})!, hand })
  }

  it('says after its amounts how far it stands from its laid place, in the numbers of the record', () => {
    expect(bar(byHand({ Rent: { x: -90, z: 70 } }), 'Rent')).toBe('“Rent”: takes in $30. By hand: -90 along, 70 across.')
    expect(bar(byHand({ Rent: { z: 570.5 } }), 'Rent')).toBe('“Rent”: takes in $30. By hand: 570.5 across.')
    expect(bar(byHand({ Rent: { x: -90 } }), 'Rent')).toBe('“Rent”: takes in $30. By hand: -90 along.')
  })

  it('says nothing more of a bar that stands as it is laid, and of one whose height alone is by hand', () => {
    const doc = byHand({ Rent: { x: -90 }, Food: { height: 60 } })
    expect(bar(doc, 'Food')).toBe('“Food”: takes in $10.')
    expect(bar(doc, 'Travel')).toBe('“Travel”: takes in $15.')
  })

  it('says that a place is not followed now, and why', () => {
    const level = (doc: ArchDocument, one: ID, other: ID): number => sankeyLaid(doc, 'sk1')!.layout.bars.get(other)!.z - sankeyLaid(doc, 'sk1')!.layout.bars.get(one)!.z
    const plain = budgetIn('$')
    expect(bar(byHand({ Spending: { x: 4, z: level(plain, 'Spending', 'Fun') + 6 } }), 'Spending')).toBe('“Spending”: takes in $5. Set by hand, not followed now: “Fun” stands there.')
    expect(bar(byHand({ Spending: { x: -260, z: -30 } }), 'Spending')).toBe('“Spending”: takes in $5. Set by hand, not followed now: “Budget” feeds “Spending”.')
    expect(bar(byHand({ Spending: { x: 5000 } }), 'Spending')).toBe('“Spending”: takes in $5. Set by hand, not followed now: it is too far from its Sankey.')
  })

  it('says of a bar that gave way with every bar that was left that too many stand over one another', () => {
    // Each of 14 bars onto the laid place of the bar before it: thirteen give way one after the other, the last with what is left.
    const doc = cascadeOf(fanOf(15))
    expect(bar(doc, 't13')).toBe('“t13”: takes in 1. Set by hand, not followed now: “t12” stands there.')
    expect(bar(doc, 't14')).toBe('“t14”: takes in 1. Set by hand, not followed now: too many bars by hand stand over one another.')
  })

  it('says it before what stood, and keeps within the line with long names', () => {
    const doc = byHand({ Rent: { x: -90, z: 70 } })
    const locked = sankeyPickSays(doc, picked(['Rent']), undefined, sankeyLaid, LOCKED_SHAPE)!
    expect(locked.startsWith('“Rent”: takes in $30. By hand: -90 along, 70 across.')).toBe(true)
    expect(locked.length).toBeLessThanOrEqual(120)
    expect(sankeyPickSays(doc, picked(['Rent']), undefined, sankeyLaid, ['Locked.'])).toBe('“Rent”: takes in $30. By hand: -90 along, 70 across. Locked.')
    const long = 'A bar with a name of very many words that goes on and on'
    const named = { ...doc, nodes: { ...doc.nodes, Rent: { ...doc.nodes.Rent, label: long }, Budget: { ...doc.nodes.Budget, label: `${long} too` } } }
    const said = sankeyPickSays(withSankey(named, { ...patchedSankey(named, 'sk1', {})!, hand: { Rent: { x: -260, z: 30 } } }), picked(['Rent']), undefined)!
    expect(said.length).toBeLessThanOrEqual(120)
    expect(said).toContain('Set by hand, not followed now: ')
  })
})

describe('what is said of a bar that stops under a hand', () => {
  const laid = () => sankeyLaid(budgetIn('$'), 'sk1')!

  it('says each stop in its sentence, with the names of its bars and the amount of its band', () => {
    expect(stopSays(laid(), 'Rent', { why: 'feeds', from: 'Budget', to: 'Rent' })).toBe('“Budget” feeds “Rent”: it stays left of it.')
    expect(stopSays(laid(), 'Rent', { why: 'thinner', band: 'e-Budget-Rent' })).toBe('Further and the band from “Budget” would be drawn thinner than $30.')
    expect(stopSays(laid(), 'Budget', { why: 'thinner', band: 'e-Budget-Rent' })).toBe('Further and the band to “Rent” would be drawn thinner than $30.')
    expect(stopSays(laid(), 'Rent', { why: 'beside', bar: 'Food' })).toBe('“Rent” was put beside “Food”.')
    expect(stopSays(laid(), 'Rent', { why: 'far' })).toBe('This is as far from its Sankey as a bar goes.')
  })

  it('keeps every sentence within the line, with names of 48 letters', () => {
    const doc = budgetIn('$')
    const long = 'N'.repeat(48)
    const named = { ...doc, nodes: { ...doc.nodes, Rent: { ...doc.nodes.Rent, label: long }, Budget: { ...doc.nodes.Budget, label: long }, Food: { ...doc.nodes.Food, label: long } } }
    const of = sankeyLaid(named, 'sk1')!
    for (const stop of [{ why: 'feeds', from: 'Budget', to: 'Rent' }, { why: 'thinner', band: 'e-Budget-Rent' }, { why: 'beside', bar: 'Food' }] as const) expect(stopSays(of, 'Rent', stop).length).toBeLessThanOrEqual(120)
  })
})

describe('where the status line teaches the dot of a picked band', () => {
  const FOOD = 'e-Budget-Food'
  const AMOUNTS = '“Budget” to “Food”: $10, 100% of what “Food” takes in.'
  const TAUGHT = `${AMOUNTS} ${BAND_BENDS_BY_ITS_DOT}`
  const layerOfBars = (): ID => useDoc.getState().doc.layers[0].id

  beforeEach(() => {
    useDoc.getState().setDocument(budgetIn('$'))
    useUI.getState().select({ edgeIds: [FOOD] })
  })

  afterEach(() => {
    useUI.getState().select({})
    useUI.setState({ tool: 'select', presenting: false, focusLayerIds: [] })
    useDoc.getState().setDocument(createDocument('Empty'))
  })

  it('teaches it under the tool Select alone, and again when that tool is taken up', () => {
    expect(sankeyPickNow()).toBe(TAUGHT)
    useUI.setState({ tool: 'hand' })
    expect(sankeyPickNow()).toBe(AMOUNTS)
    useUI.setState({ tool: 'select' })
    expect(sankeyPickNow()).toBe(TAUGHT)
  })

  it('says nothing in its place while the layer of the band is locked', () => {
    useDoc.getState().updateLayer(layerOfBars(), { locked: true })
    expect(sankeyPickNow()).toBe(AMOUNTS)
    useDoc.getState().updateLayer(layerOfBars(), { locked: false })
    expect(sankeyPickNow()).toBe(TAUGHT)
  })

  it('says nothing in its place while the layer of the band is faint: another layer is in focus', () => {
    const other = useDoc.getState().addLayer({ name: 'Notes' })
    useUI.getState().select({ edgeIds: [FOOD] })
    expect(sankeyPickNow()).toBe(TAUGHT)
    useUI.getState().setFocusLayers([other])
    expect(sankeyPickNow()).toBe(AMOUNTS)
    useUI.getState().setFocusLayers([])
    expect(sankeyPickNow()).toBe(TAUGHT)
  })

  it('says nothing in its place while the stage is shown to a room', () => {
    useUI.setState({ presenting: true })
    expect(sankeyPickNow()).toBe(AMOUNTS)
    useUI.setState({ presenting: false })
    expect(sankeyPickNow()).toBe(TAUGHT)
  })

  it('says nothing in its place while the band is too short on the screen for its dot, and asks again only when the stage notes that the dot came or went', () => {
    const camera = new THREE.OrthographicCamera(-640, 640, 360, -360, 0.1, 5000)
    camera.position.set(0, 1000, 0)
    camera.up.set(0, 0, -1)
    camera.lookAt(0, 0, 0)
    const zoomTo = (zoom: number): void => {
      camera.zoom = zoom
      camera.updateProjectionMatrix()
    }
    bridge.store = { getState: () => ({ camera, size: { width: 1280, height: 720 } }) } as unknown as RootStore
    try {
      expect(sankeyPickNow()).toBe(TAUGHT)
      // A step of a zoom that the stage notes nothing of: the line stands as it was said.
      zoomTo(0.01)
      expect(sankeyPickNow()).toBe(TAUGHT)
      // The frame that no longer shows the dot.
      useBandDotInSight.setState({ seen: false })
      expect(sankeyPickNow()).toBe(AMOUNTS)
      zoomTo(1)
      useBandDotInSight.setState({ seen: true })
      expect(sankeyPickNow()).toBe(TAUGHT)
      // Picked far out, before any frame has noted it: the camera is asked as it stands.
      zoomTo(0.01)
      useUI.getState().select({})
      useUI.getState().select({ edgeIds: [FOOD] })
      expect(sankeyPickNow()).toBe(AMOUNTS)
    } finally {
      bridge.store = null
      useBandDotInSight.setState({ seen: true })
    }
  })

  it('says the bend that a connector says wherever the band is picked: under another tool, on a locked layer and before a room', () => {
    useDoc.getState().updateEdge(FOOD, { bow: 40 })
    const BENT = `${AMOUNTS} Bend 40.`
    expect(sankeyPickNow()).toBe(BENT)
    useUI.setState({ tool: 'hand', presenting: true })
    useDoc.getState().updateLayer(layerOfBars(), { locked: true })
    expect(sankeyPickNow()).toBe(BENT)
  })
})

describe('the amounts of what is picked, by themselves', () => {
  /** A ferry: who boards it and where they land. */
  const FERRY: readonly Link[] = [
    ['Cars', 'Ferry', 30],
    ['Walkers', 'Ferry', 12],
    ['Ferry', 'North quay', 25],
    ['Ferry', 'South quay', 17],
  ]
  const pick = (nodeIds: ID[] = [], edgeIds: ID[] = []): string | null => {
    useUI.getState().select({ nodeIds, edgeIds })
    return sankeyPickAmountsNow()
  }

  beforeEach(() => useDoc.getState().setDocument(budgetIn('kg', FERRY)))
  afterEach(() => {
    unregisterCommands([AMOUNT_COMMAND])
    useUI.getState().select({})
    useDoc.getState().setDocument(createDocument('Empty'))
  })

  it('are the amount of a band with what its bar takes in, what a bar takes in and sends on, and the counts of a whole Sankey with what enters it', () => {
    expect(pick([], ['e-Cars-Ferry'])).toBe('30 42')
    expect(pick(['Ferry'])).toBe('42 42')
    expect(pick(['Cars', 'Walkers', 'Ferry', 'North quay', 'South quay'])).toBe('5 4 42 0')
  })

  it('are nothing where the status line says no Sankey: a plain shape, some bars of a Sankey, nothing picked', () => {
    useDoc.getState().addNode(createNode({ id: 'Harbour office', layerId: useDoc.getState().doc.layers[0].id, x: 400, z: 400, label: 'Harbour office' }))
    expect([pick(['Harbour office']), pick(['Cars', 'Ferry']), pick()]).toEqual([null, null, null])
  })

  it('change when an amount of the pick changes, and with them the sentence', () => {
    expect(pick(['Ferry'])).toBe('42 42')
    const said = sankeyPickNow()
    useDoc.getState().updateEdge('e-Walkers-Ferry', { value: 20 })
    expect(sankeyPickAmountsNow()).toBe('50 42')
    expect(sankeyPickNow()).not.toBe(said)
  })

  it('stand while the sentence changes for another cause: a key that is bound, a lock on the bar, another unit', () => {
    const [band, bar] = [pick([], ['e-Cars-Ferry']), pick(['Ferry'])]
    const said = sankeyPickNow()
    useDoc.getState().updateNode('Ferry', { locked: true })
    useDoc.getState().setSankeyUnit('sk1', 'tons')
    expect(sankeyPickNow()).not.toBe(said)
    expect(sankeyPickAmountsNow()).toBe(bar)

    useUI.getState().select({ edgeIds: ['e-Cars-Ferry'] })
    const unbound = sankeyPickNow()
    registerCommands([{ id: AMOUNT_COMMAND, title: 'Change the amount of this band', group: 'Edit', keys: ['Enter'], run: () => {} }])
    expect(sankeyPickNow()).not.toBe(unbound)
    expect(sankeyPickAmountsNow()).toBe(band)
  })

  it('come from the memory of the sentence: the laid Sankey is asked once for both', () => {
    let asked = 0
    const laidOf: typeof sankeyLaid = (content, id) => {
      asked += 1
      return sankeyLaid(content, id)
    }
    useUI.getState().select({ nodeIds: ['Ferry'] })
    expect(sankeyPickNow(laidOf)).toBe('“Ferry”: takes in 42 kg, sends on 42 kg.')
    expect(sankeyPickAmountsNow()).toBe('42 42')
    expect(asked).toBe(1)
  })
})
