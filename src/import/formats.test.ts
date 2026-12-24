import { describe, expect, it } from 'vitest'
import { GENERAL_ENDINGS, isOwnEnding } from './door'
import type { ImportFormat } from './format'
import { FORMATS, byEnding, formatOf, isImport, type ImportWord } from './formats'
import { NEVER_READ } from './neverRead'

const ROWS: readonly ImportFormat[] = FORMATS

/** The endings that name a format: those that Open offers for it, and those that tell it besides. */
const namedBy = (row: ImportFormat): readonly string[] => [...row.endings, ...(row.toldAlso ?? [])]

/** What is wrong with a row of the list, one word a fault: nothing of a sound row. */
function faultsOf(row: ImportFormat): string[] {
  const faults: string[] = []
  if (!Number.isSafeInteger(row.fileBytes) || row.fileBytes <= 0) faults.push('fileBytes')
  if (namedBy(row).length === 0) faults.push('endings')
  for (const ending of [...namedBy(row), ...(row.alsoOffered ?? [])]) {
    if (ending.length < 2 || !ending.startsWith('.') || ending !== ending.toLowerCase()) faults.push(`ending ${ending}`)
  }
  return faults
}

describe('the list of the formats of other diagram tools', () => {
  it('names the words of the list, in their order', () => {
    expect(ROWS.map((row) => row.word)).toEqual(['drawio', 'mermaid', 'dot', 'plantuml', 'd2', 'excalidraw', 'gliffy', 'markdown', 'definition'])
  })

  it('names its rows by words that stay literals: a word that is no row is no ImportWord', () => {
    const row: ImportWord = 'drawio'
    // @ts-expect-error 'unknown' is the word of a file that nothing tells: never a row of the list.
    const none: ImportWord = 'unknown'
    expect(ROWS.map((one) => one.word)).toContain(row)
    expect(ROWS.map((one) => one.word)).not.toContain(none)
  })

  it('holds no row with a fault: a bound in whole bytes above nought, endings in lower case that begin with a dot', () => {
    expect(ROWS.length).toBeGreaterThan(0)
    for (const row of ROWS) expect(faultsOf(row), row.word).toEqual([])
  })

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])('finds the fault of a row whose bound of bytes is %s', (fileBytes) => {
    expect(faultsOf({ ...ROWS[0], fileBytes })).toEqual(['fileBytes'])
  })

  it('finds the fault of a row that no ending names, and none in a row that is named by an ending that only tells it', () => {
    expect(faultsOf({ ...ROWS[0], endings: [] })).toEqual(['endings'])
    expect(faultsOf({ ...ROWS[0], endings: [], toldAlso: ['.chart'] })).toEqual([])
  })

  it.each(['drawio', '.Drawio', '.'])('finds the fault of a row with the ending "%s"', (ending) => {
    expect(faultsOf({ ...ROWS[0], endings: [ending] })).toEqual([`ending ${ending}`])
    expect(faultsOf({ ...ROWS[0], toldAlso: [ending] })).toEqual([`ending ${ending}`])
  })

  it('gives every word to one row, and every ending that names a format to one row, once', () => {
    const words = ROWS.map((row) => row.word)
    expect(new Set(words).size).toBe(words.length)
    const endings = ROWS.flatMap(namedBy)
    expect(new Set(endings).size).toBe(endings.length)
    // No ending is the tail of another: a name ends in one of them at the most.
    for (const ending of endings) expect(endings.filter((other) => other.endsWith(ending))).toEqual([ending])
  })

  it('says of a word whether it is a format of the list', () => {
    expect(isImport('drawio')).toBe(true)
    for (const told of ['unknown', 'diagram', 'stl', '', 'Drawio', '__proto__', 'constructor', 'toString']) expect(isImport(told), told).toBe(false)
  })

  it('finds the row of a word, and the row that a name in lower case ends in', () => {
    for (const row of ROWS) {
      expect(formatOf(row.word as ImportWord)).toBe(row)
      for (const ending of namedBy(row)) expect(byEnding(`plan${ending}`), ending).toBe(row)
    }
    for (const name of ['', 'plan', 'drawio', 'plan.drawio.png', 'plan.json', 'plan.DRAWIO']) expect(byEnding(name), name).toBeUndefined()
  })

  it('finds no row by an ending that Open offers and that tells nothing', () => {
    const tellsNothing = (row: ImportFormat): string[] => (row.alsoOffered ?? []).filter((ending) => !(row.toldAlso ?? []).includes(ending))
    expect(ROWS.flatMap(tellsNothing)).toContain('.xml')
    for (const row of ROWS) for (const ending of tellsNothing(row)) expect(byEnding(`plan${ending}`), ending).toBeUndefined()
  })

  it('has a row for draw.io that names no reader and no head: such a file is told and read as before', () => {
    const drawio: ImportFormat = formatOf('drawio')
    expect(drawio).toMatchObject({ name: 'draw.io', endings: ['.drawio', '.dio'], alsoOffered: ['.xml'], nameTells: false, plainText: false })
    expect(drawio.load).toBeUndefined()
    expect(drawio.head).toBeUndefined()
    expect(drawio.zip).toBeUndefined()
  })
})

describe('what the files of a row end in, in the list, among the files that are never read and in every folder that waits for its line', () => {
  /** Every row that a folder lays, by the name of its folder. */
  const LAID = import.meta.glob<Record<string, ImportFormat>>('./*/format.ts', { eager: true })
  const waiting = Object.entries(LAID).map(([path, rows]) => rows[path.split('/')[1]])
  const notOwn = (row: { endings: readonly string[] }): string[] => row.endings.filter((ending) => !isOwnEnding(ending))

  /**
   * THE ENDINGS THAT OPEN A PATH, each written out. A row that brings a new ending adds its line here: written by
   * a person who has seen that no other well-known kind of file ends so.
   */
  const OPEN_A_PATH = [
    '.drawio', '.dio',
    '.d2',
    '.definition.yaml',
    '.gv', '.dot',
    '.excalidraw',
    '.gliffy',
    '.mmd', '.mermaid',
    '.puml', '.plantuml',
    // Told and never read: of a file that ends so the head alone is read, and one fixed sentence is said.
    '.vsdx', '.vsdm', '.vstx', '.vstm',
    '.vsd', '.vst', '.vss', '.vdx',
    '.lucid', '.laf',
  ]
  const notWritten = (rows: ReadonlyArray<{ endings: readonly string[] }>): string[] => rows.flatMap((row) => row.endings).filter((ending) => !OPEN_A_PATH.includes(ending))

  it('is the row\'s own: no ending is empty, without a dot before it, or one that any text of a machine has', () => {
    expect(waiting.length).toBeGreaterThanOrEqual(FORMATS.length)
    for (const row of [...FORMATS, ...NEVER_READ, ...waiting]) expect(notOwn(row), row.word).toEqual([])
    expect(notOwn({ endings: ['.chart', ...GENERAL_ENDINGS, '.TXT', '', '.', 'up'] })).toEqual([...GENERAL_ENDINGS, '.TXT', '', '.', 'up'])
    for (const general of ['.md', '.markdown', '.txt', '.text', '.json', '.xml', '.yaml', '.yml', '.csv', '.html', '.htm', '.log', '.ini', '.conf', '.env']) expect(GENERAL_ENDINGS, general).toContain(general)
  })

  it('is one of the endings that are written out here, and each of those is the ending of a row', () => {
    const rows = [...FORMATS, ...NEVER_READ, ...waiting]
    expect(notWritten(rows)).toEqual([])
    expect(notWritten([{ endings: ['.drawio', '.sql', '.netrc'] }, { endings: ['.DOT', '.pub'] }])).toEqual(['.sql', '.netrc', '.DOT', '.pub'])
    const laid = rows.flatMap((row) => row.endings)
    expect(OPEN_A_PATH.filter((ending) => !laid.includes(ending))).toEqual([])
    expect(new Set(OPEN_A_PATH).size).toBe(OPEN_A_PATH.length)
  })
})
