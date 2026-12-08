import { describe, expect, it } from 'vitest'
import { MEASURES } from '../../factory/engine'
import { viewContractText, WHERE_COMPARES } from './contract'
import { exampleFiles, faultsOf } from './testing'
import { BLOCKS_BUILT, CANNOT_BE_YET, fieldsOf, NOT_BUILT_YET, ROWS_BUILT, SHAPE_MEASURES, UNIT_WORDS, VIEW_BLOCKS, VIEW_ICONS, VIEW_LENSES, VIEW_LIMITS, VIEW_MEASURES, WORK_FIELDS } from './vocabulary'

/*
 * The contract of a view in words is all an agent ever reads of a view: it is held to the vocabulary the check
 * holds a description to, word for word, so that the text and the check cannot come apart.
 */

interface Asked {
  asks: string
  can: boolean
  says?: string
  extension: { content: unknown } | null
}

describe('the contract of a view, in words', () => {
  const text = viewContractText()
  /** The part of the text under a heading, as far as the next heading. */
  const section = (heading: string): string => {
    const from = text.indexOf(`### ${heading}`)
    expect(from, heading).toBeGreaterThan(-1)
    const to = text.indexOf('\n### ', from + 4)
    return text.slice(from, to < 0 ? undefined : to)
  }

  it('names every block this build draws by the word a description writes, and no block it refuses', () => {
    const blocks = section('Blocks')
    for (const id of BLOCKS_BUILT) expect(blocks, id).toContain(`"block": "${id}"`)
    for (const id of VIEW_BLOCKS.filter((one) => !BLOCKS_BUILT.includes(one))) {
      expect(text, id).not.toContain(`"block": "${id}"`)
      expect(section('What a view cannot be yet'), id).toContain(`- a ${id}`)
    }
  })

  it('names every field of the rows this build lists with what it holds, and no field of rows it refuses', () => {
    for (const of of ROWS_BUILT) {
      const fields = section(`Fields of ${of}`)
      for (const field of fieldsOf(of)) {
        // A field that holds a number says its unit, and no other field has one.
        expect(field.unit !== undefined, field.id).toBe(field.number)
        expect(fields, field.id).toContain(`- \`${field.id}\`${field.unit === undefined ? '' : ` (${UNIT_WORDS[field.unit]})`}: ${field.about}.`)
      }
    }
    expect(ROWS_BUILT).not.toContain('work')
    expect(text).not.toContain('Fields of work')
    for (const field of WORK_FIELDS.filter((one) => !fieldsOf('shapes').some((shape) => shape.id === one.id))) expect(text, field.id).not.toContain(`\`${field.id}\``)
  })

  it('says in what unit a "where" compares: a time in seconds, a share from 0 to 1, a sum in dollars, with an hour and 80% written out', () => {
    const fields = section('Fields of shapes')
    const unitOf = (id: string) => fieldsOf('shapes').find((field) => field.id === id)?.unit
    expect(['longestWait', 'waited', 'waitedClosed', 'worked'].map(unitOf)).toEqual(['seconds', 'seconds', 'seconds', 'seconds'])
    expect(['busy', 'share'].map(unitOf)).toEqual(['share', 'share'])
    expect(unitOf('cost')).toBe('dollars')
    expect(['arrived', 'finished', 'longestLine', 'tokens', 'caught'].map(unitOf)).toEqual(['count', 'count', 'count', 'count', 'count'])
    expect(UNIT_WORDS).toEqual({ count: 'a count', seconds: 'a time, in seconds', share: 'a share, from 0 to 1', dollars: 'a sum, in dollars' })
    expect(fields).toContain(WHERE_COMPARES)
    expect(WHERE_COMPARES).toContain('{ "field": "longestWait", "is": "over", "value": 3600 }')
    expect(WHERE_COMPARES).toContain('{ "field": "busy", "is": "over", "value": 0.8 }')
  })

  it('names every icon, every lens and every bound of the content', () => {
    const content = section('The content')
    for (const icon of VIEW_ICONS) expect(content, icon).toMatch(new RegExp(`[ ,]${icon}[,.]`))
    for (const lens of VIEW_LENSES) expect(content, lens).toMatch(new RegExp(`[ ,]${lens}[,.]`))
    const bounds: Array<keyof typeof VIEW_LIMITS> = ['say', 'facts', 'factName', 'factValue', 'hint', 'title', 'line', 'dockBlocks', 'panelBlocks', 'platesTop']
    for (const bound of bounds) expect(content, bound).toMatch(new RegExp(`\\b${VIEW_LIMITS[bound]}\\b`))
    expect(content).toContain('20,000 characters')
    expect(section('Blocks')).toContain(`1 to ${VIEW_LIMITS.columns} fields`)
    expect(section('Blocks')).toContain(`1 to ${VIEW_LIMITS.rows}`)
  })

  it('names every place, every measure of the whole run by its id and its name, and what to write for a measure of one shape', () => {
    const places = section('Sentences with places')
    for (const place of ['{measure.<id>}', '{scenario}', '{count}', '{top.<field>}', '{<field>}']) expect(places, place).toContain(place)
    for (const id of VIEW_MEASURES) expect(places, id).toContain(`${id} (${MEASURES[id].name})`)
    for (const [id, field] of Object.entries(SHAPE_MEASURES)) {
      expect(places, id).not.toContain(`${id} (`)
      expect(places, id).toContain(`\`${id}\``)
      expect(places, id).toContain(`{top.${field}}`)
    }
    expect(places).toContain('no sums, no conditions')
  })

  it('says every item of what a view cannot be yet and of what is not built yet, and what to say then', () => {
    const cannot = section('What a view cannot be yet')
    expect(CANNOT_BE_YET.length).toBe(10)
    for (const item of [...CANNOT_BE_YET, ...NOT_BUILT_YET]) expect(cannot, item).toContain(`- ${item}\n`)
    expect(cannot).toContain('make the nearest view that CAN be made and say in one sentence what is missing')
    expect(cannot).toContain('Never press the wish into a table and call it done.')
  })

  it('carries three of the twelve asked sentences with their answers: a view, the nearest view with what to say, and no view', () => {
    const asked = section('Three asked sentences with their answers')
    const files = Object.values(exampleFiles('asked') as Record<string, Asked>).filter((file) => asked.includes(`"${file.asks}"`))
    expect(files).toHaveLength(3)
    expect(files.map((file) => [file.can, file.extension !== null])).toEqual([
      [true, true],
      [false, true],
      [false, false],
    ])
    for (const file of files) {
      if (file.says !== undefined) expect(asked, file.asks).toContain(`Say: "${file.says}"`)
      if (file.extension === null) continue
      // The answer the text shows is the file's own, and a description an agent copies from it passes the check.
      expect(asked, file.asks).toContain(JSON.stringify(file.extension.content))
      expect(faultsOf(file.extension.content), file.asks).toEqual([])
    }
    expect(asked).toContain('Make no view.')
  })

  it('is one section of plain Markdown of a size an agent reads in one go', () => {
    expect(text.startsWith('## A view\n')).toBe(true)
    expect(text.endsWith('\n')).toBe(true)
    expect(text).not.toMatch(/undefined|\[object Object\]/)
    expect(text.length).toBeLessThan(9000)
  })
})
