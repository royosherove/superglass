import { describe, expect, it } from 'vitest'
import { onArrowLine, rimPoints } from './rimPointing'
import type { RimUnder } from './rimPointing'

/**
 * The rim points and speaks only where it has the press: a handle of a selected shape that stands on a leaving
 * line has the press there, and the canvas says nothing of the line under it.
 */

const LINE: RimUnder = { key: 'e1.target', on: 'arrow', words: 'Go to CI pipeline, outside this diagram. The app chooses.' }
const SQUARE: RimUnder = { key: 'e1.target', on: 'square', words: 'The list: where this goes in.' }

describe('what the rim shows and says for the pointer', () => {
  it('says what a press on a line does where that line’s arrow has the pointer', () => {
    expect(rimPoints(LINE, 'e1.target')).toBe(LINE)
  })

  it('takes hold of the ring’s square where its plate has the pointer', () => {
    expect(rimPoints(SQUARE, 'e1.target')).toBe(SQUARE)
  })

  it('says nothing of a line under a handle of a selected shape that has the pointer: no arrow of the rim has it', () => {
    expect(rimPoints(LINE, null)).toBeNull()
  })

  it('says nothing of a line while another arrow has the pointer: a press there would not be this line’s', () => {
    expect(rimPoints(LINE, 'e2.source')).toBeNull()
  })

  it('says nothing where the pointer is on nothing of the rim, whatever had it a moment before', () => {
    expect(rimPoints(null, 'e1.target')).toBeNull()
  })
})

describe('where a shape’s connection dots step aside for an arrow', () => {
  it('on the arrow’s own line: a press there takes the arrow, so no dot is offered there', () => {
    expect(onArrowLine(LINE)).toBe(true)
  })

  it('not on a plate, whose name and square stand beside the shape and never on its dots', () => {
    expect(onArrowLine(SQUARE)).toBe(false)
  })

  it('not where the pointer is on nothing of the rim', () => {
    expect(onArrowLine(null)).toBe(false)
  })
})
