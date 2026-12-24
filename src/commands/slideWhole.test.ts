import { describe, expect, it } from 'vitest'
import { EDGE_ALLOWANCE, wholeOnSlide } from './slideWhole'
import type { ConnectorOnSlide, ShapeOnSlide } from './slideWhole'

/*
 * What a slide of Basic is about (./slideWhole.ts): made boxes on a stage of 1280 by 720. Every number is a
 * pixel of the page.
 */

const STAGE = { left: 0, top: 0, right: 1280, bottom: 720 }
/** The same stage where it lies 300 to the right and 60 down on the page. */
const STAGE_MOVED = { left: 300, top: 60, right: 1580, bottom: 780 }

const CORNERS = 8

function shape(id: string, left: number, top: number, more: Partial<ShapeOnSlide> = {}): ShapeOnSlide {
  return { id, box: { left, top, right: left + 120, bottom: top + 80 }, asked: CORNERS, answered: CORNERS, zone: null, ...more }
}

const INSIDE = shape('kiln', 400, 300)
/** Crosses the right-hand edge of the stage at nought by three pixels. */
const CUT = shape('loom', 1163, 300)
const OUTSIDE = shape('quay', 1700, 300)

const ids = (set: ReadonlySet<string> | undefined) => [...(set ?? [])].sort()
const rule = (shapes: ShapeOnSlide[], connectors: ConnectorOnSlide[] = [], frame = STAGE) => wholeOnSlide(shapes, frame, connectors)

describe('the shapes that a slide of Basic is about', () => {
  it('lets a box that lies inside the stage stand out, and one that an edge cuts by three pixels step back', () => {
    expect(ids(rule([INSIDE, CUT, OUTSIDE])?.nodes)).toEqual(['kiln'])
  })

  it('holds a box that touches an edge within the allowance of one pixel as whole, and no further', () => {
    expect(EDGE_ALLOWANCE).toBe(1)
    const touching = shape('vat', 1280 + EDGE_ALLOWANCE - 120, 300)
    const past = shape('vat', 1280 + EDGE_ALLOWANCE + 0.5 - 120, 300)
    expect(ids(rule([touching, CUT])?.nodes)).toEqual(['vat'])
    expect(rule([past, CUT])).toBeNull()
    const above = shape('vat', 400, -EDGE_ALLOWANCE)
    expect(ids(rule([above, CUT])?.nodes)).toEqual(['vat'])
  })

  it('holds a box against the stage as it lies on the page, not against nought', () => {
    const far = shape('mill', 1400, 500)
    expect(ids(rule([far, shape('weir', 10, 10)], [], STAGE_MOVED)?.nodes)).toEqual(['mill'])
    expect(ids(rule([far, shape('weir', 10, 10)], [], STAGE)?.nodes)).toEqual(['weir'])
  })

  it('leaves with the rest a shape with a corner that was not answered, though its box lies inside', () => {
    const behind = shape('silo', 500, 300, { answered: CORNERS - 1 })
    expect(ids(rule([INSIDE, behind])?.nodes)).toEqual(['kiln'])
  })

  it('leaves with the rest a shape with no box, and one that was asked no corner', () => {
    expect(ids(rule([INSIDE, shape('silo', 0, 0, { box: null, answered: 0 }), shape('dock', 500, 300, { asked: 0, answered: 0 })])?.nodes)).toEqual(['kiln'])
  })

  it('lets a zone stand out where a shape that stands in it does, though its own box is cut, and the zone around that one too', () => {
    const yard = shape('yard', 900, 200, { box: { left: 300, top: 200, right: 1500, bottom: 500 } })
    const town = shape('town', 0, 0, { box: { left: -400, top: 100, right: 1600, bottom: 600 } })
    const empty = shape('moor', 0, 0, { box: { left: -400, top: 610, right: 1600, bottom: 900 } })
    const lit = rule([{ ...INSIDE, zone: 'yard' }, { ...yard, zone: 'town' }, town, empty, { ...CUT, zone: 'yard' }])
    expect(ids(lit?.nodes)).toEqual(['kiln', 'town', 'yard'])
  })

  it('lets a connector stand out where both its ends do: one end of the rest and it steps back', () => {
    const second = shape('forge', 600, 300)
    const lit = rule([INSIDE, second, CUT], [
      { id: 'kiln-forge', from: 'kiln', to: 'forge' },
      { id: 'forge-loom', from: 'forge', to: 'loom' },
      { id: 'loom-nowhere', from: 'loom', to: 'gone' },
    ])
    expect(ids(lit?.edges)).toEqual(['kiln-forge'])
  })

  it('answers nothing where every shape is whole, where none is, and where there is no shape', () => {
    expect(rule([INSIDE, shape('forge', 600, 300)], [{ id: 'kiln-forge', from: 'kiln', to: 'forge' }])).toBeNull()
    expect(rule([CUT, OUTSIDE])).toBeNull()
    expect(rule([])).toBeNull()
  })

  it('answers nothing where the zones that stand out with their shapes leave nothing to step back', () => {
    const yard = shape('yard', 0, 0, { box: { left: -50, top: 200, right: 900, bottom: 500 } })
    expect(rule([{ ...INSIDE, zone: 'yard' }, yard])).toBeNull()
  })

  it('reads 5,000 boxes in one pass: one look at the box of each shape', () => {
    let looks = 0
    const many = Array.from({ length: 5000 }, (_, at) => {
      const made = shape(`s${at}`, (at % 50) * 40, Math.floor(at / 50) * 12)
      const { box } = made
      return Object.defineProperty(made, 'box', {
        get: () => {
          looks++
          return box
        },
      })
    })
    const lit = rule(many)
    expect(looks).toBe(5000)
    // 50 columns of 40 pixels, of which the box of 120 fits whole up to the column at 1160; 100 rows of 12, whole up to the row at 636.
    expect(lit?.nodes.size).toBe(30 * 54)
  })
})
