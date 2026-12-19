import { Vector2 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { LEGEND_SIGNS, legendWaits } from '../../ui/factory/legendContent'
import { SHAPES_SHOW } from '../../ui/factory/shellWords'
import type { Plate } from './plate'
import { legendSignWords, paintLegend } from './platePaint'
import type { LegendSpec, LegendWaitsSpec } from './platePaint'

/**
 * The legend's block of what work waits for, in its plate (ai-factory-toc.md, T2.5 and T2.7):
 * the three signs with their words, each glyph that is on the stage with its word, how many ties are
 * shown, and the sentence only the plate has, which is never left out. The painter is run on a canvas that
 * stands in and notes every word it is asked to print; how the plate looks is checked in the running app.
 */

interface Printed {
  text: string
  x: number
  y: number
}

let printed: Printed[] = []
let glyphs: string[] = []

/** A 2D context that measures six pixels a letter, notes the words printed and takes every other call. */
function standIn(): CanvasRenderingContext2D {
  const own: Record<string, unknown> = {
    measureText: (text: string) => ({ width: text.length * 6, actualBoundingBoxAscent: 8 }),
    fillText: (text: string, x: number, y: number) => printed.push({ text, x, y }),
    stroke: (path?: unknown) => {
      if (path !== undefined) glyphs.push('path')
    },
  }
  return new Proxy(own, {
    get: (target, name: string) => (name in target ? target[name] : () => {}),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D
}

function plateStandIn(): Plate {
  const context = standIn()
  return {
    canvas: { width: 64, height: 32, getContext: () => context },
    texture: { dispose: () => {}, needsUpdate: false },
    uniforms: { size: { value: new Vector2(1, 1) }, uvScale: { value: new Vector2(1, 1) } },
    painted: '',
  } as unknown as Plate
}

const KINDS: LegendSpec['kinds'] = [{ name: 'Pull request', color: '#3d6dff', glyph: 'git-pull-request' }]
const SAYS = 'Reviewers sets the pace: 403 wait, closed until Mon 09:00.'

function block(over: Partial<LegendWaitsSpec> = {}): LegendWaitsSpec {
  return {
    signs: LEGEND_SIGNS,
    causes: [
      { glyph: 'moon', word: 'closed' },
      { glyph: 'hand', word: 'every place taken' },
    ],
    shown: '5 of 14 ties shown',
    says: SAYS,
    ...over,
  }
}

function paint(waits: LegendWaitsSpec | null | undefined, plate = plateStandIn()): { width: number; height: number; words: string[] } {
  printed = []
  const size = paintLegend(plate, { title: `${SHAPES_SHOW}: nothing`, groups: [], kinds: KINDS, waits, resolution: 1 })
  return { ...size, words: printed.map((one) => one.text) }
}

beforeEach(() => {
  printed = []
  glyphs = []
  // The glyphs are stroked from SVG paths; the stand-in takes them as they come.
  ;(globalThis as { Path2D?: unknown }).Path2D ??= class {}
})

describe('the legend\'s block of what work waits for, in its plate', () => {
  it('is not there for a picture that has none: the plate is what it was', () => {
    const without = paint(undefined)
    expect(without.words).toEqual(['Pull request'])
    expect(paint(null)).toEqual(without)
  })

  it('prints the three signs with their words, the other word for each in brackets, in their order', () => {
    const { words } = paint(block({ causes: [], shown: null, says: null }))
    expect(words).toEqual(['Pull request', 'waits (blocked)', 'holds work up (blocking)', 'waits for'])
    expect(LEGEND_SIGNS.map(legendSignWords)).toEqual(['waits (blocked)', 'holds work up (blocking)', 'waits for'])
  })

  it('names each glyph that is on the stage, says how many ties are shown, and ends with the sentence, whole', () => {
    const { words } = paint(block())
    expect(words.slice(0, 4)).toEqual(['Pull request', 'waits (blocked)', 'holds work up (blocking)', 'waits for'])
    expect(words.slice(4, 7)).toEqual(['closed', 'every place taken', '5 of 14 ties shown'])
    // The sentence is broken into lines of the plate and not a word of it is lost.
    const sentence = words.slice(7)
    expect(sentence.length).toBeGreaterThan(1)
    expect(sentence.join(' ')).toBe(SAYS)
    // Everything of the block stands under the kinds of work, each line under the one before.
    const rows = printed.map((one) => one.y)
    expect([...rows].sort((a, b) => a - b)).toEqual(rows)
    expect(printed[printed.length - 1].y).toBeGreaterThan(printed[0].y)
  })

  it('never leaves the sentence out: with nothing else to say, and when it is long', () => {
    expect(paint(block({ causes: [], shown: null })).words.slice(4).join(' ')).toBe(SAYS)
    const long = 'Cloud computers holds up 733: all 100 machines are out, and the next comes free in 25 minutes.'
    const { words } = paint(block({ says: long }))
    expect(words.slice(7).join(' ')).toBe(long)
    // Two sentences, as the stage says it of a shape that is not on the stage: the cause, then where it is.
    const away = 'Monthly budget has spent its whole budget of $500: Mail agent starts no more work. On the hidden layer Systems of record.'
    const said = paint(block({ says: away })).words.slice(7)
    expect(said.join(' ')).toBe(away)
    expect(said.length).toBeGreaterThan(3)
    expect(said.every((line) => !line.includes('…'))).toBe(true)
    // A longer one still: more than four lines of a plate, and whole.
    const longer = 'Work that waits at Reviewer never goes on in this run: nothing serves the inbox it stands in until the run is over. On the hidden layer People and surfaces.'
    const lines = paint(block({ says: longer })).words.slice(7)
    expect(lines.join(' ')).toBe(longer)
    expect(lines.length).toBeGreaterThan(4)
    // Alone on the plate: a legend with no groups and no kinds still says it.
    printed = []
    const size = paintLegend(plateStandIn(), { title: '', groups: [], kinds: [], waits: block({ signs: [], causes: [], shown: null }), resolution: 1 })
    expect(printed.map((one) => one.text).join(' ')).toBe(SAYS)
    expect(size.height).toBeGreaterThan(0)
  })

  it('is as tall as its lines, and no wider than a legend is', () => {
    const bare = paint(undefined)
    const first = paint(block({ causes: [], shown: null, says: null }))
    const whole = paint(block())
    // A rule and three rows for the signs: their words do not fit one row of a plate of 240 px.
    expect(first.height - bare.height).toBe(13 + 3 * 17)
    // One row for the two causes, one for the ties that are shown, and the lines of the sentence.
    const sentenceLines = whole.words.length - 7
    expect(whole.height - first.height).toBe((2 + sentenceLines) * 17)
    expect(whole.width).toBeLessThanOrEqual(240)
  })

  it('prints what is left out in one line, as whoever makes the block says it: signs, ties or both', () => {
    const one = paint(block())
    const both = paint(block({ shown: '24 of 31 signs · 5 of 14 ties shown' }))
    expect(both.words.slice(4, 7)).toEqual(['closed', 'every place taken', '24 of 31 signs · 5 of 14 ties shown'])
    expect(both.words.slice(7).join(' ')).toBe(SAYS)
    // One line either way: the plate is as tall.
    expect(both.height).toBe(one.height)
    expect(one.height - paint(block({ shown: null })).height).toBe(17)
  })

  it('is painted once for what it says, and again when the sentence changes', () => {
    const plate = plateStandIn()
    expect(paint(block(), plate).words.length).toBeGreaterThan(0)
    expect(paint(block(), plate).words).toEqual([])
    expect(paint(block({ says: 'Cloud computers holds up 733: all 100 machines are out.' }), plate).words).toContain('5 of 14 ties shown')
  })

  it('draws the samples and the glyphs of the causes', () => {
    paint(block())
    // The hourglass in the dotted disc, the hand in the filled one, the moon and the hand beside their words.
    expect(glyphs.length).toBeGreaterThan(3)
  })

  it('is what the shell works out for the run on the stage: the plate and the card say the same words', () => {
    const run = { items: [] } as never
    // The stage says its own count of ties (T9.3: "5 of 14 shown"); the shell gives it its noun.
    const stage = { any: true, causes: ['closed', 'full'] as const, shown: '5 of 14 shown', says: SAYS, seen: ['waits', 'holds', 'tie'] as const }
    const content = legendWaits(run, true, stage)
    expect(content).not.toBeNull()
    const { words } = paint(content)
    expect(words).toEqual(paint(block()).words)
    // With the scene's count of signs handed in, both are said in the one line, and the plate is no taller.
    const both = paint(legendWaits(run, true, stage, { shown: 24, of: 31 }))
    expect(both.words.slice(4, 7)).toEqual(['closed', 'every place taken', '24 of 31 signs · 5 of 14 ties shown'])
    expect(both.height).toBe(paint(content).height)
    // Signs alone gave way: their line; a count that leaves nothing out says nothing.
    expect(paint(legendWaits(run, true, { ...stage, shown: null }, { shown: 24, of: 31 })).words).toContain('24 of 31 signs shown')
    expect(paint(legendWaits(run, true, { ...stage, shown: null }, null)).words.slice(4, 6)).toEqual(['closed', 'every place taken'])
    expect(paint(legendWaits(run, true, { ...stage, shown: null }, null)).words.slice(6).join(' ')).toBe(SAYS)
    // Nothing stands still any more: the first line alone, so the plate keeps its height while a video records.
    expect(paint(legendWaits(run, true, { ...stage, any: false, causes: [], shown: null, says: null })).words).toEqual(['Pull request', 'waits (blocked)', 'holds work up (blocking)', 'waits for'])
    // No run in the picture: no block.
    expect(legendWaits(null, true, stage)).toBeNull()
  })

  it('paints a sign from its first time on the stage in this run, and no block before the first', () => {
    const run = { items: [] } as never
    const nothing = { any: false, causes: [], shown: null, says: null }
    expect(legendWaits(run, true, { ...nothing, seen: [] })).toBeNull()
    expect(paint(legendWaits(run, true, { ...nothing, seen: ['holds'] })).words).toEqual(['Pull request', 'holds work up (blocking)'])
    expect(paint(legendWaits(run, true, { ...nothing, seen: ['waits', 'tie'] })).words).toEqual(['Pull request', 'waits (blocked)', 'waits for'])
  })
})

describe('the kinds of work in the legend\'s plate', () => {
  const laid = (names: readonly string[]): { width: number; height: number; names: Printed[] } => {
    printed = []
    const size = paintLegend(plateStandIn(), { title: '', groups: [], kinds: names.map((name) => ({ ...KINDS[0], name })), resolution: 1 })
    return { ...size, names: [...printed] }
  }

  it('begins a row at the left edge with the first kind that does not fit, and is one line taller for it', () => {
    // At six pixels a letter the first two take 91 and 103 with 12 between: 206 of the 220 that the widest plate holds.
    const two = laid(['Pull request', 'Review comment'])
    const three = laid(['Pull request', 'Review comment', 'Task'])
    const [first, second, third] = three.names
    expect(three.names.map((one) => one.text)).toEqual(['Pull request', 'Review comment', 'Task'])
    expect(second.y).toBe(first.y)
    expect(second.x - first.x).toBe(91 + 12)
    expect(third.x).toBe(first.x)
    expect(third.y).toBe(first.y + 17)
    expect(three.height).toBe(two.height + 17)
    expect(three.width).toBe(two.width)
    expect(two.names).toEqual(three.names.slice(0, 2))
  })
})
