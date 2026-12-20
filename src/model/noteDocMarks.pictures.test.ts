import { describe, expect, it } from 'vitest'
import { holdsAMark } from './noteDocMarks'
import { PNG } from './testing/pictures'

describe('whether the text of a note holds a mark, asked with the pictures of the note', () => {
  it('is yes for a line that names a picture of the note, there or gone, and no for the same line on a note without it', () => {
    expect(holdsAMark('Seen at the gate\n![the gate](picture 1)', [PNG])).toBe(true)
    expect(holdsAMark('Seen at the gate\n![the gate](picture 1)', [''])).toBe(true)
    expect(holdsAMark('Seen at the gate\n![the gate](picture 1)')).toBe(false)
  })
})
