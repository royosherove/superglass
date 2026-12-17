import { describe, expect, it } from 'vitest'
import { FILE_LIMITS } from '../../files/limits'
import { excalidraw } from './format'
import { importer } from './index'
import { sample } from './testing/sample'

describe("Excalidraw's row of the list of formats", () => {
  it('names the format, its endings and its bound', () => {
    const { word, name, article, thing, endings, toldAlso, nameTells, type, plainText, fileBytes, part } = excalidraw
    expect({ word, name, article, thing, endings, toldAlso, nameTells, type, plainText, fileBytes, part }).toEqual({
      word: 'excalidraw',
      name: 'Excalidraw',
      article: 'an',
      thing: 'drawing',
      endings: ['.excalidraw'],
      toldAlso: ['.excalidrawlib'],
      nameTells: true,
      type: 'application/json',
      plainText: true,
      fileBytes: FILE_LIMITS.file,
      part: ['drawing', 'drawings'],
    })
  })

  it('is told by the head of its sample, and the sample ends in an ending of the row', () => {
    const head = new TextDecoder().decode(sample.bytes.subarray(0, 1024))
    expect([excalidraw.head(head), excalidraw.endings.some((ending) => sample.name.endsWith(ending))]).toEqual([true, true])
  })

  it('loads the reader, which opens the sample as the sample says', async () => {
    const loaded = await excalidraw.load()
    const answer = await loaded.importer.read(sample.bytes, sample.name)
    expect(loaded.importer).toBe(importer)
    expect('refused' in answer ? answer.refused : [answer.counts, answer.laidOut, JSON.stringify(answer.doc).includes(sample.word)]).toEqual([{ parts: 1, shapes: sample.shapes, connectors: sample.connectors }, false, true])
  })

})
