import { describe, expect, it } from 'vitest'
import type { TraceRow } from '../../../../factory/observe/trace'
import type { WorkRow } from '../../../../factory/observe/work'
import { barAxis, barScale, BARS_INSET, CAP, DIAMOND, GLYPH_FROM, layoutBars, MIN_BAR, valueAt, xOf } from './layout'
import type { BarLayoutOptions, BarPiece } from './layout'

/**
 * The table "Bars" of docs/design/ai-factory-observe.md, 3.4, line by line, on rows written by hand: by time
 * and by cost, at zoom 1 and zoomed. The column is 1012 px wide wherever a round number helps: 4 px and 8 px
 * are kept clear at its ends, so 1000 px are the axis.
 */

const WIDE = 1000 + BARS_INSET.left + BARS_INSET.right
const LEFT = BARS_INSET.left

function row(over: Partial<TraceRow> = {}): TraceRow {
  return {
    id: 'v1:n1:1',
    type: 'visit',
    parent: 'c1',
    children: [],
    depth: 1,
    case: 1,
    item: 1,
    station: 'n1',
    cameBy: null,
    lap: 1,
    call: false,
    kind: 'request',
    title: 'A shape',
    name: 'run A shape',
    start: 0,
    end: 0,
    segments: [],
    waited: 0,
    held: 0,
    worked: 0,
    cost: 0,
    tokens: 0,
    costAll: 0,
    tokensAll: 0,
    recorded: false,
    spans: [],
    ...over,
  }
}

/** The piece of work's own row: with it listed first, the axis goes from 0 to `end` seconds. */
function whole(end: number, over: Partial<TraceRow> = {}): TraceRow {
  return row({ id: 'c1', type: 'work', parent: null, depth: 0, station: null, title: 'Request 1', start: 0, end, ...over })
}

function piece(over: Partial<WorkRow> = {}): WorkRow {
  return {
    case: 1,
    number: 1,
    name: 'Request 1',
    kind: 'request',
    fate: 'done',
    outcome: 'done',
    endedAt: 'n9',
    born: 0,
    ended: 0,
    took: 0,
    waited: 0,
    cost: 0,
    tokens: 0,
    laps: 0,
    touches: 0,
    calls: 0,
    has: { failure: false, wait: false, person: false, call: false, memory: false },
    segments: [],
    ...over,
  }
}

const TIME: BarLayoutOptions = { bars: 'time', zoom: 1, offset: 0, width: WIDE, ended: 1000 }
const COST: BarLayoutOptions = { bars: 'cost', zoom: 1, offset: 0, width: WIDE, ended: 1000 }

/** The pieces of the second row: the first is the piece of work, which gives the axis its length. */
function second(rows: TraceRow[], opts: BarLayoutOptions = TIME): { pieces: BarPiece[]; cap: { x: number; tone: string } | null } {
  return layoutBars(rows, opts).rows[1]
}

describe('layoutBars by time, at zoom 1', () => {
  it('fits everything listed into the width, with room kept clear at both ends', () => {
    const layout = layoutBars([whole(1000)], TIME)
    expect(layout).toMatchObject({ measure: 'time', lo: 0, hi: 1000, zoom: 1, offset: 0, scale: 1, x0: LEFT, first: 0 })
    expect(xOf(layout, 0)).toBe(LEFT)
    expect(xOf(layout, 1000)).toBe(WIDE - BARS_INSET.right)
    expect(valueAt(layout, xOf(layout, 437))).toBeCloseTo(437, 9)
  })

  it('working: a bar where the time is', () => {
    const { pieces } = second([whole(1000), row({ start: 100, end: 300, segments: [{ kind: 'work', start: 100, end: 300 }] })])
    expect(pieces).toEqual([{ kind: 'work', x: LEFT + 100, w: 200 }])
  })

  it('working with a call out: that stretch is a piece of its own', () => {
    const { pieces } = second([
      whole(1000),
      row({
        start: 100,
        end: 300,
        segments: [
          { kind: 'work', start: 100, end: 150 },
          { kind: 'out', start: 150, end: 250 },
          { kind: 'work', start: 250, end: 300 },
        ],
      }),
    ])
    expect(pieces).toEqual([
      { kind: 'work', x: LEFT + 100, w: 50 },
      { kind: 'out', x: LEFT + 150, w: 100 },
      { kind: 'work', x: LEFT + 250, w: 50 },
    ])
  })

  it('in line: the wait before the work', () => {
    const { pieces } = second([
      whole(1000),
      row({
        start: 100,
        end: 300,
        segments: [
          { kind: 'wait', start: 100, end: 200 },
          { kind: 'work', start: 200, end: 300 },
        ],
      }),
    ])
    expect(pieces).toEqual([
      { kind: 'wait', x: LEFT + 100, w: 100 },
      { kind: 'work', x: LEFT + 200, w: 100 },
    ])
  })

  it('held: a piece that carries its reason, and is wide enough here for its glyph', () => {
    const { pieces } = second([
      whole(1000),
      row({
        start: 100,
        end: 900,
        segments: [
          { kind: 'work', start: 100, end: 120 },
          { kind: 'hold', start: 120, end: 880, reason: 'answer' },
          { kind: 'work', start: 880, end: 900 },
        ],
      }),
    ])
    expect(pieces[1]).toEqual({ kind: 'hold', x: LEFT + 120, w: 760, reason: 'answer' })
    expect(pieces[1].w).toBeGreaterThanOrEqual(GLYPH_FROM)
    // A reason is said of what is held and of nothing else.
    expect(pieces[0]).not.toHaveProperty('reason')
  })

  it('no time at all: a diamond, centred on the moment', () => {
    const none = second([whole(1000), row({ start: 500, end: 500 })])
    expect(none.pieces).toEqual([{ kind: 'none', x: LEFT + 500, w: DIAMOND }])
    // The same for a visit that left a wait of no length (a waiting place that passed the work on at once).
    const passed = second([whole(1000), row({ start: 500, end: 500, segments: [{ kind: 'wait', start: 500, end: 500 }] })])
    expect(passed.pieces).toEqual([{ kind: 'none', x: LEFT + 500, w: DIAMOND }])
  })

  it('anything shorter than 2 px is 2 px wide', () => {
    const { pieces } = second([whole(1000), row({ start: 100, end: 100.4, segments: [{ kind: 'work', start: 100, end: 100.4 }] })])
    expect(pieces).toEqual([{ kind: 'work', x: LEFT + 100, w: MIN_BAR }])
  })

  it('a shape with a diagram inside: one bracket over the whole stay, whatever happened inside', () => {
    const { pieces } = second([
      whole(1000),
      row({
        id: 'd1:n1:1',
        type: 'inside',
        start: 100,
        end: 400,
        segments: [
          { kind: 'work', start: 100, end: 200 },
          { kind: 'wait', start: 200, end: 400 },
        ],
      }),
    ])
    expect(pieces).toEqual([{ kind: 'inside', x: LEFT + 100, w: 300 }])
  })

  it('the piece of work in its own trace is a bracket over all of it', () => {
    const layout = layoutBars([whole(1000, { segments: [{ kind: 'work', start: 0, end: 1000 }] })], TIME)
    expect(layout.rows[0].pieces).toEqual([{ kind: 'inside', x: LEFT, w: 1000 }])
  })

  it('how it ended: a cap after the right end in the tone of the outcome, none for plain', () => {
    const ended = (outcome: string | undefined) =>
      second([whole(1000), row({ start: 100, end: 300, outcome, segments: [{ kind: 'work', start: 100, end: 300 }] })]).cap
    expect(ended('passed')).toEqual({ x: LEFT + 300, tone: 'good' })
    expect(ended('changed')).toEqual({ x: LEFT + 300, tone: 'warn' })
    expect(ended('failed')).toEqual({ x: LEFT + 300, tone: 'bad' })
    expect(ended('dropped')).toBeNull()
    expect(ended('filed under B')).toBeNull()
    // A visit the run stopped in the middle of has not ended.
    expect(ended(undefined)).toBeNull()
    expect(CAP).toBe(3)
  })

  it('a cap stands after a diamond and after a bracket too', () => {
    expect(second([whole(1000), row({ start: 500, end: 500, outcome: 'done' })]).cap).toEqual({ x: LEFT + 500 + DIAMOND / 2, tone: 'good' })
    expect(second([whole(1000), row({ type: 'inside', start: 100, end: 400, outcome: 'failed' })]).cap).toEqual({ x: LEFT + 400, tone: 'bad' })
  })

  it('a fold: all its calls on one line, each its own bar, and the cap of the worst of them', () => {
    const fold = second([
      whole(1000),
      row({
        id: 'f1',
        type: 'fold',
        call: true,
        kind: 'model-call',
        start: 100,
        end: 700,
        count: 3,
        outcomes: { done: 2, failed: 1 },
        segments: [
          { kind: 'work', start: 100, end: 150 },
          { kind: 'work', start: 300, end: 380 },
          { kind: 'wait', start: 600, end: 620 },
          { kind: 'work', start: 620, end: 700 },
        ],
      }),
    ])
    expect(fold.pieces).toEqual([
      { kind: 'work', x: LEFT + 100, w: 50 },
      { kind: 'work', x: LEFT + 300, w: 80 },
      { kind: 'wait', x: LEFT + 600, w: 20 },
      { kind: 'work', x: LEFT + 620, w: 80 },
    ])
    expect(fold.cap).toEqual({ x: LEFT + 700, tone: 'bad' })
  })

  it('a fold of calls that took no time: a diamond for each moment, one where two share a pixel, none under a bar', () => {
    const fold = second([
      whole(1000),
      row({
        type: 'fold',
        start: 100,
        end: 400,
        segments: [
          { kind: 'work', start: 100, end: 100 },
          { kind: 'work', start: 100.2, end: 100.2 },
          { kind: 'work', start: 200, end: 300 },
          { kind: 'work', start: 250, end: 250 },
          { kind: 'work', start: 400, end: 400 },
        ],
      }),
    ])
    expect(fold.pieces).toEqual([
      { kind: 'work', x: LEFT + 200, w: 100 },
      { kind: 'none', x: LEFT + 100, w: DIAMOND },
      { kind: 'none', x: LEFT + 400, w: DIAMOND },
    ])
  })

  it('a row keeps the kind of its work, which is its colour', () => {
    const layout = layoutBars([whole(1000, { kind: 'pull-request' }), row({ kind: 'model-call', start: 1, end: 2 })], TIME)
    expect(layout.rows.map((r) => r.kind)).toEqual(['pull-request', 'model-call'])
  })
})

describe('layoutBars by time, the list of all work', () => {
  const list = [
    piece({
      case: 1,
      born: 0,
      ended: 400,
      fate: 'failed',
      outcome: 'failed',
      segments: [
        { kind: 'work', start: 0, end: 100 },
        { kind: 'wait', start: 100, end: 300 },
        { kind: 'work', start: 300, end: 400 },
      ],
    }),
    piece({ case: 2, number: 2, born: 200, ended: null, fate: 'open', outcome: '', segments: [{ kind: 'work', start: 200, end: 650 }] }),
    piece({ case: 3, number: 3, born: 500, ended: 500, fate: 'done', outcome: 'done' }),
  ]

  it('each piece of work is its own strip, from entering to its end', () => {
    const layout = layoutBars(list, TIME)
    expect(layout.rows[0].pieces).toEqual([
      { kind: 'work', x: LEFT, w: 100 },
      { kind: 'wait', x: LEFT + 100, w: 200 },
      { kind: 'work', x: LEFT + 300, w: 100 },
    ])
    expect(layout.rows[1].pieces).toEqual([{ kind: 'work', x: LEFT + 200, w: 450 }])
    expect(layout.rows[2].pieces).toEqual([{ kind: 'none', x: LEFT + 500, w: DIAMOND }])
  })

  it('a failed one has a red cap, a done one a green one, one that is still open none', () => {
    const layout = layoutBars(list, TIME)
    expect(layout.rows.map((r) => r.cap?.tone ?? null)).toEqual(['bad', null, 'good'])
  })

  it('a piece of work that is still open reaches to the end of the run', () => {
    const layout = layoutBars(list, TIME)
    expect(layout.hi).toBe(1000)
    expect([...barAxis(list, 'time', 1000).at.slice(2, 4)]).toEqual([200, 1000])
  })
})

describe('layoutBars by time, zoomed', () => {
  const rows = [
    whole(1000),
    row({ id: 'a', start: 100, end: 200, outcome: 'done', segments: [{ kind: 'work', start: 100, end: 200 }] }),
    row({ id: 'b', start: 240, end: 760, outcome: 'done', segments: [{ kind: 'hold', start: 240, end: 760, reason: 'hours' }] }),
    row({ id: 'c', start: 300, end: 300, outcome: 'done' }),
    row({ id: 'd', start: 900, end: 950, outcome: 'failed', segments: [{ kind: 'work', start: 900, end: 950 }] }),
  ]
  // Four times closer, a quarter of the way along: 250 s to 500 s fill the 1000 px.
  const zoomed: BarLayoutOptions = { ...TIME, zoom: 4, offset: 250 }

  it('is the same axis, four times as long and moved along', () => {
    const layout = layoutBars(rows, zoomed)
    expect(layout).toMatchObject({ zoom: 4, offset: 250, scale: 4 })
    expect(xOf(layout, 250)).toBe(LEFT)
    expect(xOf(layout, 500)).toBe(LEFT + 1000)
  })

  it('leaves out what is not in view, with its cap', () => {
    const layout = layoutBars(rows, zoomed)
    expect(layout.rows[1]).toMatchObject({ pieces: [], cap: null })
    expect(layout.rows[4]).toMatchObject({ pieces: [], cap: null })
  })

  it('cuts a bar that runs off the edges a little way past them', () => {
    const [held] = layoutBars(rows, zoomed).rows[2].pieces
    expect(held.kind).toBe('hold')
    expect(held.reason).toBe('hours')
    expect(held.x).toBeLessThan(0)
    expect(held.x).toBeGreaterThanOrEqual(-32)
    expect(held.x + held.w).toBeGreaterThan(WIDE)
    expect(held.x + held.w).toBeLessThanOrEqual(WIDE + 32)
  })

  it('puts what is in view where its time is', () => {
    const layout = layoutBars(rows, zoomed)
    expect(layout.rows[3].pieces).toEqual([{ kind: 'none', x: LEFT + 200, w: DIAMOND }])
    expect(layout.rows[3].cap).toEqual({ x: LEFT + 200 + DIAMOND / 2, tone: 'good' })
  })

  it('never shows less than everything, and never past either end', () => {
    expect(layoutBars(rows, { ...TIME, zoom: 0.25 })).toMatchObject({ zoom: 1, offset: 0 })
    expect(layoutBars(rows, { ...TIME, zoom: 4, offset: 5000 })).toMatchObject({ zoom: 4, offset: 750 })
    expect(layoutBars(rows, { ...TIME, zoom: 4, offset: -90 })).toMatchObject({ zoom: 4, offset: 0 })
    expect(layoutBars(rows, { ...TIME, zoom: Number.NaN, offset: Number.NaN })).toMatchObject({ zoom: 1, offset: 0 })
  })

  it('lays out the rows in view only when it is told which they are', () => {
    const layout = layoutBars(rows, { ...zoomed, first: 2, count: 2 })
    expect(layout.first).toBe(2)
    expect(layout.rows).toHaveLength(2)
    expect(layout.rows[1].pieces).toEqual([{ kind: 'none', x: LEFT + 200, w: DIAMOND }])
    // The axis is still that of everything listed.
    expect(layout).toMatchObject({ lo: 0, hi: 1000 })
    expect(layoutBars(rows, { ...zoomed, first: 0, count: 0 }).rows).toHaveLength(0)
    expect(layoutBars(rows, { ...zoomed, first: 4, count: 99 }).rows).toHaveLength(1)
  })
})

describe('layoutBars by cost', () => {
  // 3.4 f: the piece of work, three visits that cost something, and what is under the first of them.
  const trace = [
    whole(2400, { cost: 0, costAll: 0.75, outcome: 'done' }),
    row({ id: 'chief', type: 'inside', depth: 1, start: 1, end: 121, cost: 0, costAll: 0.21, outcome: 'done' }),
    row({ id: 'loop', depth: 2, start: 2, end: 42, cost: 0.06, costAll: 0.09, outcome: 'done' }),
    row({ id: 'model', depth: 3, call: true, kind: 'model-call', start: 20, end: 28, cost: 0.03, costAll: 0.03, outcome: 'done' }),
    row({ id: 'handoff', depth: 2, start: 100, end: 118, cost: 0.06, costAll: 0.06, outcome: 'done' }),
    row({ id: 'orchestrator', depth: 1, start: 121, end: 241, cost: 0.24, costAll: 0.24, outcome: 'failed' }),
    row({ id: 'coding', depth: 1, start: 300, end: 480, cost: 0.3, costAll: 0.3 }),
  ]
  const perDollar = 1000 / 0.75

  it('the axis is money: from nothing to all that was spent', () => {
    const layout = layoutBars(trace, COST)
    expect(layout).toMatchObject({ measure: 'cost', lo: 0, zoom: 1, offset: 0 })
    expect(layout.hi).toBeCloseTo(0.75, 9)
    expect(layout.scale).toBeCloseTo(perDollar, 6)
  })

  it('each bar begins where what was spent before it ends, and a row spans the bars under it', () => {
    const at = [...barAxis(trace, 'cost', 2400).at].map((value) => Math.round(value * 100) / 100)
    expect(at).toEqual([
      // The piece of work: all of it.
      0, 0.75,
      // Chief of staff, and under it Agent loop (with its model call) and then Handoff, from its left edge.
      0, 0.21,
      0, 0.09,
      0, 0.03,
      0.09, 0.15,
      // Orchestrator begins where Chief of staff ends, Coding agent where Orchestrator does.
      0.21, 0.45,
      0.45, 0.75,
    ])
  })

  it('draws one solid bar a row, in pixels, with the cap of how it ended', () => {
    const layout = layoutBars(trace, COST)
    const [orchestrator] = layout.rows[5].pieces
    expect(orchestrator.kind).toBe('work')
    expect(orchestrator.x).toBeCloseTo(LEFT + 0.21 * perDollar, 6)
    expect(orchestrator.w).toBeCloseTo(0.24 * perDollar, 6)
    expect(layout.rows[5].cap?.tone).toBe('bad')
    expect(layout.rows[5].cap?.x).toBeCloseTo(LEFT + 0.45 * perDollar, 6)
    // A shape with a diagram inside is a bar here like any other: the axis is not its stay.
    expect(layout.rows[1].pieces[0].kind).toBe('work')
    // Not ended: no cap.
    expect(layout.rows[6].cap).toBeNull()
    expect(layout.rows[6].pieces[0].x + layout.rows[6].pieces[0].w).toBeCloseTo(WIDE - BARS_INSET.right, 6)
  })

  it('a row that cost nothing draws nothing', () => {
    const layout = layoutBars([whole(100, { costAll: 0.5 }), row({ depth: 1, start: 0, end: 50, costAll: 0 }), row({ depth: 1, costAll: 0.5 })], COST)
    expect(layout.rows[1]).toMatchObject({ pieces: [], cap: null })
    expect(layout.rows[2].pieces[0].x).toBeCloseTo(LEFT, 9)
  })

  it('zoomed: the same sums, twice as long and moved along', () => {
    const layout = layoutBars(trace, { ...COST, zoom: 2, offset: 0.25 })
    expect(layout.scale).toBeCloseTo(perDollar * 2, 6)
    expect(xOf(layout, 0.25)).toBeCloseTo(LEFT, 6)
    // Orchestrator ($0.21 to $0.45) begins off the left edge and ends in view.
    const [orchestrator] = layout.rows[5].pieces
    expect(orchestrator.x).toBeLessThan(0)
    expect(orchestrator.x + orchestrator.w).toBeCloseTo(LEFT + 0.2 * perDollar * 2, 6)
    // Agent loop ($0 to $0.09) is not in view.
    expect(layout.rows[2].pieces).toEqual([])
  })

  it('the list of all work: the pieces of work lie end to end', () => {
    const list = [piece({ cost: 2 }), piece({ case: 2, cost: 0 }), piece({ case: 3, cost: 6, fate: 'failed', outcome: 'failed' })]
    const layout = layoutBars(list, COST)
    expect(layout.hi).toBe(8)
    expect(layout.rows[0].pieces).toEqual([{ kind: 'work', x: LEFT, w: 250 }])
    expect(layout.rows[1].pieces).toEqual([])
    expect(layout.rows[2].pieces).toEqual([{ kind: 'work', x: LEFT + 250, w: 750 }])
    expect(layout.rows[2].cap).toEqual({ x: LEFT + 1000, tone: 'bad' })
  })
})

describe('the ticks', () => {
  const NARROW = 400 + BARS_INSET.left + BARS_INSET.right
  const nine = { day: 0, hour: 9 }
  const labels = (rows: Parameters<typeof layoutBars>[0], opts: BarLayoutOptions) => layoutBars(rows, opts).ticks.map((tick) => tick.label)

  it('by time: clock times at round steps (3.4 a)', () => {
    const layout = layoutBars([whole(2400)], { ...TIME, width: NARROW, ended: 2400, clock: nine })
    expect(layout.ticks.map((tick) => tick.label)).toEqual(['09:00', '09:10', '09:20', '09:30', '09:40'])
    expect(layout.ticks.map((tick) => Math.round(tick.x))).toEqual([4, 104, 204, 304, 404])
    expect(layout.step).toBe(600)
  })

  it('zoomed to two minutes: seconds (3.4 b)', () => {
    expect(labels([whole(2400)], { ...TIME, width: NARROW, ended: 2400, clock: nine, zoom: 20, offset: 1 })).toEqual([
      '09:00:00',
      '09:00:30',
      '09:01:00',
      '09:01:30',
      '09:02:00',
    ])
  })

  it('closer than a second: as many decimals as the step needs', () => {
    const ticks = labels([whole(2400)], { ...TIME, width: NARROW, ended: 2400, clock: nine, zoom: 4800, offset: 12 })
    expect(ticks).toEqual(['09:00:12.0', '09:00:12.2', '09:00:12.4'])
  })

  it('round on the clock, not on the run: a run that starts at a quarter past is ticked on the hour and the half hour', () => {
    const layout = layoutBars([whole(7200)], { ...TIME, width: NARROW, ended: 7200, clock: { day: 0, hour: 9.25 } })
    expect(layout.ticks.map((tick) => tick.label)).toEqual(['09:30', '10:00', '10:30', '11:00'])
    // 09:30 is a quarter of an hour into the run.
    expect(layout.ticks[0].value).toBe(900)
  })

  it('a run longer than a week: a tick says its week where the week is new, and from a step of a week on every tick does', () => {
    const DAY = 86_400
    const wide = 684 + BARS_INSET.left + BARS_INSET.right
    const of = (days: number, width = wide) => labels([whole(days * DAY)], { ...TIME, width, ended: days * DAY, clock: nine })
    // Steps of two days: the weekday, and the week on the first tick and where it is new.
    expect(of(8)).toEqual(['Wed, week 1', 'Fri', 'Sun', 'Tue, week 2'])
    expect(of(14)).toEqual(['Wed, week 1', 'Fri', 'Sun', 'Tue, week 2', 'Thu', 'Sat', 'Mon, week 3'])
    // Steps of a week and more: every tick is a Monday, and says which.
    expect(of(14, NARROW)).toEqual(['Week 2', 'Week 3'])
    expect(of(30)).toEqual(['Week 2', 'Week 3', 'Week 4', 'Week 5'])
    for (const days of [30, 90, 366]) {
      for (const width of [wide, NARROW]) {
        const said = of(days, width)
        expect(said.length).toBeGreaterThan(1)
        expect(new Set(said).size).toBe(said.length)
        for (const label of said) expect(label).toMatch(/^Week \d+$/)
      }
    }
    // A week or less has no week to say: five days are their weekdays.
    expect(of(5)).toEqual(['Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
  })

  it('a run longer than a week, zoomed to hours: the Monday that begins a week says the week', () => {
    const DAY = 86_400
    // Fourteen days from Monday 09:00, zoomed to the weekend of the first week and the Monday after it.
    const said = labels([whole(14 * DAY)], { ...TIME, width: 684 + BARS_INSET.left + BARS_INSET.right, ended: 14 * DAY, clock: nine, zoom: 7, offset: 5.2 * DAY })
    expect(said).toContain('Mon, week 2')
    expect(said).toContain('Sun')
    expect(said.filter((label) => label.includes('week'))).toEqual(['Mon, week 2'])
  })

  it('a run that ends on the stroke of midnight says the new day there', () => {
    expect(labels([whole(7200)], { ...TIME, width: NARROW, ended: 7200, clock: { day: 6, hour: 22 } })).toEqual(['Sun 22:00', '22:30', '23:00', '23:30', 'Mon'])
  })

  it('over a weekend: days (3.4 e)', () => {
    const friday = { day: 4, hour: 18 }
    const days = 2.6 * 86_400
    expect(labels([whole(days)], { ...TIME, width: NARROW, ended: days, clock: friday })).toEqual(['Sat', 'Sun', 'Mon'])
    // With more room: the hours between, the day where it is new, and on the first tick.
    expect(labels([whole(days)], { ...TIME, ended: days, clock: friday })).toEqual([
      'Fri 18:00',
      'Sat',
      '06:00',
      '12:00',
      '18:00',
      'Sun',
      '06:00',
      '12:00',
      '18:00',
      'Mon',
      '06:00',
    ])
  })

  it('without a clock the run starts on Monday at 09:00, where the engine works such a run out from', () => {
    const none = layoutBars([whole(2400)], { ...TIME, width: NARROW, ended: 2400 })
    expect(none.ticks.map((tick) => tick.label)).toEqual(['09:00', '09:10', '09:20', '09:30', '09:40'])
    // To the pixel and the word what a clock that says Monday, 09:00 gives: one reading of "no hour", not two.
    expect(none.ticks).toEqual(layoutBars([whole(2400)], { ...TIME, width: NARROW, ended: 2400, clock: nine }).ticks)
    // The one tick of a run of no time says the same hour.
    expect(labels([whole(0, { outcome: 'done' })], { ...TIME, ended: 0 })).toEqual(['09:00'])
    // A clock that names its hour is read as it says, midnight too.
    expect(labels([whole(2400)], { ...TIME, width: NARROW, ended: 2400, clock: { day: 0, hour: 0 } })).toEqual(['00:00', '00:10', '00:20', '00:30', '00:40'])
  })

  it('by cost: dollars at round steps (3.4 f)', () => {
    const layout = layoutBars([whole(2400, { costAll: 0.75 })], { ...COST, width: NARROW })
    expect(layout.ticks.map((tick) => tick.label)).toEqual(['$0', '$0.20', '$0.40', '$0.60'])
    expect(layout.step).toBeCloseTo(0.2, 9)
    expect(layout.ticks[1].x).toBeCloseTo(LEFT + (0.2 * 400) / 0.75, 6)
  })

  it('by cost, sums under a cent are said to the digit', () => {
    expect(labels([whole(10, { costAll: 0.004 })], { ...COST, width: NARROW })).toEqual(['$0', '$0.001', '$0.002', '$0.003', '$0.004'])
  })

  it('only the ticks in view are there', () => {
    const layout = layoutBars([whole(2400)], { ...TIME, width: NARROW, ended: 2400, clock: nine, zoom: 2, offset: 1200 })
    expect(layout.ticks.map((tick) => tick.label)).toEqual(['09:20', '09:25', '09:30', '09:35', '09:40'])
    for (const tick of layout.ticks) {
      expect(tick.x).toBeGreaterThanOrEqual(0)
      expect(tick.x).toBeLessThanOrEqual(NARROW)
    }
  })
})

describe('what has no length', () => {
  it('a run of no time: every row is a diamond at the start, there is one tick, and nothing to zoom into', () => {
    const rows = [whole(0, { outcome: 'done' }), row({ start: 0, end: 0, outcome: 'done' })]
    const layout = layoutBars(rows, { ...TIME, ended: 0, zoom: 8, offset: 3, clock: { day: 0, hour: 9 } })
    expect(layout).toMatchObject({ lo: 0, hi: 0, zoom: 1, offset: 0, shortest: 0 })
    expect(layout.rows[0].pieces).toEqual([{ kind: 'none', x: LEFT, w: DIAMOND }])
    expect(layout.rows[1].pieces).toEqual([{ kind: 'none', x: LEFT, w: DIAMOND }])
    expect(layout.ticks).toEqual([{ x: LEFT, value: 0, label: '09:00' }])
  })

  it('nothing listed: no rows, no ticks to speak of, and no error', () => {
    const layout = layoutBars([], TIME)
    expect(layout.rows).toEqual([])
    expect(layout).toMatchObject({ lo: 0, hi: 0, zoom: 1 })
  })

  it('nothing spent: nothing is drawn by cost, and the one tick says so', () => {
    const layout = layoutBars([whole(100), row({ start: 0, end: 50 })], COST)
    expect(layout.rows.every((r) => r.pieces.length === 0)).toBe(true)
    expect(layout.ticks.map((tick) => tick.label)).toEqual(['$0'])
  })

  it('a column of no width does not divide by nothing', () => {
    const layout = layoutBars([whole(1000), row({ start: 100, end: 300 })], { ...TIME, width: 0 })
    expect(Number.isFinite(layout.scale)).toBe(true)
    expect(layout.ticks).toEqual([])
  })

  it('times that are not numbers are read as no time', () => {
    const layout = layoutBars([whole(1000), row({ start: Number.NaN, end: Number.POSITIVE_INFINITY })], TIME)
    expect(layout.rows[1].pieces).toEqual([{ kind: 'none', x: LEFT, w: DIAMOND }])
  })
})

describe('barAxis and barScale', () => {
  it('knows the shortest bar that has a length', () => {
    const rows = [
      whole(2400),
      row({ start: 0, end: 0 }),
      row({ start: 10, end: 70, segments: [{ kind: 'wait', start: 10, end: 60 }, { kind: 'work', start: 60, end: 60.05 }, { kind: 'work', start: 60.05, end: 70 }] }),
      row({ type: 'inside', start: 100, end: 220 }),
    ]
    expect(barAxis(rows, 'time', 2400).shortest).toBeCloseTo(0.05, 9)
    expect(barAxis([whole(0)], 'time', 0).shortest).toBe(0)
    expect(barAxis([piece({ cost: 3 }), piece({ cost: 0.5 }), piece({ cost: 0 })], 'cost', 0).shortest).toBe(0.5)
  })

  it('is read once for a list of rows and a measure', () => {
    const rows = [whole(2400), row({ start: 10, end: 70 })]
    expect(barAxis(rows, 'time', 2400)).toBe(barAxis(rows, 'time', 2400))
    expect(barAxis(rows, 'cost', 2400)).toBe(barAxis(rows, 'cost', 2400))
    // The same list of a run that has gone on is read again: an open piece of work reaches further.
    expect(barAxis(rows, 'time', 3000)).not.toBe(barAxis(rows, 'time', 2400))
  })

  it('at zoom 1 the axis fills the column less the room kept clear at its ends', () => {
    expect(barScale({ lo: 100, hi: 600 }, 1, 0, WIDE)).toEqual({ zoom: 1, offset: 0, scale: 2, x0: LEFT })
    expect(barScale({ lo: 100, hi: 600 }, 5, 400, WIDE)).toEqual({ zoom: 5, offset: 400, scale: 10, x0: LEFT - 4000 })
  })
})
