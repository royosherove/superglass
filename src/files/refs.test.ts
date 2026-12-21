import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { FILE_LIMITS } from './limits'
import { readFileRef, readShapeFile, roomOf, usedFiles, withRoom } from './refs'
import { addEntry, entry, tableThatTakes } from './table'
import type { FileTable } from './table'
import { tableOf } from './tableTestkit'

const HASH = 'cd'.repeat(32)
const FILES: FileTable = {
  f1: { name: 'photo.png', type: 'image/png', bytes: 10, hash: HASH },
  f2: { name: 'spec.pdf', type: 'application/pdf', bytes: 10, hash: HASH.replace('c', 'e') },
  f3: { name: 'bike.glb', type: 'model/gltf-binary', bytes: 10, hash: HASH.replace('c', 'f'), solid: { triangles: 12, box: [1, 1, 1] } },
}

function noted<T>(reading: (warn: (note: string) => void) => T): { kept: T; notes: number } {
  const notes: string[] = []
  return { kept: reading((note) => notes.push(note)), notes: notes.length }
}

describe('readFileRef: a reference is kept only where its id is in the table', () => {
  it('keeps the id of an entry', () => {
    expect(noted((warn) => readFileRef('f2', FILES, 'any', warn))).toEqual({ kept: 'f2', notes: 0 })
  })

  it.each([['an id the table has not', 'f9'], ['a name every object has', 'constructor'], ['what is no id', { file: 'f1' }]])('drops %s with a warning', (_what, value) => {
    expect(noted((warn) => readFileRef(value, FILES, 'any', warn))).toEqual({ kept: undefined, notes: 1 })
  })

  it('drops every reference of a document with no table', () => {
    expect(noted((warn) => readFileRef('f1', undefined, 'any', warn))).toEqual({ kept: undefined, notes: 1 })
  })

  it('keeps only a picture where a picture is wanted (the canvas, the fill of a shape)', () => {
    expect(noted((warn) => readFileRef('f1', FILES, 'picture', warn))).toEqual({ kept: 'f1', notes: 0 })
    expect(noted((warn) => readFileRef('f2', FILES, 'picture', warn))).toEqual({ kept: undefined, notes: 1 })
  })

  it('says the word that named the file, and "file" where none is handed', () => {
    const said: string[] = []
    readFileRef('f9', FILES, 'picture', (note) => said.push(note), 'style.picture')
    readFileRef('f2', FILES, 'picture', (note) => said.push(note), 'backgroundPicture')
    readFileRef('f9', FILES, 'any', (note) => said.push(note))
    expect(said.map((note) => note.split(' names ')[0])).toEqual(['"style.picture"', '"backgroundPicture"', '"file"'])
  })

  it('keeps only a model where a model is wanted', () => {
    expect(noted((warn) => readFileRef('f3', FILES, 'model', warn))).toEqual({ kept: 'f3', notes: 0 })
    expect(noted((warn) => readFileRef('f1', FILES, 'model', warn))).toEqual({ kept: undefined, notes: 1 })
  })
})

describe('readShapeFile: which shapes may name a file', () => {
  it('keeps any entry on a picture shape', () => {
    expect(noted((warn) => readShapeFile('f2', FILES, 'image', warn))).toEqual({ kept: 'f2', notes: 0 })
  })

  it('keeps a model alone on an artwork shape', () => {
    expect(noted((warn) => readShapeFile('f3', FILES, 'art', warn))).toEqual({ kept: 'f3', notes: 0 })
    expect(noted((warn) => readShapeFile('f1', FILES, 'art', warn))).toEqual({ kept: undefined, notes: 1 })
  })

  it('drops it with a warning on any other kind, and says nothing where there is none', () => {
    expect(noted((warn) => readShapeFile('f1', FILES, 'box', warn))).toEqual({ kept: undefined, notes: 1 })
    expect(noted((warn) => readShapeFile(undefined, FILES, 'box', warn))).toEqual({ kept: undefined, notes: 0 })
  })
})

describe('usedFiles: every reference of a document', () => {
  const shape = (more: object) => ({ style: {}, ...more })
  const doc = (more: object): ArchDocument => ({ settings: {}, nodes: {}, files: FILES, ...more }) as unknown as ArchDocument

  it('finds a shape’s file on the stage, in a diagram inside and under an open diagram', () => {
    const used = usedFiles(doc({ nodes: { a: shape({ file: 'f1' }) }, diagrams: { g: { nodes: { b: shape({ file: 'f2' }) } } }, trail: [{ nodes: { c: shape({ file: 'f3' }) } }] }))
    expect([...used].sort()).toEqual(['f1', 'f2', 'f3'])
  })

  it('finds the picture that fills a shape and the picture of the canvas', () => {
    const used = usedFiles(doc({ settings: { backgroundPicture: 'f1' }, nodes: { a: { style: { picture: 'f2', pictureTile: 40 } } } }))
    expect([...used].sort()).toEqual(['f1', 'f2'])
  })

  it.each(['plain', '', false, 0, -1.5])('finds the picture of the canvas beside a word "style" that the settings keep without knowing it: %j', (style) => {
    expect([...usedFiles(doc({ settings: { style, backgroundPicture: 'f1' } }))]).toEqual(['f1'])
  })

  it('finds the picture that fills a shape in a diagram inside and under an open diagram', () => {
    const used = usedFiles(doc({ diagrams: { g: { nodes: { b: { style: { picture: 'f1' } } } } }, trail: [{ nodes: { c: { style: { picture: 'f2' } } } }] }))
    expect([...used].sort()).toEqual(['f1', 'f2'])
  })

  it('reads no object form: a tile with a file and a background image with a file name nothing', () => {
    const used = usedFiles(doc({ settings: { backgroundImage: { file: 'f1' } }, nodes: { a: { style: { tile: { file: 'f2' } } } } }))
    expect([...used]).toEqual([])
  })

  it.each([['an id the table has not', 'f9'], ['a name every object has', '__proto__'], ['a number', 12], ['an object', { file: 'f1' }]])('never counts %s as the picture of a shape or of the canvas', (_what, word) => {
    const used = usedFiles(doc({ settings: { backgroundPicture: word }, nodes: { a: { style: { picture: word } } } }))
    expect([...used]).toEqual([])
  })

  it('counts one entry once for 20,000 shapes that it fills', () => {
    const nodes = Object.fromEntries(Array.from({ length: 20_000 }, (_, n) => [`n${n}`, { style: { picture: 'f1', pictureTile: 40 } }]))
    expect([...usedFiles(doc({ nodes }))]).toEqual(['f1'])
  })

  it('counts a file once and never an id the table has not', () => {
    const used = usedFiles(doc({ nodes: { a: shape({ file: 'f1' }), b: shape({ file: 'f1' }), c: shape({ file: 'f9' }) } }))
    expect([...used]).toEqual(['f1'])
  })

  it('asked as an export asks it, reads the copy of the open diagram that the document keeps as well: a file that only that copy still names is among them', () => {
    const inside = doc({ openDiagramId: 'g', diagrams: { g: { nodes: { b: shape({ file: 'f2' }) } } }, trail: [{ diagramId: null, nodes: { c: shape({ file: 'f3' }) } }] })
    expect([...usedFiles(inside)].sort()).toEqual(['f2', 'f3'])
  })
})

describe('withRoom: the table that a door lays a new file in, where the drawing\'s own cannot take it', () => {
  const full = tableOf(FILE_LIMITS.entries)
  const newest = `f${FILE_LIMITS.entries}`
  /** A drawing over a full table whose shapes name every entry but those of these ids. */
  const drawing = (unnamed: string[], more: object = {}): ArchDocument =>
    ({ settings: {}, nodes: Object.fromEntries(Object.keys(full).filter((id) => !unnamed.includes(id)).map((id) => [`n-${id}`, { style: {}, file: id }])), files: full, ...more }) as unknown as ArchDocument
  const letGo = (doc: ArchDocument): string[] => {
    const room = withRoom(doc)
    return Object.keys(full).filter((id) => room?.[id] === undefined)
  }

  it('is no table where the drawing has none', () => {
    expect(withRoom({ ...drawing([]), files: undefined })).toBeUndefined()
  })

  it('lets go, at a full table, of the entries that nothing of the drawing names and of no other, and those that stay keep their ids: three of 2,000', () => {
    const doc = drawing(['f3', 'f40', 'f1999'])
    expect(letGo(doc)).toEqual(['f3', 'f40', 'f1999'])
    const room = withRoom(doc)
    expect(Object.keys(full).filter((id) => !['f3', 'f40', 'f1999'].includes(id)).every((id) => room?.[id] === full[id])).toBe(true)
  })

  it('is the very table where every entry is named: nothing is let go and the table stays full', () => {
    const doc = drawing([])
    expect(withRoom(doc)).toBe(doc.files)
  })

  it.each([
    ['a shape of a diagram inside names', { diagrams: { g: { nodes: { a: { style: {}, file: 'f3' } } } } }],
    ['the picture that fills a shape names', { diagrams: { g: { nodes: { a: { style: { picture: 'f3' } } } } } }],
    ['the picture of the canvas names', { settings: { backgroundPicture: 'f3' } }],
    ['the picture of the canvas names, beside a word "style" that the settings keep without knowing it', { settings: { style: 'plain', backgroundPicture: 'f3' } }],
    ['a shape of the trail names, in a diagram under the open one', { trail: [{ nodes: { a: { style: {}, file: 'f3' } } }] }],
  ])('never lets go of the entry that %s: of two that no shape of the stage names, the other alone goes', (_who, names) => {
    expect(letGo(drawing(['f3', 'f6'], names))).toEqual(['f6'])
  })

  it('lets go of the entry that only the copy of the open diagram names, which the drawing keeps as it was entered: its card was deleted since', () => {
    const inside = { openDiagramId: 'g', diagrams: { g: { nodes: { a: { style: {}, file: 'f3' } } } }, trail: [{ diagramId: null, nodes: {} }] }
    expect(letGo(drawing(['f3', 'f6'], inside))).toEqual(['f3', 'f6'])
  })

  it('lets go of the entry that only the copy of a diagram under the open one names, where the drawing is open three deep: its card was deleted there before the diagram inside it was entered', () => {
    const threeDeep = {
      openDiagramId: 'g3',
      diagrams: { g2: { nodes: { a: { style: {}, file: 'f3' } } }, g3: { nodes: {} } },
      trail: [{ diagramId: null, nodes: {} }, { diagramId: 'g2', nodes: {} }],
    }
    expect(letGo(drawing(['f3', 'f6'], threeDeep))).toEqual(['f3', 'f6'])
  })

  it('never lets go of the entry that a shape of the open diagram names, where the drawing has no entry for that diagram', () => {
    expect(letGo(drawing(['f6'], { openDiagramId: 'gone', trail: [{ diagramId: null, nodes: {} }] }))).toEqual(['f6'])
  })

  it('lets go of the entry that the table made last as of any other, and a door that hands on the table as it was gives the next file an id above it: none is given a second time', () => {
    const doc = drawing(['f7', newest])
    expect(letGo(doc)).toEqual(['f7', newest])
    expect(addEntry(withRoom(doc), entry('new.txt', { type: 'text/plain', bytes: 1, hash: 'ee'.repeat(32) }), doc.files)?.id).toBe(`f${FILE_LIMITS.entries + 1}`)
  })

  it('is reckoned once for a drawing of the page\'s store as it stands, where reckoning anew makes a table anew', () => {
    const doc = drawing(['f3'])
    expect(withRoom(doc)).not.toBe(withRoom(doc))
    expect(roomOf(doc)).toBe(roomOf(doc))
    expect(roomOf(doc)).toEqual(withRoom(doc))
  })

  it('is asked only by a door whose file a full table has not: a table with room, and one that holds the file, are the door\'s table as they are', () => {
    let asked = 0
    const roomy = (): FileTable => {
      asked += 1
      return {}
    }
    const other = { hash: 'ee'.repeat(32), bytes: 1 }
    expect(tableThatTakes(tableOf(3), other, false, roomy)).toEqual(tableOf(3))
    expect(tableThatTakes(full, full.f7, false, roomy)).toBe(full)
    expect(asked).toBe(0)
    expect(tableThatTakes(full, other, false, roomy)).toEqual({})
    expect(asked).toBe(1)
  })

  it('is asked as well by a door whose file is kept inside and does not fit by its bytes, and not for a file that fits, one that the table holds, or one whose bytes are not inside', () => {
    let asked = 0
    const roomy = (): FileTable => {
      asked += 1
      return {}
    }
    const MB = 1024 * 1024
    const keeps = { f1: entry('kept.bin', { type: 'application/octet-stream', bytes: 10 * MB, hash: 'aa'.repeat(32) }, { data: 'data:application/octet-stream;base64,' }) }
    const large = { hash: 'ee'.repeat(32), bytes: 10 * MB }
    expect(tableThatTakes(keeps, { ...large, bytes: 6 * MB }, true, roomy)).toBe(keeps)
    expect(tableThatTakes(keeps, keeps.f1, true, roomy)).toBe(keeps)
    expect(tableThatTakes(keeps, large, false, roomy)).toBe(keeps)
    expect(asked).toBe(0)
    expect(tableThatTakes(keeps, large, true, roomy)).toEqual({})
    expect(asked).toBe(1)
  })
})
