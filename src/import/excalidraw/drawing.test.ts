import { describe, expect, it } from 'vitest'
import { IMPORT_LIMITS } from '../limits'
import { drawingOf } from './drawing'
import { arrow, box, frame, shape, text } from './testing/file'

const most = IMPORT_LIMITS.ofEach

/** The answer to those elements, with how often the roughness of an element was read: every object of them says 1, and counts each reading. */
function readingOf(elements: readonly unknown[]): { answer: ReturnType<typeof drawingOf>; reads: number } {
  let reads = 0
  const counting = { enumerable: true, get: () => (reads++, 1) }
  const answer = drawingOf(elements.map((element) => (typeof element === 'object' && element !== null ? Object.defineProperty({ ...element }, 'roughness', counting) : element)))
  return { answer, reads }
}

describe('how a drawing is found rough', () => {
  it('reads the roughness of each element that becomes a shape or an arrow once, in a file of the most of both, and of no other element', () => {
    const shapes = Array.from({ length: most }, (_, at) => box(`s${at}`, (at % 40) * 200, Math.floor(at / 40) * 120))
    const arrows = Array.from({ length: most }, (_, at) => arrow(`a${at}`, `s${at}`, `s${(at + 1) % most}`))
    const silent = [frame('f', 'Stage one', -100, -100, 9000, 4000), text('t', 'Billing', { containerId: 's0' }), shape('line', 'l', 0, 0), shape('freedraw', 'h', 0, 0), box('gone', 0, 0, { isDeleted: true }), 7, null]
    const { answer, reads } = readingOf([...shapes, ...arrows, ...silent])
    expect(['refused' in answer || answer.rough, reads]).toEqual([true, 2 * most])
  })

  it('reads no roughness past the most shapes and the most arrows of a file that is refused', () => {
    const { answer, reads } = readingOf([...Array.from({ length: most + 50 }, (_, at) => box(`s${at}`, at, 0)), ...Array.from({ length: most + 50 }, (_, at) => arrow(`a${at}`, 's0', 's1'))])
    expect(['refused' in answer, reads]).toEqual([true, 2 * most])
  })
})
