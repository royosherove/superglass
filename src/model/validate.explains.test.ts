import { describe, expect, it } from 'vitest'
import { createDocument, DEFAULT_SETTINGS } from './defaults'
import { parseDocument, serializeDocument } from './validate'

/** The file of an empty drawing whose settings say `explains` as `value`, or do not say it. */
function fileWith(value?: unknown): Record<string, unknown> {
  const saved = JSON.parse(serializeDocument(createDocument('Bakery'))) as { settings: Record<string, unknown> }
  if (value !== undefined) saved.settings.explains = value
  return saved
}

describe('the setting explains in the file of a drawing', () => {
  it('true is read without a word and the same file is written back', () => {
    const { doc, warnings, kept } = parseDocument(fileWith(true))
    expect(doc.settings.explains).toBe(true)
    expect(warnings).toEqual([])
    expect(kept).toEqual([])
    const text = serializeDocument(doc)
    expect(text).toContain('"explains"')
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  })

  it.each<[string, unknown, string]>([
    ['false', false, 'false'],
    ['a number', 1, '1'],
    ['a text', 'true', '"true"'],
    ['a list', [true], 'a list'],
  ])('%s under the key is ignored with the sentence of every setting, and not written back', (_, value, said) => {
    const { doc, warnings } = parseDocument(fileWith(value))
    expect(doc.settings).not.toHaveProperty('explains')
    expect(warnings).toEqual([`Settings: "explains" was ${said}, not true; ignored.`])
    expect(serializeDocument(doc)).not.toContain('explains')
  })

  it('a new drawing does not say it', () => {
    expect(DEFAULT_SETTINGS).not.toHaveProperty('explains')
    expect(serializeDocument(parseDocument(fileWith()).doc)).not.toContain('explains')
  })
})
