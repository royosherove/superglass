import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SHAPE_KINDS } from '../model/shapeFilter'
import { sourcesOf } from '../testing/imports'
import { byHand } from './on'
import type { FreehandPlan } from './on'
import { chance, seedOf } from './seed'
import { WIREFRAME_WASH, wireframeFace, wireframeFill } from './wireframe'

/** A plan that draws every line by hand: under it a kind wears a wire where the one place says so. */
const EVERY_LINE: FreehandPlan = { passes: 2, every: true, hatch: true }
const wears = (kind: (typeof SHAPE_KINDS)[number]): boolean => byHand(EVERY_LINE, 'edges', kind)

const OPACITIES = [1, 0.5, 0]
/** Each kind with each opacity: 48 rows. */
const SHAPES = SHAPE_KINDS.flatMap((kind) => OPACITIES.map((opacity) => ({ kind, opacity })))

describe('what stays of the fill of a shape in a wireframe', () => {
  it('is a part of the fill, and some of it', () => {
    expect(WIREFRAME_WASH).toBeGreaterThan(0)
    expect(WIREFRAME_WASH).toBeLessThan(0.5)
  })

  it('walks sixteen kinds, eight of which wear a wire', () => {
    expect(SHAPE_KINDS).toHaveLength(16)
    expect(SHAPE_KINDS.filter(wears)).toHaveLength(8)
  })

  it.each([
    ['the switch is off', false, true],
    ['the view is flat', true, false],
  ])('is the whole fill of every kind while %s', (_why, on, in3d) => {
    for (const { kind, opacity } of SHAPES) expect(wireframeFill(on, in3d, wears(kind), opacity), kind).toBe(opacity)
  })

  it('is the whole fill of a shape that wears no wire', () => {
    for (const { kind, opacity } of SHAPES) expect(wireframeFill(true, true, false, opacity), kind).toBe(opacity)
  })

  it('is the wash of a kind that wears a wire, switched on in 3D, and the whole fill of every other kind', () => {
    for (const { kind, opacity } of SHAPES) expect(wireframeFill(true, true, wears(kind), opacity), kind).toBe(wears(kind) ? opacity * WIREFRAME_WASH : opacity)
  })

  it('is never above the fill that came in, over 1,000 opacities of one seed', () => {
    const next = chance(seedOf('a thousand fills'))
    const above: number[] = []
    for (let at = 0; at < 1000; at++) {
      const opacity = next()
      if (!(wireframeFill(true, true, true, opacity) <= opacity)) above.push(opacity)
    }
    expect(above).toEqual([])
  })

  it.each([
    ['not a number', Number.NaN],
    ['infinity', Number.POSITIVE_INFINITY],
    ['minus nought', -0],
    ['a number far above 1', 1e308],
    ['a number under nought', -0.5],
    ['a text', 'half' as unknown as number],
  ])('hands %s back as it came', (_what, value) => {
    expect(Object.is(wireframeFill(true, true, true, value), value)).toBe(true)
  })
})

describe('the shape as what lies on its face is read in a wireframe', () => {
  /** A dark shape that cannot be written in: a row that changed it would throw. */
  const LEDGER = Object.freeze({ id: 'ledger', label: 'Ledger', style: Object.freeze({ fill: '#1f2a44' as string, textColor: 'auto', opacity: 1 }) })
  const CANVAS = '#ffffff'

  it('goes on with the canvas as its fill where its fill is the wash, and with all else of it as it came', () => {
    expect(wireframeFace(true, true, true, LEDGER, CANVAS)).toEqual({ id: 'ledger', label: 'Ledger', style: { fill: CANVAS, textColor: 'auto', opacity: 1 } })
    expect(LEDGER.style.fill).toBe('#1f2a44')
  })

  it.each([
    ['the switch is off', false, true, true],
    ['the view is flat', true, false, true],
    ['it wears no wire', true, true, false],
  ])('is the shape that came, the same one, while %s', (_why, on, in3d, wired) => {
    expect(wireframeFace(on, in3d, wired, LEDGER, CANVAS)).toBe(LEDGER)
  })

  it('answers for the canvas for the eight kinds whose fill is the wash and for the fill for the other eight', () => {
    const read = SHAPE_KINDS.map((kind) => wireframeFace(true, true, wears(kind), LEDGER, CANVAS).style.fill)
    expect(read).toEqual(SHAPE_KINDS.map((kind) => (wireframeFill(true, true, wears(kind), 1) < 1 ? CANVAS : LEDGER.style.fill)))
    expect(read.filter((fill) => fill === CANVAS)).toHaveLength(8)
  })
})

describe('the sources of the app', () => {
  it('multiply by the wash in the one pure file alone', () => {
    const root = fileURLToPath(new URL('../..', import.meta.url))
    const naming = sourcesOf('src').filter((file) => /\bWIREFRAME_WASH\b/.test(readFileSync(resolve(root, file), 'utf8')))
    expect(naming).toEqual(['src/freehand/wireframe.ts'])
  })
})
