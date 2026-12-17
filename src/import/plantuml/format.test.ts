import { describe, expect, it } from 'vitest'
import { tell } from '../../drop/tell'
import { timesAsked } from '../../fromFile/testing/asked'
import { fileOf as fileNamed, importsOf, sourcesOf } from '../../testing/imports'
import type { Lists } from '../../drop/tell'
import { endsAsListed, endsSaid, readsSaid } from '../door'
import { drawio } from '../drawio/format'
import type { ImportFormat } from '../format'
import { plantuml } from './format'
import { PLANTUML_LIMITS } from './limits'
import { fileOf } from './testing/text'

/** A list of this file's own: the row is told as it will be once it stands in the list of the app. */
const OWN: Lists = { formats: [drawio, plantuml], neverRead: [] }
const HEAD = 1024
const told = (bytes: Uint8Array, name: string): string => tell(bytes.subarray(0, HEAD), bytes.length, name, OWN)
const BYTE_ORDER_MARK = [0xef, 0xbb, 0xbf]

describe("PlantUML's row of the list of formats", () => {
  it('says what a PlantUML file is', () => {
    const row: ImportFormat = plantuml
    expect(row).toMatchObject({
      word: 'plantuml',
      name: 'PlantUML',
      article: 'a',
      thing: 'diagram',
      counted: 'shapes and zones together',
      nameTells: true,
      type: 'text/plain',
      fileBytes: PLANTUML_LIMITS.fileBytes,
      part: ['diagram', 'diagrams'],
      plainText: true,
      fences: ['plantuml', 'puml'],
    })
    expect([row.zip, row.heldAs, row.toldAlso]).toEqual([undefined, undefined, undefined])
  })

  it('names two endings of its own, which tell it, and offers two more that tell nothing: none that files of other kinds carry', () => {
    const row: ImportFormat = plantuml
    expect(row.endings).toEqual(['.puml', '.plantuml'])
    expect(row.alsoOffered).toEqual(['.pu', '.iuml'])
    for (const general of ['.md', '.txt', '.json', '.xml', '.yaml', '.yml', '.uml', '']) expect([...row.endings, ...(row.alsoOffered ?? [])]).not.toContain(general)
  })

  it('lets a path that an agent names end in its two own endings alone, and the sentences of the command and the tool say those two', () => {
    expect(['plan.puml', 'PLAN.PLANTUML', 'plan.pu', 'plan.iuml'].map((path) => endsAsListed(path, OWN))).toEqual([true, true, false, false])
    expect(endsSaid(OWN)).toBe('.drawio, .dio, .puml or .plantuml')
    expect(readsSaid(OWN)).toBe('draw.io files (.drawio, .dio) and PlantUML files (.puml, .plantuml)')
  })
})

describe("the modules of PlantUML's reader", () => {
  const FOLDER = 'src/import/plantuml'

  it('never import the row: the row loads the reader, and the reader takes the name and the article from a leaf that imports nothing', () => {
    const readers = sourcesOf(FOLDER).filter((file) => importsOf(file).some((line) => fileNamed(line.from, file) === `${FOLDER}/format.ts`))
    expect(readers).toEqual([])
    expect(importsOf(`${FOLDER}/said.ts`)).toEqual([])
  })
})

describe('a PlantUML file, as the one teller tells it', () => {
  it('is told by its first line after a byte order mark, blank lines and comments, whatever its name says', () => {
    const text = fileOf('', "' the shop", "/' two", "lines '/", '  @startuml', '[Shop] --> [Bank]', '@enduml')
    expect(told(Uint8Array.from([...BYTE_ORDER_MARK, ...text]), 'shop.puml')).toBe('plantuml')
    expect(told(text, 'shop')).toBe('plantuml')
  })

  it('is told by its bytes under a name of plain text', () => {
    expect(told(fileOf('@startuml', '[Shop] --> [Bank]', '@enduml'), 'shop.txt')).toBe('plantuml')
  })

  it('is told by its ending where comments fill the first 1,024 bytes, and by each of its two endings in either case of letters', () => {
    const text = fileOf(`' ${'c'.repeat(HEAD)}`, '@startuml', '[Shop] --> [Bank]', '@enduml')
    expect(told(text, 'shop.puml')).toBe('plantuml')
    expect(told(text, 'shop.txt')).toBe('unknown')
    expect(['a.puml', 'A.PUML', 'a.plantuml', 'A.PlantUML'].map((name) => told(fileOf('[Shop] --> [Bank]'), name))).toEqual(['plantuml', 'plantuml', 'plantuml', 'plantuml'])
  })

  it('is told under an ending that is only offered by the line that begins its first block, never by that ending alone', () => {
    const names = ['a.pu', 'A.PU', 'a.iuml', 'A.IUML']
    expect(names.map((name) => told(fileOf('[Shop] --> [Bank]'), name))).toEqual(['unknown', 'unknown', 'unknown', 'unknown'])
    expect(names.map((name) => told(fileOf('@startuml', '[Shop] --> [Bank]', '@enduml'), name))).toEqual(['plantuml', 'plantuml', 'plantuml', 'plantuml'])
  })

  it('is told with no pattern: its head asks the pattern engine nothing, whatever the first bytes of a file hold', () => {
    const heads = [`{"key": "${'a'.repeat(HEAD)}"}`, "' said\n".repeat(120), `/' ${'x'.repeat(HEAD)}`, '\r\n'.repeat(500), '@startuml\n[Shop] --> [Bank]']
    expect(heads.map((text) => timesAsked(() => plantuml.head(text.slice(0, HEAD))))).toEqual(heads.map(() => 0))
    expect(heads.map((text) => plantuml.head(text.slice(0, HEAD)))).toEqual([false, false, false, false, true])
  })

  it('is not told of words that only speak of it, or of a name that only ends alike', () => {
    expect(told(fileOf('notes on @startuml and what follows'), 'notes.txt')).toBe('unknown')
    expect(told(fileOf('[Shop] --> [Bank]'), 'shop.puml.txt')).toBe('unknown')
  })
})
