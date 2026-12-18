import { describe, expect, it } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { layOutNames, namePlaces } from './nameRules'
import type { NameAsk, NamePlace } from './nameRules'

/*
 * A readable name that says less than its shape's label (`readableName` of firstLine.ts): the shape keeps its
 * label drawn, so the name never stands where that label is.
 */

const SHAPE: Box = { x: 400, y: 300, width: 140, height: 90 }
const FRAME = { width: 1280, height: 720 }
const ask = (more: Partial<NameAsk> = {}): NameAsk => ({ id: 'a', width: 76, height: 16, lies: 'face', shape: SHAPE, ...more })
const placesOf = (name: NameAsk): NamePlace[] => namePlaces(name).map(({ place }) => place)
const laid = (name: NameAsk): NamePlace | null => layOutNames([name], { frame: FRAME, before: [], signs: [], tabs: [], lines: [], shapes: [{ id: name.id, box: name.shape }] }).names.get(name.id)?.place ?? null

describe('a name whose shape keeps its label', () => {
  it('does not stand on the face of its shape, though its block has room there', () => {
    expect(placesOf(ask())).toEqual(['face', 'under', 'over', 'right', 'left'])
    expect(placesOf(ask({ labelStays: true }))).toEqual(['under', 'over', 'right', 'left'])
  })

  it('does not stand under a shape whose label hangs under it', () => {
    expect(placesOf(ask({ lies: 'under' }))).toEqual(['under', 'over', 'right', 'left'])
    expect(placesOf(ask({ lies: 'under', labelStays: true }))).toEqual(['over', 'right', 'left'])
  })

  it('does not stand over a shape whose label stands up over it', () => {
    expect(placesOf(ask({ lies: 'under', upright: true }))).toEqual(['over', 'under', 'right', 'left'])
    expect(placesOf(ask({ lies: 'under', upright: true, labelStays: true }))).toEqual(['under', 'right', 'left'])
  })

  it('keeps the box of every place it has left', () => {
    const boxes = (name: NameAsk): Box[] => namePlaces(name).filter(({ place }) => place !== 'face').map(({ box }) => box)
    expect(boxes(ask({ labelStays: true }))).toEqual(boxes(ask()))
  })

  it('is laid under its shape where a name that says the whole label lies on the face', () => {
    expect(laid(ask())).toBe('face')
    expect(laid(ask({ labelStays: true }))).toBe('under')
  })

  it('a zone keeps the places of its title', () => {
    const corners = [
      { x: 400, y: 300 },
      { x: 540, y: 300 },
      { x: 540, y: 390 },
      { x: 400, y: 390 },
    ]
    expect(placesOf(ask({ lies: 'corner', corners, labelStays: true }))).toEqual(placesOf(ask({ lies: 'corner', corners })))
  })
})
