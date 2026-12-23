import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { BUDGET, sankeyRecord } from '../model/testing/sankeys'
import type { ArchDocument, NodeItem } from '../model/types'
import { checkReport } from './check'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'
import { sankeyNotFollowed } from './sankeyRead'

/*
 * What an agent reads back of a bar by hand: the outline, the list of changes and the check say the numbers
 * that `hand` of `setSankey` takes. The budget is made as an agent makes it: n4 "Rent" is the first of the six
 * bars of its third column, which n2 "Budget" feeds.
 */

const made = (): ArchDocument => applyOps(createDocument('Budget'), [{ op: 'setSankey', unit: '$', links: BUDGET.map(([from, to, value]) => ({ from, to, value })) }]).doc
const byHand = (doc: ArchDocument, hand: object | null): ArchDocument => applyOps(doc, [{ op: 'setSankey', sankey: 'sk1', hand }]).doc
/** The drawing whose entries by hand of `sk1` all say this of following their place: what a file may say and no operation sets. */
function followedSaid(doc: ArchDocument, followed: boolean): ArchDocument {
  const sankey = doc.sankeys!.sk1
  const hand = Object.fromEntries(Object.entries(sankey.hand ?? {}).map(([bar, entry]) => [bar, { ...entry, followed }]))
  return { ...doc, sankeys: { ...doc.sankeys, sk1: { ...sankey, hand } } }
}
const lineOf = (doc: ArchDocument, shape: string): string => describeDocument(doc).split('\n').find((line) => line.trim().startsWith(`${shape} `)) ?? ''

describe('the outline says a bar by hand', () => {
  it('says how far a bar stands from its laid place and how tall it is, after its column', () => {
    const doc = byHand(made(), { Rent: { x: 40, z: 30, height: 60 }, Food: { height: 44 } })
    expect(lineOf(doc, 'n4')).toContain(', bar of sk1, column 2, by hand: 40 along, 30 across, 60 tall, size ')
    expect(lineOf(doc, 'n5')).toContain(', bar of sk1, column 2, by hand: 44 tall, size ')
    expect(lineOf(doc, 'n6')).toContain(', bar of sk1, column 2, size ')
  })

  it('says a place that the layout does not follow with that', () => {
    expect(lineOf(byHand(made(), { Rent: { x: -500, height: 60 } }), 'n4')).toContain(', bar of sk1, column 2, by hand: -500 along (not followed now), 60 tall, size ')
  })
})

/** The other bars are pulled about a bar by hand, so a place by hand that comes or goes lays the Sankey anew. */
const LAID_ANEW = 'laid out the Sankey sk1 anew: its bars and bands stand where the amounts put them'

describe('the list of changes says a bar by hand', () => {
  it('says the bar that was set by hand, and that the Sankey lies anew about it', () => {
    const before = made()
    expect(describeChanges(before, byHand(before, { Rent: { x: 40, z: 30 } }))).toEqual(['set n4 "Rent" of the Sankey sk1 by hand: 40 along, 30 across', LAID_ANEW])
  })

  it('says the bar that was put back', () => {
    const before = byHand(made(), { Rent: { x: 40, z: 30 } })
    expect(describeChanges(before, byHand(before, null))).toEqual(['put n4 "Rent" of the Sankey sk1 back where the Sankey lays it', LAID_ANEW])
  })

  it('counts more bars than three', () => {
    const before = made()
    const after = byHand(before, { Rent: { x: 40 }, Food: { x: 40 }, Travel: { x: 40 }, Savings: { height: 50 } })
    expect(describeChanges(before, after)).toEqual(['set 4 bars of the Sankey sk1 by hand'])
    expect(describeChanges(after, before)).toEqual(['put 4 bars of the Sankey sk1 back where the Sankey lays them'])
  })

  it('says the place of an agent that put a bar elsewhere with updateShape', () => {
    const before = made()
    const { x, z } = before.nodes.n4.position
    const after = applyOps(before, [{ op: 'updateShape', shape: 'n4', position: { x: x + 40, z } }]).doc
    expect(describeChanges(before, after)).toEqual(['set n4 "Rent" of the Sankey sk1 by hand: 40 along'])
  })
})

describe('the list of changes says nothing of whether an entry says that its place is followed', () => {
  it('has no line for one bar whose entry gained it, lost it or turned it', () => {
    const before = byHand(made(), { Rent: { x: 40, z: 30 } })
    const [yes, no] = [followedSaid(before, true), followedSaid(before, false)]
    expect(yes.sankeys?.sk1.hand).toEqual({ n4: { x: 40, z: 30, followed: true } })
    for (const [one, other] of [
      [before, yes],
      [yes, before],
      [yes, no],
      [before, no],
    ])
      expect(describeChanges(one, other)).toEqual([])
  })

  it('has no line for 40 bars whose entries gained it', () => {
    const links = Array.from({ length: 40 }, (_, nth) => ({ from: 'Mill', to: `Shop ${nth + 1}`, value: nth + 2 }))
    const fan = applyOps(createDocument('Mill'), [{ op: 'setSankey', unit: 't', links }]).doc
    const before = byHand(fan, Object.fromEntries(links.map(({ to }) => [to, { x: 30 }])))
    expect(Object.keys(before.sankeys?.sk1.hand ?? {})).toHaveLength(40)
    expect(describeChanges(before, followedSaid(before, true))).toEqual([])
    expect(describeChanges(followedSaid(before, false), before)).toEqual([])
  })

  it('says a place that changed as well by the line that it has without it', () => {
    const before = byHand(made(), { Rent: { x: 40, z: 30 } })
    const moved = byHand(before, { Rent: { x: 55, z: 30 } })
    expect(describeChanges(before, moved)).toEqual(['set n4 "Rent" of the Sankey sk1 by hand: 55 along, 30 across'])
    expect(describeChanges(before, followedSaid(moved, true))).toEqual(describeChanges(before, moved))
    expect(describeChanges(followedSaid(before, false), followedSaid(moved, true))).toEqual(describeChanges(before, moved))
  })
})

describe('the check notes a place by hand that is not followed', () => {
  it('notes nothing of a bar that stands as its entry says', () => {
    expect(checkReport(byHand(made(), { Rent: { x: 40, z: 30 } })).notes).toBeUndefined()
  })

  it('notes the Sankey and the bar, with the way to put the bar back', () => {
    const { notes } = checkReport(byHand(made(), { Rent: { x: -500 } }))
    expect(notes).toEqual([
      {
        kind: 'sankey-not-followed',
        message:
          'Sankey sk1: set by hand and not followed now: "Rent" (n4). It would stand less than 24 clear of a bar that it feeds or that feeds it: give it another place, or put a bar back with { "op": "setSankey", "sankey": "sk1", "hand": { "n4": null } }.',
        shapes: ['n4'],
      },
    ])
  })

  it('writes an id that is not of the plain alphabet in letters alone', () => {
    const turn = String.fromCodePoint(0x202e)
    const bar = { id: `n${turn}4`, label: 'Rent' } as NodeItem
    const said = sankeyNotFollowed(sankeyRecord(`sk${turn}`), [bar], (one) => one.label)
    expect(said).not.toContain(turn)
    expect(said).toContain('{ "op": "setSankey", "sankey": "sk\\u202e", "hand": { "n\\u202e4": null } }')
  })
})
