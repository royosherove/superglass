import { describe, expect, it } from 'vitest'
import { drawio } from '../import/drawio/format'
import { formatRow } from '../import/testing/rows'
import { heldHint } from './held'

const ADD = 'Drop to add as shapes (pictures, SVG drawings, 3D models, shapes written as parts; any other file as a file)'

describe('the hint while files are held that are not all pictures, SVG or a diagram', () => {
  it('says of a held 3D model, by each type a browser gives one, that letting go adds it', () => {
    const one = 'Drop to add this 3D model'
    for (const type of ['model/stl', 'model/gltf-binary', 'model/gltf+json', 'model/obj', 'model/3mf']) expect(heldHint([type])).toBe(one)
    expect(heldHint(['model/stl', 'model/gltf-binary'])).toBe('Drop to add these 3D models')
  })

  it.each([
    ['an STL on Windows, whose ending is known there as a list of certificates', 'application/vnd.ms-pki.stl'],
    ['an OBJ on a Linux desktop, whose ending is known there as a drawing of Tgif', 'application/x-tgif'],
    ['a 3MF by its older word', 'application/vnd.ms-3mfdocument'],
  ])('says the same of %s', (_, type) => {
    expect(heldHint([type])).toBe('Drop to add this 3D model')
    expect(heldHint([type, 'model/stl'])).toBe('Drop to add these 3D models')
  })

  it('says of a held file of no type all it may be, a 3D model first: few systems have a type for one', () => {
    expect(heldHint([''])).toBe('Drop to add this 3D model or file, or to open a diagram')
    expect(heldHint(['', ''])).toBe('Drop to add these 3D models or files, or to open a diagram')
  })

  it('names a recorded run too in the AI factory interface, where a file of no type may be one', () => {
    expect(heldHint([''], true)).toBe('Drop to add this 3D model or file, or to open a diagram or a recorded run')
    expect(heldHint(['', ''], true)).toBe('Drop to add these 3D models or files, or to open a diagram or a recorded run')
    // A type that names the file reads the same in both interfaces.
    for (const types of [['model/stl'], ['application/pdf'], ['', 'model/stl'], []]) expect(heldHint(types, true)).toBe(heldHint(types))
  })

  it('says of a held CAD file, by each type a browser gives one, that it is added as a file and not drawn yet', () => {
    const one = 'Drop to add this CAD file as a file. Superglass does not draw CAD files (STEP, IGES) yet'
    for (const type of ['model/step', 'model/step+zip', 'model/iges', 'application/step', 'application/iges']) expect(heldHint([type])).toBe(one)
    expect(heldHint(['model/step', 'model/iges'])).toBe('Drop to add these CAD files as files. Superglass does not draw CAD files (STEP, IGES) yet')
    expect(heldHint(['model/step', 'model/stl'])).toBe('Drop to add these files as shapes that hold them')
  })

  it('says of any other held file whose type names it that it is added as a shape that holds it', () => {
    expect(heldHint(['application/pdf'])).toBe('Drop to add this file as a shape that holds it')
    expect(heldHint(['application/zip', 'video/mp4'])).toBe('Drop to add these files as shapes that hold them')
    expect(heldHint(['model/stl', 'application/pdf'])).toBe('Drop to add these files as shapes that hold them')
  })

  it('says what is drawn and what becomes of the rest, where both are held or a type is not given', () => {
    expect(heldHint(['image/png', 'application/pdf'])).toBe(ADD)
    expect(heldHint(['', 'model/stl'])).toBe(ADD)
    expect(heldHint(['', 'image/png'])).toBe(ADD)
    expect(heldHint([])).toBe(ADD)
  })

  it('says of a held file whose type a format of the list claims that letting go opens it, and what becomes of any other file', () => {
    const graphs = [formatRow('graph', { heldAs: (type) => type === 'text/vnd.graph' }), formatRow('quiet')]
    const held = (...types: string[]): string => heldHint(types, false, graphs)
    expect(held('text/vnd.graph')).toBe('Drop to open this diagram, or to add any other file as a file')
    expect(held('text/vnd.graph', 'application/pdf')).toBe('Drop to open a diagram, or to add any other files as files')
    expect(held('text/vnd.graph', 'text/vnd.graph')).toBe('Drop to open a diagram, or to add any other files as files')
    expect(heldHint(['text/vnd.graph'], true, graphs)).toBe(held('text/vnd.graph'))
  })

  it('keeps every hint of today beside such a format: a type that no row claims, a 3D model and a CAD file that a row claims too, and a file of no type', () => {
    const greedy = [formatRow('all', { heldAs: () => true })]
    const failing = [
      formatRow('broken', {
        heldAs: () => {
          throw new Error('a row that fails')
        },
      }),
    ]
    // A list of the row's own that claims no type: its one row, draw.io, names none.
    const today = (types: readonly string[]): string => heldHint(types, false, [drawio])
    for (const types of [['model/stl'], ['model/step'], ['model/stl', 'model/obj'], [''], ['', ''], ['image/png', 'application/pdf'], ['application/json'], []]) {
      expect(heldHint(types, false, greedy)).toBe(today(types))
    }
    for (const types of [['application/pdf'], ['text/plain', 'video/mp4'], ['text/vnd.graphviz'], ['text/markdown']]) {
      expect(heldHint(types, false, [formatRow('graph', { heldAs: (type) => type === 'text/vnd.graph' })])).toBe(today(types))
      expect(heldHint(types, false, failing)).toBe(today(types))
    }
    expect(today(['application/xml'])).toBe('Drop to add this file as a shape that holds it')
  })

  it('promises nothing: no sentence speaks of a next version or says "yet"', () => {
    for (const types of [[''], ['', ''], ['model/stl'], ['application/pdf'], ['model/stl', 'model/obj'], ['text/plain', 'video/mp4']]) {
      expect(heldHint(types)).not.toMatch(/next version|\byet\b/)
      expect(heldHint(types, true)).not.toMatch(/next version|\byet\b/)
    }
  })
})
