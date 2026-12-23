import { describe, expect, it } from 'vitest'
import { carriedInLoopRoom } from './copy'
import { createDocument } from './defaults'
import { contentOf } from './diagrams'
import { homeLoopsOf } from './homeLoop'
import { withLoopedDiagrams, withManyHomeLoops } from './testing/homeLoops'
import type { SubDiagram } from './types'
import { LIMITS } from './validate'

/** The loops inside diagrams that come into a document with pasted shapes share the room of the document. */

/** A diagram that pasted shapes bring along, with so many loops (`m0`, `m1`, ...) among shapes of its own. */
const carried = (id: string, loops: number): SubDiagram => ({ id, name: id, ...contentOf(withManyHomeLoops(createDocument(id), loops)) })
/** A document that has room for so many loops more. */
const withRoomFor = (room: number) => withManyHomeLoops(withLoopedDiagrams(createDocument('Taking'), 9, LIMITS.loops), LIMITS.loops - room)
const ids = (diagram: SubDiagram) => homeLoopsOf(diagram).map((loop) => loop.id)

describe('diagrams that come into a document with pasted shapes', () => {
  it('are handed back as they came where the document has room for every loop', () => {
    const come = [carried('g_one', 3), carried('g_two', 4)]
    const held = carriedInLoopRoom(withRoomFor(7), come)
    expect(held.homeLoopsPast).toBe(0)
    expect(held.diagrams[0]).toBe(come[0])
    expect(held.diagrams[1]).toBe(come[1])
  })

  it('take the room in their order: the first whole, the next its first loops, the last none', () => {
    const held = carriedInLoopRoom(withRoomFor(5), [carried('g_one', 3), carried('g_two', 4), carried('g_three', 2)])
    expect(held.diagrams.map(ids)).toEqual([['m0', 'm1', 'm2'], ['m0', 'm1'], []])
    expect(held.homeLoopsPast).toBe(4)
  })

  it('keep their shapes, and no record of loops where none found room', () => {
    const come = carried('g_one', 3)
    const [kept] = carriedInLoopRoom(withRoomFor(0), [come]).diagrams
    expect(kept.nodes).toBe(come.nodes)
    expect(Object.hasOwn(kept, 'loops')).toBe(false)
  })

  it('are not changed themselves', () => {
    const come = carried('g_one', 3)
    carriedInLoopRoom(withRoomFor(1), [come])
    expect(ids(come)).toEqual(['m0', 'm1', 'm2'])
  })

  it('bring nothing where none came', () => {
    expect(carriedInLoopRoom(withRoomFor(0), [])).toEqual({ diagrams: [], homeLoopsPast: 0 })
  })
})
