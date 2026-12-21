import { describe, expect, it } from 'vitest'
import { parseDocument, serializeDocument } from '../model/validate'
import { columnOf, recordKept, recordOf, saidByHand } from './testing/sankeysByHand'

/*
 * What the rows of a steady Sankey hold as "the record by hand" is what somebody set: how far a bar stands
 * from its place and how high it is. Whether an entry says that its place is followed is no part of it.
 */

/** The text of a file with this said of following its place in the entry by hand of each of these bars of `sk1`. */
function followedIn(text: string, said: Record<string, boolean>): string {
  const file = JSON.parse(text) as { sankeys: { sk1: { hand: Record<string, object> } } }
  for (const [bar, followed] of Object.entries(said)) file.sankeys.sk1.hand[bar] = { ...file.sankeys.sk1.hand[bar], followed }
  return JSON.stringify(file)
}

describe('the record by hand that the rows of a steady Sankey hold', () => {
  const doc = saidByHand(columnOf(6, 4000), { t1: { z: 30 }, t2: { x: 12, height: 50 }, t4: { x: -9, z: 4 } })
  const text = serializeDocument(doc)
  const withIt = followedIn(text, { t1: true, t2: false, t4: true })

  it('is one line with and without what an entry says of following its place', () => {
    const read = parseDocument(withIt)
    expect(read.warnings).toEqual([])
    expect(read.doc.sankeys?.sk1.hand).toEqual({ t1: { z: 30, followed: true }, t2: { x: 12, height: 50, followed: false }, t4: { x: -9, z: 4, followed: true } })
    expect(recordOf(read.doc)).toBe(recordOf(doc))
    expect(recordOf(doc)).toBe('{"t1":{"z":30},"t2":{"x":12,"height":50},"t4":{"x":-9,"z":4}}')
  })

  it('is kept by a text that gained or lost that alone, and not by one that says another place', () => {
    expect(recordKept(text, [text, withIt])).toBe(true)
    expect(recordKept(withIt, [text, followedIn(text, { t1: false })])).toBe(true)
    const sankey = doc.sankeys!.sk1
    const elsewhere = serializeDocument({ ...doc, sankeys: { sk1: { ...sankey, hand: { ...sankey.hand, t1: { z: 31 } } } } })
    expect(recordKept(text, [text, followedIn(elsewhere, { t1: true })])).toBe(false)
  })
})
