import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { countHomeLoops, homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

// The door's own askings of the count are watched; what the model reckons inside itself is not.
vi.mock('../model/homeLoop', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/homeLoop')>()
  return { ...real, countHomeLoops: vi.fn(real.countHomeLoops) }
})

const counted = vi.mocked(countHomeLoops)

/** A document with the shapes a, b, c and d and no loop. */
function fourShapes(): ArchDocument {
  return applyOps(
    createDocument('Counted'),
    ['a', 'b', 'c', 'd'].map((id) => ({ op: 'addShape', id, label: id })),
  ).doc
}

describe('how often a batch counts the loops of its document', () => {
  // In braces: a function that a hook returns is run again when its row ends.
  beforeEach(() => {
    counted.mockClear()
  })

  it('once for a run of addLoop, however long', () => {
    const { doc } = applyOps(fourShapes(), [
      { op: 'addLoop', home: 'a', end: 'b' },
      { op: 'addLoop', home: 'a', end: 'c' },
      { op: 'addLoop', home: 'a', end: 'd' },
      { op: 'addLoop', home: 'b', end: 'c' },
    ])
    expect(homeLoopsOf(doc)).toHaveLength(4)
    expect(counted).toHaveBeenCalledTimes(1)
  })

  it('never for a shape and then a loop to it, over and over: each loop is laid as a loop alone is', () => {
    const shapes = Array.from({ length: 12 }, (_, at) => ({ op: 'addShape', id: `q${at}`, label: `Q ${at}` }))
    const { doc } = applyOps(
      fourShapes(),
      shapes.flatMap((shape) => [shape, { op: 'addLoop', home: shape.id, end: 'a' }]),
    )
    expect(homeLoopsOf(doc)).toHaveLength(shapes.length)
    expect(counted).not.toHaveBeenCalled()
  })

  it('once more for a run that begins after another operation', () => {
    const { doc } = applyOps(fourShapes(), [
      { op: 'addLoop', home: 'a', end: 'b' },
      { op: 'addLoop', home: 'a', end: 'c' },
      { op: 'updateShape', shape: 'd', label: 'D' },
      { op: 'addLoop', home: 'a', end: 'd' },
      { op: 'addLoop', home: 'b', end: 'c' },
    ])
    expect(homeLoopsOf(doc)).toHaveLength(4)
    expect(counted).toHaveBeenCalledTimes(2)
  })
})
