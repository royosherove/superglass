// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OUTCOME_SIGNS, outcomeSign } from '../../factory/words/lineSigns'
import type { KindSign } from '../../factory/words/lineSigns'
import { contrast, inkFor } from '../../model/colors'
import { BACKGROUNDS } from '../../model/defaults'
import { TONE_COLORS } from '../../model/factory'
import type { Tone } from '../../model/factory'
import { REASON_GLYPHS } from './itemBuffers'
import { hasMark, UNKNOWN_MARK, WARNING_MARK } from './marks'
import { createPlate } from './plate'
import { createSignBook, drawRing, drawTile, toneInk } from './signPaint'
import { blockLayout, SIGN_SMALL } from './signRules'
import { CAUSE_GLYPHS } from './waitRules'

/**
 * The painting of a connector's sign, on a stand-in for a canvas that writes down what is drawn on it: how a
 * sign looks is checked in the app.
 */

interface Stroke {
  did: string
  args: number[]
  fill: string
  stroke: string
  line: number
}

/**
 * A context that keeps every arc, every rectangle, every stroke, every word and every change of scale, with the
 * colours and the width they were made with, and measures every word as six pixels a letter.
 */
function standIn(): { context: CanvasRenderingContext2D; done: Stroke[] } {
  const done: Stroke[] = []
  const own: Record<string, unknown> = { fillStyle: '', strokeStyle: '', lineWidth: 1, measureText: (text: string) => ({ width: text.length * 6, actualBoundingBoxAscent: 7 }) }
  const note = (did: string, args: number[] = []): void => {
    done.push({ did, args, fill: String(own.fillStyle), stroke: String(own.strokeStyle), line: Number(own.lineWidth) })
  }
  for (const did of ['arc', 'scale', 'fill', 'stroke', 'roundRect', 'fillRect']) own[did] = (...args: number[]) => note(did, args.filter((arg) => typeof arg === 'number'))
  own.fillText = (text: string, x: number, y: number) => note(`fillText ${text}`, [x, y])
  const context = new Proxy(own, {
    get: (target, name: string) => (name in target ? target[name] : () => {}),
    set: (target, name: string, value) => {
      target[name] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { context, done }
}

const TONES: readonly Tone[] = ['good', 'warn', 'plain', 'bad']
const TICK = outcomeSign('passed')
const CROSS = outcomeSign('failed')
const DARK = '#1b1e24'
const REQUEST: KindSign = { kind: 'request', glyph: 'message-square', color: '#45b6ff', words: 'request', tag: 0 }

beforeEach(() => {
  ;(globalThis as { Path2D?: unknown }).Path2D ??= class {}
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the drawings of the table are the stage’s own', () => {
  it('every drawing an outcome has is one the stage draws as itself', () => {
    for (const [name, glyph] of Object.entries(OUTCOME_SIGNS)) expect(hasMark(glyph), `${name}: ${glyph}`).toBe(true)
  })

  it('one meaning, one drawing: the raised hand, the bolt, the coins, the warning and the plain dot are the ones the stage has for them', () => {
    expect(outcomeSign('turnedAway').glyph).toBe(CAUSE_GLYPHS.full)
    expect(outcomeSign('crashed').glyph).toBe(REASON_GLYPHS.crash)
    expect(outcomeSign('overBudget').glyph).toBe(REASON_GLYPHS.budget)
    expect(outcomeSign('risky').glyph).toBe(WARNING_MARK)
    expect(outcomeSign('a name a person typed').glyph).toBe(UNKNOWN_MARK)
  })
})

describe('the colour of a sign', () => {
  it.each(BACKGROUNDS.map(({ name, color }) => [name, color] as const))('on %s every tone stands 3 to 1 or more against the canvas', (_name, canvas) => {
    for (const tone of TONES) expect(contrast(toneInk(tone, canvas), canvas), tone).toBeGreaterThanOrEqual(3)
  })

  it('is the tone’s own on a dark canvas and deepened on a light one; a plain sign is in the drawing’s ink', () => {
    expect(toneInk('bad', DARK)).toBe(TONE_COLORS.bad)
    expect(toneInk('bad', '#ffffff')).not.toBe(TONE_COLORS.bad)
    expect(contrast(toneInk('warn', '#ffffff'), '#ffffff')).toBeGreaterThan(contrast(TONE_COLORS.warn, '#ffffff'))
    expect(toneInk('plain', DARK)).toBe(inkFor(DARK))
    expect(toneInk('plain', '#ffffff')).toBe(inkFor('#ffffff'))
  })
})

describe('the ring', () => {
  it('a disc of the canvas colour 2 px wider all round, a ring 2 px thick and as wide as the sign, the drawing at 0.64 of it stroked 2.6 on its grid', () => {
    const { context, done } = standIn()
    drawRing(context, 13, 13, 22, CROSS, DARK)
    const [paper, filled, ring, stroked, scaled, ...drawing] = done
    expect(paper).toMatchObject({ did: 'arc', args: [13, 13, 13, 0, Math.PI * 2] })
    expect(filled).toMatchObject({ did: 'fill', fill: DARK })
    // The ring's outer edge is the sign's own: 22 px across with a line of 2.
    expect(ring).toMatchObject({ did: 'arc', args: [13, 13, 10, 0, Math.PI * 2] })
    expect(stroked).toMatchObject({ did: 'stroke', stroke: TONE_COLORS.bad, line: 2 })
    expect(scaled.did).toBe('scale')
    expect(scaled.args[0]).toBeCloseTo((22 * 0.64) / 24, 9)
    // The cross: two strokes, in the tone's colour.
    expect(drawing.filter(({ did }) => did === 'stroke')).toHaveLength(2)
    for (const stroke of drawing) expect(stroke).toMatchObject({ stroke: TONE_COLORS.bad, line: 2.6 })
  })
})

describe('the tile of a kind of work', () => {
  it('2 px of paper round a rounded square in the kind’s colour, a frame of 1.5 px in the drawing’s ink inside its edge, the kind’s drawing at 0.64 in the ink that reads on the colour', () => {
    const { context, done } = standIn()
    drawTile(context, 2, 2, 22, REQUEST, DARK)
    const [paper, papered, tile, filled, frame, framed, scaled, ...drawing] = done
    expect(paper).toMatchObject({ did: 'roundRect', args: [0, 0, 26, 26, 22 * 0.18 + 2] })
    expect(papered).toMatchObject({ did: 'fill', fill: DARK })
    // The tile is 22 px across, its corner 4 px.
    expect(tile.did).toBe('roundRect')
    expect(tile.args.slice(0, 4)).toEqual([2, 2, 22, 22])
    expect(tile.args[4]).toBeCloseTo(3.96, 9)
    expect(filled).toMatchObject({ did: 'fill', fill: REQUEST.color })
    expect(frame.args.slice(0, 4)).toEqual([2.75, 2.75, 20.5, 20.5])
    expect(framed).toMatchObject({ did: 'stroke', stroke: inkFor(DARK), line: 1.5 })
    expect(scaled.args[0]).toBeCloseTo((22 * 0.64) / 24, 9)
    expect(drawing.length).toBeGreaterThan(0)
    for (const stroke of drawing) expect(stroke).toMatchObject({ stroke: inkFor(REQUEST.color), line: 2.6 })
  })

  it.each(BACKGROUNDS.map(({ name, color }) => [name, color] as const))('on %s its frame stands 3 to 1 or more against the canvas: a tile of the canvas’s own colour is told from it', (_name, canvas) => {
    expect(contrast(inkFor(canvas), canvas)).toBeGreaterThanOrEqual(3)
  })

  it('a drawing nobody has is the plain dot, as on a piece of work', () => {
    const paint = (glyph: string): Stroke[] => {
      const { context, done } = standIn()
      drawTile(context, 2, 2, 22, { glyph, color: '#123456' }, DARK)
      return done.slice(7)
    }
    expect(paint('no-such-drawing')).toEqual(paint(UNKNOWN_MARK))
    expect(paint('no-such-drawing').length).toBeGreaterThan(0)
  })
})


describe('the block of a kind of work: one painting for one kind and its words, shared', () => {
  const contexts: Array<ReturnType<typeof standIn>> = []
  beforeEach(() => {
    contexts.length = 0
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      contexts.push(standIn())
      return contexts[contexts.length - 1].context as never
    })
  })

  const wearer = () => createPlate({ order: 46, depthTest: false })
  const painted = (): string[] => contexts.flatMap(({ done }) => done.map(({ did }) => did))

  it('its words in the diagram’s ink on a wash of the canvas colour, over its tile; laid out as the rule has it', () => {
    const plate = wearer()
    const layout = createSignBook().wearKind(plate, REQUEST, false, 22, DARK, 1)
    // "request" measures 42 px: a wash of 50, the tile under its middle.
    expect(layout).toEqual(blockLayout(22, 42))
    expect([plate.uniforms.size.value.x, plate.uniforms.size.value.y]).toEqual([50, 40])
    const done = contexts.flatMap((context) => context.done)
    const wash = done.find(({ did }) => did === 'fillRect')
    expect(wash).toMatchObject({ args: [0, 0, 50, 14], fill: DARK })
    expect(done.find(({ did }) => did === 'fillText request')).toMatchObject({ fill: inkFor(DARK) })
    // The tile's paper begins where the wash ends.
    expect(done.find(({ did }) => did === 'roundRect')?.args.slice(0, 4)).toEqual([12, 14, 26, 26])
  })

  it('its words are on one line, and are measured as they are painted', () => {
    const layout = createSignBook().wearKind(wearer(), { ...REQUEST, words: '  pull \n request ' }, false, 22, DARK, 1)
    // "pull request" measures 72 px: a wash of 80.
    expect(layout?.words?.width).toBe(80)
    expect(painted()).toContain('fillText pull request')
  })

  it('its words are cut to the widest a tag may be, with the sign that there is more', () => {
    const layout = createSignBook().wearKind(wearer(), { ...REQUEST, words: 'a kind of work with a very long name of its own' }, false, 22, DARK, 1)
    expect(layout?.words?.width).toBeLessThanOrEqual(150 + 8)
    expect(painted().find((did) => did.startsWith('fillText'))?.endsWith('…')).toBe(true)
  })

  it('two connectors that name one kind in the same words draw one texture, painted once', () => {
    const book = createSignBook()
    const [one, two] = [wearer(), wearer()]
    book.wearKind(one, REQUEST, false, 22, DARK, 1)
    const calls = vi.mocked(HTMLCanvasElement.prototype.getContext).mock.calls.length
    expect(book.wearKind(two, { ...REQUEST, tag: null }, false, 22, DARK, 1)).toEqual(blockLayout(22, 42))
    expect(vi.mocked(HTMLCanvasElement.prototype.getContext).mock.calls.length).toBe(calls)
    expect(two.uniforms.map.value).toBe(one.uniforms.map.value)
  })

  it('other words over the same tile are another painting: "only requests" is not "request"', () => {
    const book = createSignBook()
    const [one, two] = [wearer(), wearer()]
    book.wearKind(one, REQUEST, false, 22, DARK, 1)
    book.wearKind(two, { ...REQUEST, words: 'only requests' }, false, 22, DARK, 1)
    expect(two.uniforms.map.value).not.toBe(one.uniforms.map.value)
    expect(two.uniforms.size.value.x).toBe(13 * 6 + 8)
  })

  it('the tile alone is a painting of its own with no words, the size of a sign’s box, shared whatever the words were', () => {
    const book = createSignBook()
    const [one, two] = [wearer(), wearer()]
    expect(book.wearKind(one, REQUEST, true, 22, DARK, 1)).toEqual(blockLayout(22, null))
    expect(painted().some((did) => did.startsWith('fillText'))).toBe(false)
    expect([one.uniforms.size.value.x, one.uniforms.size.value.y]).toEqual([26, 26])
    book.wearKind(two, { ...REQUEST, words: 'writes' }, true, 22, DARK, 1)
    expect(two.uniforms.map.value).toBe(one.uniforms.map.value)
  })

  it('a ring and a tile of one drawing are two paintings', () => {
    const book = createSignBook()
    const [ring, tile] = [wearer(), wearer()]
    book.wear(ring, { glyph: 'zap', tone: 'bad' }, 22, DARK, 1)
    book.wearKind(tile, { ...REQUEST, glyph: 'zap', color: 'bad' }, true, 22, DARK, 1)
    expect(tile.uniforms.map.value).not.toBe(ring.uniforms.map.value)
  })

  it('a plain dot is a painting of its own for each colour, as large as a ring on its paper', () => {
    const book = createSignBook()
    const [ring, dot, other] = [wearer(), wearer(), wearer()]
    book.wear(ring, TICK, 22, DARK, 1)
    expect(book.wearDot(dot, toneInk('bad', DARK), 22, DARK, 1)).toBe(true)
    expect(book.wearDot(other, inkFor(DARK), 22, DARK, 1)).toBe(true)
    expect(new Set([ring, dot, other].map((plate) => plate.uniforms.map.value)).size).toBe(3)
    expect([dot.uniforms.size.value.x, dot.uniforms.size.value.y]).toEqual([26, 26])
  })

  it('a painting is kept at every half size, so that it is drawn smaller whole', () => {
    const plate = wearer()
    createSignBook().wear(plate, TICK, 22, DARK, 1)
    expect(plate.uniforms.map.value?.generateMipmaps).toBe(true)
  })

  it('with no context to paint on it says so and shows nothing', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null)
    const plate = wearer()
    expect(createSignBook().wearKind(plate, REQUEST, false, 22, DARK, 1)).toBeNull()
    expect(createSignBook().wearKind(plate, REQUEST, true, 22, DARK, 1)).toBeNull()
    expect(plate.uniforms.map.value).toBe(plate.texture)
  })
})

describe('one painting for one sign, shared', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => standIn().context as never)
  })

  const wearer = () => createPlate({ order: 46, depthTest: false })

  it('two connectors that wear one sign draw one texture, painted once, at the painting’s size', () => {
    const book = createSignBook()
    const [one, two] = [wearer(), wearer()]
    expect(book.wear(one, TICK, 22, DARK, 2)).toBe(true)
    const painted = vi.mocked(HTMLCanvasElement.prototype.getContext).mock.calls.length
    expect(book.wear(two, TICK, 22, DARK, 2)).toBe(true)
    expect(vi.mocked(HTMLCanvasElement.prototype.getContext).mock.calls.length).toBe(painted)
    expect(two.uniforms.map.value).toBe(one.uniforms.map.value)
    expect(one.uniforms.map.value).not.toBe(one.texture)
    expect([one.uniforms.size.value.x, one.uniforms.size.value.y]).toEqual([26, 26])
    expect(two.uniforms.uvScale.value.equals(one.uniforms.uvScale.value)).toBe(true)
  })

  it('another drawing or another tone is another painting', () => {
    const book = createSignBook()
    const [tick, cross, dot] = [wearer(), wearer(), wearer()]
    book.wear(tick, TICK, 22, DARK, 1)
    book.wear(cross, CROSS, 22, DARK, 1)
    book.wear(dot, outcomeSign('routine'), 22, DARK, 1)
    expect(new Set([tick, cross, dot].map((plate) => plate.uniforms.map.value)).size).toBe(3)
  })

  it('another size, canvas colour or resolution lets the paintings go and paints anew', () => {
    const book = createSignBook()
    const plate = wearer()
    book.wear(plate, TICK, 22, DARK, 1)
    const first = plate.uniforms.map.value
    const gone = vi.spyOn(first, 'dispose')
    book.wear(plate, TICK, 26, DARK, 1)
    expect(gone).toHaveBeenCalledTimes(1)
    expect(plate.uniforms.map.value).not.toBe(first)
    expect(plate.uniforms.size.value.x).toBe(30)
    for (const [canvas, resolution] of [['#ffffff', 1], ['#ffffff', 2]] as const) {
      const before = plate.uniforms.map.value
      book.wear(plate, TICK, 26, canvas, resolution)
      expect(plate.uniforms.map.value).not.toBe(before)
    }
  })

  it('a sign that is left smaller is a painting of its own beside the usual one: neither lets the other go', () => {
    const book = createSignBook()
    const [usual, small, again] = [wearer(), wearer(), wearer()]
    book.wear(usual, TICK, 22, DARK, 1)
    const first = usual.uniforms.map.value
    const gone = vi.spyOn(first, 'dispose')
    book.wear(small, TICK, SIGN_SMALL, DARK, 1)
    expect(small.uniforms.map.value).not.toBe(first)
    expect(small.uniforms.size.value.x).toBe(SIGN_SMALL + 4)
    book.wear(again, TICK, 22, DARK, 1)
    expect(again.uniforms.map.value).toBe(first)
    expect(gone).not.toHaveBeenCalled()
  })

  it('emptied, it paints again when a sign is next worn', () => {
    const book = createSignBook()
    const plate = wearer()
    book.wear(plate, TICK, 22, DARK, 1)
    const first = plate.uniforms.map.value
    book.empty()
    book.wear(plate, TICK, 22, DARK, 1)
    expect(plate.uniforms.map.value).not.toBe(first)
  })

  it('with no context to paint on it says so and shows nothing', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null)
    const plate = wearer()
    expect(createSignBook().wear(plate, TICK, 22, DARK, 1)).toBe(false)
    expect(plate.uniforms.map.value).toBe(plate.texture)
  })
})
