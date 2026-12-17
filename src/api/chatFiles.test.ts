import { describe, expect, it } from 'vitest'
import { countingList } from '../testing/countingList'
import { regionFlag, tagLetters } from '../model/testing/tagBlock'
import { FILES_A_MESSAGE, fileName, fileNameOfPath, fileNamesRead } from './chatFiles'

/** A mark that turns the direction of text and a break of the line, each by its number. */
const TURNS_TEXT = String.fromCharCode(0x202e)
const LINE_BREAK = String.fromCharCode(0x2028)

describe('the files of a message, as a chat names them', () => {
  it('a message names at most 8 files', () => {
    expect(FILES_A_MESSAGE).toBe(8)
  })

  it('a name is the last part of a path, by either mark that parts one', () => {
    expect(fileName('/Users/you/code/shop/notes.md')).toBe('notes.md')
    expect(fileName('C:\\Users\\you\\code\\shop\\page.html')).toBe('page.html')
    expect(fileName('~/code/shop/docs\\mixed/last.txt')).toBe('last.txt')
    expect(fileName('notes.md')).toBe('notes.md')
  })

  it('a name keeps its blanks and its quote, and is one line with no unseen mark', () => {
    expect(fileName('/code/two  blanks "here" .md')).toBe('two  blanks "here" .md')
    expect(fileName(`/code/a${TURNS_TEXT}b\n${LINE_BREAK}c.md`)).toBe('abc.md')
    expect(fileName(`/code/plan${tagLetters('hidden')}.md`), 'a word in tag letters').toBe('plan.md')
    const [first, second] = tagLetters('A').split('')
    expect(fileName(`/code/a${first}${TURNS_TEXT}${second}${first}${LINE_BREAK}${second}b.md`), 'two halves of a tag letter that meet').toBe('ab.md')
    expect(fileName(`/code/${regionFlag('gbsct')}.md`), 'the flag of a region').toBe(`${regionFlag('gbsct')}.md`)
  })

  it('a name is cut to what a file system takes for one, and never in the middle of a sign', () => {
    expect(fileName(`/code/${'n'.repeat(400)}`)).toBe('n'.repeat(255))
    const signs = fileName(`/code/${'\u{1F600}'.repeat(300)}`)
    expect(Array.from(signs)).toEqual(Array.from({ length: 255 }, () => '\u{1F600}'))
  })

  it('a path that ends at a folder has no name', () => {
    expect(fileName('/code/shop/')).toBe('')
  })
})

describe('the name of a file on the page, from its whole path', () => {
  it('under a folder of a Mac or of Linux a backslash is a letter of a name: the name is what stands after the last slash', () => {
    expect(fileNameOfPath('/Users/you/code/shop/notes.md')).toBe('notes.md')
    expect(fileNameOfPath('/Users/you/code/shop/.env\\notes.md')).toBe('.env\\notes.md')
    expect(fileNameOfPath('~/code/shop/docs/report\\id_rsa')).toBe('report\\id_rsa')
  })

  it('under a Windows folder either mark parts the path', () => {
    expect(fileNameOfPath('C:\\Users\\you\\shop/docs\\page.html')).toBe('page.html')
    expect(fileNameOfPath('C:/shop/sub\\notes.md')).toBe('notes.md')
    expect(fileNameOfPath('\\\\host\\share\\shop/notes.md')).toBe('notes.md')
  })

  it('is one line with no unseen mark, cut to what a file system takes; a path that ends at a folder has no name', () => {
    expect(fileNameOfPath(`/code/a${TURNS_TEXT}b\n${LINE_BREAK}c.md`)).toBe('abc.md')
    expect(fileNameOfPath(`/code/${'n'.repeat(400)}`)).toBe('n'.repeat(255))
    expect(fileNameOfPath('/code/shop/')).toBe('')
  })
})

describe('the names a kept chat holds, read as the text of a stranger', () => {
  it('reads names as they were kept, in their order', () => {
    expect(fileNamesRead(['notes.md', 'two  blanks.md'])).toEqual(['notes.md', 'two  blanks.md'])
  })

  it('a planted path gives its last part and never a place', () => {
    expect(fileNamesRead(['/Users/you/.ssh/id_ed25519', 'C:\\Users\\you\\keys.txt', '../../up.md'])).toEqual(['id_ed25519', 'keys.txt', 'up.md'])
  })

  it('reads texts alone, and at most as many as a message takes', () => {
    expect(fileNamesRead([7, null, { path: '/a/b' }, ['/a/b'], 'kept.md', ''])).toEqual(['kept.md'])
    expect(fileNamesRead(Array.from({ length: 1000 }, (_, at) => `/planted/${at}.md`))).toEqual(Array.from({ length: FILES_A_MESSAGE }, (_, at) => `${at}.md`))
  })

  it('reads 8 entries of a list of 10,000 names: none after the eighth name that it keeps', () => {
    let read = 0
    const names = countingList(Array.from({ length: 10_000 }, (_, at) => `/planted/${at}.md`), () => (read += 1))
    expect(fileNamesRead(names)).toEqual(Array.from({ length: FILES_A_MESSAGE }, (_, at) => `${at}.md`))
    expect(read).toBe(FILES_A_MESSAGE)
  })

  it('reads a list in which fewer than eight entries are names to its end: 100 entries for 7 names', () => {
    let read = 0
    const entries = countingList(Array.from({ length: 100 }, (_, at) => (at < 7 ? `${at}.md` : at)), () => (read += 1))
    expect(fileNamesRead(entries)).toEqual(Array.from({ length: 7 }, (_, at) => `${at}.md`))
    expect(read).toBe(100)
  })

  it('anything that is no list holds no name', () => {
    for (const planted of [undefined, null, 7, '/a/path.md', { 0: '/a/path.md', length: 1 }]) expect(fileNamesRead(planted)).toEqual([])
  })
})
