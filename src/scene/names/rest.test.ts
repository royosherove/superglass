import { describe, expect, it } from 'vitest'
import { badgesToDraw } from '../factory/badgeRules'
import type { BadgeAsk } from '../factory/badgeRules'
import type { Box } from '../factory/plateLayout'
import { signTextBox, signTexts } from '../factory/waitRules'
import type { SignTextAsk, TieLegAt } from '../factory/waitRules'
import { barredPlaces, barsAfter, barsAsLinesStand, barsBefore, drawingBegins, drawingLaidOut, NO_BARS, placeLeft, PRINT_RESTS, STAGE_UNSEEN, triesAgainAt } from './nameBars'
import type { NameBars, StageStood } from './nameBars'
import { layOutNames, nameGround, whoseLine } from './nameRules'
import type { NameAsk, NamePut, NameSpot, NameStage, Pt } from './nameRules'

/**
 * The stage comes to rest with the readable names on it (in the next drawing a name
 * begins from the place it has, so nothing goes back and forth and the stage comes to rest).
 *
 * Three rules of three seats meet in a drawing, and each moves what the next stands among: a line hangs under
 * its shape's name and one that is not kept gives way to a name in hand (`badgesToDraw`), the words beside a
 * sign keep off the lines as they were last drawn (`signTexts`), and a name keeps off those words. Here they
 * are stepped together, drawing by drawing, on two stages of the app in a window of 1280 x 720, boxes as the
 * app hands them to the three layouts. What the stage keeps of a name from one drawing to the next is asked
 * of the functions the stage itself asks (`nameBars.ts`), so the rule is held here and not a copy of it; that
 * the stage asks them, and with what, is held where its drawing is read from its text (`nameSoft.test.ts`).
 */

const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })

/** A stage on which the names did not come to rest. */
interface Fault {
  frame: { width: number; height: number }
  /** The cards and bars of the interface. */
  before: Box[]
  shapes: Array<{ id: string; box: Box }>
  /** The work that rests at the shapes, tile by tile with the marks on its corners. */
  piles: Box[]
  /** The sign whose words move, and its words on the side they take where nothing stands there. */
  disc: { id: string; x: number; y: number; reach: number }
  words: SignTextAsk
  /** The lines of the lens where their own sums hang them. */
  lines: BadgeAsk[]
  /** The names that are small, in their order. */
  names: NameAsk[]
  /** The layers' name tabs near those names, by their corners as they are seen. Left out: none is near. */
  tabs?: Pt[][]
  /**
   * The ties of the drawing: a sign's words stand off them, and where a stage has them its words are weighed
   * against the shapes' pictures as well, as the stage weighs them. Left out: no tie and no picture moves the words.
   */
  ties?: TieLegAt[]
}

/**
 * A NAME IN HAND. "Review becomes the bottleneck" in 3D with the lens Numbers at 432,000 s, the pointer on
 * Reviewers and the stage zoomed in five wheel notches (53%). Coding agents holds work up, so its name is in
 * hand; its shape stands under the card of the interface, and the one place its name is clear of everything
 * is 24 px out at its right, past the card's edge, where its sign's words stand whenever the line of New
 * ticket is drawn at its left.
 */
const CODING_AGENTS: Box = box(259.2, 214, 67.5, 39.7)
const REVIEW: Fault = {
  frame: { width: 932, height: 614 },
  before: [box(12, 12, 340, 443.7)],
  shapes: [
    { id: 'New ticket', box: box(190.4, 185.5, 57.9, 35.1) },
    { id: 'Coding agents', box: CODING_AGENTS },
    { id: 'Pull request', box: box(340.2, 248.5, 68.7, 38) },
  ],
  piles: [
    box(272, 214.5, 9, 9),
    box(277.8, 220.4, 5, 5),
    box(265.4, 211.7, 9, 9),
    box(258.9, 208.8, 9, 9),
    box(264.7, 214.7, 5, 5),
    box(252.4, 206, 9, 9),
    box(246, 203.2, 9, 9),
    box(278.3, 210.9, 9, 9),
    box(284.1, 216.7, 5, 5),
    box(290.1, 207.3, 9, 9),
    box(296.7, 209.9, 9, 9),
    box(302.6, 215.7, 5, 5),
    box(303.4, 212.4, 9, 9),
    box(310.2, 215, 9, 9),
    box(317, 217.7, 9, 9),
    box(309.6, 208.8, 9, 9),
  ],
  // At the shape's south-east corner; its words at the sign's west where nothing stands there.
  disc: { id: 'Coding agents', x: 293, y: 244, reach: 11.5 },
  words: { id: 'Coding agents', x: 293, y: 244, reach: 11.5, width: 115, height: 18, side: 'west' },
  // New ticket's line is not kept, Coding agents' is.
  lines: [
    { id: 'New ticket', box: box(166, 230, 63, 18), depth: 1, kept: false },
    { id: 'Coding agents', box: box(227, 265, 82, 18), depth: 2, kept: true },
  ],
  names: [{ id: 'Coding agents', width: 62, height: 16, lies: 'under', shape: CODING_AGENTS, top: 248.2, sign: true, line: { width: 82, height: 18 }, hand: true }],
}

/**
 * AN ORDINARY NAME OF A SHAPE THAT WEARS A LINE. "A thousand agents on a hundred computers" on the reference in
 * 3D with the lens Numbers, 25 minutes in, zoomed in one wheel notch (18%), nothing pointed at. Lead agent
 * wears a line, so its name stands under it only as a stack: picture, name, line, the line 18 px lower than
 * where its own sums hang it. Swarm, its neighbour, carries a sign whose words stand at the sign's west where
 * no line hangs there, which is where Lead agent's name stands: over its shape hangs the line of Wait for
 * documents, at its right stands the sign, at its left it would read as Session's. (Swarm's own name, in
 * hand under its shape, and the second sign of that stage stand where they stand throughout: left out.)
 */
const SESSION: Box = box(538.1, 186.1, 27.3, 14.4)
const LEAD_AGENT: Box = box(573.3, 194.1, 24, 16.8)
const thousand = (kept: boolean): Fault => ({
  frame: { width: 932, height: 614 },
  before: [box(12, 12, 340, 397.5), box(12, 447.4, 240, 108.6), box(12, 564, 642, 38), box(662, 520, 258, 38), box(662, 564, 258, 38)],
  shapes: [
    { id: 'Fetch ledgers', box: box(599.9, 144.2, 23.5, 12.5) },
    { id: 'Wait for documents', box: box(634.5, 155.1, 23.9, 11.7) },
    { id: 'Session', box: SESSION },
    { id: 'Lead agent', box: LEAD_AGENT },
    { id: 'Task board', box: box(606.9, 207.2, 26.3, 14.9) },
    { id: 'Swarm', box: box(641.8, 212.2, 29.4, 22.8) },
  ],
  piles: [box(650.8, 207.3, 9, 9), box(654, 208.3, 9, 9)],
  disc: { id: 'Swarm', x: 643, y: 221, reach: 13.6 },
  words: { id: 'Swarm', x: 643, y: 221, reach: 13.6, width: 46, height: 18, side: 'west' },
  lines: [
    { id: 'Wait for documents', box: box(602, 175, 76, 18), depth: 1, kept: false },
    { id: 'Lead agent', box: box(539, 218, 78, 18), depth: 2, kept },
  ],
  names: [
    { id: 'Session', width: 36, height: 16, lies: 'under', shape: SESSION },
    { id: 'Lead agent', width: 48, height: 16, lies: 'under', shape: LEAD_AGENT, line: { width: 78, height: 18 } },
  ],
})
/** As on that stage: nothing is lit, selected or pointed at, so no line is kept. */
const THOUSAND = thousand(false)

/**
 * A NAME IN HAND THAT RESTS AT A FREE PLACE, WITH PLACES KEPT FROM IT. The same stage at 18%, round Cloud
 * computers, whose name is in hand for its sign. Its sign stands at its shape's south-west corner, a tie ends
 * at its shape from the north-east, and the sign's words stand a row over the sign: at the sign's west they
 * would lie on Checkpoint's line and on its picture, at its east and over it on the tie, under it on the two
 * lines. The name's first places, nearest its own shape, are under it (its line hung under the name) and 8 px
 * out over it; both move the stage: under its shape the name lies on the two lines, which give way, the
 * sign's words take the room under the sign, on the name, and leave the room over the sign to the name; the
 * lines come back and the words with them. So it rests at its shape's right, a place that is nearer Local
 * computer's middle than its own shape's and that it therefore tries only after those two.
 */
const CLOUD_COMPUTERS: Box = box(558.5, 388.7, 28.6, 20.8)
const CHECKPOINT: Box = box(522.2, 374.1, 29.7, 20.3)
const COMPUTERS: Fault = {
  frame: THOUSAND.frame,
  before: THOUSAND.before,
  shapes: [
    { id: 'Access policy', box: box(705.4, 375.1, 25.3, 21) },
    { id: 'Secrets', box: box(665, 360.8, 24.6, 19.1) },
    { id: 'Checkpoint', box: CHECKPOINT },
    { id: 'Cloud computers', box: CLOUD_COMPUTERS },
    { id: 'Local computer', box: box(633.6, 421.6, 30.1, 21.2) },
  ],
  piles: [],
  disc: { id: 'Cloud computers', x: 554, y: 396, reach: 13.8 },
  words: { id: 'Cloud computers', x: 554, y: 396, reach: 13.8, width: 126, height: 18, side: 'west' },
  // Lines of numbers: their wash is 3 px wider than their words on every side (`LINE_RIM`). None is kept.
  // Bedrock's hangs under Bedrock's name; its shape stands north of this part of the stage.
  lines: [
    { id: 'Bedrock', box: box(628, 329, 65, 18), depth: 0, kept: false, rim: 3 },
    { id: 'Access policy', box: box(678, 405, 67, 18), depth: 1, kept: false, rim: 3 },
    { id: 'Checkpoint', box: box(519, 401, 23, 18), depth: 2, kept: false, rim: 3 },
    { id: 'Cloud computers', box: box(525, 417, 83, 18), depth: 3, kept: false, rim: 3 },
  ],
  names: [
    { id: 'Cloud computers', width: 73, height: 16, lies: 'under', shape: CLOUD_COMPUTERS, top: 405.6, sign: true, line: { width: 83, height: 18 }, hand: true },
    { id: 'Access policy', width: 60, height: 16, lies: 'under', shape: box(705.4, 375.1, 25.3, 21), top: 393.6, line: { width: 67, height: 18 } },
    { id: 'Checkpoint', width: 50, height: 16, lies: 'under', shape: CHECKPOINT, top: 390.5, line: { width: 23, height: 18 } },
    { id: 'Local computer', width: 67, height: 16, lies: 'under', shape: box(633.6, 421.6, 30.1, 21.2), top: 438.6 },
    { id: 'Secrets', width: 36, height: 16, lies: 'under', shape: box(665, 360.8, 24.6, 19.1), top: 377.5 },
  ],
  tabs: [
    [
      { x: 359.5, y: 373.6 },
      { x: 481.7, y: 431.1 },
      { x: 499.6, y: 413.4 },
      { x: 378.7, y: 358.3 },
    ],
    [
      { x: 356.5, y: 339.3 },
      { x: 475.9, y: 393 },
      { x: 494.6, y: 375.5 },
      { x: 376.5, y: 324.1 },
    ],
  ],
  ties: [
    { ax: 639.4, ay: 267.7, bx: 626.3, by: 368.4, half: 5, last: false, mark: null },
    { ax: 626.3, ay: 368.4, bx: 601.9, by: 392.7, half: 5, last: false, mark: null },
    { ax: 601.9, ay: 392.7, bx: 584.5, by: 386.9, half: 5, last: true, mark: box(569.2, 377.6, 24.8, 24.7) },
  ],
}

/** What the stage keeps from one drawing to the next (`ShapeNames.tsx`), and what the signs read of the last drawing. */
interface Kept {
  stood: StageStood
  /** Each name: the place it has (null: it does not show), whether drawn there all the same, and the places kept from it. */
  names: ReadonlyMap<string, { at: NameSpot | null; forced: boolean; bars: NameBars }>
  /** The lines as they were last drawn. */
  lines: Box[]
  words: Box | null
}
const opened = (on: Fault): Kept => ({ stood: STAGE_UNSEEN, names: new Map(), lines: on.lines.map((line) => line.box), words: null })

/** A stage that draws sixty times a second. */
const FRAME = 1 / 60

/**
 * One drawing, in the order the stage lays it out: the signs' words (-2), the names in hand and the names of
 * the shapes that wear a line (-1), the lines (0), the names against the lines as drawn (1). `after`: the
 * seconds since the drawing before (the stage draws on demand). `printing`: a run plays. `holds` false: the
 * stage without the rule, a name knowing only the place it stood at.
 */
function draw(on: Fault, kept: Kept, { after = FRAME, printing = false, holds = true }: { after?: number; printing?: boolean; holds?: boolean } = {}): Kept {
  const side = signTexts([on.words], [on.disc], on.ties ?? [], on.ties ? on.shapes : [], kept.lines).get(on.words.id) ?? on.words.side
  const words = signTextBox(on.words, side)
  const today = on.lines.map((line) => ({ id: line.id, box: line.box }))
  const stage: NameStage = { frame: on.frame, before: on.before, signs: [{ x: on.disc.x, y: on.disc.y, reach: on.disc.reach, text: words }], piles: on.piles, tabs: on.tabs ?? [], lines: today, shapes: on.shapes }
  const begun = drawingBegins(kept.stood, nameGround(on.names, stage), kept.stood.now + after, printing)
  const bars = new Map(on.names.map((name) => [name.id, holds ? barsBefore(kept.names.get(name.id)?.bars ?? NO_BARS, begun, name, kept.names.get(name.id)?.at ?? null) : NO_BARS]))
  const asks = on.names.map((name): NameAsk => ({ ...name, was: kept.names.get(name.id)?.at?.place ?? null, barred: barredPlaces(bars.get(name.id) ?? NO_BARS) }))
  const first = layOutNames(asks, stage, { phase: 'first', stack: true })
  const inHand = [...first.names.values()].filter((put) => put.hand).map((put) => put.box)
  const stay = badgesToDraw(on.lines, inHand)
  // A line hangs under its shape's readable name where the first layout stacked the two.
  const lines = on.lines.filter((line) => stay.has(line.id)).map((line) => first.names.get(line.id)?.line ?? line.box)
  const second = layOutNames(asks, { ...stage, lines: lines.map((line) => ({ id: whoseLine(line, today), box: line })) }, { phase: 'second', from: first, stack: true })
  const stood = drawingLaidOut(begun, second.names.values(), lines.length)
  const names = new Map(
    asks.map((ask) => {
      const put = second.names.get(ask.id) ?? null
      const at = put ? { place: put.place, out: put.out ?? 0 } : null
      const before = barsAsLinesStand(bars.get(ask.id) ?? NO_BARS, stood)
      return [ask.id, { at, forced: put?.forced ?? false, bars: holds ? barsAfter(before, stood, ask, kept.names.get(ask.id)?.at ?? null, put, second.taken?.get(ask.id) ?? null) : NO_BARS }]
    }),
  )
  return { stood, names, lines, words }
}

/** The stage itself has changed (the camera, the document, the lens, what is in hand): it begins again with no place kept from any name. */
const stageChanged = (kept: Kept): Kept => ({ ...kept, names: new Map([...kept.names].map(([id, name]) => [id, { ...name, bars: NO_BARS }])) })

/** A drawing in words: where the name stands, where the sign's words stand and at which heights lines are drawn. */
function said(kept: Kept, id: string): string {
  const name = kept.names.get(id)
  const stands = name?.at ? `${name.at.place}+${name.at.out}${name.forced ? ' drawn all the same' : ''}` : 'not shown'
  return `${stands}; words at ${kept.words?.x}; lines at ${kept.lines.map((line) => line.y).join(' and ')}`
}

/** The drawings from the stage as it opens. */
function drawings(on: Fault, id: string, count: number, holds = true): string[] {
  const seen: string[] = []
  let kept = opened(on)
  for (let i = 0; i < count; i++) {
    kept = draw(on, kept, { holds })
    seen.push(said(kept, id))
  }
  return seen
}

describe('the stage comes to rest with a name in hand among lines that give way and a sign’s words that keep off the lines', () => {
  it('is the stage on which the name went back and forth: without the rule it takes turns in every drawing', () => {
    const seen = drawings(REVIEW, 'Coding agents', 8, false)
    // Drawn all the same at its left, on the line of New ticket, which gives way; the words then stand at the
    // west and the name is free 24 px out at its right; the line comes back, and the words with it.
    expect(seen.slice(2, 6)).toEqual(['left+0 drawn all the same; words at 306; lines at 265', 'right+24; words at 166; lines at 230 and 265', 'left+0 drawn all the same; words at 306; lines at 265', 'right+24; words at 166; lines at 230 and 265'])
  })

  it('rests: the name does not go back to a place it has left, free or drawn all the same', () => {
    const seen = drawings(REVIEW, 'Coding agents', 12)
    // It goes back to neither: it is drawn over its shape, where it makes no line give way, and from then on
    // nothing changes from one drawing to the next: the name, the words and the lines stand.
    const rested = seen.indexOf('over+0 drawn all the same; words at 306; lines at 230 and 265')
    // By the sixth drawing: the ring turns once before the stage is known to stand, then the name leaves
    // each of its three places once.
    expect(rested).toBeGreaterThan(0)
    expect(rested).toBeLessThanOrEqual(5)
    expect(seen.slice(rested)).toEqual(new Array(seen.length - rested).fill('over+0 drawn all the same; words at 306; lines at 230 and 265'))
  })

  it('tries every place again at once when the stage itself changes: a name that was kept from a place takes it when it is free', () => {
    let kept = opened(REVIEW)
    for (let i = 0; i < 8; i++) kept = draw(REVIEW, kept)
    // The place its own going frees, the place it was drawn at all the same, and the next step out at its right,
    // where the words come back to as well.
    expect(kept.names.get('Coding agents')?.bars.left).toEqual([
      { place: 'right', out: 24 },
      { place: 'left', out: 0 },
      { place: 'right', out: 28 },
    ])
    // The lens was changed and the line of New ticket is gone from the stage. The words, which keep off the
    // lines as they were last drawn, follow one drawing late, and the name with them.
    const changed: Fault = { ...REVIEW, lines: REVIEW.lines.slice(1) }
    kept = stageChanged(kept)
    for (let i = 0; i < 4; i++) kept = draw(changed, kept)
    expect(kept.names.get('Coding agents')).toMatchObject({ at: { place: 'right', out: 24 }, forced: false, bars: { left: [] } })
  })
})

describe('the stage comes to rest with the name of a shape that wears a line beside a sign’s words', () => {
  it('is the stage on which the name came and went: without the rule it takes turns in every drawing', () => {
    // Under its shape, its line 18 px lower; the words take the room that frees, on the name; the name goes
    // and its line goes back up; the words go back.
    expect(drawings(THOUSAND, 'Lead agent', 6, false)).toEqual([
      'under+0; words at 658; lines at 175 and 236',
      'not shown; words at 582; lines at 175 and 218',
      'under+0; words at 658; lines at 175 and 236',
      'not shown; words at 582; lines at 175 and 218',
      'under+0; words at 658; lines at 175 and 236',
      'not shown; words at 582; lines at 175 and 218',
    ])
  })

  it.each([
    ['as on that stage, where no line is kept', THOUSAND],
    ['with its own line kept (its shape lit, selected or pointed at)', thousand(true)],
  ])('rests %s: the name does not go back under its shape once it has left that place', (_how, on) => {
    const seen = drawings(on, 'Lead agent', 12)
    // The ring turns once while the stage is not yet known to stand, and once more before the name knows that
    // its own coming took the place; from the fifth drawing on nothing changes: the line hangs where its own
    // sums put it and the words stand at the sign's east.
    expect(seen.slice(0, 4)).toEqual(['under+0; words at 658; lines at 175 and 236', 'not shown; words at 582; lines at 175 and 218', 'under+0; words at 658; lines at 175 and 236', 'not shown; words at 582; lines at 175 and 218'])
    expect(seen.slice(4)).toEqual(new Array(8).fill('not shown; words at 658; lines at 175 and 218'))
  })

  it('leaves every other name where it stood', () => {
    let kept = opened(THOUSAND)
    for (let i = 0; i < 12; i++) {
      kept = draw(THOUSAND, kept)
      expect(kept.names.get('Session')).toMatchObject({ at: { place: 'over', out: 0 }, bars: { left: [] } })
    }
  })
})

describe('the stage stays at rest while a run plays, and a name gets its place back once what the run prints has come to rest', () => {
  const RESTS = 'not shown; words at 658; lines at 175 and 218'
  /** The stage with the words of Swarm's sign this wide: "733 wait", "731 wait" and so on are 44 to 47 px. */
  const counting = (width: number): Fault => ({ ...THOUSAND, words: { ...THOUSAND.words, width } })
  /** The stage at rest, the name held from the place under its shape. */
  const rested = (): Kept => {
    let kept = opened(THOUSAND)
    for (let i = 0; i < 12; i++) kept = draw(THOUSAND, kept)
    return kept
  }
  /**
   * Four seconds of a run that plays: for two the count beside the sign changes every fifth drawing, then it
   * plays on for two with nothing new to print (no work arrives for a while).
   */
  const played = (from: Kept): { kept: Kept; seen: string[] } => {
    const seen: string[] = []
    let kept = from
    for (let i = 0; i < 240; i++) {
      kept = draw(counting([46, 44, 47, 45][Math.floor(Math.min(i, 119) / 5) % 4]), kept, { printing: true })
      seen.push(said(kept, 'Lead agent'))
    }
    return { kept, seen }
  }

  it('keeps the name, its line and the sign’s words where they stand in every drawing of a run that plays', () => {
    expect(rested().names.get('Lead agent')).toMatchObject({ at: null, bars: { left: [{ place: 'under', out: 0 }] } })
    expect(played(rested()).seen).toEqual(new Array(240).fill(RESTS))
  })

  it('lets the name try its place once more a second after the run has stopped, and rests again where the ring still closes', () => {
    let { kept } = played(rested())
    // It stops at another count: the last change of what it prints.
    const last = counting(46)
    kept = draw(last, kept)
    const stopped = kept.stood.now
    // Nothing before the second is over, however many drawings come.
    for (let i = 0; i < 30; i++) {
      kept = draw(last, kept)
      expect(said(kept, 'Lead agent')).toBe(RESTS)
    }
    expect(triesAgainAt(kept.names.get('Lead agent')?.bars ?? NO_BARS, kept.stood, THOUSAND.names[1])).toBeCloseTo(stopped + PRINT_RESTS, 6)
    // The one drawing the stage asks for then: the name comes, its line hangs lower; the words take the room;
    // the name knows at once that its own coming took the place, and the stage stands.
    const seen: string[] = []
    kept = draw(last, kept, { after: stopped + PRINT_RESTS - kept.stood.now })
    seen.push(said(kept, 'Lead agent'))
    for (let i = 0; i < 6; i++) {
      kept = draw(last, kept)
      seen.push(said(kept, 'Lead agent'))
    }
    expect(seen).toEqual(['under+0; words at 658; lines at 175 and 236', 'not shown; words at 582; lines at 175 and 218', RESTS, RESTS, RESTS, RESTS, RESTS])
    // Nothing has changed since it left: it is owed no other try.
    expect(triesAgainAt(kept.names.get('Lead agent')?.bars ?? NO_BARS, kept.stood, THOUSAND.names[1])).toBeNull()
  })

  it('gives the name its place back for good where the run has taken the cause away, and not before it has come to rest', () => {
    let kept = rested()
    // The run has gone on and Swarm's sign stands elsewhere: its words no longer reach the place under Lead agent.
    const changed: Fault = { ...THOUSAND, disc: { ...THOUSAND.disc, x: 700 }, words: { ...THOUSAND.words, x: 700 } }
    for (let i = 0; i < 6; i++) {
      kept = draw(changed, kept)
      expect(kept.names.get('Lead agent')?.at).toBeNull()
    }
    const seen: string[] = []
    kept = draw(changed, kept, { after: PRINT_RESTS })
    seen.push(said(kept, 'Lead agent'))
    for (let i = 0; i < 5; i++) {
      kept = draw(changed, kept)
      seen.push(said(kept, 'Lead agent'))
    }
    expect(seen).toEqual(new Array(6).fill('under+0; words at 639; lines at 175 and 236'))
    expect(kept.names.get('Lead agent')?.bars.left).toEqual([])
  })

  it('gives it back at once when the stage itself changes', () => {
    const changed: Fault = { ...THOUSAND, disc: { ...THOUSAND.disc, x: 700 }, words: { ...THOUSAND.words, x: 700 } }
    const kept = draw(changed, stageChanged(rested()))
    expect(said(kept, 'Lead agent')).toBe('under+0; words at 639; lines at 175 and 236')
  })
})

describe('a name in hand whose try fails stands where it stood: no place that is kept from it draws it on a neighbour', () => {
  // Access policy's line hangs under its name, 16 px lower than where its own sums hang it.
  const AT_ITS_RIGHT = 'right+0; words at 344; lines at 329 and 421 and 401 and 417'
  /** The stage with the words of the sign this wide: "no machine · holds up 733", "… 583" and so on are 126 to 129 px. */
  const counting = (width: number): Fault => ({ ...COMPUTERS, words: { ...COMPUTERS.words, width } })
  /** Where the name in hand stands, at which height its sign's words, and at which heights lines are drawn. */
  const stands = (kept: Kept): string => said(kept, 'Cloud computers').replace(`words at ${kept.words?.x}`, `words at ${kept.words?.y}`)
  const drawnAllTheSame = (kept: Kept): string[] => [...kept.names].filter(([, name]) => name.forced).map(([id]) => id)
  const places = (kept: Kept): Array<[string, NameSpot | null]> => [...kept.names].map(([id, name]) => [id, name.at])
  /** The stage at rest as it opens: the name has left the places that move the stage and stands at its shape's right. */
  const rested = (): Kept => {
    let kept = opened(COMPUTERS)
    for (let i = 0; i < 12; i++) kept = draw(COMPUTERS, kept)
    return kept
  }
  /** The stage as the run stops, at another count than it last printed. */
  const STOPPED = counting(129)
  /**
   * Two seconds of a run that plays (the count in the sign's words changes every fifth drawing), then half of
   * the second after it has stopped: the stage draws on while its work comes to rest, and stands as it stood.
   */
  const playedAndPaused = (from: Kept): { kept: Kept; stopped: number } => {
    let kept = from
    for (let i = 0; i < 120; i++) kept = draw(counting([126, 129, 127, 128][Math.floor(i / 5) % 4]), kept, { printing: true })
    kept = draw(STOPPED, kept)
    const stopped = kept.stood.now
    for (let i = 0; i < 30; i++) kept = draw(STOPPED, kept)
    return { kept, stopped }
  }
  /** The one drawing the stage asks for, a second after what the run prints has come to rest. */
  const tried = (on: Fault, { kept, stopped }: { kept: Kept; stopped: number }): Kept => draw(on, kept, { after: stopped + PRINT_RESTS - kept.stood.now })

  it('is the stage on which a name in hand rests at a free place with places kept from it, and no name is drawn all the same', () => {
    const kept = rested()
    expect(stands(kept)).toBe(AT_ITS_RIGHT)
    expect(kept.names.get('Cloud computers')?.bars.left).toEqual(expect.arrayContaining([{ place: 'under', out: 0 }, { place: 'over', out: 8 }]))
    expect(drawnAllTheSame(kept)).toEqual([])
  })

  it('keeps every name where it stands while the run plays and until the second after it has stopped is over', () => {
    const before = rested()
    const { kept } = playedAndPaused(before)
    expect(stands(kept)).toBe(AT_ITS_RIGHT)
    expect(places(kept)).toEqual(places(before))
  })

  it('lets the name try the places it has left a second after the run has stopped, and puts it back at its shape’s right when they fail again', () => {
    const before = rested()
    // The name tries the place under its shape, the first of its places; the two lines there give way to it.
    let kept = tried(STOPPED, playedAndPaused(before))
    expect(stands(kept)).toBe('under+0; words at 344; lines at 329 and 421')
    const seen: string[] = []
    for (let i = 0; i < 12; i++) {
      kept = draw(STOPPED, kept)
      seen.push(stands(kept))
    }
    // The ring takes both places from it again, and it stands where it stood: the place it left for the try
    // was never taken from it, so it is not kept from it, and nothing draws the name on Checkpoint's picture.
    expect(seen[seen.length - 1]).toBe(AT_ITS_RIGHT)
    const back = seen.indexOf(AT_ITS_RIGHT)
    expect(back).toBeLessThanOrEqual(4)
    expect(seen.slice(back)).toEqual(new Array(seen.length - back).fill(AT_ITS_RIGHT))
    expect(drawnAllTheSame(kept)).toEqual(drawnAllTheSame(before))
    expect(places(kept)).toEqual(places(before))
    // Nothing has changed since it left them: it is owed no other try.
    expect(triesAgainAt(kept.names.get('Cloud computers')?.bars ?? NO_BARS, kept.stood, COMPUTERS.names[0])).toBeNull()
  })

  it('leaves the name at a place it was given back where the run has taken the cause away', () => {
    // The run has gone on and the two lines under the sign are gone from the stage: its words stand under it
    // for good, and the name stands over its shape, 16 px out. Given back the place 8 px out, which the words
    // took from it whenever they went back, it takes it and stays; the place it came from is not kept from it.
    const changed: Fault = { ...STOPPED, lines: COMPUTERS.lines.filter((line) => line.id !== 'Checkpoint' && line.id !== 'Cloud computers') }
    const paused = playedAndPaused(rested())
    let kept = draw(changed, paused.kept)
    const stopped = kept.stood.now
    for (let i = 0; i < 30; i++) kept = draw(changed, kept)
    kept = tried(changed, { kept, stopped })
    for (let i = 0; i < 8; i++) kept = draw(changed, kept)
    expect(kept.names.get('Cloud computers')).toMatchObject({ at: { place: 'over', out: 8 }, forced: false, bars: { left: [] } })
  })
})

/** One drawing more, `after` seconds on: its ground, where its names in hand stand once it is laid out, and how many lines it draws. */
const drawn = (stood: StageStood, ground: string, { hands = [], after = FRAME, lines = 2, printing = false }: { hands?: NamePut[]; after?: number; lines?: number; printing?: boolean } = {}): StageStood =>
  drawingLaidOut(drawingBegins(stood, ground, stood.now + after, printing), hands, lines)
const handAt = (place: NamePut['place']): NamePut => ({ id: 'h', place, box: box(0, 0, 10, 10), hand: true, near: true, line: null, forced: false })
const UNDER: NameSpot = { place: 'under', out: 0 }
const OVER: NameSpot = { place: 'over', out: 0 }
/** A name in hand, the ordinary name of a shape that wears a line, and the ordinary name of one that wears none. */
const IN_HAND = { hand: true, line: null }
const WEARS_A_LINE = { hand: false, line: { width: 78, height: 18 } }
const PLAIN = { hand: false, line: null }
const laidOut = (place: NamePut['place'], hand: boolean): NamePut => ({ id: 'a', place, box: box(0, 0, 10, 10), hand, near: true, line: null, forced: false })
/** The places a name has left once a drawing is laid out in which it no longer stands where it `had` stood. */
const leftAfter = (left: readonly NameSpot[], stood: StageStood, ask: { hand: boolean; line: { width: number; height: number } | null }, had: NameSpot | null, now: NamePut | null): readonly NameSpot[] =>
  barsAfter({ ...NO_BARS, left }, stood, ask, had, now, null).left

describe('whether the stage stands as it stood: only then has a name left its place by its own doing', () => {
  const after = (...grounds: string[]): StageStood => grounds.reduce((stood, ground) => drawn(stood, ground), STAGE_UNSEEN)
  /** A name that stood under its shape and shows no more: is that place kept from it? */
  const own = (stood: StageStood, ask: { hand: boolean; line: { width: number; height: number } | null }): boolean => leftAfter([], stood, ask, UNDER, null).length === 1

  it.each([
    ['a name in hand', IN_HAND],
    ['an ordinary name whose line hung under it', WEARS_A_LINE],
  ])('counts for %s from the second drawing in a row with the ground of the one before', (_whose, ask) => {
    expect(own(after('a'), ask)).toBe(false)
    expect(own(after('a', 'a'), ask)).toBe(false)
    expect(own(after('a', 'a', 'a'), ask)).toBe(true)
    expect(own(after('a', 'a', 'a', 'a'), ask)).toBe(true)
  })

  it.each([
    ['a name in hand', IN_HAND],
    ['an ordinary name whose line hung under it', WEARS_A_LINE],
  ])('begins anew for %s with every other ground', (_whose, ask) => {
    expect(own(after('a', 'a', 'a', 'b'), ask)).toBe(false)
    expect(own(after('a', 'a', 'a', 'b', 'b'), ask)).toBe(false)
    expect(own(after('a', 'a', 'a', 'b', 'b', 'b'), ask)).toBe(true)
  })

  it('never counts on the empty word: the camera moves, or a diagram opens', () => {
    expect(own(after('', '', '', ''), IN_HAND)).toBe(false)
    expect(own(after('', '', '', ''), WEARS_A_LINE)).toBe(false)
    expect(own(after('a', 'a', 'a', '', 'a', 'a'), IN_HAND)).toBe(false)
  })

  it('counts for an ordinary name only once the names in hand have stood as well: it gives way to them', () => {
    let stood = STAGE_UNSEEN
    for (let i = 0; i < 3; i++) stood = drawn(stood, 'a', { hands: [handAt('over')] })
    expect(own(stood, WEARS_A_LINE)).toBe(true)
    // A name in hand has left its place: the ground stands, and what an ordinary name stands among does not.
    stood = drawn(stood, 'a', { hands: [handAt('right')] })
    expect(own(stood, IN_HAND)).toBe(true)
    expect(own(stood, WEARS_A_LINE)).toBe(false)
    // Nor in the next drawing, one late; then it counts again.
    stood = drawn(stood, 'a', { hands: [handAt('right')] })
    expect(own(stood, WEARS_A_LINE)).toBe(false)
    stood = drawn(stood, 'a', { hands: [handAt('right')] })
    expect(own(stood, WEARS_A_LINE)).toBe(true)
  })
})

describe('the places a name has left, from one drawing to the next', () => {
  /** Three drawings with one ground and the same name in hand at one place: the stage stands as it stood. */
  const STILL = [0, 1, 2].reduce((stood) => drawn(stood, 'a', { hands: [handAt('over')] }), STAGE_UNSEEN)
  const CHANGED = drawn(STILL, 'b', { hands: [handAt('over')] })
  const HAND_MOVED = drawn(STILL, 'a', { hands: [handAt('right')] })

  it('gain every place a name in hand had once it stands elsewhere, while the stage stands as it stood', () => {
    expect(leftAfter([], STILL, IN_HAND, UNDER, laidOut('over', true))).toEqual([UNDER])
    expect(leftAfter([UNDER], STILL, IN_HAND, OVER, laidOut('right', true))).toEqual([UNDER, OVER])
  })

  it('gain the place under its shape that an ordinary name has left where its line hung under it, shown elsewhere or no more', () => {
    expect(leftAfter([], STILL, WEARS_A_LINE, UNDER, laidOut('over', false))).toEqual([UNDER])
    expect(leftAfter([], STILL, WEARS_A_LINE, UNDER, null)).toEqual([UNDER])
  })

  it('gain no other place of an ordinary name: there it moves nothing, so its going was never its own doing', () => {
    expect(leftAfter([], STILL, WEARS_A_LINE, OVER, laidOut('right', false))).toEqual([])
    expect(leftAfter([], STILL, WEARS_A_LINE, OVER, null)).toEqual([])
    expect(leftAfter([], STILL, PLAIN, UNDER, laidOut('over', false))).toEqual([])
    expect(leftAfter([], STILL, PLAIN, UNDER, null)).toEqual([])
  })

  it('gain nothing where the name stands as it stood, did not show, or the stage has changed', () => {
    expect(leftAfter([OVER], STILL, WEARS_A_LINE, UNDER, laidOut('under', false))).toEqual([OVER])
    expect(leftAfter([OVER], STILL, WEARS_A_LINE, null, laidOut('under', false))).toEqual([OVER])
    expect(leftAfter([OVER], CHANGED, WEARS_A_LINE, UNDER, laidOut('right', false))).toEqual([OVER])
    expect(leftAfter([OVER], CHANGED, IN_HAND, UNDER, laidOut('right', true))).toEqual([OVER])
    expect(leftAfter([OVER], CHANGED, WEARS_A_LINE, UNDER, null)).toEqual([OVER])
  })

  it('gain nothing for an ordinary name while a name in hand moves: it gave way, and goes back when that name has passed', () => {
    expect(leftAfter([], HAND_MOVED, WEARS_A_LINE, UNDER, laidOut('over', false))).toEqual([])
    expect(leftAfter([], HAND_MOVED, WEARS_A_LINE, UNDER, null)).toEqual([])
    // The name in hand itself is held: its going is its own doing.
    expect(leftAfter([], HAND_MOVED, IN_HAND, UNDER, laidOut('over', true))).toEqual([UNDER])
  })

  it('do not gain the place a name’s try began at, which it leaves for a place it was given back; they gain it once the name leaves it again', () => {
    const gone = barsAfter({ ...NO_BARS, triedFrom: OVER }, STILL, IN_HAND, OVER, laidOut('under', true), null)
    expect(gone).toMatchObject({ left: [], triedFrom: null })
    expect(barsAfter(gone, STILL, IN_HAND, OVER, laidOut('right', true), null).left).toEqual([OVER])
  })

  it('gain every other place a name leaves while it tries: its try began where it began', () => {
    expect(barsAfter({ ...NO_BARS, triedFrom: OVER }, STILL, IN_HAND, UNDER, laidOut('right', true), null)).toMatchObject({ left: [UNDER], triedFrom: OVER })
  })

  it('are dated from the first of them', () => {
    const first = barsAfter(NO_BARS, STILL, IN_HAND, UNDER, laidOut('over', true), null)
    expect(first.leftSince).toBe(STILL.now)
    const later = drawn(STILL, 'a', { hands: [handAt('over')] })
    expect(barsAfter(first, later, IN_HAND, OVER, laidOut('right', true), null)).toMatchObject({ left: [UNDER, OVER], leftSince: STILL.now })
  })
})

describe('when a name tries again the places it has left', () => {
  /** The stage has stood for three drawings, and in the third a name left the place under its shape. */
  const STILL = [0, 1, 2].reduce((stood) => drawn(stood, 'a', { hands: [handAt('over')] }), STAGE_UNSEEN)
  const held = (ask: { hand: boolean; line: { width: number; height: number } | null }): NameBars => barsAfter(NO_BARS, STILL, ask, UNDER, null, null)
  /** Its bars as a drawing begins: it shows nowhere, so its try begins at no place. */
  const begins = (bars: NameBars, stood: StageStood, ask: { hand: boolean; line: { width: number; height: number } | null }): NameBars => barsBefore(bars, stood, ask, null)
  const whose = [
    ['a name in hand', IN_HAND],
    ['an ordinary name', WEARS_A_LINE],
  ] as const

  it.each(whose)('never, for %s, while nothing it is laid out among has changed since', (_whose, ask) => {
    let stood = STILL
    for (const after of [FRAME, FRAME, 5, 60]) {
      stood = drawingBegins(drawn(stood, 'a', { hands: [handAt('over')], after }), 'a', stood.now + after + FRAME, false)
      expect(triesAgainAt(held(ask), stood, ask)).toBeNull()
      expect(begins(held(ask), stood, ask).left).toEqual([UNDER])
    }
  })

  it.each(whose)('for %s a second after the ground last changed, and not while it goes on changing', (_whose, ask) => {
    let stood = STILL
    // A run plays: another ground every tenth of a second, for three seconds.
    for (let i = 0; i < 30; i++) {
      stood = drawn(stood, `b${i}`, { hands: [handAt('over')], after: 0.1 })
      expect(triesAgainAt(held(ask), stood, ask)).toBeCloseTo(stood.now + PRINT_RESTS, 6)
      expect(begins(held(ask), drawingBegins(stood, `b${i}`, stood.now + FRAME, false), ask).left).toEqual([UNDER])
    }
    // It stops: the drawings that come within the second change nothing; the first one after it gives the place back.
    const stopped = stood.now
    stood = drawn(stood, 'b29', { hands: [handAt('over')], after: 0.5 })
    expect(begins(held(ask), drawingBegins(stood, 'b29', stopped + 0.99, false), ask).left).toEqual([UNDER])
    expect(begins(held(ask), drawingBegins(stood, 'b29', stopped + PRINT_RESTS, false), ask).left).toEqual([])
  })

  it.each(whose)('never, for %s, while a run plays, though it prints nothing new for seconds; then a second after it has stopped', (_whose, ask) => {
    let stood = STILL
    for (let i = 0; i < 180; i++) {
      stood = drawn(stood, 'a', { hands: [handAt('over')], printing: true })
      expect(begins(held(ask), drawingBegins(stood, 'a', stood.now + FRAME, true), ask).left).toEqual([UNDER])
    }
    const stopped = stood.now
    expect(triesAgainAt(held(ask), stood, ask)).toBeCloseTo(stopped + PRINT_RESTS, 6)
    expect(begins(held(ask), drawingBegins(stood, 'a', stopped + 0.99, false), ask).left).toEqual([UNDER])
    expect(begins(held(ask), drawingBegins(stood, 'a', stopped + PRINT_RESTS, false), ask).left).toEqual([])
  })

  it('for an ordinary name a second after a name in hand last moved; a name in hand is not asked about the others', () => {
    const moved = drawn(STILL, 'a', { hands: [handAt('right')], after: 0.1 })
    expect(triesAgainAt(held(WEARS_A_LINE), moved, WEARS_A_LINE)).toBeCloseTo(moved.now + PRINT_RESTS, 6)
    expect(triesAgainAt(held(IN_HAND), moved, IN_HAND)).toBeNull()
    expect(begins(held(WEARS_A_LINE), drawingBegins(moved, 'a', moved.now + PRINT_RESTS, false), WEARS_A_LINE).left).toEqual([])
    expect(begins(held(IN_HAND), drawingBegins(moved, 'a', moved.now + PRINT_RESTS, false), IN_HAND).left).toEqual([UNDER])
  })

  it('notes where the name stands as it is given them back: the place its try begins at', () => {
    const changed = drawn(STILL, 'b', { hands: [handAt('over')] })
    const stands: NameSpot = { place: 'right', out: 0 }
    expect(barsBefore(held(IN_HAND), drawingBegins(changed, 'b', changed.now + 0.99, false), IN_HAND, stands).triedFrom).toBeNull()
    expect(barsBefore(held(IN_HAND), drawingBegins(changed, 'b', changed.now + PRINT_RESTS, false), IN_HAND, stands)).toMatchObject({ left: [], triedFrom: stands })
  })

  it('never for a name that has left no place', () => {
    const changed = drawn(STILL, 'b', { hands: [handAt('over')] })
    expect(triesAgainAt(NO_BARS, changed, IN_HAND)).toBeNull()
    expect(begins(NO_BARS, drawingBegins(changed, 'b', changed.now + 5, false), IN_HAND)).toBe(NO_BARS)
  })
})

describe('the places a line as drawn took a name from', () => {
  const STILL = [0, 1, 2].reduce((stood) => drawn(stood, 'a'), STAGE_UNSEEN)

  it('gain the place of the drawing in hand, once', () => {
    const taken = barsAfter(NO_BARS, STILL, PLAIN, OVER, null, 'over')
    expect(taken).toMatchObject({ byLines: [OVER], left: [] })
    expect(barsAfter(taken, STILL, PLAIN, null, null, 'over').byLines).toEqual([OVER])
    expect(barsAfter(taken, STILL, PLAIN, null, null, 'right').byLines).toEqual([OVER, { place: 'right', out: 0 }])
    expect(barsAfter(taken, STILL, PLAIN, null, null, null)).toBe(taken)
  })

  it('are given back when a line comes or goes, and the places the name has left are not', () => {
    const both: NameBars = { ...NO_BARS, left: [UNDER], leftSince: STILL.now, byLines: [OVER] }
    expect(barsAsLinesStand(both, drawn(STILL, 'a', { lines: 2 }))).toBe(both)
    expect(barsAsLinesStand(both, drawn(STILL, 'a', { lines: 3 }))).toEqual({ ...both, byLines: [] })
    expect(barsAsLinesStand(both, drawn(STILL, 'a', { lines: 1 }))).toMatchObject({ left: [UNDER], byLines: [] })
  })

  it('are handed to the layout with the places the name has left, as the places it does not try', () => {
    expect(barredPlaces(NO_BARS)).toEqual([])
    expect(barredPlaces({ ...NO_BARS, left: [UNDER] })).toEqual([UNDER])
    expect(barredPlaces({ ...NO_BARS, byLines: [OVER] })).toEqual([OVER])
    expect(barredPlaces({ ...NO_BARS, left: [UNDER], byLines: [OVER] })).toEqual([OVER, UNDER])
  })
})

describe('what a drawing’s names are laid out among (the ground)', () => {
  const NAME = REVIEW.names[0]
  const stage = (more: Partial<NameStage> = {}): NameStage => ({ frame: REVIEW.frame, before: REVIEW.before, signs: [{ x: 293, y: 244, reach: 11.5, text: box(306, 235, 115, 18) }], piles: REVIEW.piles, tabs: [], lines: [{ id: 'New ticket', box: box(166, 230, 63, 18) }], shapes: REVIEW.shapes, ...more })
  const ground = nameGround([NAME], stage())

  it('is the same while only the side of a sign’s words has changed, or where a name stood', () => {
    expect(nameGround([NAME], stage({ signs: [{ x: 293, y: 244, reach: 11.5, text: box(166, 235, 115, 18) }] }))).toBe(ground)
    expect(nameGround([{ ...NAME, was: 'left', barred: [{ place: 'right', out: 24 }] }], stage())).toBe(ground)
  })

  it.each<[string, Partial<NameStage>]>([
    ['a card of the interface has moved', { before: [box(12, 12, 300, 443.7)] }],
    ['a sign stands elsewhere', { signs: [{ x: 300, y: 244, reach: 11.5, text: box(306, 235, 115, 18) }] }],
    ['a sign’s words are longer', { signs: [{ x: 293, y: 244, reach: 11.5, text: box(306, 235, 121, 18) }] }],
    ['a piece of work has come to rest', { piles: [...REVIEW.piles, box(320, 220, 9, 9)] }],
    ['a line hangs elsewhere by its own sums', { lines: [{ id: 'New ticket', box: box(166, 232, 63, 18) }] }],
    ['a shape is seen elsewhere', { shapes: [REVIEW.shapes[0], REVIEW.shapes[1], { id: 'Pull request', box: box(341, 248.5, 68.7, 38) }] }],
    ['the frame is another', { frame: { width: 932, height: 600 } }],
  ])('is another once %s', (_what, more) => {
    expect(nameGround([NAME], stage(more))).not.toBe(ground)
  })

  it('is another once a name comes into hand or goes out of it, or is measured anew', () => {
    expect(nameGround([{ ...NAME, hand: false }], stage())).not.toBe(ground)
    expect(nameGround([{ ...NAME, width: 64 }], stage())).not.toBe(ground)
    expect(nameGround([NAME, { ...NAME, id: 'New ticket', hand: false }], stage())).not.toBe(ground)
  })

  it('is another once the ring round a lit shape pushes the shape’s name out, and at every step of the ring’s coming', () => {
    const ringed = nameGround([{ ...NAME, clear: 15.6 }], stage())
    expect(ringed).not.toBe(ground)
    expect(nameGround([{ ...NAME, clear: 7.8 }], stage())).not.toBe(ringed)
    // No ring is no ring, however it is said.
    expect(nameGround([{ ...NAME, clear: undefined }], stage())).toBe(ground)
  })
})

describe('the place a name has left from one drawing to the next', () => {
  const put = (place: NamePut['place'], out?: number, forced = false): NamePut => ({ id: 'a', place, box: box(0, 0, 10, 10), hand: true, near: true, line: null, forced, ...(out ? { out } : {}) })

  it('is where it stood, with how far out, once it stands elsewhere', () => {
    expect(placeLeft({ place: 'right', out: 24 }, put('left', 0, true))).toEqual({ place: 'right', out: 24 })
    expect(placeLeft({ place: 'right', out: 24 }, put('right', 20))).toEqual({ place: 'right', out: 24 })
    expect(placeLeft({ place: 'over', out: 0 }, put('over', 8))).toEqual({ place: 'over', out: 0 })
    // A place it was drawn at all the same is a place it has left, too.
    expect(placeLeft({ place: 'left', out: 0 }, put('right', 24))).toEqual({ place: 'left', out: 0 })
  })

  it('is where it stood once it shows no more', () => {
    expect(placeLeft({ place: 'under', out: 0 }, null)).toEqual({ place: 'under', out: 0 })
  })

  it('is none where it stands as it stood or did not show', () => {
    expect(placeLeft({ place: 'right', out: 24 }, put('right', 24))).toBeNull()
    expect(placeLeft({ place: 'over', out: 0 }, put('over'))).toBeNull()
    // Drawn there all the same, then free there (what lay on it has gone): it has not left.
    expect(placeLeft({ place: 'left', out: 0 }, put('left', 0, false))).toBeNull()
    expect(placeLeft(null, put('right', 24))).toBeNull()
    expect(placeLeft(null, null)).toBeNull()
  })
})
