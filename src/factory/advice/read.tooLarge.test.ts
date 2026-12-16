import { describe, expect, it } from 'vitest'
import { insideFirst, tooLarge } from '../../testing/tooLarge'
import { readFactory } from '../engine'
import { TOO_LARGE_TO_RUN } from '../words/tooLarge'
import { GROUP_WORDS } from './advice'
import { drawingLines } from './read'

describe('the lines over the list of Build, of a drawing too large to run', () => {
  const over = tooLarge()
  const graph = readFactory(over)

  it('are one line that says so and points at the row of the list, with no name and no figure', () => {
    expect(drawingLines(over, graph)).toEqual([TOO_LARGE_TO_RUN])
    expect(TOO_LARGE_TO_RUN).toBe(`This drawing is too large to run: the row under ${GROUP_WORDS.error} says why.`)
    expect(TOO_LARGE_TO_RUN.length).toBeLessThanOrEqual(120)
  })

  it('say inside an opened diagram what it holds, then that line', () => {
    expect(drawingLines(insideFirst(over), graph)).toEqual(['Inside Holder: 333 shapes that take part.', TOO_LARGE_TO_RUN])
  })

  it('are as they were where the open diagram is read alone', () => {
    const inside = insideFirst(over)
    expect(drawingLines(inside, readFactory(inside, { root: 'in' }))).toEqual(['Inside Holder: 333 shapes that take part.', 'No work comes in from outside.'])
  })

  it('are as they were with one shape fewer opening the diagram', () => {
    const under = tooLarge(299)
    const whole = readFactory(under)
    expect(drawingLines(under, whole)).toEqual(['This drawing runs as 301 shapes that take part.', 'Nothing starts work yet.'])
    expect(drawingLines(insideFirst(under), whole)).toEqual(['Inside Holder: 333 shapes that take part.', 'Work from outside comes in at in0.'])
  })
})
