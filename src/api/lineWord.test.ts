import { describe, expect, it } from 'vitest'
import { commandLine, LINE_PLACE } from './connect'
import { showLines } from './fields'
import { isClean, isSaid, LONGEST_WORD, onWindows, pathInLine, quoted } from './lineWord'
import { isPath, LONGEST_PATH, quoted as quotedForTheCommandLine } from './shellWord'

/** The one rule of a word of a line to copy: what is said at all, and what the page and the command line make of it. */

const mark = (point: number): string => String.fromCodePoint(point)
const text = (...points: number[]): string => points.map(mark).join('')
const BACKSLASH = mark(0x5c)
const PLACE = LINE_PLACE.script.word

/** Every number that a mark can have, the halves of pairs too. */
const EVERY_POINT = 0x110000

describe('a word that is said', () => {
  it('is not empty and no longer than the longest path that a system takes', () => {
    expect(isSaid('')).toBe(false)
    expect(isClean('')).toBe(true)
    expect(pathInLine('', PLACE)).toBe(PLACE)
    expect(isSaid('a'.repeat(LONGEST_WORD))).toBe(true)
    expect(isSaid('a'.repeat(LONGEST_WORD + 1))).toBe(false)
  })

  it('holds a joiner where a script writes one: between Persian letters, after a Hindi accent, between the pictures of an emoji', () => {
    expect(isSaid(text(0x645, 0x6cc, 0x200c, 0x62e))).toBe(true)
    expect(isSaid(text(0x915, 0x94d, 0x200d, 0x937))).toBe(true)
    expect(isSaid(text(0x1f469, 0x200d, 0x1f4bb))).toBe(true)
    expect(isSaid(text(0x1f44b, 0x1f3fd, 0x200d, 0x1f4bb))).toBe(true)
    expect(isSaid(text(0x2764, 0xfe0f, 0x200d, 0x1f525))).toBe(true)
  })

  it('holds no joiner that begins it, follows a plain letter, a digit, a blank or another joiner: no word is made of joiners', () => {
    for (const joiner of [0x200c, 0x200d]) {
      expect(isSaid(text(joiner, 0x61))).toBe(false)
      expect(isSaid(text(0x61, joiner, 0x62))).toBe(false)
      expect(isSaid(text(0x37, joiner, 0x38))).toBe(false)
      expect(isSaid(text(0x645, 0x20, joiner, 0x62e))).toBe(false)
      expect(isSaid(text(0x645, joiner, joiner, 0x62e))).toBe(false)
      expect(isSaid(mark(joiner).repeat(LONGEST_WORD))).toBe(false)
    }
  })

  it('holds a joiner after a letter or an accent of the scripts that write one alone: after any other letter beyond ASCII two names that read alike would differ by it', () => {
    for (const joiner of [0x200c, 0x200d]) {
      expect(isSaid(text(0x9b0, 0x9cd, joiner, 0x9af))).toBe(true)
      expect(isSaid(text(0xdc1, 0xdca, joiner, 0xdbb))).toBe(true)
      expect(isSaid(text(0xd28, 0xd4d, joiner, 0xd28))).toBe(true)
      expect(isSaid(text(0x63, 0x61, 0x66, 0xe9, joiner, 0x62))).toBe(false)
      expect(isSaid(text(0x63, 0x61, 0x66, 0x65, 0x301, joiner, 0x62))).toBe(false)
      expect(isSaid(text(0x3b1, joiner, 0x3b2))).toBe(false)
      expect(isSaid(text(0x436, joiner, 0x436))).toBe(false)
      expect(isSaid(text(0x5d0, joiner, 0x5d1))).toBe(false)
      expect(isSaid(text(0x65e5, joiner, 0x672c))).toBe(false)
      expect(isSaid(text(0x661, joiner, 0x662))).toBe(false)
    }
  })

  it('holds the selector of a key cap: a digit, a hash or a star, the selector, the cap', () => {
    for (const key of [0x31, 0x23, 0x2a]) expect(isSaid(text(key, 0xfe0f, 0x20e3))).toBe(true)
    expect(isSaid(text(0x61, 0xfe0f, 0x20e3))).toBe(false)
    expect(isSaid(text(0x31, 0xfe0f))).toBe(false)
    expect(isSaid(text(0x31, 0xfe0f, 0x61))).toBe(false)
  })

  it('holds the selector that draws a mark as a picture after a picture mark alone', () => {
    expect(isSaid(text(0x2764, 0xfe0f))).toBe(true)
    expect(isSaid(text(0x61, 0xfe0f))).toBe(false)
    expect(isSaid(text(0xfe0f))).toBe(false)
  })

  it('holds no mark that a message writes out: every such mark, of every number a mark can have, is unseen here too', () => {
    const taken: string[] = []
    for (let point = 0; point < EVERY_POINT; point += 1) {
      const one = mark(point)
      if (showLines(one) !== one && isClean(`a${one}b`)) taken.push(point.toString(16))
    }
    expect(taken).toEqual([])
  })

  it('is what the command line calls a path: one bound and one table for both', () => {
    expect(LONGEST_PATH).toBe(LONGEST_WORD)
    expect(isPath).toBe(isClean)
    expect(quotedForTheCommandLine).toBe(quoted)
  })
})

describe('a path of Windows', () => {
  it('begins with a drive or with the two backslashes of a shared folder', () => {
    expect(onWindows(`C:${BACKSLASH}Users`)).toBe(true)
    expect(onWindows('d:/tools/cli/bin.js')).toBe(true)
    expect(onWindows(`${BACKSLASH}${BACKSLASH}server${BACKSLASH}share`)).toBe(true)
    expect(onWindows(`/opt/a${BACKSLASH}b`)).toBe(false)
    expect(onWindows(`cli${BACKSLASH}bin.js`)).toBe(false)
    expect(onWindows('/opt/C:/x')).toBe(false)
  })
})

describe('one answer for the page and the command line, for every mark', () => {
  /** A path with one mark in a folder's name, as the page writes it and as the command line's word of it. */
  const both = (script: string): { page: string; line: string } => ({ page: pathInLine(script, PLACE), line: quoted(script, onWindows(script), PLACE) })

  it('on Unix: both name the place, or the page writes the word of the command line, an ordinary path between double quotes', () => {
    const differ: string[] = []
    let places = 0
    for (let point = 0; point < EVERY_POINT; point += 1) {
      const script = `/opt/a${mark(point)}b/cli/bin.js`
      const { page, line } = both(script)
      if (page === PLACE || line === PLACE) places += 1
      const same = page === PLACE ? line === PLACE : page === line || (page === JSON.stringify(script) && line !== PLACE)
      if (!same || commandLine(script) !== `node ${page}`) differ.push(point.toString(16))
    }
    expect(differ).toEqual([])
    expect(places).toBeGreaterThan(900_000)
  })

  it('on Windows: a path that the command line hands a word on for is written by the page, between double quotes; and the page names the place for the marks that are read there alone', () => {
    const differ: string[] = []
    const named: number[] = []
    for (let point = 0; point < EVERY_POINT; point += 1) {
      const script = `C:${BACKSLASH}a${mark(point)}b${BACKSLASH}cli${BACKSLASH}bin.js`
      const { page, line } = both(script)
      if (page === PLACE && isSaid(script)) named.push(point)
      const same = page === PLACE ? line === PLACE : page === JSON.stringify(script)
      if (!same || commandLine(script) !== `node ${page}`) differ.push(point.toString(16))
    }
    expect(differ).toEqual([])
    expect(named).toEqual([0x21, 0x22, 0x24, 0x25, 0x26, 0x3c, 0x3e, 0x5e, 0x60, 0x7c, 0xab, 0xbb, 0x201c, 0x201d, 0x201e, 0x201f, 0x2033, 0xff02])
  })
})
