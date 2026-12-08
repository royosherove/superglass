import { describe, expect, it } from 'vitest'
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

  it('promises nothing: no sentence speaks of a next version or says "yet"', () => {
    for (const types of [[''], ['', ''], ['model/stl'], ['application/pdf'], ['model/stl', 'model/obj'], ['text/plain', 'video/mp4']]) {
      expect(heldHint(types)).not.toMatch(/next version|\byet\b/)
      expect(heldHint(types, true)).not.toMatch(/next version|\byet\b/)
    }
  })
})
