import { describe, expect, it, vi } from 'vitest'
import { SANKEY_LIMITS } from '../model/sankey'
import type { ArchDocument, ID, SankeyHand, Vec2 } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { hundredth, sankeyLaid, type SankeyLaid } from './sankeyLaid'
import type * as layoutFile from './sankeyLayout'
import { withBarsInHand, withSankeysSettled } from './sankeySettle'
import { moved, opened } from './testing/sankeys'
import { cascadeOf, columnOf, fanOf, fedOf, followedIn, pass, saidByHand, sayingSlots, seeded, seededByHand, the22Bars, throughFile, withLooks } from './testing/sankeysByHand'

/**
 * The entry of a bar by hand may say in a file whether its place is followed. A bar whose entry says so is
 * read as it says: true, where it stands less its entry; false, where it stands. A Sankey whose record says it
 * of one bar is laid by two layouts at the most and is not read again. The step that settles a drawing writes
 * what its laying followed into the entries of a Sankey whose record says it already or whose laying did not
 * end read as laid, and into no other. The rows type what the entries say into the text of a file where they
 * hold how it is read.
 */

type Hand = Record<ID, SankeyHand>

const counts = vi.hoisted(() => ({ layouts: 0 }))

vi.mock('./sankeyLayout', async (original) => {
  const file = await original<typeof layoutFile>()
  return {
    ...file,
    sankeyLayout: (asked: layoutFile.SankeyLayoutIn) => {
      counts.layouts++
      return file.sankeyLayout(asked)
    },
  }
})

/** The laying of `sk1` of a drawing that nothing asked yet, and how many layouts it took. */
function layingOf(doc: ArchDocument): { laid: SankeyLaid; layouts: number } {
  const before = counts.layouts
  const laid = sankeyLaid(doc, 'sk1')!
  return { laid, layouts: counts.layouts - before }
}

/** The laying of `sk1` of the text of a file, read anew. */
const layingOfFile = (text: string): { laid: SankeyLaid; layouts: number } => layingOf(parseDocument(text).doc)

/** What a laying says of each bar by hand: whether its place is followed. */
const followedBy = ({ hand }: SankeyLaid): Record<ID, boolean> => Object.fromEntries([...hand].map(([bar, { followed }]) => [bar, followed]))

/** What the entries of `sk1` say of following their place, by the bars that say it. */
const saidFollowed = (doc: ArchDocument): Record<ID, boolean> => Object.fromEntries(Object.entries(doc.sankeys!.sk1.hand ?? {}).flatMap(([bar, { followed }]) => (followed === undefined ? [] : [[bar, followed]])))

/** Where every bar lies and how long it is. */
const placed = ({ layout }: SankeyLaid): [ID, number, number, number][] => [...layout.bars].map(([id, { x, z, length }]) => [id, x, z, length])

/** A laying as one line, to its last number: its bars, its bands and what it says of each bar by hand. */
const toTheLastNumber = ({ layout, hand }: SankeyLaid): string => JSON.stringify([[...layout.bars], [...layout.bands], [...hand]])

/** Every bar of a Sankey is drawn once, at a place of finite numbers. */
function drawnOnce({ bars, layout }: SankeyLaid): boolean {
  return layout.bars.size === bars.length && bars.every(({ id }) => [layout.bars.get(id)?.x, layout.bars.get(id)?.z, layout.bars.get(id)?.length].every(Number.isFinite))
}

/** The text of a file as the app writes it. */
const asWrittenByTheApp = (text: string): string => serializeDocument(parseDocument(text).doc)

/** Where the laying of a drawing stands a bar, in the drawing, to a hundredth. */
function laidAt(doc: ArchDocument, bar: ID): Vec2 {
  const { x, z } = sankeyLaid(doc, 'sk1')!.layout.bars.get(bar)!
  const { at } = doc.sankeys!.sk1
  return { x: hundredth(at.x + x), z: hundredth(at.z + z) }
}

/** Where a bar stands in a drawing, to a hundredth. */
const standsAt = (doc: ArchDocument, bar: ID): Vec2 => ({ x: hundredth(doc.nodes[bar].position.x), z: hundredth(doc.nodes[bar].position.z) })

/** How wide the frames of the seeded columns are. */
const WIDTHS = [150, 520, 3600]

/**
 * The text of a file of one column that follows from a seed: 4 to 30 bars of up to three lengths fed by one
 * bar, of which about six in ten say the slot of a bar up to four places away. A bar by hand stands where its
 * entry says with one chance in two, and else where it is laid.
 */
function columnSayingSlots(seed: number): string {
  const next = seeded(seed)
  const whole = (least: number, most: number): number => least + Math.floor(next() * (most - least + 1))
  const count = whole(4, 30)
  const lengths = 1 + (seed % 3)
  const column = columnOf(count, WIDTHS[seed % WIDTHS.length], (nth) => 1 + ((nth * 7) % lengths))
  const fed = fedOf(column)
  const hand: Hand = {}
  for (let nth = 0; nth < count; nth++) {
    if (next() < 0.4) continue
    const onto = Math.min(count - 1, Math.max(0, nth + whole(-4, 4)))
    if (onto !== nth) hand[fed[nth].id] = { z: hundredth(fed[onto].z - fed[nth].z) }
  }
  return serializeDocument(saidByHand(column, hand, Object.keys(hand).filter(() => next() < 0.5)))
}

/**
 * The text of a file of eight bars of one length whose third bar stands on its slot while its entry says a
 * free place aside, a slot and a half across, and that the place is not followed; with that bar and how far
 * two slots lie apart.
 */
function besideAFreePlace(): { file: string; bar: ID; slot: number } {
  const column = columnOf(8, 400)
  const fed = fedOf(column)
  const bar = fed[2].id
  const slot = fed[3].z - fed[2].z
  return { file: followedIn(serializeDocument(saidByHand(column, { [bar]: { x: 60, z: hundredth(1.5 * slot) } }, [])), { [bar]: false }), bar, slot }
}

describe('the 22 bars with what their first laying followed typed into the file that their first pass wrote', () => {
  it.each([
    ['with the bars where the entries say', 0],
    ['with the bars where they are laid', 1],
  ])('%s: laid as that laying by two layouts at the most, and the next two passes write the same bytes', (_, nth) => {
    const file = the22Bars()[nth]
    const first = layingOfFile(file).laid
    const typed = asWrittenByTheApp(followedIn(pass(file), followedBy(first)))
    const { laid, layouts } = layingOfFile(typed)
    expect(Object.values(followedBy(first)).filter((followed) => !followed).length).toBeGreaterThan(0)
    expect(placed(laid)).toEqual(placed(first))
    expect(followedBy(laid)).toEqual(followedBy(first))
    expect(layouts).toBeLessThanOrEqual(2)
    const second = pass(typed)
    expect([second === typed, pass(second) === typed]).toEqual([true, true])
  })
})

describe('entries that say otherwise than the laying followed', () => {
  it('lay 298 seeded columns whose bars say slots and 287 seeded Sankeys of several columns: every bar once, finite, by two layouts at the most, and the same with one look where every entry says it', () => {
    const off: string[] = []
    let files = 0
    let layings = 0
    let most = 0
    const tried = (name: string, text: string, everyEntry: boolean): void => {
      const { laid, layouts } = layingOfFile(text)
      layings++
      most = Math.max(most, layouts)
      if (!drawnOnce(laid)) off.push(`${name}: a bar is not drawn once at finite numbers`)
      if (laid.readsAsLaid) off.push(`${name}: says that it ended read as laid`)
      if (everyEntry && withLooks(1, () => toTheLastNumber(layingOfFile(text).laid)) !== toTheLastNumber(laid)) off.push(`${name}: another laying with one look`)
    }
    const ask = (name: string, file: string, seed: number): void => {
      const first = sankeyLaid(parseDocument(file).doc, 'sk1')
      if (!first || first.hand.size === 0) return
      files++
      const next = seeded(seed)
      const followed = Object.entries(followedBy(first))
      const against = Object.fromEntries(followed.map(([bar, yes]) => [bar, !yes]))
      const byChance = Object.fromEntries(followed.map(([bar]) => [bar, next() < 0.5]))
      const some = Object.fromEntries(followed.filter((_, at) => at % 2 === 0).map(([bar]) => [bar, next() < 0.5]))
      for (const [where, text] of [
        ['as made', file],
        ['as written', pass(file)],
      ]) {
        tried(`${name} ${where}, every entry against`, followedIn(text, against), true)
        tried(`${name} ${where}, every entry by chance`, followedIn(text, byChance), true)
        tried(`${name} ${where}, every second entry by chance`, followedIn(text, some), false)
      }
    }
    for (let seed = 1; seed <= 300; seed++) ask(`column ${seed}`, columnSayingSlots(seed), 600 + seed)
    for (let seed = 1; seed <= 300; seed++) ask(`several columns ${seed}`, seededByHand(81_000 + seed, 16), 900 + seed)
    expect({ off, most }).toEqual({ off: [], most: 2 })
    expect({ files, layings }).toEqual({ files: 585, layings: 3510 })
  }, 240_000)
})

describe('a record in which some entries say whether their place is followed and others do not', () => {
  /** Nine bars of one length, of which two pairs say the slot of each other and stand there. */
  const column = columnOf(9, 400)
  const [, one, other, , , third, fourth] = fedOf(column).map(({ id }) => id)
  const swapped = serializeDocument(saidByHand(column, sayingSlots(column, { 1: 1, 2: -1, 5: 1, 6: -1 })))

  it('reads the bars that say it as they say and the others once from where the bars stand, by two layouts at the most and without a reading again', () => {
    expect(followedBy(layingOfFile(swapped).laid)).toEqual({ [one]: true, [other]: true, [third]: true, [fourth]: true })
    const { laid, layouts } = layingOfFile(followedIn(swapped, { [one]: false, [other]: false }))
    // The first pair is read where it stands: each then stands on the slot that the other says, which is taken.
    expect(followedBy(laid)).toEqual({ [one]: false, [other]: false, [third]: true, [fourth]: true })
    expect(layouts).toBe(2)
    expect(laid.readsAsLaid).toBe(false)
    // Every bar lies where it stands, to the rounding of a place that was typed.
    const typed = parseDocument(followedIn(swapped, { [one]: false, [other]: false })).doc
    for (const bar of [one, other, third, fourth]) expect(Math.abs(laidAt(typed, bar).z - standsAt(typed, bar).z)).toBeLessThan(0.02)
  })
})

describe('a record whose every entry says that its place is followed, with the bars where the entries say', () => {
  it('is laid by one layout', () => {
    const column = columnOf(7, 400)
    const [, one, , other, , third] = fedOf(column).map(({ id }) => id)
    const hand: Hand = { [one]: { x: 50, z: 6 }, [other]: { x: -40 }, [third]: { z: 3 } }
    const file = followedIn(serializeDocument(saidByHand(column, hand)), { [one]: true, [other]: true, [third]: true })
    const { laid, layouts } = layingOfFile(file)
    expect(followedBy(laid)).toEqual({ [one]: true, [other]: true, [third]: true })
    expect(layouts).toBe(1)
    for (const bar of [one, other, third]) expect(laidAt(parseDocument(file).doc, bar)).toEqual(standsAt(parseDocument(file).doc, bar))
  })
})

describe('a bar under the hand in a Sankey whose record says of other bars whether their place is followed', () => {
  /** Eight bars of one length: the second stands aside by hand, the fifth and the sixth say the slot of each other and stand there, the eighth says the slot of the seventh and stands on its own. */
  const column = columnOf(8, 400)
  const [free, aside, , , fifth, sixth, , waits] = fedOf(column).map(({ id }) => id)
  const hand: Hand = { [aside]: { x: 60, z: 4 }, ...sayingSlots(column, { 4: 1, 5: -1, 7: -1 }) }
  const settled = opened(saidByHand(column, hand, [aside, fifth, sixth]))
  const said = { [aside]: true, [fifth]: true, [sixth]: true, [waits]: false }
  const was = parseDocument(followedIn(serializeDocument(settled), said)).doc
  const entries = (doc: ArchDocument): Hand => doc.sankeys!.sk1.hand!

  it('begins as a drawing at rest whose entries say what its laying follows', () => {
    expect(followedBy(sankeyLaid(settled, 'sk1')!)).toEqual(said)
    expect(opened(was).nodes).toEqual(was.nodes)
  })

  it.each([
    ['a bar without an entry', free, { x: -90, z: 30 }],
    ['a bar whose entry said that its place is not followed', waits, { x: -90, z: -25 }],
    ['a bar whose entry said that its place is followed', aside, { x: 45, z: 12 }],
  ])('%s stands where the hand has it at every step and after the release, and the other entries say what they said', (_, bar, step) => {
    let held = was
    for (const part of [0.25, 0.25, 0.5]) {
      held = withBarsInHand(was, moved(held, [bar], { x: step.x * part, z: step.z * part }))
      expect(entries(held)[bar].followed).toBeUndefined()
      expect(laidAt(held, bar)).toEqual(standsAt(held, bar))
      for (const [id, followed] of Object.entries(said)) if (id !== bar) expect(entries(held)[id].followed).toBe(followed)
    }
    const after = withSankeysSettled(was, held, true)
    expect(standsAt(after, bar)).toEqual(standsAt(held, bar))
    expect(laidAt(after, bar)).toEqual(standsAt(held, bar))
    expect(entries(after)[bar].followed).toBe(true)
    for (const [id, followed] of Object.entries(said)) if (id !== bar) expect(entries(after)[id].followed).toBe(followed)
    for (const id of Object.keys(was.nodes)) if (id !== bar) expect(standsAt(after, id)).toEqual(standsAt(was, id))
  })

  it('a bar of a file that said that its place is not followed stands, once the file is opened, where the hand puts it a slot further', () => {
    const { file, bar, slot } = besideAFreePlace()
    const start = opened(parseDocument(file).doc)
    const held = withBarsInHand(start, moved(start, [bar], { x: 0, z: slot }))
    expect(laidAt(held, bar)).toEqual(standsAt(held, bar))
  })

  it('a bar that the hand puts at the very place that its entry says, which is not followed, goes back at the release: every bar stands where it stood and the entries say what they said', () => {
    // The sixth bar says a place over the third, which stands aside by hand, and waits on its slot.
    const fed = fedOf(column)
    const [stands, waiting] = [fed[2].id, fed[5].id]
    const over = { x: 60, z: hundredth(3 * (fed[2].z - fed[3].z) + 5) }
    const atRest = opened(saidByHand(column, { [stands]: { x: 60 }, [waiting]: over }, [stands]))
    const follows = { [waiting]: false, [stands]: true }
    expect(followedBy(sankeyLaid(atRest, 'sk1')!)).toEqual(follows)
    const start = parseDocument(followedIn(serializeDocument(atRest), follows)).doc
    const held = withBarsInHand(start, moved(start, [waiting], over))
    expect(entries(held)).toEqual(entries(start))
    const after = withSankeysSettled(start, held, true)
    expect(after.nodes).toEqual(start.nodes)
    expect(entries(after)).toEqual(entries(start))
  })
})

describe('a file whose entry says that a place is not followed which the laying follows past a neighbour', () => {
  it('is opened as the same drawing from the second opening on: the first opening writes that the place is followed', () => {
    const { file, bar } = besideAFreePlace()
    const texts = [file]
    for (let nth = 0; nth < 5; nth++) texts.push(pass(texts[nth]))
    expect(saidFollowed(parseDocument(texts[1]).doc)).toEqual({ [bar]: true })
    expect(texts.slice(3).map((text) => text === texts[2])).toEqual([true, true, true])
  })
})

describe('what the step that settles a drawing writes into the record of a Sankey', () => {
  it.each([
    ['with the bars where the entries say', 0],
    ['with the bars where they are laid', 1],
  ])('the 22 bars %s: every entry says what the laying of the file followed, the drawing is then laid so, and a second step gives back the very drawing', (_, nth) => {
    const file = the22Bars()[nth]
    const followed = followedBy(layingOfFile(file).laid)
    const once = opened(parseDocument(file).doc)
    expect(saidFollowed(once)).toEqual(followed)
    expect(followedBy(sankeyLaid(once, 'sk1')!)).toEqual(followed)
    expect(opened(once)).toBe(once)
  })

  it('writes nothing into a Sankey whose laying ends read as laid: its record is the very record', () => {
    const column = columnOf(7, 400)
    const [, one, , other, , third] = fedOf(column).map(({ id }) => id)
    const doc = saidByHand(column, { [one]: { x: 50, z: 6 }, [other]: { x: -40 }, [third]: { z: 3 } })
    expect(sankeyLaid(doc, 'sk1')!.readsAsLaid).toBe(true)
    expect(opened(doc).sankeys!.sk1).toBe(doc.sankeys!.sk1)
  })

  it('writes nothing into an entry that says a height alone, beside entries that it writes into', () => {
    const [file] = the22Bars()
    const tall = fedOf(parseDocument(file).doc)[0].id
    const doc = parseDocument(file).doc
    const once = opened({ ...doc, sankeys: { sk1: { ...doc.sankeys!.sk1, hand: { ...doc.sankeys!.sk1.hand, [tall]: { height: 60 } } } } })
    expect(once.sankeys!.sk1.hand![tall]).toEqual({ height: 60 })
    expect(Object.keys(saidFollowed(once))).toHaveLength(17)
  })

  /** A column of 4 to 40 bars of up to three lengths that follows from a seed, after 1 to 12 drags of one bar each: a small step, a long one, across the flow alone, whole slots, or onto another bar and near it. */
  function dragged(seed: number): ArchDocument {
    const next = seeded(seed)
    const whole = (least: number, most: number): number => least + Math.floor(next() * (most - least + 1))
    const lengths = 1 + (seed % 3)
    let doc = columnOf(whole(4, 40), WIDTHS[seed % WIDTHS.length], (nth) => 1 + ((nth * 7) % lengths))
    const bars = fedOf(doc)
    const slot = bars[1].z - bars[0].z
    for (let drags = whole(1, 12); drags > 0; drags--) {
      const { id } = bars[whole(0, bars.length - 1)]
      const from = standsAt(doc, id)
      const onto = standsAt(doc, bars[whole(0, bars.length - 1)].id)
      const kind = whole(0, 4)
      const step = [
        { x: whole(-30, 30), z: whole(-30, 30) },
        { x: whole(-300, 300), z: whole(-300, 300) },
        { x: 0, z: whole(-150, 150) },
        { x: 0, z: hundredth(whole(-4, 4) * slot) },
        { x: hundredth(onto.x - from.x + whole(-1, 1) * 10), z: hundredth(onto.z - from.z + whole(-1, 1) * 10) },
      ][kind]
      doc = withSankeysSettled(doc, moved(doc, [id], step), true)
    }
    return doc
  }

  it('writes nothing into 300 seeded columns whose bars were dragged: no entry says it, a second step gives back the very drawing, and the file is opened as it was written', () => {
    const off: number[] = []
    let entries = 0
    for (let seed = 1; seed <= 300; seed++) {
      const doc = dragged(seed)
      entries += Object.keys(doc.sankeys!.sk1.hand ?? {}).length
      if (Object.keys(saidFollowed(doc)).length > 0 || opened(doc) !== doc || serializeDocument(opened(throughFile(doc))) !== serializeDocument(doc)) off.push(seed)
    }
    expect(off).toEqual([])
    expect(entries).toBeGreaterThan(600)
  }, 120_000)
})

describe('a long column whose every entry says whether its place is followed', () => {
  /** 2,000 bars fed by one, each but the first onto the laid place of the bar before it. */
  const cascade = serializeDocument(cascadeOf(fanOf(2000)))
  const bars = Object.keys(parseDocument(cascade).doc.sankeys!.sk1.hand!)

  /** The laying of a text: whether every bar is drawn once, its layouts, and whether one look gives the same laying. */
  function costOf(text: string): { drawnOnce: boolean; twoLayoutsAtTheMost: boolean; sameWithOneLook: boolean } {
    const { laid, layouts } = layingOfFile(text)
    return { drawnOnce: drawnOnce(laid), twoLayoutsAtTheMost: layouts <= 2, sameWithOneLook: withLooks(1, () => toTheLastNumber(layingOfFile(text).laid)) === toTheLastNumber(laid) }
  }
  const holds = { drawnOnce: true, twoLayoutsAtTheMost: true, sameWithOneLook: true }

  it('is laid by two layouts at the most and the same with one look: 2,000 bars whose entries say otherwise than the laying followed', () => {
    expect(bars).toHaveLength(1999)
    const followed = followedBy(layingOfFile(cascade).laid)
    expect(costOf(followedIn(cascade, Object.fromEntries(bars.map((bar) => [bar, !followed[bar]]))))).toEqual(holds)
  }, 120_000)

  it('is laid so where every entry says no', () => {
    expect(costOf(followedIn(cascade, Object.fromEntries(bars.map((bar) => [bar, false]))))).toEqual(holds)
  }, 120_000)

  it('is laid so where every entry says yes and every bar says the slot of the first', () => {
    const fan = fanOf(2000)
    const fed = fedOf(fan)
    const onto: Hand = Object.fromEntries(fed.slice(1).map(({ id, z }) => [id, { z: hundredth(fed[0].z - z) }]))
    const file = serializeDocument(saidByHand(fan, onto))
    expect(costOf(followedIn(file, Object.fromEntries(Object.keys(onto).map((bar) => [bar, true]))))).toEqual(holds)
  }, 120_000)
})

describe('an entry at the bound of a place by hand that says whether its place is followed', () => {
  it.each([true, false])('is read without a warning and laid by two layouts at the most, every bar once: %s', (followed) => {
    const column = columnOf(5, 400)
    const bar = fedOf(column)[2].id
    const file = followedIn(serializeDocument(saidByHand(column, { [bar]: { x: -SANKEY_LIMITS.hand, z: SANKEY_LIMITS.hand } }, [])), { [bar]: followed })
    expect(parseDocument(file).warnings).toEqual([])
    const { laid, layouts } = layingOfFile(file)
    expect(drawnOnce(laid)).toBe(true)
    expect(layouts).toBeLessThanOrEqual(2)
    expect(withLooks(1, () => toTheLastNumber(layingOfFile(file).laid))).toBe(toTheLastNumber(laid))
  })
})
