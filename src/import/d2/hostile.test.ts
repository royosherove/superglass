import { describe, expect, it, vi } from 'vitest'
import { itByTheClock, quickestOf, steadyMs } from '../../testing/time'
import { LETTERS_ACROSS } from '../laid/sizes'
import { IMPORT_LIMITS } from '../limits'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import { importer } from './index'
import { D2_LIMITS } from './limits'
import { Walk } from './walk'
import { atEveryBound, bytesOf, drawing, labels, readBytes, refusal } from './testing/d2'

const MEGABYTE = IMPORT_LIMITS.megabyte

/** Walks a text until it ends or is refused: where the walk stood then. */
function walkedTo(text: string): number {
  const walk = new Walk(text)
  try {
    walk.to(Number.MAX_SAFE_INTEGER)
  } catch {
    // Refused: the place says how far the walk came.
  }
  return walk.at
}

describe('a hostile D2 file', () => {
  it('ends a text of braces that never close at the depth that is read, however long it is', async () => {
    expect(await refusal('a: {'.repeat(IMPORT_LIMITS.depth))).toEqual({ kind: 'damaged' })
    expect(await refusal('a: {'.repeat(IMPORT_LIMITS.depth + 1))).toEqual({ kind: 'tooDeep' })
    expect(await readBytes(bytesOf('a: {'.repeat(MEGABYTE)))).toEqual({ refused: { kind: 'tooDeep' } })
    expect(await refusal(`a: ${'['.repeat(IMPORT_LIMITS.depth + 1)}`)).toEqual({ kind: 'tooDeep' })
  })

  it('reads the braces of four megabytes in entries that count with the depth that is read, not with the bytes', () => {
    const walk = new Walk('a: {'.repeat(MEGABYTE))
    expect(() => walk.to(Number.MAX_SAFE_INTEGER)).toThrow()
    expect(walk.things).toHaveLength(IMPORT_LIMITS.depth + 2)
    expect(walk.at).toBeLessThanOrEqual(4 * (IMPORT_LIMITS.depth + 1))
  })

  it('makes nothing of one key of a million dots, and keeps no step of it past the most that a key has', async () => {
    const walk = new Walk(`${'a.'.repeat(1_000_000)}a\nb`)
    walk.to(Number.MAX_SAFE_INTEGER)
    expect(walk.things).toHaveLength(2)
    expect(await drawing(`${'a.'.repeat(1_000_000)}a\nb -> ${'c.'.repeat(1_000_000)}c\nd`)).toMatchObject({ shapes: [{ label: 'd' }], connectors: [], leftOut: { notRead: 2 } })
    expect(await refusal(`${'a.'.repeat(D2_LIMITS.steps)}a`)).toEqual({ kind: 'nothingDrawn' })
    expect((await drawing(`${'a.'.repeat(D2_LIMITS.steps - 1)}a`)).zones).toHaveLength(D2_LIMITS.steps - 1)
  })

  it('does not read an entry with a step that is longer than a step may be', async () => {
    expect(labels(await drawing(`${'k'.repeat(D2_LIMITS.step)}\n${'j'.repeat(D2_LIMITS.step + 1)} -> a\nb`))).toEqual(['k'.repeat(D2_LIMITS.step), 'b'])
  })

  it('takes keys that are names of what every object has as shapes like any other', async () => {
    const drawn = await drawing('__proto__ -> constructor: toString\nhasOwnProperty.__proto__.valueOf\nprototype: { __proto__: null }')
    expect(labels(drawn)).toEqual(['__proto__', 'constructor', 'valueOf', 'prototype'])
    expect(drawn.zones.map((zone) => zone.label)).toEqual(['hasOwnProperty', '__proto__'])
    expect(drawn.leftOut).toEqual({ removed: 1 })
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('refuses a file that names more keys or connections than are read, before it makes them', async () => {
    const many = Array.from({ length: 500_000 }, (_, nth) => nth.toString(36)).join(';')
    expect(await refusal(many)).toEqual({ kind: 'own', key: 'pastReading' })
    expect(await refusal(`a${' -> a'.repeat(D2_LIMITS.named + 1)}`)).toEqual({ kind: 'own', key: 'pastReading' })
    expect(await refusal(`${'a -> a\n'.repeat(D2_LIMITS.named)}a -> a`)).toEqual({ kind: 'own', key: 'pastReading' })
    expect(await refusal('a -> a\n'.repeat(D2_LIMITS.named))).toMatchObject({ kind: 'tooMany', shapes: 1, connectors: D2_LIMITS.named })
  })

  it('refuses a file whose maps set something on its connections more often than is read, and walks no connection past that', async () => {
    const chain = `a${' -> a'.repeat(D2_LIMITS.named)}`
    const most = D2_LIMITS.touched / D2_LIMITS.named
    const roads = [['', 'x'], ['', 'label: y'], ['', 'style.x: 1'], ['', 'target-arrowhead.shape: circle'], ['style: {', 'x'], ['source-arrowhead: {', 'x']]
    for (const [open, entry] of roads) expect(await refusal(`${chain} {${open}${`${entry};`.repeat(2000)}`)).toEqual({ kind: 'own', key: 'pastSetting' })
    const walk = new Walk(`${chain} {${'x;'.repeat(200_000)}`)
    expect(() => walk.to(Number.MAX_SAFE_INTEGER)).toThrow()
    expect(walk.touched).toBe(D2_LIMITS.touched + D2_LIMITS.named)
    expect(walk.at).toBeLessThanOrEqual(chain.length + 2 + 2 * (most + 1))
    expect(await refusal(`${chain} {${'x;'.repeat(most)}}`)).toMatchObject({ kind: 'tooMany', connectors: D2_LIMITS.named })
    expect(await refusal(`${chain} {${'x;'.repeat(most + 1)}}`)).toEqual({ kind: 'own', key: 'pastSetting' })
  })

  it('opens a chain of the most connectors with a map of twelve keys, at a small part of what is read', async () => {
    const keys = Array.from({ length: IMPORT_LIMITS.laidOfEach }, (_, nth) => `k${nth}`)
    const text = `${keys.join(' -> ')}: sends {${'style.stroke-dash: 2; style.opacity: 0.4; source-arrowhead.shape: circle; '.repeat(4)}}`
    const walk = new Walk(text)
    walk.to(Number.MAX_SAFE_INTEGER)
    expect(walk.touched).toBe(12 * (keys.length - 1))
    expect(walk.touched * 50).toBeLessThan(D2_LIMITS.touched)
    const drawn = await drawing(text)
    expect(drawn.connectors).toHaveLength(keys.length - 1)
    expect(drawn.connectors.every((connector) => connector.label === 'sends')).toBe(true)
  })

  it('counts the same key a million times as one shape', async () => {
    expect(await drawing('a;'.repeat(1_000_000))).toMatchObject({ shapes: [{ label: 'a' }], leftOut: {} })
  })

  it('keeps of all the labels of a file no more than a diagram keeps, and cuts no sign in two', async () => {
    const long = 'x'.repeat(IMPORT_LIMITS.labelCharacters + 50)
    const drawn = await drawing(Array.from({ length: 120 }, (_, nth) => `k${nth}: ${long}`).join('\n'))
    expect(drawn.shapes.map((shape) => shape.label.length).reduce((sum, length) => sum + length, 0)).toBe(IMPORT_LIMITS.labelCharactersInAll)
    expect(drawn.shapes[99]?.label).toHaveLength(IMPORT_LIMITS.labelCharacters)
    expect(drawn.shapes[100]?.label).toBe('')
    const sign = String.fromCodePoint(0x1f600)
    const cut = (await drawing(`a: ${'x'.repeat(IMPORT_LIMITS.labelCharacters - 1)}${sign}`)).shapes[0]?.label ?? ''
    expect(cut).toBe('x'.repeat(IMPORT_LIMITS.labelCharacters - 1))
  })

  it('finds a quote, a comment and a block string that never close in a megabyte by one search', async () => {
    expect(await refusal(`a: "${'x'.repeat(MEGABYTE)}`)).toEqual({ kind: 'damaged' })
    expect(await refusal(`"""${'x\n'.repeat(MEGABYTE)}`)).toEqual({ kind: 'damaged' })
    expect(await refusal(`a: |md ${'x '.repeat(MEGABYTE)}`)).toEqual({ kind: 'damaged' })
    expect(await refusal(`a: ${'|'.repeat(MEGABYTE)}`)).toEqual({ kind: 'damaged' })
    expect(labels(await drawing(`a: ${'${'.repeat(100_000)}\nb`))).toHaveLength(2)
  })

  it('looks for the end of the line of a numbered connection between its two brackets, not in the text after them', async () => {
    const text = '(a)[];'.repeat(10_000)
    const searches = [vi.spyOn(String.prototype, 'indexOf'), vi.spyOn(String.prototype, 'includes')]
    try {
      new Walk(text).to(Number.MAX_SAFE_INTEGER)
      const searched = searches.flatMap(({ mock }) => mock.calls.map(([word, from], call) => (word === '\n' ? String(mock.contexts[call]).length - (from ?? 0) : 0)))
      expect(searched.reduce((sum, signs) => sum + signs, 0)).toBeLessThanOrEqual(text.length)
    } finally {
      for (const search of searches) search.mockRestore()
    }
    expect((await drawing('a -> b; (a -> b)[ 0 ]: first')).connectors[0]?.label).toBe('first')
    expect(await refusal('a -> b\n(a -> b)[0\n]: first')).toEqual({ kind: 'damaged' })
  })

  it('walks twice the entries in twice the steps: a key is looked up once where it is named', () => {
    const lookups = (shapes: number): number => {
      const walk = new Walk(atEveryBound(shapes))
      walk.to(Number.MAX_SAFE_INTEGER)
      return walk.things.length + walk.lines.length
    }
    expect(lookups(1000) / lookups(500)).toBeCloseTo(2, 0)
  })

  itByTheClock('reads a file at every bound in a time that grows with its bytes: twice the text takes under four times as long', () => {
    const walked = (shapes: number) => () => {
      const walk = new Walk(atEveryBound(shapes))
      walk.to(Number.MAX_SAFE_INTEGER)
    }
    const half = quickestOf(5, walked(500), steadyMs)
    const whole = quickestOf(5, walked(1000), steadyMs)
    expect(whole).toBeLessThan(half * 4)
  })

  itByTheClock('reads numbered connections on one line in the time of the same on lines of their own: under four times as long', () => {
    const walked = (text: string) => () => new Walk(text).to(Number.MAX_SAFE_INTEGER)
    const onLines = quickestOf(5, walked('(a)[]\n'.repeat(150_000)), steadyMs)
    const onOne = quickestOf(5, walked('(a)[];'.repeat(150_000)), steadyMs)
    expect(onOne).toBeLessThan(onLines * 4)
  })

  itByTheClock('reads a map of twenty times the entries on a chain of the most connections in under four times the time', () => {
    const chain = `a${' -> a'.repeat(D2_LIMITS.named)}`
    const walked = (entries: number) => {
      const text = `${chain} {${'x;'.repeat(entries)}`
      return () => walkedTo(text)
    }
    expect(quickestOf(5, walked(20_000), steadyMs)).toBeLessThan(quickestOf(5, walked(1000), steadyMs) * 4)
  })
})

describe('a hostile D2 file: the rows of a table as lines of its box', () => {
  const MOST = { lines: PLANTUML_LIMITS.memberLines, characters: PLANTUML_LIMITS.memberCharacters }
  const table = (...rows: string[]): string => `t: { shape: sql_table; ${rows.join('; ')} }`
  const linesOf = (label: string | undefined): string[] => (label ?? '').split('\n').slice(1)

  it('writes rows that are named as what every object has as lines like any other', async () => {
    const drawn = await drawing(table('__proto__: int', 'constructor: text', 'toString', 'hasOwnProperty: flag'))
    expect(linesOf(drawn.shapes[0]?.label)).toEqual(['__proto__: int', 'constructor: text', 'toString', 'hasOwnProperty: flag'])
    expect(drawn.leftOut).toEqual({})
  })

  it('cuts a name with no blank in it to one line of the widest box, and counts the box once however many of its lines are cut', async () => {
    const [first, second] = ['n', 'm'].map((letter) => letter.repeat(D2_LIMITS.step))
    const drawn = await drawing(table(first, `${second}: int`, `${'k'.repeat(LETTERS_ACROSS + 1)}: ${'w'.repeat(LETTERS_ACROSS + 1)}`, 'plain: int'))
    const cut = (letter: string): string => `${letter.repeat(LETTERS_ACROSS - 3)}...`
    expect(linesOf(drawn.shapes[0]?.label)).toEqual([cut('n'), cut('m'), `${cut('k')}: ${cut('w')}`, 'plain: int'])
    expect(drawn.leftOut).toEqual({ boxLines: 1 })
  })

  it('keeps the first signs of a row that is longer than a line of a box keeps, and cuts no sign in two', async () => {
    const words = 'ab '.repeat(100)
    const long = await drawing(table(`note: ${words}`))
    expect(linesOf(long.shapes[0]?.label)).toEqual([`note: ${words}`.slice(0, MOST.characters)])
    expect(long.leftOut).toEqual({ boxLines: 1 })
    const upTo = `note: ${'ab '.repeat(64)}x`
    expect(upTo).toHaveLength(MOST.characters - 1)
    const halved = await drawing(table(`${upTo}${String.fromCodePoint(0x1f600)} and more`))
    expect(linesOf(halved.shapes[0]?.label)).toEqual([upTo])
  })

  it('keeps a row whose name or words hold a separator of lines or of paragraphs on one line of the diagram that opens', async () => {
    const [line, paragraph] = [0x2028, 0x2029].map((code) => String.fromCodePoint(code))
    const rows = Array.from({ length: MOST.lines }, (_, nth) => `"a${line}b${nth}": "c${paragraph}d"`)
    const read = await importer.read(bytesOf(table(...rows)), 'plan.d2')
    const label = 'refused' in read ? undefined : Object.values(read.doc.nodes)[0]?.label
    expect(linesOf(label)).toEqual(rows.map((_, nth) => `a b${nth}: c d`))
  })

  it('makes no blank line of a row whose name is marks of direction alone, and counts it as a row', async () => {
    const drawn = await drawing(table('first: int', `"${String.fromCodePoint(0x200e, 0x202e)}"`, 'last: int'))
    expect(linesOf(drawn.shapes[0]?.label)).toEqual(['first: int', 'last: int'])
    expect(drawn.leftOut).toEqual({ rows: 1 })
  })

  it('makes no line of a row that has words and whose name is marks of direction alone, and counts it as a row', async () => {
    const drawn = await drawing(table('first: int', `"${String.fromCodePoint(0x200e, 0x202e)}": int`, 'last: int'))
    expect(linesOf(drawn.shapes[0]?.label)).toEqual(['first: int', 'last: int'])
    expect(drawn.leftOut).toEqual({ rows: 1 })
  })

  /** As many rows as a box keeps, every line as long as the others: `words` words after its name. */
  const rowsOf = (words: number): string[] => Array.from({ length: MOST.lines }, (_, nth) => `r${String(nth).padStart(2, '0')}: ${Array.from({ length: words }, () => 'word').join(' ')}`)
  const tables = (count: number, rows: readonly string[]): string[] => Array.from({ length: count }, (_, nth) => `t${nth}: { shape: sql_table; ${rows.join('; ')} }`)
  const signsOf = (texts: readonly string[]): number => texts.join('').length
  /** How many whole lines, each after a line break, find room beside names and words of connectors that take `taken` signs. */
  const linesWithRoom = (taken: number, line: string | undefined, most: number = IMPORT_LIMITS.labelCharactersInAll): number => Math.floor((most - taken) / (1 + (line ?? '').length))

  it.each([
    [300, 37],
    [900, 37],
    [950, 11],
  ])('names every one of %i tables before any row, keeps whole rows alone and counts those that find no room (rows of %i words)', async (count, words) => {
    const rows = rowsOf(words)
    const names = Array.from({ length: count }, (_, nth) => `t${nth}`)
    const drawn = await drawing(tables(count, rows).join('\n'))
    expect(labels(drawn).map((label) => label.split('\n')[0])).toEqual(names)
    const kept = drawn.shapes.map((shape) => linesOf(shape.label))
    expect(kept.filter((lines) => lines.some((line, nth) => line !== rows[nth]))).toEqual([])
    const room = linesWithRoom(signsOf(names), rows[0])
    expect(kept.flat()).toHaveLength(room)
    expect(drawn.leftOut).toEqual({ rows: count * rows.length - room })
  })

  it('keeps under a name nearly as long as a label the first whole rows that the label still holds, and counts the others', async () => {
    const name = Array.from({ length: 1960 }, () => 'name').join(' ')
    const rows = rowsOf(8)
    const drawn = await drawing(`t: "${name}" { shape: sql_table; ${rows.join('; ')} }`)
    const fit = linesWithRoom(name.length, rows[0], IMPORT_LIMITS.labelCharacters)
    expect(fit).toBeGreaterThan(0)
    expect(drawn.shapes[0]?.label).toBe([name, ...rows.slice(0, fit)].join('\n'))
    expect(drawn.leftOut).toEqual({ rows: rows.length - fit })
  })

  it('keeps the names of plain shapes and the words of connectors that stand after tables whose rows fill the room of labels', async () => {
    const rows = rowsOf(37)
    const names = Array.from({ length: 300 }, (_, nth) => `t${nth}`)
    const plain = Array.from({ length: 50 }, (_, nth) => `p${nth}`)
    const words = plain.slice(1).map((_, nth) => `sends ${nth}`)
    const drawn = await drawing([...tables(300, rows), ...plain, ...words.map((sends, nth) => `p${nth} -> p${nth + 1}: ${sends}`)].join('\n'))
    expect(labels(drawn).map((label) => label.split('\n')[0])).toEqual([...names, ...plain])
    expect(drawn.connectors.map((connector) => connector.label)).toEqual(words)
    const room = linesWithRoom(signsOf([...names, ...plain, ...words]), rows[0])
    expect(drawn.shapes.flatMap((shape) => linesOf(shape.label))).toHaveLength(room)
    expect(drawn.leftOut).toEqual({ rows: 300 * rows.length - room })
  })

  it('makes of a table of nearly as many rows as a file may name no more lines than a box keeps, and counts the others', async () => {
    const all = D2_LIMITS.named - 10
    const drawn = await drawing(table(...Array.from({ length: all }, (_, nth) => `r${nth}`)))
    expect(linesOf(drawn.shapes[0]?.label)).toHaveLength(MOST.lines)
    expect(drawn.leftOut).toEqual({ rows: all - MOST.lines })
  })
})
