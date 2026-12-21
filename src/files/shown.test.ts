import { describe, expect, it } from 'vitest'
import { canvasShown, pictureShown } from './shown'
import type { DocFile } from './table'
import { fileWords } from './words'

const HASH = 'ab'.repeat(32)
const SMALL = 'data:image/png;base64,c21hbGw='
const photo: DocFile = { name: 'photo.png', type: 'image/png', bytes: 5_000_000, hash: HASH }
const withSmall: DocFile = { ...photo, preview: SMALL }

describe('what a picture shape shows of the file it names', () => {
  it('shows the shape’s own picture before any file, and says nothing', () => {
    expect(pictureShown({ own: 'data:own', file: photo, loaded: null, connected: true })).toEqual({ src: 'data:own' })
  })

  it('shows nothing and says nothing where the shape names no file: the mark’s own words stand', () => {
    expect(pictureShown({ own: undefined, file: undefined, loaded: undefined, connected: true })).toEqual({ src: undefined })
  })

  it('shows the bytes inside the entry, and the bytes the store answered, with no word', () => {
    expect(pictureShown({ own: undefined, file: { ...photo, data: 'data:inside' }, loaded: undefined, connected: false })).toEqual({ src: 'data:inside' })
    expect(pictureShown({ own: undefined, file: withSmall, loaded: 'blob:whole', connected: true })).toEqual({ src: 'blob:whole' })
  })

  it('says a picture is loading while the store has not answered, never that it is missing', () => {
    expect(pictureShown({ own: undefined, file: photo, loaded: undefined, connected: true })).toEqual({ src: undefined, says: 'Loading picture…' })
  })

  it('lets the small picture stand in without a word while the bytes are on their way', () => {
    expect(pictureShown({ own: undefined, file: withSmall, loaded: undefined, connected: true })).toEqual({ src: SMALL })
  })

  it('says "File not here" over the small picture where the store holds no such file', () => {
    expect(pictureShown({ own: undefined, file: withSmall, loaded: null, connected: true })).toEqual({ src: SMALL, says: 'File not here' })
  })

  it('says "File not here" in the place of a picture where the entry has no small one', () => {
    expect(pictureShown({ own: undefined, file: photo, loaded: null, connected: true })).toEqual({ src: undefined, says: fileWords.notHere })
  })

  it('says "File not here" where there is no server to ask and the bytes are not inside', () => {
    expect(pictureShown({ own: undefined, file: withSmall, loaded: undefined, connected: false })).toEqual({ src: SMALL, says: 'File not here' })
  })

  it('names a file that is no picture and says what it is, where a picture shape names one', () => {
    const pdf: DocFile = { name: 'spec.pdf', type: 'application/pdf', bytes: 48_000, hash: HASH }
    const text: DocFile = { name: 'notes.txt', type: 'text/plain', bytes: 12, hash: HASH, data: 'data:text/plain;base64,aGk=' }
    const unknown: DocFile = { name: 'thing.bin', type: 'application/octet-stream', bytes: 12, hash: HASH }
    expect(pictureShown({ own: undefined, file: pdf, loaded: undefined, connected: true })).toEqual({ src: undefined, says: 'spec.pdf (PDF)' })
    expect(pictureShown({ own: undefined, file: text, loaded: undefined, connected: true }).says).toBe('notes.txt (text)')
    expect(pictureShown({ own: undefined, file: unknown, loaded: undefined, connected: false }).says).toBe('thing.bin (file)')
  })
})

describe('what the canvas shows of the picture that a drawing names for it', () => {
  const stored: DocFile = { name: 'weave.png', type: 'image/png', bytes: 10, hash: 'a'.repeat(64), preview: 'data:image/png;base64,c21hbGw=' }
  const inside: DocFile = { ...stored, data: 'data:image/png;base64,d2hvbGU=' }

  it('the whole picture: the bytes inside the entry, else what the store answered', () => {
    expect(canvasShown({ file: inside, loaded: undefined, connected: false })).toEqual({ src: inside.data, notHere: false })
    expect(canvasShown({ file: stored, loaded: 'blob:made', connected: true })).toEqual({ src: 'blob:made', notHere: false })
  })

  it('never its small picture: on its way it is the colour without a word', () => {
    expect(canvasShown({ file: stored, loaded: undefined, connected: true })).toEqual({ src: undefined, notHere: false })
  })

  it('not here where the store holds none, and where there is no store to ask: the colour, and a person is told', () => {
    expect(canvasShown({ file: stored, loaded: null, connected: true })).toEqual({ src: undefined, notHere: true })
    expect(canvasShown({ file: stored, loaded: undefined, connected: false })).toEqual({ src: undefined, notHere: true })
  })

  it('nothing, and nothing said, where the drawing names no picture', () => {
    expect(canvasShown({ file: undefined, loaded: undefined, connected: true })).toEqual({ src: undefined, notHere: false })
  })
})
