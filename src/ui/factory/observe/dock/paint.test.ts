import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TONE_COLORS } from '../../../../model/factory'
import type { BarLayout, BarRow } from './layout'

/**
 * The paint of the bars (docs/design/ai-factory-observe.md, 3.4, the table "Bars"), on a context that writes
 * down what it is asked to draw; which rows the canvas has on it; and the playhead followed by the frame, with
 * a stand-in for the frames. What it looks like is checked in the running app.
 */

const run = vi.hoisted(() => ({ playing: false, time: 0, listeners: new Set<() => void>() }))
const glyphs = vi.hoisted(() => ({ drawn: [] as string[] }))

vi.mock('../../../../factory', () => ({
  playhead: () => ({ time: run.time }),
  useRun: {
    getState: () => ({ playing: run.playing }),
    subscribe: (listener: () => void) => {
      run.listeners.add(listener)
      return () => run.listeners.delete(listener)
    },
  },
}))
// The stage's own marks, as its table has them.
vi.mock('../../../../scene/factory/itemBuffers', () => ({
  REASON_GLYPHS: { answer: 'hourglass', machine: 'plug', hours: 'moon', parts: 'puzzle', batch: 'boxes', budget: 'coins', crash: 'zap', timer: 'hourglass' },
}))
vi.mock('../../../../scene/factory/itemMeshes', () => ({
  strokeGlyph: (_context: unknown, id: string) => {
    glyphs.drawn.push(id)
  },
}))

const { BAR_HEIGHT, followPlayhead, PAINT_MARGIN, paintBars, paintedAround } = await import('./paint')

interface Call {
  op: string
  args: number[]
  alpha: number
  fill: string
  stroke: string
  dash: number[]
  lineWidth: number
}

/** A context that writes down every call with the state it was made in. */
function recorder() {
  const calls: Call[] = []
  let state = { globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, lineJoin: '', lineCap: '', dash: [] as number[] }
  const saved: (typeof state)[] = []
  const note =
    (op: string) =>
    (...args: number[]): void => {
      calls.push({ op, args, alpha: state.globalAlpha, fill: state.fillStyle, stroke: state.strokeStyle, dash: [...state.dash], lineWidth: state.lineWidth })
    }
  const context: Record<string, unknown> = {
    setLineDash: (dash: number[]) => {
      state.dash = dash
    },
    save: () => {
      saved.push({ ...state, dash: [...state.dash] })
    },
    restore: () => {
      state = saved.pop() ?? state
    },
  }
  for (const op of ['setTransform', 'clearRect', 'fillRect', 'strokeRect', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'fill', 'stroke', 'rect', 'clip', 'arc', 'translate', 'scale']) context[op] = note(op)
  for (const key of ['globalAlpha', 'fillStyle', 'strokeStyle', 'lineWidth', 'lineJoin', 'lineCap'] as const) {
    Object.defineProperty(context, key, {
      get: () => state[key],
      set: (value: never) => {
        state[key] = value
      },
    })
  }
  return { context: context as unknown as CanvasRenderingContext2D, calls, of: (op: string) => calls.filter((call) => call.op === op) }
}

const BLUE = '#45b6ff'
const INK = '#e8eefb'
const COLORS = { kind: () => BLUE, ink: INK, forced: false }
const ROW = 24
/** The top of a bar in its 24 px row. */
const TOP = (ROW - BAR_HEIGHT) / 2

function layoutOf(rows: BarRow[], first = 0): BarLayout {
  return { measure: 'time', width: 400, lo: 0, hi: 100, zoom: 1, offset: 0, scale: 1, x0: 4, shortest: 1, first, rows, ticks: [], step: 0 }
}

function one(pieces: BarRow['pieces'], cap: BarRow['cap'] = null): BarRow {
  return { kind: 'request', pieces, cap }
}

function paint(rows: BarRow[], over: Partial<Parameters<typeof paintBars>[2]> = {}, colors = COLORS, first = 0) {
  const made = recorder()
  paintBars(made.context, layoutOf(rows, first), { first: 0, rowHeight: ROW, width: 400, height: rows.length * ROW, ratio: 1, ...over }, colors)
  return made
}

beforeEach(() => {
  glyphs.drawn = []
})

describe('paintBars: the table "Bars", line by line', () => {
  it('working: solid, in the colour of the kind of work, 10 px high', () => {
    const { of } = paint([one([{ kind: 'work', x: 10, w: 50 }])])
    expect(of('fillRect')[0]).toMatchObject({ args: [10, TOP, 50, BAR_HEIGHT], alpha: 1, fill: BLUE })
  })

  it('working with a call out: the same colour at 45%', () => {
    const { of } = paint([one([{ kind: 'out', x: 10, w: 50 }])])
    expect(of('fillRect')[0]).toMatchObject({ args: [10, TOP, 50, BAR_HEIGHT], alpha: 0.45, fill: BLUE })
  })

  it('in line: hatched, on a 30% tint', () => {
    const { of } = paint([one([{ kind: 'wait', x: 10, w: 50 }])])
    expect(of('fillRect')[0]).toMatchObject({ args: [10, TOP, 50, BAR_HEIGHT], alpha: 0.3, fill: BLUE })
    // The hatching is cut to the bar and drawn at full strength.
    expect(of('rect')[0].args).toEqual([10, TOP, 50, BAR_HEIGHT])
    expect(of('clip')).toHaveLength(1)
    expect(of('stroke')[0]).toMatchObject({ alpha: 1, stroke: BLUE })
    expect(of('lineTo').length).toBeGreaterThan(8)
  })

  it('held: a dotted outline, with the mark of its reason from 16 px on', () => {
    const { of } = paint([one([{ kind: 'hold', x: 10, w: 16, reason: 'answer' }]), one([{ kind: 'hold', x: 10, w: 15, reason: 'answer' }])])
    expect(of('strokeRect')).toHaveLength(2)
    expect(of('strokeRect')[0]).toMatchObject({ args: [10.5, TOP + 0.5, 15, BAR_HEIGHT - 1], dash: [2, 2], stroke: BLUE })
    // One mark: the bar of 15 px has none.
    expect(glyphs.drawn).toEqual(['hourglass'])
  })

  it('every reason has the stage\u2019s own mark, which is the table\u2019s: coins for the budget, a bolt for a crash, an hourglass for a timer', () => {
    const reasons = ['answer', 'machine', 'hours', 'parts', 'batch', 'budget', 'crash', 'timer'] as const
    const { of } = paint(reasons.map((reason) => one([{ kind: 'hold', x: 10, w: 40, reason }])))
    expect(glyphs.drawn).toEqual(['hourglass', 'plug', 'moon', 'puzzle', 'boxes', 'coins', 'zap', 'hourglass'])
    // Nothing is drawn by hand here any more: every mark is one the stage draws too.
    expect(of('arc')).toHaveLength(0)
  })

  it('no time at all: a 5 px diamond', () => {
    const { of } = paint([one([{ kind: 'none', x: 30, w: 5 }])])
    const middle = TOP + BAR_HEIGHT / 2
    expect(of('moveTo')[0].args).toEqual([30, middle - 2.5])
    expect(of('lineTo').map((call) => call.args)).toEqual([
      [32.5, middle],
      [30, middle + 2.5],
      [27.5, middle],
    ])
    expect(of('fill')).toHaveLength(1)
  })

  it('a shape with a diagram inside: a 2 px bracket over the whole stay, with a tick at each end', () => {
    const { of } = paint([one([{ kind: 'inside', x: 10, w: 100 }])])
    expect(of('fillRect').map((call) => call.args)).toEqual([
      [10, TOP + 1, 100, 2],
      [10, TOP + 1, 2, 6],
      [108, TOP + 1, 2, 6],
    ])
  })

  it('how it ended: a 3 px cap after the right end in the colour of the tone', () => {
    const { of } = paint([one([{ kind: 'work', x: 10, w: 50 }], { x: 60, tone: 'bad' })])
    const cap = of('fillRect').at(-1)
    expect(cap).toMatchObject({ args: [60, TOP - 2, 3, BAR_HEIGHT + 4], fill: TONE_COLORS.bad, alpha: 1 })
  })

  it('anything shorter than 2 px is drawn 2 px wide', () => {
    const { of } = paint([one([{ kind: 'work', x: 10, w: 0.4 }])])
    expect(of('fillRect')[0].args).toEqual([10, TOP, 2, BAR_HEIGHT])
  })
})

describe('paintBars: the canvas', () => {
  it('draws at the pixel ratio of the screen, on whole pixels of it', () => {
    const { of } = paint([one([{ kind: 'work', x: 10.2, w: 50 }])], { ratio: 2 })
    expect(of('setTransform')[0].args).toEqual([2, 0, 0, 2, 0, 0])
    expect(of('clearRect')[0].args).toEqual([0, 0, 400, ROW])
    expect(of('fillRect')[0].args).toEqual([10, TOP, 50, BAR_HEIGHT])
  })

  it('a row is where its number says, from the first row the canvas has; rows outside the canvas are not drawn', () => {
    const rows = [0, 1, 2, 3].map((i) => one([{ kind: 'work', x: 10 + i, w: 50 }]))
    // The layout begins at row 4 of the list; the canvas has rows 5 and 6 on it.
    const { of } = paint(rows, { first: 5, height: 2 * ROW }, COLORS, 4)
    const bars = of('fillRect').filter((call) => call.args[3] === BAR_HEIGHT)
    expect(bars.map((call) => [call.args[0], call.args[1]])).toEqual([
      [11, TOP],
      [12, ROW + TOP],
    ])
  })

  it('in forced colours the bars are outlines, in the colour the system gives, with the same hatching', () => {
    const forced = { kind: () => BLUE, ink: 'CanvasText', forced: true }
    const { of, calls } = paint([one([{ kind: 'work', x: 10, w: 50 }, { kind: 'wait', x: 70, w: 50 }], { x: 120, tone: 'good' })], {}, forced)
    expect(of('strokeRect')[0]).toMatchObject({ args: [11, TOP + 1, 48, BAR_HEIGHT - 2], lineWidth: 2, stroke: 'CanvasText' })
    expect(of('strokeRect')[1]).toMatchObject({ lineWidth: 1, stroke: 'CanvasText' })
    expect(of('clip')).toHaveLength(1)
    // Nothing is drawn in the kind's colour or in a tone's.
    expect(calls.some((call) => call.fill === BLUE || call.stroke === BLUE || call.fill === TONE_COLORS.good)).toBe(false)
  })
})

describe('paintedAround: the rows the canvas has on it', () => {
  it('the rows in view and a margin above and below', () => {
    expect(paintedAround(40, 17)).toEqual({ first: 40 - PAINT_MARGIN, count: 17 + 2 * PAINT_MARGIN })
    expect(paintedAround(0, 17)).toEqual({ first: 0, count: 17 + PAINT_MARGIN })
    expect(paintedAround(5, 17)).toEqual({ first: 0, count: 5 + 17 + PAINT_MARGIN })
  })

  it('always has the rows in view, whatever it is told; with none in view it has none', () => {
    for (const [first, count] of [[0, 1], [3, 10], [1000, 40]]) {
      const painted = paintedAround(first, count)
      expect(painted.first).toBeLessThanOrEqual(first)
      expect(painted.first + painted.count).toBeGreaterThanOrEqual(first + count)
    }
    expect(paintedAround(7, 0)).toEqual({ first: 7, count: 0 })
    expect(paintedAround(Number.NaN, Number.NaN)).toEqual({ first: 0, count: 0 })
    expect(paintedAround(-3, 4.9)).toEqual({ first: 0, count: 4 + PAINT_MARGIN })
  })

  it('has fewer rows beyond those in view where the canvas would be too large', () => {
    expect(paintedAround(40, 17, 21)).toEqual({ first: 38, count: 21 })
    expect(paintedAround(40, 17, 10)).toEqual({ first: 40, count: 17 })
  })
})

describe('followPlayhead', () => {
  let frames: Array<() => void> = []
  const frame = (): void => {
    const due = frames
    frames = []
    for (const callback of due) callback()
  }
  const changed = (): void => {
    for (const listener of [...run.listeners]) listener()
  }

  beforeEach(() => {
    frames = []
    run.playing = false
    run.time = 0
    run.listeners.clear()
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', () => {
      frames = []
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('says where the playhead is at once, and while paused asks for no frame', () => {
    run.time = 12
    const moved: number[] = []
    followPlayhead((time) => moved.push(time))
    expect(moved).toEqual([12])
    expect(frames).toHaveLength(0)
  })

  it('while the run plays it says the playhead on every frame', () => {
    run.playing = true
    const moved: number[] = []
    followPlayhead((time) => moved.push(time))
    for (const time of [1, 2, 3]) {
      run.time = time
      frame()
    }
    expect(moved).toEqual([0, 1, 2, 3])
    // It stops asking for frames when the run stops.
    run.playing = false
    frame()
    expect(frames).toHaveLength(0)
  })

  it('a seek while paused is said on the next frame, once, however many times the store changed', () => {
    const moved: number[] = []
    followPlayhead((time) => moved.push(time))
    run.time = 40
    changed()
    changed()
    expect(frames).toHaveLength(1)
    frame()
    expect(moved).toEqual([0, 40])
  })

  it('stops: nothing is said after it', () => {
    run.playing = true
    const moved: number[] = []
    const stop = followPlayhead((time) => moved.push(time))
    stop()
    run.time = 5
    frame()
    changed()
    expect(moved).toEqual([0])
    expect(run.listeners.size).toBe(0)
  })

  it('without frames to wait for it follows the store', () => {
    vi.stubGlobal('requestAnimationFrame', undefined)
    const moved: number[] = []
    followPlayhead((time) => moved.push(time))
    run.time = 7
    changed()
    expect(moved).toEqual([0, 7])
  })
})
