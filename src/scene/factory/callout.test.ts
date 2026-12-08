import { Vector2 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Plate } from './plate'
import { CALLOUT_TAIL } from './plateLayout'
import { CALLOUT_WIDEST, paintCallout } from './platePaint'
import type { CalloutSpec } from './platePaint'

/**
 * A callout's title: one row, and where the card asks for it a second one
 * in place of an ellipsis, so that the card of a wait keeps the words of a long title ("Inside: CI pipeline
 * waits for the other parts, 11 min so far"). Every other callout keeps its one row. The painter is run on a
 * canvas that stands in and notes every word it is asked to print.
 */

interface Printed {
  text: string
  x: number
  y: number
}

let printed: Printed[] = []

/** A 2D context that measures six pixels a letter, notes the words printed and takes every other call. */
function standIn(): CanvasRenderingContext2D {
  const own: Record<string, unknown> = {
    measureText: (text: string) => ({ width: text.length * 6 }),
    fillText: (text: string, x: number, y: number) => printed.push({ text, x, y }),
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

const LONG = 'Inside: CI pipeline waits for the other parts, 11 min so far'
const WORDS = 'For the other parts: 2 of 3 here.'

function card(over: Partial<CalloutSpec> = {}): CalloutSpec {
  return { title: LONG, text: WORDS, tone: 'plain', tail: 'down', background: '#0f2440', resolution: 1, lines: 3, ...over }
}

describe('the title of a callout', () => {
  beforeEach(() => {
    printed = []
  })

  it('takes one row and ends in an ellipsis where it does not fit, as ever, when the card asks for no more', () => {
    const size = paintCallout(plateStandIn(), card())
    // 60 letters at six pixels are 360 px; a plate's words have 220 px.
    expect(printed).toHaveLength(2)
    expect(printed[0].text.endsWith('…')).toBe(true)
    expect(printed[0].text.length).toBeLessThan(LONG.length)
    expect(printed[1].text).toBe(WORDS)
    // One row of the title (16 px) and one of the words (15 px) between the plate's padding (7 px either side).
    expect(size.height).toBe(16 + 15 + 14)
    expect(size.width).toBeLessThanOrEqual(CALLOUT_WIDEST)
    // The words stand a title's row under the title.
    expect(printed[1].y - printed[0].y).toBe(15)
    expect(printed[0].x).toBe(printed[1].x)
    expect(printed[0].x).toBeGreaterThan(CALLOUT_TAIL)
  })

  it('takes a second row in place of the ellipsis where the card asks for two, and keeps its words', () => {
    const size = paintCallout(plateStandIn(), card({ titleLines: 2 }))
    expect(printed).toHaveLength(3)
    expect(`${printed[0].text} ${printed[1].text}`).toBe(LONG)
    expect(printed[0].text.includes('…') || printed[1].text.includes('…')).toBe(false)
    expect(printed[2].text).toBe(WORDS)
    // A row of 16 px more, the second title row under the first, the words under both.
    expect(size.height).toBe(16 * 2 + 15 + 14)
    expect(printed[1].y - printed[0].y).toBe(16)
    expect(printed[2].y - printed[1].y).toBe(15)
    expect(new Set(printed.map((one) => one.x)).size).toBe(1)
    expect(size.width).toBeLessThanOrEqual(CALLOUT_WIDEST)
  })

  it('keeps one row for a title that fits one, however many it may take; a title of three rows ends its second in an ellipsis', () => {
    const short = paintCallout(plateStandIn(), card({ title: 'Reviewers waits', titleLines: 2 }))
    expect(printed.map((one) => one.text)).toEqual(['Reviewers waits', WORDS])
    expect(short.height).toBe(16 + 15 + 14)
    printed = []
    paintCallout(plateStandIn(), card({ title: `${LONG} ${LONG}`, titleLines: 2 }))
    expect(printed).toHaveLength(3)
    expect(printed[1].text.endsWith('…')).toBe(true)
    // No title, no row of one; a card that asks for less than a row still has one.
    printed = []
    const bare = paintCallout(plateStandIn(), card({ title: undefined, titleLines: 2 }))
    expect(printed.map((one) => one.text)).toEqual([WORDS])
    expect(bare.height).toBe(15 + 14)
    printed = []
    paintCallout(plateStandIn(), card({ titleLines: 0 }))
    expect(printed).toHaveLength(2)
  })

  it('paints the plate again when the rows its title may take change, and not when nothing does', () => {
    const plate = plateStandIn()
    paintCallout(plate, card())
    expect(printed).toHaveLength(2)
    // The same card: nothing is printed again, and the size answered is the plate's own.
    paintCallout(plate, card())
    expect(printed).toHaveLength(2)
    paintCallout(plate, card({ titleLines: 2 }))
    expect(printed).toHaveLength(5)
  })
})
