import { describe, expect, it } from 'vitest'
import type { ShapeFilter } from '../../model/shapeFilter'
import { checkShapes } from './check'
import { shapesSaid } from './said'

/* A filter of shapes in a person's words (said.ts), where it can be said in a few. */

/** A text made from the numbers of its marks. */
const marks = (...units: number[]): string => String.fromCharCode(...units)

describe('a filter of shapes, said to a person', () => {
  it.each<[string, ShapeFilter, string | null]>([
    ['the concepts it names, as the catalogue names them', { concept: ['production', 'deploy', 'release'] }, 'Production, Deploy or Release'],
    ['two concepts', { concept: ['approval-gate', 'release'] }, 'Approval gate or Release'],
    ['one concept', { concept: ['approval-gate'] }, 'Approval gate'],
    ['a concept the catalogue does not have, by what was written', { concept: ['no-such-concept'] }, 'no-such-concept'],
    ['the name it asks for', { label: '*production*' }, 'shape named "*production*"'],
    ['the name it asks for on one line, its marks written out', { label: `a${marks(10, 0x202e)}b "c"` }, 'shape named "a\\n\\u202eb \\"c\\""'],
    ['a concept the catalogue does not have on one line, its marks written out', { concept: [`a${marks(10, 27)}b`] }, 'a\\n\\u001bb'],
    ['nothing, where it names another field', { does: ['agent'] }, null],
    ['nothing, where it names more than one field', { concept: ['production'], connected: true }, null],
    ['nothing, where it names no field', {}, null],
  ])('is %s', (_what, filter, said) => {
    expect(shapesSaid(filter)).toBe(said)
  })

  it('says the name that the check of an extension read on one line', () => {
    const problems: string[] = []
    const read = checkShapes({ label: `a${marks(10, 0x202e)}b` }, problems, 'content.reaches')
    expect([problems, read && shapesSaid(read)]).toEqual([[], 'shape named "a\\n\\u202eb"'])
  })
})
