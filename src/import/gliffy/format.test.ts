import { describe, expect, it } from 'vitest'
import { importsOf } from '../../testing/imports'
import { endsAsListed, endsSaid } from '../door'
import { IMPORT_LIMITS } from '../limits'
import { gliffy } from './format'
import { importer } from './index'
import { MARK } from './mark'
import { sample } from './testing/sample'

/** The first 1,024 bytes of a file as the teller hands them to a row of the list. */
const head = (text: string): boolean => gliffy.head(text.slice(0, 1024))

describe("Gliffy's row of the list of formats", () => {
  it('says the facts of a Gliffy file', () => {
    expect(gliffy).toMatchObject({ word: 'gliffy', name: 'Gliffy', article: 'a', thing: 'diagram', counted: 'shapes and zones together', endings: ['.gliffy'], nameTells: true, type: 'application/json', part: ['page', 'pages'], plainText: true })
    expect(gliffy.fileBytes).toBe(32 * IMPORT_LIMITS.megabyte)
    expect(gliffy.keywords.split(' ')).toContain('gliffy')
  })

  it('loads its reader when it is asked and not before: the row imports no file of the reader', async () => {
    expect(importsOf('src/import/gliffy/format.ts').filter((line) => line.runs).map((line) => line.from).sort()).toEqual(['./head', './index', './limits'])
    expect(importsOf('src/import/gliffy/head.ts').map((line) => line.from)).toEqual(['./mark'])
    expect(importsOf('src/import/gliffy/mark.ts')).toEqual([])
    expect(importsOf('src/import/gliffy/limits.ts').filter((line) => line.runs).map((line) => line.from)).toEqual(['../limits'])
    expect((await gliffy.load()).importer).toBe(importer)
  })

  it('tells a file by the mark in its head, with blanks and line breaks round the colon', () => {
    expect(head(`{"contentType":"${MARK}","version":"1.3"}`)).toBe(true)
    expect(head(`{\r\n  "version": "1.1",\n  "contentType" \t:\r\n  "${MARK}"\n}`)).toBe(true)
    expect(head(`{"contentType":"text/plain","note":{"contentType":"${MARK}"}}`)).toBe(true)
  })

  it('tells nothing of a text that does not begin with a brace, of another mark and of a mark that lies past the head', () => {
    expect(head(`["contentType":"${MARK}"]`)).toBe(false)
    expect(head(`"contentType":"${MARK}"`)).toBe(false)
    expect(head('{"type":"excalidraw","contentType":"application/json"}')).toBe(false)
    expect(head(`{"contentType":"${MARK}x"}`)).toBe(false)
    expect(head(`{"contentType"="${MARK}"}`)).toBe(false)
    expect(head(`{"contentType":"${MARK.toUpperCase()}"}`)).toBe(false)
    expect(head(`{"padding":"${'p'.repeat(1024)}","contentType":"${MARK}"}`)).toBe(false)
    expect(head('')).toBe(false)
  })

  it('walks a head of marks that are none once from the left', () => {
    const almost = `{${'"contentType" : '.repeat(64)}`
    expect(head(almost)).toBe(false)
  })

  it('has a sample of its own make that its head tells and its reader opens with the counts that the sample says', async () => {
    expect(head(new TextDecoder().decode(sample.bytes))).toBe(true)
    expect(sample.name.endsWith(gliffy.endings[0])).toBe(true)
    const answer = await importer.read(sample.bytes, sample.name)
    if ('refused' in answer) throw new Error(answer.refused.kind)
    expect(answer.counts).toEqual({ parts: 1, shapes: sample.shapes, connectors: sample.connectors })
    expect(answer.laidOut).toBe(false)
    expect(Object.values(answer.doc.nodes).some((node) => node.label.includes(sample.word))).toBe(true)
  })
})

describe('what an agent may name of a Gliffy file', () => {
  it('is a path that ends in the ending of the format alone: no general ending is offered or tells', () => {
    expect(gliffy.endings).toEqual(['.gliffy'])
    expect(gliffy).not.toHaveProperty('alsoOffered')
    expect(gliffy).not.toHaveProperty('toldAlso')
    expect(endsSaid({ formats: [gliffy], neverRead: [] })).toBe('.gliffy')
  })

  it.each(['plan.json', 'plan.xml', 'plan.txt', 'plan.md', 'plan.yaml', 'plan', 'plan.gliffy.json', '.gliffy', 'gliffy'])('is not "%s"', (path) => {
    expect(endsAsListed(path, { formats: [gliffy], neverRead: [] })).toBe(false)
  })

  it.each(['plan.gliffy', '/srv/drawings/Plan.GLIFFY'])('is "%s"', (path) => {
    expect(endsAsListed(path, { formats: [gliffy], neverRead: [] })).toBe(true)
  })
})
