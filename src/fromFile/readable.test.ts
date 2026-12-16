import { describe, expect, it } from 'vitest'
import { tell } from '../drop/tell'
import { typeOfBytes, UNKNOWN_TYPE } from '../files/kinds'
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
