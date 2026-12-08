import { describe, expect, it } from 'vitest'
import type { ShapeFilter } from '../../model/shapeFilter'
import { shapesSaid } from './said'

/* A filter of shapes in a person's words (said.ts), where it can be said in a few. */

describe('a filter of shapes, said to a person', () => {
  it.each<[string, ShapeFilter, string | null]>([
    ['the concepts it names, as the catalogue names them', { concept: ['production', 'deploy', 'release'] }, 'Production, Deploy or Release'],
    ['two concepts', { concept: ['approval-gate', 'release'] }, 'Approval gate or Release'],
    ['one concept', { concept: ['approval-gate'] }, 'Approval gate'],
    ['a concept the catalogue does not have, by what was written', { concept: ['no-such-concept'] }, 'no-such-concept'],
    ['the name it asks for', { label: '*production*' }, 'shape named "*production*"'],
    ['nothing, where it names another field', { does: ['agent'] }, null],
    ['nothing, where it names more than one field', { concept: ['production'], connected: true }, null],
    ['nothing, where it names no field', {}, null],
  ])('is %s', (_what, filter, said) => {
    expect(shapesSaid(filter)).toBe(said)
  })
})
