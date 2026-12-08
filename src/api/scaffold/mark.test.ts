import { describe, expect, it } from 'vitest'
import { marksRead, markWritten } from '../../model/formatMarks'
import { markOf, markText, readMark } from './mark'
import { textSum } from './sum'

describe('the mark file of a starter', () => {
  const files = [
    { path: 'README.md', text: '# A\n' },
    { path: 'agents/a/README.md', text: '# a\n' },
  ]

  it('names every file with the sum of its text, and is read back as it was written', () => {
    const mark = markOf('A', files)
    expect(mark.files).toEqual({ 'README.md': textSum('# A\n'), 'agents/a/README.md': textSum('# a\n') })
    expect(JSON.parse(markText(mark))).toEqual({ madeBy: 'arch3d scaffold', form: 1, drawing: 'A', files: mark.files })
    expect(readMark(markText(mark))).toEqual(mark)
  })

  it.each(['', 'not json', '[]', '{"madeBy":"somebody else","files":{}}', '{"madeBy":"arch3d scaffold","files":[]}'])('reads %j as no mark', (text) => {
    expect(readMark(text)).toBeNull()
  })

  it('reads a mark made under either word as the same mark, and writes it to the same bytes', () => {
    const mark = markOf('A', files)
    const text = markText(mark)
    const said = `"madeBy": "${markWritten('starter')}"`
    expect(text).toContain(said)
    for (const madeBy of marksRead('starter')) {
      const read = readMark(text.replace(said, `"madeBy": "${madeBy}"`))
      expect(read).toEqual(mark)
      expect(markText(read!)).toBe(text)
      // To the letter: in other capitals, with a space more or without its tail it is nobody's mark.
      for (const none of [madeBy.toUpperCase(), `${madeBy} `, madeBy.replace(' ', '  '), madeBy.split(' ')[0]]) {
        expect(readMark(text.replace(said, `"madeBy": "${none}"`)), none).toBeNull()
      }
    }
  })

  it('gives a changed text another sum, and the same text the same sum', () => {
    expect(textSum('# a\n')).toBe(textSum('# a\n'))
    expect(textSum('# a\n')).not.toBe(textSum('# b\n'))
    expect(textSum('# a\n')).not.toBe(textSum('# a\n\n'))
  })
})
