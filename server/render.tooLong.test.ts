import { afterEach, describe, expect, it } from 'vitest'
import { fileTooLong } from '../src/api/tooLongSaid'
import { createDocument } from '../src/model/defaults'
import { LIMITS, serializeDocument, writtenTooLong } from '../src/model/validate'
import { Exporter, ExportError } from './render'

/*
 * The JSON of a drawing, asked of the exporter: a drawing that would be written longer than a drawing file may be
 * is refused in the sentence that the export of the app says, and no bytes are handed on. The drawing is small:
 * the length of a drawing file is lowered in memory to one character under its file.
 */

const REAL = LIMITS.text
const bound = (most: number): void => {
  ;(LIMITS as { text: number }).text = most
}

afterEach(() => bound(REAL))

describe('the JSON of a drawing, asked of the exporter', () => {
  it('is refused in the sentence of the export of the app where its file would be longer than a drawing file may be, and is that file where it fits', async () => {
    const doc = createDocument('Line')
    const text = serializeDocument(doc)
    const exporter = new Exporter({ appUrl: () => null })

    bound(text.length - 1)
    const found = writtenTooLong(doc)
    if (found === undefined) throw new Error('The drawing fits the lowered bound.')
    const refused = await exporter.export(doc, 'json', {}).catch((error: unknown) => error)
    expect(refused).toBeInstanceOf(ExportError)
    expect(refused).toMatchObject({ status: 400, message: fileTooLong(found, 'exported') })

    bound(text.length)
    expect(new TextDecoder().decode((await exporter.export(doc, 'json', {})).bytes)).toBe(text)
  })
})
