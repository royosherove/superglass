import { afterEach, describe, expect, it, vi } from 'vitest'
import { marksRead, markWritten } from '../../model/formatMarks'
import { TECH, techForms, type TechWords } from '../../name.mjs'
import { markOf, markText, NAMES_READ, NAMES_WRITTEN, namesKept, readMark } from './mark'
import { textSum } from './sum'

/** The names of a starter's two files as they are with made-up technical words in the declaration's place. */
async function namesOf(words: TechWords): Promise<typeof import('./mark')> {
  vi.resetModules()
  vi.doMock('../../name.mjs', () => ({ TECH: techForms(words) }))
  return import('./mark')
}

afterEach(() => {
  vi.doUnmock('../../name.mjs')
  vi.resetModules()
})

describe('the mark file of a starter', () => {
  const files = [
    { path: 'README.md', text: '# A\n' },
    { path: 'agents/a/README.md', text: '# a\n' },
  ]

  it('names every file with the sum of its text, and is read back as it was written', () => {
    const mark = markOf('A', files)
    expect(mark.files).toEqual({ 'README.md': textSum('# A\n'), 'agents/a/README.md': textSum('# a\n') })
    expect(JSON.parse(markText(mark))).toEqual({ madeBy: 'superglass scaffold', form: 1, drawing: 'A', files: mark.files })
    expect(readMark(markText(mark))).toEqual(mark)
  })

  it.each(['', 'not json', '[]', '{"madeBy":"somebody else","files":{}}', '{"madeBy":"superglass scaffold","files":[]}'])('reads %j as no mark', (text) => {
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

  it('gives a new starter the two names of the word that its mark file is written with: the earlier word’s while the form waits, today’s once it has turned, whatever the drawing’s own form says', async () => {
    const pair = (word: string) => ({ markFile: `.${word}-starter.json`, drawingFile: `docs/drawing.${word}.json` })
    const words = { word: 'kit', earlier: ['quib', 'zed'] }
    // The drawing's own form has turned, and the mark file's name waits: the starter's drawing waits with it.
    const waits = await namesOf({ ...words, notYet: ['starterMark'] })
    expect(waits.NAMES_READ).toEqual(['kit', 'quib', 'zed'].map(pair))
    expect(waits.NAMES_WRITTEN).toEqual(pair('quib'))
    // The mark file's name has turned, and the drawing's own form waits: the starter's drawing has turned with its mark file.
    const turned = await namesOf({ ...words, notYet: ['drawing'] })
    expect(turned.NAMES_READ).toEqual(['kit', 'quib', 'zed'].map(pair))
    expect(turned.NAMES_WRITTEN).toEqual(pair('kit'))
    // Today's declaration: a new starter has the pair whose mark file the declaration writes.
    expect(NAMES_READ.map((names) => names.markFile)).toEqual(TECH.starterMark.read)
    expect(NAMES_WRITTEN).toBe(NAMES_READ[TECH.starterMark.read.indexOf(TECH.starterMark.written)])
  })

  it('reads the names of a starter from its mark file: the drawing’s file as the mark file names it, under any word, and the one of the mark file’s own word where it names none', () => {
    for (const { markFile } of NAMES_READ) {
      for (const { drawingFile } of NAMES_READ) expect(namesKept(markFile, markOf('A', [...files, { path: drawingFile, text: '{}' }]))).toEqual({ markFile, drawingFile })
    }
    for (const names of NAMES_READ) expect(namesKept(names.markFile, markOf('A', files))).toEqual(names)
    // A mark file whose name no word spells, and which names no drawing: the drawing of a new starter.
    expect(namesKept('.mark.json', markOf('A', files))).toEqual({ markFile: '.mark.json', drawingFile: NAMES_WRITTEN.drawingFile })
  })

  it('gives a changed text another sum, and the same text the same sum', () => {
    expect(textSum('# a\n')).toBe(textSum('# a\n'))
    expect(textSum('# a\n')).not.toBe(textSum('# b\n'))
    expect(textSum('# a\n')).not.toBe(textSum('# a\n\n'))
  })
})
