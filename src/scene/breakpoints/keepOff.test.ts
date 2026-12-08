import { describe, expect, it } from 'vitest'
import { placeCallouts } from '../factory/plateLayout'
import type { Box } from '../factory/plateLayout'
import { setTextBoxes, textBoxesOf } from '../factory/stageText'
import names from '../names/ShapeNames.tsx?raw'
import { markBox } from './breakRules'

/**
 * What keeps off the mark of a breakpoint: the mark adds to what a shape shows, and
 * what stands there steps aside for it. The marks say their boxes to the stage's book of texts
 * (./BreakMarks.tsx), and whatever lays words out beside a shape asks the book for them. Held here: the work's
 * name tag, which is one of the two plates that are drawn wherever they must be and so could have stayed on
 * the mark. The words of a sign are held on the mounted stage (src/scene/factory/WaitSigns.test.tsx). A READABLE
 * NAME KEEPS OFF A SIGN'S ROOM: the names ask the rooms in their own drawing
 * (./markRooms.ts), never the book, which is a drawing old while the view moves: held below by the text of
 * their file, and on the names' own rule in scene/names/marks.test.tsx.
 */

const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('the work’s name tag beside a mark', () => {
  /** A piece of work on the top edge of a shape whose north-west corner is at 440, 252: its tag stands over it, 119 by 45. */
  const tag = { avoid: { x: 470, y: 240, width: 22, height: 22 }, width: 119, height: 45 }
  const frame = { width: 932, height: 614 }

  it('steps to another side of its piece of work when the mark of the stop stands where it stood, though it is one of the plates that never give way', () => {
    const mark = markBox({ x: 440, y: 252 }, true)
    const [alone] = placeCallouts([tag], undefined, frame, [])
    expect(overlap({ ...alone, width: tag.width, height: tag.height }, mark)).toBe(true)
    const [beside] = placeCallouts([tag], undefined, frame, [mark])
    expect(beside.out).toBeUndefined()
    expect(overlap({ ...beside, width: tag.width, height: tag.height }, mark)).toBe(false)
  })
})

describe('the readable names and a sign', () => {
  it('the names ask every sign’s room in the drawing they lay out, with that drawing’s camera, and never the marks’ book', () => {
    expect(names).toContain('const rooms = markRooms(doc, ui, (foot) => seenAt(foot, root, camera, width, height))')
    // The rooms stand among what every name keeps off, and the rule is told which boxes they are: a name with no other place stays under a sign.
    expect(names).toContain("...textBoxesOf('doors'), ...rooms]")
    expect(names).toContain('before, rooms,')
    expect(names).not.toContain("'breaks'")
  })

  it('a box the marks say to their book changes no list of the names’ books', () => {
    setTextBoxes('names', [{ x: 10, y: 10, width: 40, height: 16 }])
    setTextBoxes('hand', [{ x: 80, y: 10, width: 40, height: 16 }])
    const before = [textBoxesOf('names'), textBoxesOf('hand')]
    setTextBoxes('breaks', [markBox({ x: 440, y: 252 }, true)])
    expect(textBoxesOf('names')).toBe(before[0])
    expect(textBoxesOf('hand')).toBe(before[1])
    for (const book of ['names', 'hand', 'breaks'] as const) setTextBoxes(book, [])
  })
})
