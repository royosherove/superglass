import { describe, expect, it } from 'vitest'
import { tell } from '../drop/tell'
import type { Lists, Told } from '../drop/tell'
import { FILE_TYPES, typeOfBytes, UNKNOWN_TYPE } from '../files/kinds'
import type { FileType } from '../files/kinds'
import { formatRow } from '../import/testing/rows'
import { fixture } from './fixtures/read'
import { readable, readableEntry } from './readable'

/** As the server judges a stored file: by its bytes. */
const byBytes = (name: string, as = name): string => {
  const bytes = fixture(name)
  return readable(typeOfBytes(bytes), tell(bytes, bytes.length, as))
}

describe('whether a file can be handed to an agent', () => {
  it('offers a workflow, a plain text and a JSON that is no drawing', () => {
    expect([byBytes('ci.yml'), byBytes('notes.txt'), byBytes('prod.tfstate')]).toEqual(['offer', 'offer', 'offer'])
  })

  it('says nothing of a 3D model, also one named as a text: the bytes tell', () => {
    expect([byBytes('model.obj'), byBytes('model.obj', 'cube.txt')]).toEqual(['none', 'none'])
  })

  it('says in one line that a file of an unknown type or a PDF is no plain text', () => {
    expect(readable(UNKNOWN_TYPE, 'unknown')).toBe('notText')
    expect(readable('application/pdf', 'unknown')).toBe('notText')
  })

  it('says in one line that a draw.io file is no plain text, whatever type its bytes give it', () => {
    const drawn = new TextEncoder().encode('<mxfile><diagram/></mxfile>')
    expect(tell(drawn, drawn.length, 'plan.drawio')).toBe('drawio')
    expect([readable(typeOfBytes(drawn), 'drawio'), readable('text/plain', 'drawio')]).toEqual(['notText', 'notText'])
  })

  describe('a file of a format of another diagram tool', () => {
    const lists: Lists = {
      formats: [formatRow('chart'), formatRow('pack', { plainText: false })],
      neverRead: [{ word: 'oldPack', name: (lowerName) => lowerName.endsWith('.old'), endings: ['.old'], why: 'is a file that is not read' }],
    }
    const judged = (type: FileType, told: string): string => readable(type, told as Told, lists)

    it('offers a format of plain text where its bytes are plain text, and says in one line that it is none where they are not', () => {
      expect([judged('text/plain', 'chart'), judged(UNKNOWN_TYPE, 'chart')]).toEqual(['offer', 'notText'])
    })

    it('says in one line that a format that is no plain text, and a file that is told and never read, is no plain text', () => {
      expect([judged('text/plain', 'pack'), judged(UNKNOWN_TYPE, 'pack'), judged('text/plain', 'oldPack'), judged(UNKNOWN_TYPE, 'oldPack')]).toEqual(['notText', 'notText', 'notText', 'notText'])
    })

    it('judges such a file that was kept as the file it is as one that nothing told', () => {
      for (const type of ['text/plain', 'application/pdf', 'image/png', UNKNOWN_TYPE] as const) expect(readable(type, 'import-kept')).toBe(readable(type, 'unknown'))
    })

    it('judges an entry of the table by its name: one named as a format of plain text is offered, as another format it is no plain text', () => {
      expect(readableEntry({ name: 'plan.chart', type: 'text/plain', bytes: 300 }, lists)).toBe('offer')
      expect(readableEntry({ name: 'plan.chart', type: UNKNOWN_TYPE, bytes: 300 }, lists)).toBe('notText')
      expect(readableEntry({ name: 'plan.old', type: UNKNOWN_TYPE, bytes: 300 }, lists)).toBe('notText')
      expect(readableEntry({ name: 'plan.pack', type: UNKNOWN_TYPE, bytes: 300 }, lists)).toBe('notText')
      expect(readableEntry({ name: 'plan.chart', type: 'text/plain', bytes: 0 }, lists)).toBe('none')
    })

    it('still offers every text that was offered before the list: a name that no row tells', () => {
      expect(readableEntry({ name: 'plan.mmd', type: 'text/plain', bytes: 300 })).toBe('offer')
      expect(readableEntry({ name: 'ci.yml', type: 'text/plain', bytes: 300 }, lists)).toBe('offer')
    })

    it('judges a file of another 3D program as a file that nothing told, for every type: its text is offered, a picture says nothing, any other is no text', () => {
      for (const word of ['fbx', 'collada', 'usd', 'blender'] as const) expect(FILE_TYPES.map((type) => readable(type, word))).toEqual(FILE_TYPES.map((type) => readable(type, 'unknown')))
      expect(new Set(FILE_TYPES.map((type) => readable(type, 'unknown')))).toEqual(new Set(['offer', 'none', 'notText']))
      const names = ['crate.fbx', 'crate.dae', 'crate.usd', 'crate.usda', 'crate.usdc', 'crate.usdz', 'crate.blend']
      expect(names.map((name) => readableEntry({ name, type: 'text/plain', bytes: 300 }))).toEqual(names.map(() => 'offer'))
      expect(names.map((name) => readableEntry({ name, type: UNKNOWN_TYPE, bytes: 300 }))).toEqual(names.map(() => 'notText'))
    })
  })

  it('says nothing of a picture, an SVG and an empty file', () => {
    expect([readable('image/png', 'unknown'), readable('text/plain', 'svg'), readable('text/plain', 'empty')]).toEqual(['none', 'none', 'none'])
  })

  it('judges an entry of the table by its type and its name, with no byte', () => {
    expect(readableEntry({ name: 'ci.yml', type: 'text/plain', bytes: 300 })).toBe('offer')
    expect(readableEntry({ name: 'model.obj', type: 'text/plain', bytes: 300 })).toBe('none')
    expect(readableEntry({ name: 'ci.yml', type: 'text/plain', bytes: 0 })).toBe('none')
    expect(readableEntry({ name: 'plan.drawio', type: UNKNOWN_TYPE, bytes: 300 })).toBe('notText')
  })
})
