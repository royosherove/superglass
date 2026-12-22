import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createDocument, DEFAULT_SETTINGS } from './defaults'
import { parseDocument, serializeDocument } from './validate'

/** The file of an empty drawing whose settings say `bundles` as `value`, or do not say it. */
function fileWith(value?: unknown): Record<string, unknown> {
  const saved = JSON.parse(serializeDocument(createDocument('Cables'))) as { settings: Record<string, unknown> }
  if (value !== undefined) saved.settings.bundles = value
  return saved
}

const SRC = 'src'
/** Every file of the sources under a folder of src. */
function sourcesUnder(folder: string): string[] {
  return readdirSync(join(SRC, folder), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(ts|tsx|json)$/.test(name))
    .map((name) => join(SRC, folder, name))
}

describe('the setting bundles in the file of a drawing', () => {
  it('true is read without a word and written back at its place among the settings, before the run settings', () => {
    const { doc, warnings, kept } = parseDocument(fileWith(true))
    expect(doc.settings.bundles).toBe(true)
    expect(warnings).toEqual([])
    expect(kept).toEqual([])
    const names = Object.keys((JSON.parse(serializeDocument(doc)) as { settings: object }).settings)
    expect(names.slice(-2)).toEqual(['bundles', 'sim'])
  })

  it('a drawing that says it gives back the same file, and the same drawing, however often it is read and written', () => {
    const { doc } = parseDocument(fileWith(true))
    const text = serializeDocument(doc)
    const again = parseDocument(JSON.parse(text))
    expect(again.doc.settings).toEqual(doc.settings)
    expect(serializeDocument(again.doc)).toBe(text)
  })

  it.each<[string, unknown, string]>([
    ['false', false, 'false'],
    ['a number', 1, '1'],
    ['a text', 'true', '"true"'],
    ['a list', [true], 'a list'],
  ])('%s under the key is ignored with the sentence of every setting, and not written back', (_, value, said) => {
    const { doc, warnings, kept } = parseDocument(fileWith(value))
    expect(doc.settings).not.toHaveProperty('bundles')
    expect(warnings).toEqual([`Settings: "bundles" was ${said}, not true; ignored.`])
    expect(kept).toEqual([])
    expect(serializeDocument(doc)).not.toContain('bundles')
  })

  it('null under the key is read as no key, as under every setting: no word, and not written back', () => {
    const { doc, warnings } = parseDocument(fileWith(null))
    expect(doc.settings).not.toHaveProperty('bundles')
    expect(warnings).toEqual([])
    expect(serializeDocument(doc)).not.toContain('bundles')
  })

  it('a drawing that does not say it has no such key: the settings of a new drawing are as they were', () => {
    expect(DEFAULT_SETTINGS).not.toHaveProperty('bundles')
    expect(createDocument('New').settings).not.toHaveProperty('bundles')
    expect(parseDocument(fileWith()).doc.settings).not.toHaveProperty('bundles')
    expect(serializeDocument(createDocument('New'))).not.toContain('bundles')
  })

  it('one example names the setting, the one that opens with a bundle, and no reader of another format does', () => {
    const files = ['samples', 'drawio', 'import'].flatMap(sourcesUnder)
    expect(files.length).toBeGreaterThan(40)
    const naming = files.filter((file) => /\bbundles\b/.test(readFileSync(file, 'utf8')))
    expect(naming.sort()).toEqual(['move.test.ts', 'move.ts'].map((name) => join(SRC, 'samples', 'bikeShare', name)))
  })
})
