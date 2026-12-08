// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { useRun } from '../../factory'
import { readFactory, readRun, simulate } from '../../factory/engine'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import { sayLegend, STOP_WORDS } from '../../factory/waits'
import type { Stop, WaitCause, Waiting } from '../../factory/waits'
import type { FactoryRun } from '../../model/types'
import { markNodes } from '../../scene/factory/marks'
import { WORK_RING_COLOR } from '../../scene/nodes/ring'
import { CAUSE_GLYPHS } from '../../scene/factory/waitRules'
import { noteSignsShown, signsShown } from '../../scene/factory/waitSource'
import { useUI } from '../../store/uiStore'
import { Legend } from './Legend'
import {
  kindsAbove,
  LEGEND_CAUSES,
  LEGEND_EDGE,
  LEGEND_LEAST,
  LEGEND_LINE,
  LEGEND_NAMES_OVER,
  LEGEND_SENTENCE,
  LEGEND_SENTENCE_SNUG,
  LEGEND_SIGNS,
  LEGEND_SPARE,
  LEGEND_WAITS_ABOUT,
  LEGEND_WAITS_ROW,
  legendBrief,
  legendHasRoom,
  legendShown,
  legendSignsLine,
  legendWaits,
  legendWaitsDue,
  waitsBrief,
  waitsFold,
  waitsNamed,
  waitsNameRows,
  waitsNamesFit,
  waitsRowFits,
  waitsRows,
  waitsSentenceFits,
  waitsSnug,
} from './legendContent'
import type { StageWaits } from './legendContent'
import { SHAPES_SHOW, WAITS_TITLE } from './shellWords'

/**
 * The legend's block of what work waits for (ai-factory-toc.md, T2.5 and T2.7):
 * its content, said once for the card and the plate; its last line, how many signs and ties are
 * shown; the rule of its fold; and the card, with what the stage says of its signs handed in by the test (the
 * stage's own answer is its seat's) and the scene's count of the signs it drew said as the scene says it. The
 * run is one the product's engine makes; the stores are the real ones.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** All that the legend lists once the stage has shown it: the three signs and the ring of a shape at work. */
const ALL_SEEN: StageWaits['seen'] = ['waits', 'holds', 'tie', 'work']
/** A run in which nothing has waited and no shape has worked yet: the stage has shown neither a sign nor a ring. */
const UNSEEN: StageWaits = { any: false, causes: [], shown: null, says: null, seen: [] }
/** Nothing stands still now, in a run that has had the three signs and a ring on the stage. */
const NOTHING: StageWaits = { ...UNSEEN, seen: ALL_SEEN }
const given = vi.hoisted(() => ({ waits: { any: false, causes: [], shown: null, says: null, seen: [] } as unknown }))

vi.mock('../../factory', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  lensReading: () => null,
  stageWaits: () => given.waits,
}))

/** A request an agent works on: one piece of work, one kind. */
function someRun(): FactoryRun {
  const graph = readFactory(
    factoryDoc(
      [
        { id: 'in', role: 'source', by: 'system', makes: 'request' },
        { id: 'agent', by: 'agent', takes: 60 },
        { id: 'end', by: 'system', takes: 1 },
      ],
      [
        { id: 'a', from: 'in', to: 'agent' },
        { id: 'b', from: 'agent', to: 'end' },
      ],
    ),
  )
  return simulate(graph, scenario(), { part: 'lead' })
}

const RUN = someRun()
const SENTENCE = 'Reviewers sets the pace: 403 wait, closed until Mon 09:00.'
const BUSY: StageWaits = { any: true, causes: ['closed', 'full'], shown: '5 of 14 shown', says: SENTENCE, seen: ALL_SEEN }
/** That sentence as the block's one row says it. */
const BRIEF = 'Reviewers sets the pace: closed until Mon 09:00.'
/** The one kind of work of the run, as the legend names it. */
const KIND = 'request'
/** The same run with work of six kinds in it, as the reference's "Every email, then in batches" has. */
const SIX_KINDS = ['model call', 'event', 'signal', 'context read', 'task', 'approval request']
const SIX: FactoryRun = {
  ...RUN,
  items: ['model-call', 'event', 'signal', 'context', 'task', 'approval'].map((kind) => ({ ...RUN.items[0], kinds: [[0, kind]] })),
}

describe('the legend’s block as content (T2.5)', () => {
  it('is not there while no run is on the stage', () => {
    expect(legendWaits(null, true, NOTHING)).toBeNull()
    expect(legendWaits(null, true, BUSY)).toBeNull()
    expect(legendWaits(null, false, BUSY)).toBeNull()
  })

  it('keeps its first line once the three signs have been on the stage in this run: the three signs with the owner’s words beside them', () => {
    const block = legendWaits(RUN, true, NOTHING)
    expect(block).toEqual({ on: true, signs: LEGEND_SIGNS, work: true, causes: [], shown: null, says: null })
    expect(LEGEND_SIGNS.map((sign) => (sign.also === null ? sign.name : `${sign.name} (${sign.also})`))).toEqual(['waits (blocked)', 'holds work up (blocking)', 'waits for'])
    expect(LEGEND_SIGNS.map((sign) => sign.sign)).toEqual(['waits', 'holds', 'tie'])
    // Drawn as the stage draws them: each disc carries a glyph, the tie none.
    expect(LEGEND_SIGNS.map((sign) => sign.glyph)).toEqual(['hourglass', 'hand', null])
    expect(LEGEND_WAITS_ABOUT).toBe('The signs for waiting work: what is blocked, what blocks it, and the way between them.')
  })

  it('with the signs turned off it keeps that one line, whatever the stage would say', () => {
    expect(legendWaits(RUN, false, BUSY)).toEqual({ on: false, signs: LEGEND_SIGNS, work: true, causes: [], shown: null, says: null })
  })

  it('while a sign is on the stage: each glyph with its word, how many ties are shown, and the sentence', () => {
    expect(legendWaits(RUN, true, BUSY)).toEqual({
      on: true,
      signs: LEGEND_SIGNS,
      work: true,
      causes: [
        { cause: 'closed', glyph: 'moon', word: 'closed' },
        { cause: 'full', glyph: 'hand', word: 'every place taken' },
      ],
      shown: '5 of 14 ties shown',
      says: SENTENCE,
    })
  })

  it('names four glyphs at the most, each cause once, in the stage’s order, in the one table of words', () => {
    const all: WaitCause[] = ['machine', 'machine', 'answer', 'parts', 'batch', 'timer', 'crash', 'budget', 'closed', 'full']
    const block = legendWaits(RUN, true, { any: true, causes: all, shown: null, says: null, seen: ALL_SEEN })!
    expect(LEGEND_CAUSES).toBe(4)
    expect(block.causes.map((one) => one.word)).toEqual(['every machine out', 'an answer', 'the other parts', 'a batch that fills'])
    for (const cause of Object.keys(STOP_WORDS) as WaitCause[]) {
      const one = legendWaits(RUN, true, { any: true, causes: [cause], shown: null, says: null, seen: ALL_SEEN })!.causes
      expect(one).toEqual([{ cause, glyph: CAUSE_GLYPHS[cause], word: STOP_WORDS[cause] }])
    }
    // A cause this build has no word for is left out, not printed as its id.
    expect(legendWaits(RUN, true, { any: true, causes: ['toString' as WaitCause, 'closed'], shown: '  ', says: '', seen: ALL_SEEN })).toMatchObject({ causes: [{ cause: 'closed' }], shown: null, says: null })
  })

  it('names each glyph from the signs’ own table, which has one for every cause that the run can draw, as T2.2 names them', () => {
    expect(CAUSE_GLYPHS).toEqual({ full: 'hand', closed: 'moon', machine: 'plug', answer: 'hourglass', parts: 'puzzle', batch: 'boxes', timer: 'hourglass', crash: 'zap', budget: 'coins' })
    for (const glyph of Object.values(CAUSE_GLYPHS)) expect(markNodes(glyph), glyph).not.toBeNull()
  })
})

describe('which signs the block lists: those that have been on the stage in this run', () => {
  const seen = (...signs: Array<StageWaits['seen'][number]>): StageWaits => ({ ...UNSEEN, seen: signs })

  it('is no block while the stage has shown neither a sign nor a ring in this run', () => {
    expect(legendWaits(RUN, true, UNSEEN)).toBeNull()
    expect(legendWaits(RUN, true, UNSEEN, { shown: 24, of: 31 })).toBeNull()
  })

  it('lists a sign from its first time on the stage, each by itself and in the legend’s order, and keeps it while nothing waits', () => {
    expect(legendWaits(RUN, true, seen('holds'))).toEqual({ on: true, signs: [LEGEND_SIGNS[1]], work: false, causes: [], shown: null, says: null })
    expect(legendWaits(RUN, true, seen('tie', 'waits'))?.signs.map((sign) => sign.name)).toEqual(['waits', 'waits for'])
    expect(legendWaits(RUN, true, seen('waits', 'holds', 'tie'))?.signs).toEqual(LEGEND_SIGNS)
    // While one is on the stage the rest of the block comes under the signs that are listed, as before.
    expect(legendWaits(RUN, true, { ...BUSY, seen: ['holds'] })).toMatchObject({ signs: [LEGEND_SIGNS[1]], work: false, shown: '5 of 14 ties shown', says: SENTENCE })
  })

  it('lists "at work" from the first ring a shape wore, with no sign beside it while none has been on the stage', () => {
    expect(legendWaits(RUN, true, seen('work'))).toEqual({ on: true, signs: [], work: true, causes: [], shown: null, says: null })
    expect(legendWaits(RUN, true, seen('waits'))?.work).toBe(false)
    expect(legendWaits(RUN, true, seen('waits', 'work'))?.work).toBe(true)
  })

  it('with the signs turned off it lists all three, seen or not: the line says what its eye turns on again', () => {
    expect(legendWaits(RUN, false, UNSEEN)).toEqual({ on: false, signs: LEGEND_SIGNS, work: false, causes: [], shown: null, says: null })
    expect(legendWaits(RUN, false, seen('holds', 'work'))).toEqual({ on: false, signs: LEGEND_SIGNS, work: true, causes: [], shown: null, says: null })
  })
})

describe('the block’s last line: how many are shown, where something gave way (T2.7)', () => {
  it('is no line where nothing is left out', () => {
    expect(legendShown(null, null)).toBeNull()
    expect(legendShown(undefined, undefined)).toBeNull()
    expect(legendShown(null, '   ')).toBeNull()
    expect(legendWaits(RUN, true, { ...BUSY, shown: null })!.shown).toBeNull()
    expect(legendWaits(RUN, true, { ...BUSY, shown: null }, null)!.shown).toBeNull()
  })

  it('says the signs where "waits" signs gave way, the ties where ties did, and both in one line', () => {
    expect(legendShown({ shown: 24, of: 31 }, null)).toBe('24 of 31 signs shown')
    expect(legendShown(null, '5 of 14 shown')).toBe('5 of 14 ties shown')
    expect(legendShown({ shown: 24, of: 31 }, '5 of 14 shown')).toBe('24 of 31 signs · 5 of 14 ties shown')
    // The block says that one line, for the card and for the plate.
    expect(legendWaits(RUN, true, { ...BUSY, shown: null }, { shown: 24, of: 31 })!.shown).toBe('24 of 31 signs shown')
    expect(legendWaits(RUN, true, BUSY, null)!.shown).toBe('5 of 14 ties shown')
    expect(legendWaits(RUN, true, BUSY, { shown: 24, of: 31 })!.shown).toBe('24 of 31 signs · 5 of 14 ties shown')
  })

  it('reads the stage’s count of ties with or without its noun, and never says the noun twice', () => {
    expect(legendShown(null, '5 of 14 ties shown')).toBe('5 of 14 ties shown')
    expect(legendShown({ shown: 24, of: 31 }, ' 5 of 14 ties shown ')).toBe('24 of 31 signs · 5 of 14 ties shown')
    // A count the stage words some other way keeps its own words, and the signs their "shown".
    expect(legendShown(null, 'Nine ties are left out')).toBe('Nine ties are left out')
    expect(legendShown({ shown: 24, of: 31 }, 'Nine ties are left out')).toBe('24 of 31 signs shown · Nine ties are left out')
  })

  it('groups the thousands of a count as every count on screen is', () => {
    expect(legendShown({ shown: 24, of: 1250 }, null)).toBe('24 of 1,250 signs shown')
  })

  it('says nothing of signs for a count that leaves none out, or that is no count', () => {
    for (const signs of [{ shown: 31, of: 31 }, { shown: 32, of: 31 }, { shown: 0, of: 0 }, { shown: -1, of: 31 }, { shown: 1.5, of: 31 }, { shown: Number.NaN, of: 31 }, { shown: 24, of: Number.POSITIVE_INFINITY }]) {
      expect(legendShown(signs, null), JSON.stringify(signs)).toBeNull()
      expect(legendShown(signs, '5 of 14 shown'), JSON.stringify(signs)).toBe('5 of 14 ties shown')
    }
  })

  it('is not said with the signs turned off, nor while nothing stands still', () => {
    expect(legendWaits(RUN, false, BUSY, { shown: 24, of: 31 })!.shown).toBeNull()
    expect(legendWaits(RUN, true, NOTHING, { shown: 24, of: 31 })!.shown).toBeNull()
    expect(legendWaits(null, true, BUSY, { shown: 24, of: 31 })).toBeNull()
  })
})

describe('the fold of the block (T2.5)', () => {
  /** The card with the whole block as it may come to be, on the reference: 265.6 px, and 285.6 with a second row of reasons. */
  const NEED = 266

  it('is whole while it is not measured, and while the room holds the whole block as it may come to be', () => {
    expect(waitsFold(false, 0, NEED, false)).toBe(false)
    expect(waitsFold(true, 0, NEED, false)).toBe(false)
    expect(waitsFold(false, NEED, NEED, true)).toBe(false)
    expect(waitsFold(false, 449, NEED, true)).toBe(false)
  })

  it('folds where the room does not hold it, at rest and while the playhead moves: from the first drawing, or when a later row or a card that grows takes the room', () => {
    // The look's room (the classic UI at 1280 by 720 with the table open): 260 px from the run's first drawing.
    expect(waitsFold(false, 260, NEED, false)).toBe(true)
    expect(waitsFold(false, 260, NEED, true)).toBe(true)
    // A window of 1440 by 760: the block has its room until a second row of reasons comes.
    expect(waitsFold(false, 281, NEED, true)).toBe(false)
    expect(waitsFold(false, 281, NEED + 20, true)).toBe(true)
    // A card that grows over the legend takes the room.
    expect(waitsFold(false, NEED - 19, NEED, true)).toBe(true)
  })

  it('never unfolds while the playhead moves, whatever room comes', () => {
    for (const room of [0, 240, NEED, NEED + LEGEND_SPARE, 449, 2000]) expect(waitsFold(true, room, NEED, true), String(room)).toBe(true)
  })

  it('at rest it unfolds only when the room holds the whole block with a little to spare, so it does not flicker at the edge', () => {
    expect(waitsFold(true, NEED - 1, NEED, false)).toBe(true)
    expect(waitsFold(true, NEED, NEED, false)).toBe(true)
    expect(waitsFold(true, NEED + LEGEND_SPARE - 1, NEED, false)).toBe(true)
    expect(waitsFold(true, NEED + LEGEND_SPARE, NEED, false)).toBe(false)
    // Whatever it was, a room is decided one way: folded stays folded and whole stays whole in between.
    for (let room = 200; room <= 330; room++) {
      const fromWhole = waitsFold(false, room, NEED, false)
      const fromFolded = waitsFold(true, room, NEED, false)
      expect(waitsFold(fromWhole, room, NEED, false), String(room)).toBe(fromWhole)
      expect(waitsFold(fromFolded, room, NEED, false), String(room)).toBe(fromFolded)
    }
  })
})

describe('the block as it may come to be while its run is on the stage: what the fold is reckoned by', () => {
  it('has all three signs and "at work" before any has been on the stage, one reason, and no sentence yet', () => {
    const due = legendWaitsDue(true, null)
    expect(due.signs).toBe(LEGEND_SIGNS)
    expect(due.work).toBe(true)
    expect(due.causes.map((one) => one.word)).toEqual([STOP_WORDS.closed])
    expect(due.shown).toBeNull()
    expect(due.says).toBeNull()
  })

  it('keeps what is said now: the reasons on the stage, how many are shown, and the sentence', () => {
    const one = legendWaits(RUN, true, { ...BUSY, seen: ['holds'] })!
    expect(one.signs.map((sign) => sign.sign)).toEqual(['holds'])
    expect(legendWaitsDue(true, one)).toEqual({ ...one, signs: LEGEND_SIGNS, work: true })
    // With the signs turned off the block says nothing of the stage: it may still come to say all of it.
    const off = legendWaits(RUN, false, BUSY)!
    expect(legendWaitsDue(false, off)).toEqual({ ...legendWaitsDue(true, null), on: false })
  })
})

describe('how many are shown, where the block is one line (T2.5)', () => {
  const ROW = 17
  it('is said while the card is not measured, and while it does not scroll', () => {
    expect(waitsBrief(false, 0, 0, 0, ROW)).toBe(false)
    expect(waitsBrief(true, 0, 0, 0, ROW)).toBe(false)
    expect(waitsBrief(false, 132, 126, 0, ROW)).toBe(false)
  })

  it('is left out when the card would scroll with it', () => {
    expect(waitsBrief(false, 77, 77, 16, ROW)).toBe(true)
    expect(waitsBrief(false, 132, 132, 1, ROW)).toBe(true)
  })

  it('comes back as soon as the room has a row for it, and a pixel for the rounding', () => {
    expect(waitsBrief(true, 77, 76, 0, ROW)).toBe(true)
    expect(waitsBrief(true, 132, 132 - ROW, 0, ROW)).toBe(true)
    expect(waitsBrief(true, 132, 132 - ROW - LEGEND_EDGE, 0, ROW)).toBe(false)
    expect(waitsBrief(true, 132, 109, 0, ROW)).toBe(false)
    // Check 5 (b) of T12 at 1280 by 720: beside Simulate's card the room is 128 px and the card 109 without the
    // count: 19 px, a row and two pixels. It is said (the spare of 4 px that the fold keeps left it out).
    expect(LEGEND_EDGE).toBeLessThan(LEGEND_SPARE)
    expect(waitsBrief(true, 128, 109, 0, 16.8)).toBe(false)
    // Said again, the card is a row taller and still inside its room: it stays said.
    expect(waitsBrief(false, 132, 109 + ROW, 0, ROW)).toBe(false)
  })
})

describe('the block as one row, where the stage leaves no room for a line of the lens', () => {
  it('fits a room that holds the title’s line and one row, which is less than a line of the lens wants', () => {
    expect(LEGEND_LINE + LEGEND_WAITS_ROW).toBe(59)
    expect(waitsRowFits(58)).toBe(false)
    expect(waitsRowFits(59)).toBe(true)
    // What a view's card leaves the legend in a window of 1280 by 720 with its dock open: 61 px.
    expect(waitsRowFits(61)).toBe(true)
    expect(legendHasRoom(61)).toBe(false)
    expect(LEGEND_WAITS_ROW).toBeLessThan(LEGEND_LEAST)
  })

  it('holds the sentence whole, on its two rows with the eye, from 74 px on: the number a view’s card keeps for it', () => {
    expect(LEGEND_SENTENCE).toBe(40)
    expect(LEGEND_LINE + LEGEND_SENTENCE).toBe(74)
    expect(waitsSentenceFits(73)).toBe(false)
    expect(waitsSentenceFits(74)).toBe(true)
    // The rooms the second check measured under the cards: 63, 64 and 67 px are less; 77, 89 and 105 px hold it.
    for (const room of [63, 64, 67]) expect(waitsSentenceFits(room) || !waitsRowFits(room), String(room)).toBe(false)
    for (const room of [77, 89, 105]) expect(waitsSentenceFits(room), String(room)).toBe(true)
    // A room that holds the sentence whole holds its one row too.
    expect(LEGEND_SENTENCE).toBeGreaterThan(LEGEND_WAITS_ROW)
  })

  it('is drawn close from a line of the lens up to those 74 px, where two rows fit without the block’s air: 64 to 73 px (the third check: 67 px under Bottleneck’s card with its dock open, 64 px beside Simulate’s short card with a what-if)', () => {
    // The title's line and two rows drawn close are the least room the block is drawn in at all.
    expect(LEGEND_SENTENCE_SNUG).toBe(30)
    expect(LEGEND_LINE + LEGEND_SENTENCE_SNUG).toBe(LEGEND_LINE + LEGEND_LEAST)
    expect(LEGEND_SENTENCE_SNUG).toBeLessThan(LEGEND_SENTENCE)
    for (const room of [64, 67, 73]) expect(waitsSnug(room), String(room)).toBe(true)
    // With the room for the block's air it keeps it; under a line of the lens it is one row; not measured, it is as ever.
    for (const room of [74, 77, 128, 267]) expect(waitsSnug(room), String(room)).toBe(false)
    for (const room of [0, 58, 59, 63]) expect(waitsSnug(room), String(room)).toBe(false)
    for (const room of [59, 63, 64, 73, 74]) expect([waitsRowFits(room) && !legendHasRoom(room), waitsSnug(room), waitsSentenceFits(room)].filter(Boolean), String(room)).toHaveLength(1)
  })
})

describe('the line of the signs over the sentence, where the room holds both', () => {
  it('has its room from 91 px on: the title’s line, the line of the signs in one row and the sentence on its two; a room of 92 px has it, a room that is drawn close has not', () => {
    expect(LEGEND_LINE + LEGEND_NAMES_OVER).toBe(91)
    expect(waitsNamesFit(90)).toBe(false)
    expect(waitsNamesFit(91)).toBe(true)
    expect(waitsNamesFit(92)).toBe(true)
    // Every room that is drawn close keeps the sentence's two rows to the sentence.
    for (let room = 64; room <= 73; room++) {
      expect(waitsSnug(room), String(room)).toBe(true)
      expect(waitsNamesFit(room), String(room)).toBe(false)
    }
    expect(waitsNamesFit(0)).toBe(false)
  })
})

describe('the names take the rows that the room leaves over the whole sentence, those first seen first', () => {
  /** As a browser measures them on the reference, in whole pixels: a row of names, what lies between two rows, and the card with the sentence whole and no name over it (37 px, 2 px round the sentence, its two rows). */
  const ROW = 17
  const GAP = 1
  const BARE = 73
  const leaves = (room: number) => waitsNameRows(room - BARE, ROW, GAP)

  it('leaves the names one row in the rooms of 91 to 107 px, and two from the room that holds two rows of them over the whole sentence', () => {
    for (const room of [91, 92, 97, 102, 107]) expect(leaves(room), String(room)).toBe(1)
    // Two rows of names over the sentence's two are 108.2 px as they are drawn: a room of 108 px has them, by the half pixel.
    for (const room of [108, 109, 112, 125]) expect(leaves(room), String(room)).toBe(2)
    expect(leaves(126)).toBe(3)
  })

  it('leaves them none where the room holds no row over the sentence, and answers nothing while no row is measured', () => {
    // Under 91 px no name stands over a sentence whatever is left: that line is `waitsNamesFit`'s.
    for (const room of [60, 73, 80, 89]) expect(leaves(room), String(room)).toBe(0)
    expect(waitsNameRows(18, 0, 0)).toBeNull()
  })

  /** The names as wide as the reference draws them, a sample and its word; the line is 210 px wide and keeps 8 px between two names. */
  const WIDE = { waits: 49, holds: 93, tie: 77, work: 59 }
  const named = (seen: readonly ('waits' | 'holds' | 'tie' | 'work')[], rows: number, room = 210) => waitsNamed(seen, WIDE, room, 8, rows)

  it('keeps on one row the names first seen: a sign seen later that finds no place there is not named', () => {
    expect(named(['work', 'holds'], 1)).toEqual(['work', 'holds'])
    expect(named(['work', 'holds', 'waits'], 1)).toEqual(['work', 'holds'])
    expect(named(['work', 'holds', 'waits', 'tie'], 1)).toEqual(['work', 'holds'])
    // Whichever came first has the row: the same four in another order, and a later name that still fits is named.
    expect(named(['waits', 'tie', 'holds', 'work'], 1)).toEqual(['waits', 'tie', 'work'])
  })

  it('names every sign seen where the room leaves two rows, and none where it leaves no row', () => {
    expect(named(['work', 'holds', 'waits', 'tie'], 2)).toEqual(['work', 'holds', 'waits', 'tie'])
    expect(named(['work', 'holds'], 0)).toEqual([])
  })

  it('names nothing less as more is seen or as the line grows wider: what stands stays', () => {
    const seen = ['work', 'holds', 'waits', 'tie'] as const
    for (const room of [150, 180, 210, 240, 320]) {
      let before: string[] = []
      for (let n = 1; n <= seen.length; n++) {
        const now = named(seen.slice(0, n), 1, room)
        expect(now.slice(0, before.length), `${room} px, ${n} seen`).toEqual(before)
        before = now
      }
    }
    expect(named(seen, 1, 240)).toEqual(['work', 'holds', 'waits'])
    expect(named(seen, 1, 320)).toEqual([...seen])
  })
})

describe('the rows the sentence keeps where the block is one line and the room is short', () => {
  const ROW = 17
  it('is all of them while nothing is measured, and where they fit', () => {
    expect(waitsRows(0, 0, 0, ROW)).toBeNull()
    expect(waitsRows(77, 43, 0, ROW)).toBeNull()
    expect(waitsRows(77, 43, 34, 0)).toBeNull()
    // Two rows under a view's card that leaves the legend 77 px: the title's line, the block's own, and 34 px.
    expect(waitsRows(77, 43, 2 * ROW, ROW)).toBeNull()
    expect(waitsRows(132, 43, 3 * ROW, ROW)).toBeNull()
  })

  it('is the rows that fit where the sentence has more, one at the least', () => {
    expect(waitsRows(77, 43, 3 * ROW, ROW)).toBe(2)
    expect(waitsRows(77, 43, 5 * ROW, ROW)).toBe(2)
    expect(waitsRows(64, 43, 3 * ROW, ROW)).toBe(1)
    expect(waitsRows(40, 43, 3 * ROW, ROW)).toBe(1)
    // A room less than half a pixel short of a row still holds it; one that is shorter does not.
    expect(waitsRows(76.6, 43, 3 * ROW, ROW)).toBe(2)
    expect(waitsRows(76.4, 43, 3 * ROW, ROW)).toBe(1)
  })

  it('does not depend on how many rows the sentence is drawn with now', () => {
    // The card is measured without the sentence, and the sentence by all of its rows: one answer, whichever way.
    for (let room = 60; room <= 140; room++) {
      const first = waitsRows(room, 43, 4 * ROW, ROW)
      expect(waitsRows(room, 43, 4 * ROW, ROW), String(room)).toBe(first)
      if (first !== null) expect(43 + first * ROW <= room + 0.5 || first === 1, String(room)).toBe(true)
    }
  })
})

describe('the sentence as the block\u2019s one row says it: without how many wait', () => {
  it('leaves the count out of the bottleneck\u2019s sentence, and nothing else', () => {
    expect(legendBrief(SENTENCE)).toBe('Reviewers sets the pace: closed until Mon 09:00.')
    expect(legendBrief('Night reviewers sets the pace: 1 waits, all 6 places are taken.')).toBe('Night reviewers sets the pace: all 6 places are taken.')
    expect(legendBrief('  Inbox sets the pace: 1,204 wait, closed until Mon 09:00. On the hidden layer People. ')).toBe('Inbox sets the pace: closed until Mon 09:00. On the hidden layer People.')
  })

  it('has no shorter way for a sentence of another form: the row says it as it is', () => {
    for (const whole of [
      'Reviewers sets the pace: closed until Mon 09:00.',
      'Cloud computers holds up 733: all 100 machines are out.',
      'Reviewers holds work up: closed until Mon 09:00.',
      'Monthly budget has spent its whole budget of $500: no more work starts anywhere.',
      '403 wait, closed until Mon 09:00.',
      '',
      '   ',
    ]) {
      expect(legendBrief(whole), whole).toBeNull()
    }
    expect(legendBrief(null)).toBeNull()
    expect(legendBrief(undefined)).toBeNull()
  })

  it('is held against the one writer: the clause it leaves out is the one sayLegend writes', () => {
    const graph = readFactory(
      factoryDoc(
        [
          { id: 'in', role: 'source', by: 'system', makes: 'request' },
          { id: 'agent', by: 'agent', takes: 60 },
        ],
        [{ id: 'a', from: 'in', to: 'agent' }],
      ),
    )
    const run = simulate(graph, scenario(), { part: 'lead' })
    const ctx = { run, graph, reader: readRun(run, graph) }
    for (const cases of [1, 403, 1204]) {
      const stop: Stop = { at: 'agent', cause: 'closed', cases, from: [], has: [], ends: 'at', until: 3 * 86_400, free: null }
      const waiting: Waiting = { time: 600, waits: [], stops: [stop] }
      const whole = sayLegend(stop, waiting, ctx, true)
      const count = /: (\S+ waits?, )/.exec(whole)?.[1]
      expect(count, whole).toBeDefined()
      expect(legendBrief(whole), whole).toBe(whole.replace(count!, ''))
      // Any other shape that holds work up is said in another form, which has no clause to leave out.
      expect(legendBrief(sayLegend(stop, waiting, ctx, false))).toBeNull()
    }
  })
})

describe('the first line in words (T2.5)', () => {
  it('is the chapter\u2019s line, and the names alone where it is short', () => {
    expect(legendSignsLine(LEGEND_SIGNS)).toBe('waits (blocked) · holds work up (blocking) · waits for')
    expect(legendSignsLine(LEGEND_SIGNS, true)).toBe('waits · holds work up · waits for')
  })
})

describe('the kinds of work on the title\u2019s line (T3.2)', () => {
  it('go there when the card or its list holds more than it is given: the row of the kinds, last in it, is cut', () => {
    // Beside Simulate's card at 1280 by 720 the list is given 18 px of the 35 it holds: a sliver of the kinds.
    expect(kindsAbove(35 - 18)).toBe(true)
    // In Bottleneck the list is given 31 px of 35: the row's names are cut at their feet.
    expect(kindsAbove(4)).toBe(true)
    expect(kindsAbove(1)).toBe(true)
  })

  it('stay where they are while everything is whole, and while nothing is measured', () => {
    expect(kindsAbove(0)).toBe(false)
    expect(kindsAbove(0.5)).toBe(false)
    expect(kindsAbove(Number.NaN)).toBe(false)
  })
})

/* ------------------------------------------------------------------ the card */

let host: HTMLDivElement
let root: Root
const uiBefore = useUI.getState()

const block = () => host.querySelector<HTMLElement>('[data-testid="legend-waits"]')
/** The one of the two drawings of the block that shows. */
const shown = () => host.querySelector<HTMLElement>('[data-testid="legend-waits"] > :not([data-unseen])')!
const eye = () => shown().querySelector<HTMLButtonElement>('button[data-eye]')!
const signs = () => [...shown().querySelectorAll<HTMLElement>('[data-sign]')].map((el) => el.textContent)
const causes = () => [...shown().querySelectorAll<HTMLElement>('[data-cause]')].map((el) => el.textContent)
/** What the block lists in its line, the ring's "at work" with the signs. */
const named = () => [...shown().querySelectorAll<HTMLElement>('[data-testid="legend-signs"] [role="listitem"]')].map((el) => el.textContent)
/** What is in sight of that: not what is laid out unseen, for its height only. */
const inSight = (selector: string) => [...host.querySelectorAll<HTMLElement>(selector)].filter((el) => !el.closest('[data-unseen]'))

function show(waits: StageWaits, more: { run?: FactoryRun | null; on?: boolean } = {}): void {
  given.waits = waits
  act(() => {
    useUI.setState({ appMode: 'factory', factoryView: 'build', lens: { ...useUI.getState().lens, build: 'none' }, waits: more.on ?? true })
    const run = more.run === undefined ? RUN : more.run
    useRun.setState({ run, status: run ? 'ready' : 'none', advice: [], lensGroups: null })
  })
  act(() => root.render(<Legend />))
}

function click(el: HTMLElement): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  })
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  act(() => {
    useUI.setState({ appMode: uiBefore.appMode, factoryView: uiBefore.factoryView, lens: uiBefore.lens, waits: true })
    useRun.setState({ run: null, status: 'none', advice: [], lensGroups: null })
  })
  given.waits = NOTHING
  noteSignsShown(0, 0)
})

const STAGE = '0,0,932,454'
const rect = (spec: string): DOMRect => {
  const [left, top, right, bottom] = spec.split(',').map(Number)
  return { left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top, toJSON: () => ({}) }
}

/** The card on a stage that has a size, under a view's card with the box given (jsdom lays nothing out). */
function showUnder(box: string, waits: StageWaits, on = true): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return rect(this === host ? STAGE : ((this as HTMLElement).dataset?.box ?? '0,0,0,0'))
  })
  given.waits = waits
  act(() => {
    useUI.setState({ appMode: 'factory', factoryView: 'build', lens: { ...useUI.getState().lens, build: 'none' }, waits: on })
    useRun.setState({ run: RUN, status: 'ready', advice: [], lensGroups: null })
  })
  act(() =>
    root.render(
      <>
        <div data-stage-bar="" data-testid="stage-card" data-box={box} />
        <Legend />
      </>,
    ),
  )
}
const card = () => host.querySelector<HTMLElement>('[data-testid="legend"]')!

/** The stage says another thing: the block asks again, and measures the card as it stands then. */
function again(waits: StageWaits): void {
  given.waits = waits
  act(() => {
    useRun.setState({ status: 'ready' })
  })
}

describe('the legend card where a view’s card leaves it no room for a line of the lens', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps the block as one row under the title’s line: the sentence, whole for who points at it, and the eye', () => {
    showUnder('12,12,352,386', BUSY)
    expect(card().style.getPropertyValue('--legend-room')).toBe('60px')
    expect(card().hasAttribute('data-tight')).toBe(true)
    expect(block()).not.toBeNull()
    expect(block()!.hasAttribute('data-row')).toBe(true)
    // The sentence without how many wait: the row keeps who sets the pace and why before it cuts anything.
    expect(block()!.querySelector('[data-testid="legend-waits-says"]')?.textContent).toBe(BRIEF)
    // The kinds of work stand on the title's line, after the title (T3.2); nothing is listed under the lens.
    const top = host.querySelector<HTMLElement>('[data-testid="legend-kinds-top"]')!
    expect(top.parentElement?.classList.contains('factory-legend__top')).toBe(true)
    expect([...top.querySelectorAll('[data-kind]')].map((el) => el.textContent)).toEqual([KIND])
    expect(top.querySelectorAll('.factory-legend__tile')).toHaveLength(1)
    expect(card().textContent).toBe(`${SHAPES_SHOW}: nothing${KIND}${BRIEF}`)
    // Nothing else of the block: the causes and the count have no room.
    expect(host.querySelector('[data-testid="legend-kinds"]')).toBeNull()
    expect(block()!.querySelector('[data-cause]')).toBeNull()
    expect(block()!.querySelector('[data-testid="legend-waits-shown"]')).toBeNull()
    expect(host.querySelectorAll('[data-testid="legend-waits-says"]')).toHaveLength(1)
    const eye = block()!.querySelector<HTMLButtonElement>('button[data-eye]')!
    expect(eye.getAttribute('aria-label')).toBe('Hide the signs for waiting work')
    // The eye works from here: off, the row keeps the three signs by their names, and the eye that turns them on.
    click(eye)
    expect(useUI.getState().waits).toBe(false)
    expect(block()!.hasAttribute('data-row')).toBe(true)
    expect(block()!.querySelector('[data-testid="legend-waits-says"]')).toBeNull()
    expect(block()!.querySelector('[data-testid="legend-signs"]')?.textContent).toBe('waits · holds work up · waits for')
    expect(block()!.textContent).toBe('waits · holds work up · waits for')
    expect(block()!.querySelector('button[data-eye]')!.getAttribute('aria-label')).toBe('Show the signs for waiting work')
    click(block()!.querySelector<HTMLButtonElement>('button[data-eye]')!)
    expect(useUI.getState().waits).toBe(true)
    expect(block()!.querySelector('[data-testid="legend-waits-says"]')?.textContent).toBe(BRIEF)
  })

  it('gives the sentence a place in the Tab order where the row cuts it, and none where it is whole', () => {
    // The row holds 194 px of words (jsdom lays nothing out): a short sentence is whole in it.
    let words = 150
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('factory-legend__waits-says') ? 194 : 0
    })
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('factory-legend__waits-says') ? words : 0
    })
    const says = () => block()!.querySelector<HTMLElement>('[data-testid="legend-waits-says"]')!
    showUnder('12,12,352,386', { ...BUSY, says: 'Planner holds up 2: its one place is taken.' })
    expect(block()!.hasAttribute('data-row')).toBe(true)
    expect(says().hasAttribute('tabindex')).toBe(false)
    // The stage says a longer one, 247 px of words: cut with three dots, and whole in the tooltip, which the
    // keyboard now reaches (the kit shows a tooltip at once to the keyboard).
    words = 247
    given.waits = BUSY
    act(() => {
      useRun.setState({ status: 'ready' })
    })
    expect(says().textContent).toBe(BRIEF)
    expect(says().getAttribute('tabindex')).toBe('0')
    act(() => says().focus())
    expect(document.activeElement).toBe(says())
    // And none again when the words fit.
    words = 150
    given.waits = { ...BUSY, says: 'Planner holds up 2: its one place is taken.' }
    act(() => {
      useRun.setState({ status: 'ready' })
    })
    expect(says().hasAttribute('tabindex')).toBe(false)
  })

  it('says a sentence that has no count to leave out as it is, in that row', () => {
    const other = 'Cloud computers holds up 733: all 100 machines are out.'
    showUnder('12,12,352,386', { any: true, causes: ['machine'], shown: null, says: other, seen: ALL_SEEN })
    expect(block()!.hasAttribute('data-row')).toBe(true)
    expect(block()!.querySelector('[data-testid="legend-waits-says"]')?.textContent).toBe(other)
  })

  it('keeps the title’s line alone where not even that row fits, as before, and the eye on it while a run is on the stage', () => {
    showUnder('12,12,352,388', BUSY)
    expect(card().style.getPropertyValue('--legend-room')).toBe('58px')
    expect(card().hasAttribute('data-tight')).toBe(true)
    expect(block()).toBeNull()
    expect(card().textContent).toBe(`${SHAPES_SHOW}: nothing`)
    // The eye stands on the title's line, before the mark that says why the rest is not there, and works from there.
    const line = card().querySelector<HTMLElement>('.factory-legend__top')!
    const eyes = () => [...line.querySelectorAll<HTMLButtonElement>('button[data-eye]')]
    expect(eyes().map((el) => el.getAttribute('aria-label'))).toEqual(['Hide the signs for waiting work'])
    expect(eyes()[0].nextElementSibling?.classList.contains('factory-legend__fold')).toBe(true)
    click(eyes()[0])
    expect(useUI.getState().waits).toBe(false)
    expect(eyes().map((el) => el.getAttribute('aria-label'))).toEqual(['Show the signs for waiting work'])
    click(eyes()[0])
    expect(useUI.getState().waits).toBe(true)
    // With no run on the stage there is no block and no eye.
    act(() => {
      useRun.setState({ run: null, status: 'none' })
    })
    expect(card().querySelector('button[data-eye]')).toBeNull()
  })

  // The card measures its room when it comes (jsdom lays nothing out and tells no observer): one room a test.
  it.each([
    [382, 64],
    [379, 67],
    [373, 73],
  ])('draws the block close, not as one row, where a line of the lens has room and the sentence’s two rows have not their air (a card down to %i px: %i px of room): the card says so to the stylesheet', (bottom, room) => {
    showUnder(`12,12,352,${bottom}`, BUSY)
    expect(card().style.getPropertyValue('--legend-room')).toBe(`${room}px`)
    expect(card().hasAttribute('data-tight')).toBe(false)
    expect(card().hasAttribute('data-snug')).toBe(true)
    expect(block()!.hasAttribute('data-row')).toBe(false)
    // The sentence is the stage's own, whole: nothing is left out of it and it is no stop for Tab.
    expect(block()!.querySelector('[data-testid="legend-waits-says"]')?.textContent).toBe(BUSY.says)
    expect(block()!.querySelector('[data-testid="legend-waits-says"]')?.hasAttribute('tabindex')).toBe(false)
    // With no run on the stage there is no block, and nothing is drawn close.
    act(() => {
      useRun.setState({ run: null, status: 'none' })
    })
    expect(card().hasAttribute('data-snug')).toBe(false)
  })

  it('is one row a pixel under that, and has its air from 74 px on: neither is drawn close', () => {
    showUnder('12,12,352,383', BUSY)
    expect(card().style.getPropertyValue('--legend-room')).toBe('63px')
    expect(card().hasAttribute('data-snug')).toBe(false)
    expect(block()!.hasAttribute('data-row')).toBe(true)
  })

  it('keeps the block’s air where the room has the 74 px of the sentence’s two rows', () => {
    showUnder('12,12,352,372', BUSY)
    expect(card().style.getPropertyValue('--legend-room')).toBe('74px')
    expect(card().hasAttribute('data-snug')).toBe(false)
    expect(block()!.hasAttribute('data-row')).toBe(false)
  })

  // Each of these in a room of its own: the card measures its room when it comes.
  it.each([
    ['no sign and no ring', UNSEEN],
    ['a ring and no sign', { ...UNSEEN, seen: ['work'] } satisfies StageWaits],
  ])('draws no row and no eye where the row would fit, while the stage has shown %s in this run: the title’s line, with the kinds of work where the row will find them', (_what, waits) => {
    showUnder('12,12,352,386', waits)
    expect(card().style.getPropertyValue('--legend-room')).toBe('60px')
    expect(block()).toBeNull()
    expect(card().querySelector('button[data-eye]')).toBeNull()
    expect([...card().querySelectorAll('[data-testid="legend-kinds-top"] [data-kind]')].map((el) => el.textContent)).toEqual([KIND])
    expect(card().textContent).toBe(`${SHAPES_SHOW}: nothing${KIND}`)
  })

  it('puts no eye on the title’s line where not even the row fits, while the stage has shown no sign in this run', () => {
    showUnder('12,12,352,388', UNSEEN)
    expect(card().style.getPropertyValue('--legend-room')).toBe('58px')
    expect(card().querySelector('button[data-eye]')).toBeNull()
    expect(card().textContent).toBe(`${SHAPES_SHOW}: nothing`)
  })

  it('keeps the eye in sight in the row while the signs are turned off, though none has been on the stage', () => {
    showUnder('12,12,352,386', UNSEEN, false)
    expect(block()!.hasAttribute('data-row')).toBe(true)
    expect(block()!.querySelector('[data-testid="legend-signs"]')?.textContent).toBe('waits · holds work up · waits for')
    expect(block()!.querySelector('button[data-eye]')?.getAttribute('aria-label')).toBe('Show the signs for waiting work')
  })

  it('keeps the eye in sight on the title’s line where no row fits, while the signs are turned off, though none has been on the stage', () => {
    showUnder('12,12,352,388', UNSEEN, false)
    expect(block()).toBeNull()
    expect([...card().querySelectorAll('.factory-legend__top button[data-eye]')].map((el) => el.getAttribute('aria-label'))).toEqual(['Show the signs for waiting work'])
  })

  /** The card as the browser would lay it out with nothing listed yet: its title's line and a row of kinds, 60 px. */
  const sixtyTall = (): void => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.testid === 'legend' ? 60 : 0
    })
  }

  it('puts the kinds of work on the title’s line before the block is drawn, where the card would hold more than its room once the block’s line of two rows has come: they stand from the first where the first sign finds them', () => {
    sixtyTall()
    showUnder('12,12,352,351', UNSEEN)
    // 60 px and the 40 of the line that will come are more than this room.
    expect(card().style.getPropertyValue('--legend-room')).toBe('95px')
    expect(block()).toBeNull()
    expect([...card().querySelectorAll('[data-testid="legend-kinds-top"] [data-kind]')].map((el) => el.textContent)).toEqual([KIND])
  })

  it('leaves the kinds of work where they are before the block is drawn, where the room will hold the block’s line too', () => {
    sixtyTall()
    showUnder('12,12,352,346', UNSEEN)
    expect(card().style.getPropertyValue('--legend-room')).toBe('100px')
    expect(block()).toBeNull()
    expect(card().querySelector('[data-testid="legend-kinds-top"]')).toBeNull()
    expect(card().textContent).toBe(`${SHAPES_SHOW}: nothing${KIND}`)
  })

  it('draws the block as before where a line of the lens has room', () => {
    showUnder('12,12,352,346', BUSY)
    expect(card().style.getPropertyValue('--legend-room')).toBe('100px')
    expect(card().hasAttribute('data-tight')).toBe(false)
    expect(card().hasAttribute('data-snug')).toBe(false)
    expect(block()!.hasAttribute('data-row')).toBe(false)
    expect(signs()).toEqual(['waits (blocked)', 'holds work up (blocking)', 'waits for'])
  })
})

describe('the legend card in a room that does not hold the whole block as it may come to be', () => {
  /** Under a view's card that leaves the legend 260 px (the classic UI at 1280 by 720 with the table open), 281 (1440 by 760) and 426. */
  const TIGHT = '12,12,352,186'
  const MID = '12,12,352,165'
  const ROOMY = '12,12,352,20'
  /** jsdom lays nothing out: what a browser would measure. The card; the whole block as it may come to be; the short one. */
  const measured = { card: 125, due: 141, dueLine: 0 }
  const folded = () => host.querySelector('.factory-legend__waits')!.hasAttribute('data-fold')
  const SEEN_ALL = ['waits', 'holds work up', 'waits for', 'at work']
  /** The view's card over the legend takes another box: the card measures when something on the stage comes or goes. */
  async function roomUnder(box: string): Promise<void> {
    await act(async () => {
      host.querySelector<HTMLElement>('[data-testid="stage-card"]')!.dataset.box = box
      host.append(document.createElement('i'))
      await new Promise((done) => setTimeout(done, 400))
    })
  }

  beforeEach(() => {
    Object.assign(measured, { card: 125, due: 141, dueLine: 0 })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.testid === 'legend' ? measured.card : 0
    })
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
      if (!this.hasAttribute('data-unseen')) return 0
      return this.classList.contains('factory-legend__waits-whole') ? measured.due : measured.dueLine
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    act(() => useRun.setState({ playing: false }))
  })

  it('is in its short form from the run’s first drawing, names each sign in its line from its first time on the stage, and nothing it has named goes', () => {
    showUnder(TIGHT, UNSEEN)
    expect(card().style.getPropertyValue('--legend-room')).toBe('260px')
    // Nothing is listed yet, and the block knows its form: 125 px and the 141 of the block that may come are more than this room.
    expect(block()).toBeNull()
    expect(folded()).toBe(true)
    // The ring's "at work" alone is one line as it is.
    again({ ...UNSEEN, seen: ['work'] })
    expect(named()).toEqual(['at work'])
    expect(inSight('button[data-eye]')).toEqual([])
    // The first sign: its name in the line, "at work" still at its end, the eye, and the sentence under them.
    again({ any: true, causes: ['timer'], shown: null, says: SENTENCE, seen: ['holds', 'work'] })
    expect(shown().classList.contains('factory-legend__waits-line')).toBe(true)
    expect(named()).toEqual(['holds work up', 'at work'])
    expect(eye().getAttribute('aria-label')).toBe('Hide the signs for waiting work')
    expect(shown().querySelector('[data-testid="legend-waits-says"]')?.textContent).toBe(SENTENCE)
    // The glyphs' words are the whole block's: the sentence says the reason here.
    expect(causes()).toEqual([])
    // The other two come onto the stage: named in the same line, and what was named stands.
    again(BUSY)
    expect(named()).toEqual(SEEN_ALL)
    // Nothing waits for a moment: the line stands, the sentence goes.
    again(NOTHING)
    expect(named()).toEqual(SEEN_ALL)
    expect(shown().querySelector('[data-testid="legend-waits-says"]')).toBeNull()
    expect(folded()).toBe(true)
  })

  it('the short form is the line of the signs seen, by their names, with "at work" at its end and the eye; under it the sentence and how many are shown', () => {
    noteSignsShown(24, 31)
    showUnder(TIGHT, BUSY)
    const line = shown()
    expect(line.classList.contains('factory-legend__waits-line')).toBe(true)
    expect(named()).toEqual(SEEN_ALL)
    expect(line.querySelector('[data-testid="legend-signs"]')?.lastElementChild?.getAttribute('data-testid')).toBe('legend-work')
    expect([...line.querySelectorAll('p')].map((el) => el.textContent)).toEqual([SENTENCE, '24 of 31 signs · 5 of 14 ties shown'])
    expect(line.lastElementChild).toBe(eye())
    // One of each for a test to find; what may come is laid out unseen, out of reach, with no name for a test.
    expect(host.querySelectorAll('[data-testid="legend-signs"]')).toHaveLength(1)
    expect(host.querySelectorAll('[data-testid="legend-waits-says"]')).toHaveLength(1)
    for (const unseen of host.querySelectorAll<HTMLElement>('[data-testid="legend-waits"] > [data-unseen]')) {
      expect(unseen.getAttribute('aria-hidden')).toBe('true')
      expect(unseen.hasAttribute('inert')).toBe(true)
      expect(unseen.querySelector('[data-testid]')).toBeNull()
      // Its words take their room and are no text of the page: the card says what it lists, once.
      expect(unseen.textContent).toBe('')
      expect(unseen.querySelectorAll('[data-words]').length).toBeGreaterThan(0)
    }
    expect(card().textContent).toBe(`${SHAPES_SHOW}: nothing${KIND}waitsholds work upwaits forat work${SENTENCE}24 of 31 signs · 5 of 14 ties shown`)
    // With no sentence: the line alone, by the names alone (the owner's words are in its tooltip).
    again({ any: true, causes: ['closed'], shown: null, says: null, seen: ALL_SEEN })
    expect(named()).toEqual(SEEN_ALL)
    expect(shown().querySelectorAll('p')).toHaveLength(0)
    expect(eye()).not.toBeNull()
  })

  it('the eye turns the signs off and on again from the short form: off, the three names and the eye that turns them on', () => {
    showUnder(TIGHT, { ...BUSY, seen: ['holds', 'work'] })
    expect(named()).toEqual(['holds work up', 'at work'])
    click(eye())
    expect(useUI.getState().waits).toBe(false)
    expect(named()).toEqual(SEEN_ALL)
    expect(shown().querySelector('[data-testid="legend-waits-says"]')).toBeNull()
    expect(eye().getAttribute('aria-label')).toBe('Show the signs for waiting work')
    click(eye())
    expect(useUI.getState().waits).toBe(true)
    expect(named()).toEqual(['holds work up', 'at work'])
    expect(shown().querySelector('[data-testid="legend-waits-says"]')?.textContent).toBe(SENTENCE)
  })

  it('where the room holds the whole block as it may come to be, the block is whole and its list only grows', () => {
    showUnder(ROOMY, { ...UNSEEN, seen: ['work'] })
    expect(card().style.getPropertyValue('--legend-room')).toBe('426px')
    expect(folded()).toBe(false)
    again({ any: true, causes: ['timer'], shown: null, says: SENTENCE, seen: ['holds', 'work'] })
    expect(signs()).toEqual(['holds work up (blocking)'])
    expect(causes()).toEqual(['held on purpose'])
    again(BUSY)
    expect(signs()).toEqual(['waits (blocked)', 'holds work up (blocking)', 'waits for'])
    expect(named()).toHaveLength(4)
    expect(causes()).toEqual(['closed', 'every place taken'])
    expect(folded()).toBe(false)
  })

  it('folds once when a later row takes the room while the run plays, the names standing on in the short line, and does not unfold while the playhead moves', () => {
    showUnder(MID, BUSY)
    act(() => useRun.setState({ playing: true }))
    expect(card().style.getPropertyValue('--legend-room')).toBe('281px')
    expect(folded()).toBe(false)
    expect(signs()).toEqual(['waits (blocked)', 'holds work up (blocking)', 'waits for'])
    // A second row of reasons: 20 px more than the room has.
    measured.due = 161
    again({ ...BUSY, causes: ['closed', 'full', 'timer'] })
    expect(folded()).toBe(true)
    expect(named()).toEqual(SEEN_ALL)
    // The row goes again and the room would hold the block: it stays as it is while the playhead moves.
    measured.due = 141
    again(BUSY)
    expect(folded()).toBe(true)
    expect(named()).toEqual(SEEN_ALL)
    // At rest the whole block comes back, the room having it with a line to spare.
    act(() => useRun.setState({ playing: false }))
    expect(folded()).toBe(false)
    expect(signs()).toEqual(['waits (blocked)', 'holds work up (blocking)', 'waits for'])
  })

  it('at rest in the tight room the short form stays; the room made larger, the whole block comes, and played on it stays', async () => {
    showUnder(TIGHT, BUSY)
    expect(folded()).toBe(true)
    again({ ...BUSY, says: 'Cloud computers holds up 733: all 100 machines are out.' })
    expect(folded()).toBe(true)
    // While the playhead moves a room that grows unfolds nothing.
    act(() => useRun.setState({ playing: true }))
    await roomUnder(ROOMY)
    expect(card().style.getPropertyValue('--legend-room')).toBe('426px')
    expect(folded()).toBe(true)
    await roomUnder(TIGHT)
    // Paused, and the table under the drawing closed: the whole block.
    act(() => useRun.setState({ playing: false }))
    expect(folded()).toBe(true)
    await roomUnder(ROOMY)
    expect(folded()).toBe(false)
    expect(signs()).toEqual(['waits (blocked)', 'holds work up (blocking)', 'waits for'])
    act(() => useRun.setState({ playing: true }))
    again(BUSY)
    expect(folded()).toBe(false)
    host.querySelectorAll('i').forEach((el) => el.remove())
  })

  it('asks another run at its own first drawing: it begins whole where the room holds what it may come to list', () => {
    showUnder(TIGHT, BUSY)
    act(() => useRun.setState({ playing: true }))
    expect(folded()).toBe(true)
    // The drawing was changed and its run worked out again, with less to say: the fold was the other run's.
    measured.due = 100
    again(BUSY)
    expect(folded()).toBe(true)
    act(() => useRun.setState({ run: someRun() }))
    expect(folded()).toBe(false)
  })

  it('where the room does not hold the line of the signs over the sentence’s two rows, the sentence keeps them and the line stands only while no sentence is said', () => {
    // Simulate on the reference at 1280 by 720 leaves the legend 72 px.
    showUnder('12,12,352,374', { any: true, causes: ['timer'], shown: null, says: SENTENCE, seen: ['holds', 'work'] })
    expect(card().style.getPropertyValue('--legend-room')).toBe('72px')
    expect(folded()).toBe(true)
    expect(shown().classList.contains('factory-legend__waits-line')).toBe(true)
    expect(shown().querySelector('[data-testid="legend-waits-says"]')?.textContent).toBe(SENTENCE)
    expect(shown().querySelector('[data-testid="legend-signs"]')).toBeNull()
    expect(host.querySelector('[data-testid="legend-work"]')).toBeNull()
    expect(eye()).not.toBeNull()
    // Nothing waits for a moment: the line of the signs seen, by their names, in the sentence's place.
    again({ ...UNSEEN, seen: ['holds', 'work'] })
    expect(named()).toEqual(['holds work up'])
    expect(shown().querySelector('[data-testid="legend-waits-says"]')).toBeNull()
  })

  it('in a room of 92 px the line of the signs stands over the sentence, with "at work" at its end', () => {
    showUnder('12,12,352,354', { any: true, causes: ['timer'], shown: null, says: SENTENCE, seen: ['holds', 'work'] })
    expect(card().style.getPropertyValue('--legend-room')).toBe('92px')
    expect(named()).toEqual(['holds work up', 'at work'])
    expect(shown().querySelector('[data-testid="legend-waits-says"]')?.textContent).toBe(SENTENCE)
  })

  it('reckons the kinds of work by the short form as it may come to be: they stand from the first where its last row will find them', () => {
    // The line of the names on two rows and the sentence's two: 75 px, which this room holds beside the card's 125.
    measured.dueLine = 75
    showUnder(TIGHT, { ...UNSEEN, seen: ['work'] })
    expect(folded()).toBe(true)
    expect(card().querySelector('[data-testid="legend-kinds-top"]')).toBeNull()
    act(() => root.unmount())
    root = createRoot(host)
    // A short form that may come to 140 px is more than the room has: the kinds go to the title's line before a row comes.
    measured.dueLine = 140
    showUnder(TIGHT, { ...UNSEEN, seen: ['work'] })
    expect(folded()).toBe(true)
    expect([...card().querySelectorAll('[data-testid="legend-kinds-top"] [data-kind]')].map((el) => el.textContent)).toEqual([KIND])
  })

  describe('where the room leaves the line of the signs fewer rows than its names need', () => {
    /** As a browser measures them on the reference: each name with its sample, and the rows of the sentence that the stage says. */
    const WIDE: Record<string, number> = { waits: 49, holds: 93, tie: 77, work: 59 }
    const sentence = { rows: 2 }
    /** The names as the browser wraps them there: more than two take a second row. */
    const namesTall = (names: Element) => (names.querySelectorAll('[role="listitem"]').length > 2 ? 35 : 17)
    /** A view's card over the legend that leaves it this room. */
    const under = (room: number) => `12,12,352,${446 - room}`
    const SAID = { any: true, causes: ['timer'], shown: null, says: SENTENCE } as const
    const ALL = ['work', 'holds', 'waits', 'tie'] as const
    const says = () => shown().querySelector<HTMLElement>('[data-testid="legend-waits-says"]')
    const whole = () => says()?.textContent === SENTENCE && !says()!.hasAttribute('data-rows')

    beforeEach(() => {
      sentence.rows = 2
      // The card without the block's line: 37 px. The line: 2 px, the names that stand over the sentence, and the sentence.
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
        if (this.dataset.testid === 'legend') return 37
        if (this.classList.contains('factory-legend__sign')) return 17
        if (this.classList.contains('factory-legend__signs')) return namesTall(this)
        if (!this.classList.contains('factory-legend__waits-said')) return 0
        const names = this.querySelector('.factory-legend__signs')
        return 2 + (names ? namesTall(names) : 0) + 17 * sentence.rows
      })
      vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
        if (this.classList.contains('factory-legend__waits-twin')) return 17 * sentence.rows
        if (this.hasAttribute('data-unseen')) return 141
        return this.getAttribute('data-testid') === 'legend' ? 37 : 0
      })
      vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
        if (this.classList.contains('factory-legend__waits-says')) return 17 * sentence.rows
        return this.getAttribute('data-testid') === 'legend' ? 37 : 0
      })
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return WIDE[this.dataset.sign ?? (this.dataset.work === undefined ? '' : 'work')] ?? 0
      })
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
        return this.classList.contains('factory-legend__signs') ? 210 : 0
      })
      // The stylesheet is not read here: what it keeps between two rows of names and between two names.
      const styleOf = globalThis.getComputedStyle
      vi.spyOn(globalThis, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) => {
        const style = styleOf(el, pseudo)
        return el.classList.contains('factory-legend__signs') ? (Object.create(style, { rowGap: { value: '1px' }, columnGap: { value: '8px' } }) as CSSStyleDeclaration) : style
      })
    })

    it.each([92, 97, 102, 107])('in a room of %i px keeps the sentence whole and gives the names one row: the two first seen stand, and a sign seen later is not in the page', (room) => {
      showUnder(under(room), { ...SAID, seen: ['work', 'holds'] })
      expect(card().style.getPropertyValue('--legend-room')).toBe(`${room}px`)
      expect(named()).toEqual(['holds work up', 'at work'])
      expect(whole()).toBe(true)
      // A third sign and a fourth come onto the stage: the row is full, and nothing it names goes.
      for (const seen of [ALL.slice(0, 3), ALL]) {
        again({ ...SAID, seen })
        expect(named()).toEqual(['holds work up', 'at work'])
        expect(inSight('[data-sign="waits"], [data-sign="tie"]')).toEqual([])
        expect(whole()).toBe(true)
      }
    })

    it('names every sign seen in the room that holds two rows of names over the whole sentence', () => {
      showUnder(under(109), { ...SAID, seen: ALL })
      expect(named()).toEqual(SEEN_ALL)
      expect(whole()).toBe(true)
    })

    it('names a sign that found no place the moment the room grows; in a room that shrinks the names seen last give way to the whole sentence', async () => {
      showUnder(under(97), { ...SAID, seen: ALL })
      expect(named()).toEqual(['holds work up', 'at work'])
      await roomUnder(under(112))
      expect(named()).toEqual(SEEN_ALL)
      expect(whole()).toBe(true)
      await roomUnder(under(97))
      expect(named()).toEqual(['holds work up', 'at work'])
      expect(whole()).toBe(true)
    })

    it('names every sign seen while no sentence is said, and keeps those first seen when one is said again', () => {
      showUnder(under(97), { ...SAID, seen: ALL })
      again({ ...UNSEEN, seen: ALL })
      expect(named()).toEqual(SEEN_ALL)
      again({ ...SAID, seen: ALL })
      expect(named()).toEqual(['holds work up', 'at work'])
      expect(whole()).toBe(true)
    })

    it('gives a sentence of three rows its rows before a name has one: it is cut only where no name stands over it', () => {
      sentence.rows = 3
      showUnder(under(97), { ...SAID, seen: ALL })
      expect(named()).toEqual([])
      expect(whole()).toBe(true)
      // A room that holds the three rows and one row of names: 37 + 2 + 51 + 17.
      act(() => root.unmount())
      root = createRoot(host)
      showUnder(under(108), { ...SAID, seen: ALL })
      expect(named()).toEqual(['holds work up', 'at work'])
      expect(whole()).toBe(true)
    })
  })
})

describe('the legend card: the block of what work waits for', () => {
  it('is not drawn while no run is on the stage', () => {
    show(BUSY, { run: null })
    expect(block()).toBeNull()
    expect(host.textContent).toBe(`${SHAPES_SHOW}: nothing`)
  })

  it('is not drawn in the view Phases, whatever room the stage has: the title’s line alone, and the mark says why', () => {
    show(BUSY)
    expect(block()).not.toBeNull()
    act(() => useUI.setState({ factoryView: 'phases', lens: { ...useUI.getState().lens, phases: 'none' } }))
    expect(block()).toBeNull()
    expect(host.textContent).toBe(`${SHAPES_SHOW}: nothing`)
    expect(host.querySelector('.factory-legend__fold')?.getAttribute('aria-label')).toBe('No room here for the rest of the legend')
  })

  it('with a run on the stage and nothing standing still: the first line alone, the three signs and the eye', () => {
    show(NOTHING)
    expect(block()).not.toBeNull()
    expect(signs()).toEqual(['waits (blocked)', 'holds work up (blocking)', 'waits for'])
    expect(causes()).toEqual([])
    expect(shown().querySelector('[data-testid="legend-waits-shown"]')).toBeNull()
    expect(shown().querySelector('[data-testid="legend-waits-says"]')).toBeNull()
    // Each sign is drawn as the stage draws it: a disc with its glyph, twice, and the chevrons with their bar.
    expect(shown().querySelectorAll('svg.factory-legend__sample--waits .factory-legend__glyph > *').length).toBeGreaterThan(0)
    expect(shown().querySelectorAll('svg.factory-legend__sample--holds .factory-legend__glyph > *').length).toBeGreaterThan(0)
    expect(shown().querySelector('svg.factory-legend__sample--tie path')).not.toBeNull()
    expect(shown().querySelector('[role="list"]')?.getAttribute('aria-label')).toBe('The signs for waiting work')
    expect(eye().getAttribute('aria-label')).toBe('Hide the signs for waiting work')
    expect(eye().getAttribute('aria-pressed')).toBe('true')
    expect(block()!.hasAttribute('data-on')).toBe(true)
  })

  it('says at the end of the signs\' line what the ring round a shape means: the ring as the stage draws it and "at work"; it is no sign of waiting work', () => {
    show(NOTHING)
    const work = shown().querySelector<HTMLElement>('[data-testid="legend-work"]')!
    expect(work.textContent).toBe('at work')
    // The last thing of the line, after the last sign.
    const line = shown().querySelector<HTMLElement>('[data-testid="legend-signs"]')!
    expect(line.lastElementChild).toBe(work)
    expect(shown().firstElementChild).toBe(line.parentElement)
    // The ring's own green between two hairlines of the card's ink.
    const [ink, ring] = [...work.querySelectorAll('rect')]
    expect(ring.getAttribute('stroke')).toBe(WORK_RING_COLOR)
    expect(ink.hasAttribute('stroke')).toBe(false)
    expect(Number(ink.getAttribute('stroke-width'))).toBeGreaterThan(Number(ring.getAttribute('stroke-width')))
    // The three signs are the three signs, and the eye that turns them off leaves the line as it is.
    expect(signs()).toEqual(['waits (blocked)', 'holds work up (blocking)', 'waits for'])
    click(eye())
    expect(shown().querySelector('[data-testid="legend-work"]')?.textContent).toBe('at work')
    click(eye())
    expect(host.querySelectorAll('[data-testid="legend-work"]')).toHaveLength(1)
    // With no run on the stage no shape works: no line.
    show(NOTHING, { run: null })
    expect(host.querySelector('[data-testid="legend-work"]')).toBeNull()
  })

  it('keeps "at work" where it stands in a row of its own: listed from the first ring until the run goes', () => {
    // The last sign's row is full: the browser lays "at work" one row further down.
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-work') ? 27 : 0
    })
    try {
      show(NOTHING)
      expect(host.querySelector('[data-testid="legend-work"]')?.textContent).toBe('at work')
      expect(signs()).toEqual(['waits (blocked)', 'holds work up (blocking)', 'waits for'])
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('while signs are on the stage: each glyph with its word, the ties that are shown, and the sentence, once', () => {
    show(BUSY)
    expect(signs()).toEqual(['waits (blocked)', 'holds work up (blocking)', 'waits for'])
    expect(causes()).toEqual(['closed', 'every place taken'])
    expect(shown().querySelector('[data-testid="legend-waits-shown"]')?.textContent).toBe('5 of 14 ties shown')
    expect(shown().querySelector('[data-testid="legend-waits-says"]')?.textContent).toBe(SENTENCE)
    // The other drawing of the block, the one line, is laid out for its height only: unseen and out of reach.
    const unseen = host.querySelector<HTMLElement>('[data-testid="legend-waits"] > [data-unseen]')!
    expect(unseen.getAttribute('aria-hidden')).toBe('true')
    expect(unseen.hasAttribute('inert')).toBe(true)
    expect(unseen.querySelector('[data-testid]')).toBeNull()
    expect(host.querySelectorAll('[data-testid="legend-waits-says"]')).toHaveLength(1)
    expect(host.querySelectorAll('[data-testid="legend-signs"]')).toHaveLength(1)
  })

  it('the eye turns the signs off and on again; off, the legend keeps its one line with the eye', () => {
    show(BUSY)
    click(eye())
    expect(useUI.getState().waits).toBe(false)
    expect(block()).not.toBeNull()
    expect(block()!.hasAttribute('data-on')).toBe(false)
    expect(signs()).toEqual(['waits (blocked)', 'holds work up (blocking)', 'waits for'])
    expect(causes()).toEqual([])
    expect(host.querySelector('[data-testid="legend-waits-says"]')).toBeNull()
    expect(eye().getAttribute('aria-label')).toBe('Show the signs for waiting work')
    expect(eye().getAttribute('aria-pressed')).toBe('false')
    click(eye())
    expect(useUI.getState().waits).toBe(true)
    expect(causes()).toEqual(['closed', 'every place taken'])
  })

  it('the eye runs the command when it is there, and shows its chord', () => {
    const ran = vi.fn(() => useUI.getState().setWaits(!useUI.getState().waits))
    const def: CommandDef = { id: 'factory.waits', title: WAITS_TITLE, group: 'Factory', keys: ['Alt+W'], hidden: true, run: ran }
    act(() => registerCommands(splitDefs([def])))
    try {
      show(BUSY)
      expect(eye().getAttribute('aria-keyshortcuts')).toBe('Alt+W')
      click(eye())
      expect(ran).toHaveBeenCalledTimes(1)
      expect(useUI.getState().waits).toBe(false)
    } finally {
      act(() => unregisterCommands(['factory.waits']))
    }
  })

  it('follows the stage: asked again, it draws what the stage says now', () => {
    vi.useFakeTimers()
    try {
      show(NOTHING)
      expect(causes()).toEqual([])
      given.waits = { any: true, causes: ['machine'], shown: null, says: 'Cloud computers holds up 733: all 100 machines are out.', seen: ALL_SEEN }
      act(() => {
        vi.advanceTimersByTime(300)
      })
      expect(causes()).toEqual(['every machine out'])
      expect(shown().querySelector('[data-testid="legend-waits-says"]')?.textContent).toBe('Cloud computers holds up 733: all 100 machines are out.')
    } finally {
      vi.useRealTimers()
    }
  })

  it('says how many signs the scene drew where some gave way, in one line with the ties, once', () => {
    noteSignsShown(24, 31)
    expect(signsShown()).toEqual({ shown: 24, of: 31 })
    show(BUSY)
    expect(shown().querySelector('[data-testid="legend-waits-shown"]')?.textContent).toBe('24 of 31 signs · 5 of 14 ties shown')
    expect(host.querySelectorAll('[data-testid="legend-waits-shown"]')).toHaveLength(1)
    // Signs alone: every tie is drawn.
    show({ ...BUSY, shown: null })
    expect(shown().querySelector('[data-testid="legend-waits-shown"]')?.textContent).toBe('24 of 31 signs shown')
    // With the signs off there is nothing to count.
    show(BUSY, { on: false })
    expect(host.querySelector('[data-testid="legend-waits-shown"]')).toBeNull()
  })

  it('follows the scene’s count as the camera moves: asked again, it says what is shown now', () => {
    vi.useFakeTimers()
    try {
      show({ ...BUSY, shown: null })
      expect(shown().querySelector('[data-testid="legend-waits-shown"]')).toBeNull()
      noteSignsShown(24, 40)
      act(() => {
        vi.advanceTimersByTime(300)
      })
      expect(shown().querySelector('[data-testid="legend-waits-shown"]')?.textContent).toBe('24 of 40 signs shown')
      // Zoomed in again, every sign on screen is drawn: no line.
      noteSignsShown(12, 12)
      act(() => {
        vi.advanceTimersByTime(300)
      })
      expect(shown().querySelector('[data-testid="legend-waits-shown"]')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('goes with the rest when the legend is folded to its title, and comes back with it', () => {
    show(BUSY)
    const fold = host.querySelector<HTMLButtonElement>('button.factory-legend__fold')!
    expect(fold.getAttribute('aria-label')).toBe('Show the title only')
    click(fold)
    expect(block()).toBeNull()
    // A person's own fold takes the block and its eye with it.
    expect(host.querySelector('button[data-eye]')).toBeNull()
    click(host.querySelector<HTMLButtonElement>('button.factory-legend__fold')!)
    expect(block()).not.toBeNull()
  })

  it('stands under the kinds of work, outside what scrolls', () => {
    show(BUSY)
    const card = host.querySelector<HTMLElement>('[data-testid="legend"]')!
    expect(block()!.parentElement).toBe(card)
    expect(card.lastElementChild).toBe(block())
    const kinds = host.querySelector('[data-testid="legend-kinds"]')!
    expect(kinds.compareDocumentPosition(block()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('the legend card: a sign is listed once it has been on the stage in this run', () => {
  const THREE = ['waits (blocked)', 'holds work up (blocking)', 'waits for']
  const legend = () => host.querySelector<HTMLElement>('[data-testid="legend"]')!

  it('with a run on the stage that has shown neither a sign nor a ring: the title and the kinds of work, no sign and no eye', () => {
    show(UNSEEN)
    expect(block()).toBeNull()
    expect(inSight('[data-sign]')).toEqual([])
    expect(host.querySelector('[data-testid="legend-work"]')).toBeNull()
    expect(inSight('button[data-eye]')).toEqual([])
    expect(legend().hasAttribute('data-waits')).toBe(false)
    expect(host.textContent).toBe(`${SHAPES_SHOW}: nothing${KIND}`)
  })

  it('lists the one sign that has come, with the eye at the line’s end, and keeps it when the sign has gone from the stage', () => {
    show({ ...BUSY, causes: ['closed'], seen: ['holds'] })
    expect(signs()).toEqual(['holds work up (blocking)'])
    expect(causes()).toEqual(['closed'])
    expect(eye().getAttribute('aria-label')).toBe('Hide the signs for waiting work')
    expect(legend().hasAttribute('data-waits')).toBe(true)
    show({ ...UNSEEN, seen: ['holds'] })
    expect(signs()).toEqual(['holds work up (blocking)'])
    expect(causes()).toEqual([])
    expect(eye().getAttribute('aria-pressed')).toBe('true')
    // The next ones join it in the legend's order: the line only grows while the run is on the stage.
    show({ ...UNSEEN, seen: ['waits', 'holds', 'tie'] })
    expect(signs()).toEqual(THREE)
  })

  it('follows the stage: the line comes when the stage first shows a sign, with nothing pressed', () => {
    vi.useFakeTimers()
    try {
      show(UNSEEN)
      expect(block()).toBeNull()
      given.waits = { any: true, causes: ['closed'], shown: null, says: SENTENCE, seen: ['waits', 'holds', 'tie'] }
      act(() => {
        vi.advanceTimersByTime(300)
      })
      expect(signs()).toEqual(THREE)
      expect(eye()).not.toBeNull()
      expect(shown().querySelector('[data-testid="legend-waits-says"]')?.textContent).toBe(SENTENCE)
    } finally {
      vi.useRealTimers()
    }
  })

  it('says to the stylesheet that a run is on the stage, so that the card is as wide with nothing listed as with the block: not with no run, not folded to its title', () => {
    show(UNSEEN)
    expect(legend().hasAttribute('data-run')).toBe(true)
    show(BUSY)
    expect(legend().hasAttribute('data-run')).toBe(true)
    click(host.querySelector<HTMLElement>('.factory-legend__fold')!)
    expect(legend().hasAttribute('data-run')).toBe(false)
    click(host.querySelector<HTMLElement>('.factory-legend__fold')!)
    show(UNSEEN, { run: null })
    expect(legend().hasAttribute('data-run')).toBe(false)
  })

  it('lists "at work" alone from the first ring: a line of its own that says the ring, with no sign and no eye', () => {
    show({ ...UNSEEN, seen: ['work'] })
    expect(block()).not.toBeNull()
    expect(signs()).toEqual([])
    expect(shown().querySelector('[data-testid="legend-work"]')?.textContent).toBe('at work')
    expect(inSight('button[data-eye]')).toEqual([])
    // No list of signs for waiting work is named where none is listed, and the one line of the block is the whole of it.
    expect(shown().querySelector('[role="list"]')?.hasAttribute('aria-label')).toBe(false)
    expect(block()!.hasAttribute('data-fold')).toBe(false)
    expect(host.textContent).toBe(`${SHAPES_SHOW}: nothing${KIND}at work`)
  })

  it('with the signs turned off and none seen yet: the three signs and the eye that turns them on; "at work" only once a ring was seen', () => {
    show(UNSEEN, { on: false })
    expect(signs()).toEqual(THREE)
    expect(block()!.hasAttribute('data-on')).toBe(false)
    expect(eye().getAttribute('aria-label')).toBe('Show the signs for waiting work')
    expect(host.querySelector('[data-testid="legend-work"]')).toBeNull()
    show({ ...UNSEEN, seen: ['work'] }, { on: false })
    expect(shown().querySelector('[data-testid="legend-work"]')?.textContent).toBe('at work')
    // Turned on again with none seen: the line of signs goes, and its eye with it.
    click(eye())
    expect(useUI.getState().waits).toBe(true)
    expect(signs()).toEqual([])
    expect(inSight('button[data-eye]')).toEqual([])
  })
})

describe('the legend card: the kinds of work where the block leaves the lens’s list no room (T3.2)', () => {
  /** The card under a lens that lists the kinds under its title (jsdom lays nothing out: every height is 0). */
  function showListed(waits: StageWaits): void {
    given.waits = waits
    act(() => {
      useUI.setState({ appMode: 'factory', factoryView: 'build', lens: { ...useUI.getState().lens, build: 'waiting' }, waits: true })
      useRun.setState({ run: RUN, status: 'ready', advice: [], lensGroups: null })
    })
    act(() => root.render(<Legend />))
  }
  const top = () => host.querySelector<HTMLElement>('[data-testid="legend-kinds-top"]')
  const under = () => host.querySelector<HTMLElement>('.factory-legend__body [data-testid="legend-kinds"]')

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists them under the lens while that list has its room: nothing on the title’s line', () => {
    showListed(BUSY)
    expect(under()?.textContent).toBe(KIND)
    expect(under()?.hasAttribute('aria-hidden')).toBe(false)
    expect(top()).toBeNull()
    expect(host.querySelector('.factory-legend__top')?.hasAttribute('data-kinds')).toBe(false)
  })

  it('puts them on the title’s line, after the title, where the list is cut; nothing of them is drawn under the lens', () => {
    // The list holds 35 px (a rule and a row of kinds) and is given 18: the block took the rest (Simulate at 1280 by 720).
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('factory-legend__body') ? 35 : 0
    })
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('factory-legend__body') ? 18 : 0
    })
    showListed(BUSY)
    again({ ...BUSY, shown: '5 of 15 shown' })
    const line = host.querySelector<HTMLElement>('.factory-legend__top')!
    expect(line.hasAttribute('data-kinds')).toBe(true)
    expect(top()?.parentElement).toBe(line)
    // After the title and before the mark that folds the card.
    expect([...line.children].map((el) => el.className.split(' ')[0])).toEqual(['factory-legend__flow', 'factory-legend__kinds', 'k-iconbtn'])
    expect([...top()!.querySelectorAll('[data-kind]')].map((el) => el.textContent)).toEqual([KIND])
    // No sliver of them under the lens, and the lens Waiting lists nothing else: its list is not drawn at all.
    expect(under()).toBeNull()
    expect(host.querySelector('.factory-legend__body')).toBeNull()
    expect(host.querySelector('.factory-legend__rule')).toBeNull()
    expect(host.querySelectorAll('[data-kind]')).toHaveLength(1)
    // The block is whole in what it says: the sentence, and how many ties are shown (they have the kinds' room).
    expect(shown().querySelector('[data-testid="legend-waits-says"]')?.textContent).toBe(SENTENCE)
    expect(shown().querySelector('[data-testid="legend-waits-shown"]')?.textContent).toBe('5 of 15 ties shown')
  })

  it('keeps them there while the run plays, and asks afresh when the room, the lens or the signs change', () => {
    let given = 18
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('factory-legend__body') ? 35 : 0
    })
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('factory-legend__body') ? given : 0
    })
    showListed(BUSY)
    again({ ...BUSY, shown: '5 of 15 shown' })
    expect(top()).not.toBeNull()
    // The stage says another thing (the run plays): the kinds stay on the title's line, the same elements.
    const tile = top()!.querySelector('[data-kind]')
    given = 35
    again({ ...BUSY, says: 'Cloud computers holds up 733: all 100 machines are out.' })
    expect(top()?.querySelector('[data-kind]')).toBe(tile)
    expect(under()).toBeNull()
    // The signs are turned off and on (the block is another): asked afresh, and now the list has its room.
    act(() => useUI.getState().setWaits(false))
    expect(top()).toBeNull()
    expect(under()?.textContent).toBe(KIND)
    act(() => useUI.getState().setWaits(true))
    expect(top()).toBeNull()
    expect(under()?.textContent).toBe(KIND)
    expect(host.querySelector('.factory-legend__top')?.hasAttribute('data-kinds')).toBe(false)
    // And cut again under another lens (asked afresh for it): back onto the title's line.
    given = 18
    act(() => {
      useUI.setState({ lens: { ...useUI.getState().lens, build: 'by' } })
    })
    expect(top()).not.toBeNull()
    expect(under()).toBeNull()
    expect(host.querySelector('.factory-legend__rule')).toBeNull()
  })

  it('with the lens Nothing: off their rows after the title and onto its one row, where the card holds more than its room', () => {
    let over = 10
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('factory-legend') ? 77 + over : 0
    })
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('factory-legend') ? 77 : 0
    })
    show(BUSY)
    again({ ...BUSY, shown: '5 of 15 shown' })
    // Bottleneck at 1280 by 720 under the lens Nothing: the card held 87 px in 77 and scrolled by 10.
    expect(top()).not.toBeNull()
    expect(host.querySelector('.factory-legend__flow [data-testid="legend-kinds"]')).toBeNull()
    expect(host.querySelectorAll('[data-kind]')).toHaveLength(1)
    expect(top()!.parentElement?.classList.contains('factory-legend__top')).toBe(true)
    // With room again, asked afresh (the signs off and on): after the title as before.
    over = 0
    act(() => useUI.getState().setWaits(false))
    act(() => useUI.getState().setWaits(true))
    expect(top()).toBeNull()
    expect(host.querySelector('.factory-legend__flow [data-testid="legend-kinds"]')?.textContent).toBe(KIND)
  })

  describe('where the title’s line is too short for them', () => {
    /** How wide the line is, and what the names, each tile and the mark that counts take (jsdom lays nothing out). */
    function layOut(line: number, sizes: { names: number; tile: number; gap: number; mark: number }): void {
      vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
        return this.classList.contains('factory-legend__body') ? 87 : 0
      })
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
        return this.classList.contains('factory-legend__kinds--top') ? line : 0
      })
      vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
        if (!this.classList.contains('factory-legend__kinds--top')) return 0
        if (!this.hasAttribute('data-tiles')) return sizes.names
        const tiles = this.querySelectorAll('[data-kind]').length
        const mark = this.querySelector('[data-more]') ? 1 : 0
        return tiles * sizes.tile + mark * sizes.mark + Math.max(0, tiles + mark - 1) * sizes.gap
      })
    }
    function showSix(): void {
      given.waits = BUSY
      act(() => {
        useUI.setState({ appMode: 'factory', factoryView: 'build', lens: { ...useUI.getState().lens, build: 'waiting' }, waits: true })
        useRun.setState({ run: SIX, status: 'ready', advice: [], lensGroups: null })
      })
      act(() => root.render(<Legend />))
      again({ ...BUSY, shown: '5 of 15 shown' })
    }
    const tiles = () => [...top()!.querySelectorAll<HTMLElement>('[data-kind]')].map((el) => el.getAttribute('aria-label') ?? el.textContent)
    const mark = () => top()!.querySelector<HTMLElement>('[data-more]')

    it('draws the tiles that are whole and a mark that counts the rest and names them', () => {
      // Beside the title the line has 100 px; with tiles of 14 px 8 px apart the fifth of six was cut and the
      // sixth not drawn. Three tiles and the mark are 80 px; four and the mark would be 102.
      layOut(100, { names: 420, tile: 14, gap: 8, mark: 14 })
      showSix()
      expect(top()!.hasAttribute('data-tiles')).toBe(true)
      expect(tiles()).toEqual(SIX_KINDS.slice(0, 3))
      expect(mark()?.textContent).toBe('+3')
      expect(mark()?.getAttribute('aria-label')).toBe('3 more: context read, task, approval request')
      // The mark is the last thing on the line, one of its list, and every kind is drawn or counted, once.
      expect(top()!.lastElementChild).toBe(mark())
      expect(mark()?.getAttribute('role')).toBe('listitem')
      expect(host.querySelectorAll('[data-kind]')).toHaveLength(3)
    })

    it('draws all of them and no mark where the tiles fit, and their names where those fit', () => {
      layOut(100, { names: 420, tile: 14, gap: 3, mark: 14 })
      showSix()
      expect(tiles()).toEqual(SIX_KINDS)
      expect(mark()).toBeNull()
      vi.restoreAllMocks()
      layOut(100, { names: 96, tile: 14, gap: 3, mark: 14 })
      act(() => useUI.getState().setWaits(false))
      expect(top()!.hasAttribute('data-tiles')).toBe(false)
      expect(tiles()).toEqual(SIX_KINDS)
      expect(mark()).toBeNull()
    })

    it('counts all of them where not one tile fits beside a long title', () => {
      layOut(12, { names: 420, tile: 14, gap: 3, mark: 12 })
      showSix()
      expect(tiles()).toEqual([])
      expect(mark()?.textContent).toBe('+6')
      expect(mark()?.getAttribute('aria-label')).toBe(`6 more: ${SIX_KINDS.join(', ')}`)
    })
  })

  it('takes them off the title’s line when the run goes', () => {
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('factory-legend__body') ? 29 : 0
    })
    showListed(BUSY)
    again({ ...BUSY, shown: '5 of 15 shown' })
    expect(top()).not.toBeNull()
    act(() => {
      useRun.setState({ run: null, status: 'none' })
    })
    expect(top()).toBeNull()
    expect(block()).toBeNull()
  })
})
